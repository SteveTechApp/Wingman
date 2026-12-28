import ts from "typescript";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");

const reportDir = path.join(root, "reports");
mkdirSync(reportDir, { recursive: true });

function read(relativePath) {
  const file = path.join(root, relativePath);
  if (!existsSync(file)) return "";
  return readFileSync(file, "utf8");
}

function readJson(relativePath) {
  const file = path.join(root, relativePath);
  if (!existsSync(file)) return null;

  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function arrayify(value) {
  if (Array.isArray(value)) return value;

  if (value && typeof value === "object") {
    for (const key of ["products", "items", "entries", "records", "index"]) {
      if (Array.isArray(value[key])) return value[key];
    }

    return Object.values(value).filter((item) => item && typeof item === "object");
  }

  return [];
}

function roleOf(product) {
  return String(product.role || product.productRole || product.governanceRole || product.category || product.type || "").trim();
}

function catalogueCounts(rows) {
  const byBrand = new Map();
  for (const row of rows) {
    const brand = String(row.manufacturer || row.brand || "Unknown").trim();
    const sku = String(row.model || row.sku || "").trim();
    if (!sku) continue;
    if (!byBrand.has(brand)) byBrand.set(brand, new Set());
    byBrand.get(brand).add(sku);
  }
  return [...byBrand].map(([brand, skus]) => ({ brand, count: skus.size, skus: [...skus] }));
}

// Inspect executable calls and JSX, ignoring comments, imports and display copy.
function callsIn(file) {
  const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest);
  const calls = new Set();
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (expr.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length) {
        calls.add(node.arguments[0].text);
      } else if (ts.isIdentifier(expr)) calls.add(expr.text);
      else if (ts.isPropertyAccessExpression(expr)) calls.add(expr.name.text);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) calls.add(node.tagName.getText(tree));
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return calls;
}

function has(source, marker) {
  return source.includes(marker);
}

function addFinding(findings, severity, area, title, detail, evidence = []) {
  findings.push({
    severity,
    area,
    title,
    detail,
    evidence: Array.isArray(evidence) ? evidence.filter(Boolean) : [String(evidence)],
  });
}

const files = {
  routes: "src/wingman2/app/routes.tsx",
  comparePage: "src/wingman2/pages/ComparePageNew.tsx",
  compareWorkspace: "src/wingman2/pages/ComparePageNew.advanced.tsx",
  compareBoundary: "src/wingman2/features/compare/application/runGovernedCompare.ts",
  pipeline: "src/wingman2/lib/compareRuntimePipeline.ts",
  rigorous: "src/wingman2/lib/rigorousCompare.ts",
  registry: "src/wingman2/lib/competitorSpecRegistry.ts",
  eligibility: "src/wingman2/lib/compareEligibilityEngine.ts",
  opportunities: "src/wingman2/pages/OpportunitiesPage.tsx",
  recommendationsPage: "src/wingman2/pages/RecommendationsPage.tsx",
  productPitchPage: "src/wingman2/pages/ProductPitchPage.tsx",
  discoveryPage: "src/wingman2/pages/DiscoveryPage.tsx",
  competitorDecision: "src/wingman2/lib/competitorCompareDecision.ts",
  competitorIntelligence: "src/wingman2/lib/competitorProductIntelligence.ts",
  avDecision: "src/wingman2/lib/avDecisionEvidence.ts",
  recommendationEvidence: "src/wingman2/lib/recommendationEvidence.ts",
  productIndex: "public/product-intelligence-summary.json",
};

const competitorDecision = read(files.competitorDecision);
const competitorIntelligence = read(files.competitorIntelligence);
const productIndex = readJson(files.productIndex);
const products = arrayify(productIndex);

const findings = [];

for (const [name, relativePath] of Object.entries(files)) {
  if (name === "productIndex") continue;

  if (!read(relativePath)) {
    addFinding(findings, "critical", "Engine presence", relativePath, "Required source file is missing or unreadable.");
  }
}

if (!products.length) {
  addFinding(findings, "critical", "Product data", "Product index missing or unreadable", "The live product index is required for credible product comparison.");
}

const requiredCalls = {
  routes: ["../pages/ComparePageNew", "../pages/OpportunitiesPage", "../pages/RecommendationsPage", "../pages/ProductPitchPage"],
  comparePage: ["CompetitorComparePage"],
  compareWorkspace: ["runGovernedCompareSync", "classifyCompetitorCompareDecision", "applyCompareEligibilityRanking"],
  compareBoundary: ["runPipeline"],
  pipeline: ["rigorousCompare", "applyCompareEligibilityRanking", "recoverFalseNoMatchCandidates"],
  rigorous: ["resolveCompetitorSpecProfile", "classifyCompetitorCompareDecision"],
  registry: ["buildCompetitorDecisionEvidence"],
  eligibility: ["evaluateProductEligibility"],
  opportunities: ["DiscoveryPage"],
  discoveryPage: ["compileDiscoveryBrief", "useDiscoveryRoomBriefSave"],
  recommendationsPage: ["resolveRecommendationSystemSlots"],
  productPitchPage: ["productEvidenceStatus"],
};
for (const [key, expected] of Object.entries(requiredCalls)) {
  const calls = callsIn(files[key]);
  for (const name of expected) {
    if (!calls.has(name)) addFinding(findings, "critical", key, "Missing engine call: " + name, files[key]);
  }
}

if (!has(competitorDecision, "Technology class mismatch") || !has(competitorDecision, "Product role mismatch") || !has(competitorDecision, "Transport mismatch")) {
  addFinding(
    findings,
    "critical",
    "Competitor decision engine",
    "Hard gates are incomplete",
    "Technology class, product role and transport mismatch must be hard gates before recommending candidates."
  );
}

if (!has(competitorIntelligence, "CompetitorIntelligenceTier")) {
  addFinding(
    findings,
    "high",
    "Competitor intelligence",
    "Competitor quality-tier model is missing",
    "Wingman must distinguish SKU-only suggestions from family rules, fingerprints, verified profiles and approved compare profiles."
  );
}

if (!has(competitorIntelligence, "REQUIRED_FACTS")) {
  addFinding(
    findings,
    "high",
    "Competitor intelligence",
    "Required-facts model is missing",
    "Wingman needs required evidence fields per hardware type."
  );
}

const competitorIntelCounts = catalogueCounts(arrayify(readJson("data/catalog/competitor-products.generated.json")));
if (!competitorIntelCounts.length) {
  addFinding(findings, "critical", "Competitor intelligence", "Competitor catalogue empty", "Build the generated competitor catalogue before running Compare.");
}

// Inventory membership is not a match. The live Compare regression test
// exercises the Crestron wall plate against the full product catalogue.
const eligibility = read(files.eligibility);
if (!/\.filter\(\(item\) => item\.compareEligibility\.eligibility !== "blocked"\)\s*\.sort\(/.test(eligibility)) {
  addFinding(findings, "critical", "Compare ranking", "Eligibility filter missing before ranking", files.eligibility);
}

const roleSummary = {};

for (const product of products) {
  const role = roleOf(product) || "unknown";
  roleSummary[role] = (roleSummary[role] || 0) + 1;
}

const severityOrder = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  info: 0,
};

const sortedFindings = findings.slice().sort((a, b) => (severityOrder[b.severity] || 0) - (severityOrder[a.severity] || 0));

const summary = {
  generatedAt: new Date().toISOString(),
  productIndexCount: products.length,
  roleSummary,
  competitorIntelCounts,
  findingCounts: sortedFindings.reduce((acc, item) => {
    acc[item.severity] = (acc[item.severity] || 0) + 1;
    return acc;
  }, {}),
  findings: sortedFindings,
};

writeFileSync(path.join(reportDir, "wingman-engine-routing-audit.json"), JSON.stringify(summary, null, 2), "utf8");

const markdown = [
  "# Wingman Engine Routing Audit",
  "",
  "Generated: " + summary.generatedAt,
  "",
  "## Summary",
  "",
  "- Product index entries: " + products.length,
  "- Critical findings: " + (summary.findingCounts.critical || 0),
  "- High findings: " + (summary.findingCounts.high || 0),
  "- Medium findings: " + (summary.findingCounts.medium || 0),
  "",
  "## Competitor SKU counts from central intelligence layer",
  "",
  ...(competitorIntelCounts.length ? competitorIntelCounts.map((item) => "- " + item.brand + ": " + item.count) : ["No central competitor intelligence catalogue found."]),
  "",
  "## Product role summary",
  "",
  ...Object.entries(roleSummary).sort((a, b) => b[1] - a[1]).map(([role, count]) => "- " + role + ": " + count),
  "",
  "## Findings",
  "",
  ...sortedFindings.flatMap((finding) => [
    "### [" + finding.severity.toUpperCase() + "] " + finding.area + " — " + finding.title,
    "",
    finding.detail,
    "",
    ...(finding.evidence.length ? ["Evidence:", ...finding.evidence.map((item) => "- " + item), ""] : []),
  ]),
  "",
].join("\n");

writeFileSync(path.join(reportDir, "wingman-engine-routing-audit.md"), markdown, "utf8");

console.log("");
console.log("[engine-routing-audit] Wrote reports/wingman-engine-routing-audit.md");
console.log("[engine-routing-audit] Wrote reports/wingman-engine-routing-audit.json");
console.log("");
console.log("Critical findings: " + (summary.findingCounts.critical || 0));
console.log("High findings:     " + (summary.findingCounts.high || 0));
console.log("Medium findings:   " + (summary.findingCounts.medium || 0));

for (const finding of sortedFindings.slice(0, 10)) {
  console.log("- [" + finding.severity.toUpperCase() + "] " + finding.area + ": " + finding.title);
}

if (summary.findingCounts.critical || summary.findingCounts.high) process.exitCode = 1;
