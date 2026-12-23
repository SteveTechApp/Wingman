import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = {
  ledger: "data/governance/competitor-match-decisions.json",
  schema: "data/schemas/competitor-match-decision.schema.json",
  storage: "src/wingman2/lib/competitorMatchDecisionLedger.ts",
  storageTest: "src/wingman2/lib/competitorMatchDecisionLedger.test.ts",
  runtime: "src/wingman2/lib/governedCompareRuntime.ts",
  runtimeTest: "src/wingman2/lib/governedCompareRuntime.test.ts",
  pipeline: "src/wingman2/lib/compareVerdictPipeline.ts",
  comparePage: "src/wingman2/pages/ComparePageNew.advanced.tsx",
  orphanGuard: "tools/check-orphaned-modules.mjs",
};

const failures = [];
const read = (relativePath) =>
  fs.readFileSync(path.join(root, relativePath), "utf8");

for (const relativePath of Object.values(files)) {
  if (!fs.existsSync(path.join(root, relativePath))) {
    failures.push(`Missing Compare Trust Layer file: ${relativePath}`);
  }
}

if (failures.length === 0) {
  try {
    const ledger = JSON.parse(read(files.ledger));

    if (ledger.version !== 1) {
      failures.push("Competitor match ledger version must be 1.");
    }

    if (!Array.isArray(ledger.decisions)) {
      failures.push("Competitor match ledger decisions must be an array.");
    } else if (ledger.decisions.length === 0) {
      failures.push(
        "Competitor match ledger is empty - run `npm run snapshot:competitor-decisions` to record the engine baseline.",
      );
    } else {
      const identities = new Set();

      for (const decision of ledger.decisions) {
        const identity = [
          String(decision.competitorManufacturer || "").trim().toLowerCase(),
          String(decision.competitorSku || "").trim().toUpperCase(),
          String(decision.wyrestormSku || "").trim().toUpperCase(),
        ].join("::");

        if (identities.has(identity)) {
          failures.push(`Duplicate governed match decision: ${identity}`);
        }
        identities.add(identity);

        // Machine baselines from the snapshot tool are pending-review by
        // design: they record the engine's current outcome for the drift gate
        // and are inert at runtime (only `approved` rows are promoted). Only
        // HUMAN decisions must carry the full approval contract.
        const isMachineBaseline = decision.reviewStatus === "pending-review";

        if (
          !isMachineBaseline &&
          decision.decisionType === "confirmed-equivalent" &&
          decision.reviewStatus !== "approved"
        ) {
          failures.push(
            `Confirmed equivalent is not approved: ${decision.competitorSku}`,
          );
        }

        if (
          !isMachineBaseline &&
          decision.decisionType === "confirmed-equivalent" &&
          (!decision.reviewer ||
            !decision.reviewedAt ||
            !Array.isArray(decision.evidence) ||
            decision.evidence.length === 0)
        ) {
          failures.push(
            `Confirmed equivalent lacks review evidence: ${decision.competitorSku}`,
          );
        }

        if (
          decision.decisionType === "no-suitable-match" &&
          decision.wyrestormSku
        ) {
          failures.push(
            `No-match decision includes a WyreStorm SKU: ${decision.competitorSku}`,
          );
        }

        if (
          decision.decisionType === "review-required" &&
          decision.reviewStatus === "approved"
        ) {
          failures.push(
            `Review-required decision cannot be approved: ${decision.competitorSku}`,
          );
        }
      }
    }
  } catch (error) {
    failures.push(`Unable to parse competitor match ledger: ${error.message}`);
  }

  // The page is emptied into `pages/compare/` block by block, so the governed
  // wiring this gate is about moves with it. Read the page entry plus every
  // non-test module it renders from: reading the entry alone would report
  // markers that merely changed file as missing.
  const compareModuleDir = "src/wingman2/pages/compare";
  const compareModules = fs
    .readdirSync(path.join(root, compareModuleDir))
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .sort()
    .map((name) => compareModuleDir + "/" + name);
  const comparePage = [files.comparePage, ...compareModules].map(read).join("\n\n");

  const requiredRuntimeMarkers = [
    "readCompetitorMatchDecisionLedger",
    "GovernedDecisionPanel",
    "data-wingman-governed-decision",
    "no-suitable-match",
  ];

  for (const marker of requiredRuntimeMarkers) {
    if (!comparePage.includes(marker)) {
      failures.push(`Live Compare page missing governed runtime marker: ${marker}`);
    }
  }

  // Approved ledger decisions govern live Compare: the verdict pipeline must
  // promote the reviewed target and suppress automated candidates for an
  // approved no-suitable-match. Pending-review rows stay review evidence only.
  const pipeline = read(files.pipeline);
  for (const marker of [
    "governedDecision: CompetitorMatchDecision | null",
    "applyGovernedCandidateOrder",
    "governedDecisionLabel",
    "governedDecisionSuppressesCandidates",
    'decision.reviewStatus !== "approved"',
  ]) {
    if (!pipeline.includes(marker)) {
      failures.push(`Compare verdict pipeline missing approved-decision governance marker: ${marker}`);
    }
  }

  if (!comparePage.includes("governedDecisionLabel")) {
    failures.push("Live Compare page does not label the applied governed decision.");
  }

  if (comparePage.includes("localApprovalGovernsLive")) {
    failures.push("Live Compare page still lets a browser-local approval govern live matching.");
  }

  const runtime = read(files.runtime);
  if (!runtime.includes("governedDecisionSuppressesCandidates")) {
    failures.push("Governed runtime does not implement no-match suppression.");
  }
  if (!runtime.includes("isApprovedCompetitorDecision")) {
    failures.push("Governed runtime does not reject invalid approved review-required rows.");
  }

  const orphanGuard = read(files.orphanGuard);
  if (
    orphanGuard.includes(
      '"src/wingman2/lib/competitorMatchDecisionLedger.ts"',
    )
  ) {
    failures.push(
      "Competitor match ledger is still allowlisted as an orphan instead of being live-wired.",
    );
  }
}

if (failures.length > 0) {
  console.error("[compare-trust-layer] Governance check failed:");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log(
  "[compare-trust-layer] Governed decision ledger and live Compare wiring passed.",
);
