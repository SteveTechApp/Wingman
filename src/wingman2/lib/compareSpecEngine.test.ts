import { GOVERNED_BATTLE_PROFILES, governedBattleProfileFor } from "./compareGovernedBattleCard";
import { key } from "./compareSpecShared";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import competitorCatalogRaw from "../../../data/catalog/competitor-products.generated.json";
import {
  findCompetitorCatalogEntry,
  loadWyrestormIndex,
  normalizeCompetitor,
  normalizeWyrestorm,
  rankChroma,
  rankResolution,
  runSpecShowdown,
} from "./compareSpecEngine";
import type { ShowdownMatch, SpecSheet } from "./compareSpecEngine";
import { rankShowdownMatches } from "./compareShowdownRanking";
import { classifyCatalogCategory, isPresentationRoomCoreMatrix } from "./compareRoleClassification";
import { classifyCompetitorProduct } from "./competitorCatalogDomain";

const PUBLIC_DIR = resolve(__dirname, "../../../public");

function rankingMatch(
  sku: string,
  outputVerdicts: Record<string, "gap" | "unverified" | "match" | "exceeds">,
  rating: number,
  transport: "match" | "exceeds" = "match",
): ShowdownMatch {
  return {
    sheet: { sku, summary: "", audioOnly: false },
    decision: "closest-technical-match",
    verdicts: [
      { field: "transport", verdict: transport },
      ...Object.entries(outputVerdicts).map(([field, verdict]) => ({ field, verdict })),
    ],
    comparableFields: 3,
    matchedFields: 2,
    exceededFields: 0,
    gapFields: Object.values(outputVerdicts).filter((verdict) => verdict === "gap").length,
    rating,
    advantages: [],
    cautions: [],
    provenance: "verified",
  } as unknown as ShowdownMatch;
}

function rankingCompetitor(specClass: "AVOIP" | "MATRIX", routedIn: number | null = null): SpecSheet {
  return { specClass, routedIn, audioOnly: false, summary: "", name: "", resolutionRank: 0 } as unknown as SpecSheet;
}

beforeAll(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = resolve(PUBLIC_DIR, `.${String(url)}`);
      const body = readFileSync(path, "utf8");
      return {
        ok: true,
        json: async () => JSON.parse(body),
      } as Response;
    }),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

it("resolves SKU variants to the first matching governed profile", () => {
  const seen = new Set<string>();
  for (const profile of GOVERNED_BATTLE_PROFILES) {
    const id = key(profile.sku);
    if (seen.has(id)) continue;
    seen.add(id);
    expect(governedBattleProfileFor("-" + id.toUpperCase())).toBe(profile);
  }
  expect(seen.size).toBeGreaterThan(0);
  expect(governedBattleProfileFor("unknown-test-sku")).toBeUndefined();
});

describe("rankResolution / rankChroma", () => {
  it("orders resolutions correctly", () => {
    expect(rankResolution("4K60 4:4:4")).toBeGreaterThan(rankResolution("4K60"));
    expect(rankResolution("4K60")).toBeGreaterThan(rankResolution("4K30"));
    expect(rankResolution("4K30")).toBeGreaterThan(rankResolution("1080p60"));
    expect(rankResolution("")).toBe(0);
  });

  it("orders chroma correctly", () => {
    expect(rankChroma("4:4:4")).toBeGreaterThan(rankChroma("4:2:2"));
    expect(rankChroma("4:2:0")).toBe(1);
  });
});

describe("competitor catalogue lookup", () => {
  it("finds a curated Crestron entry by SKU + brand", () => {
    const entry = findCompetitorCatalogEntry("Crestron", "DM-NVX-350");
    expect(entry).not.toBeNull();
    expect(entry?.brand).toBe("Crestron");
  });

  it("finds via normalized alias", () => {
    const entry = findCompetitorCatalogEntry("Crestron", "dmnvx350");
    expect(entry).not.toBeNull();
  });

  it("returns null for unknown SKUs", () => {
    expect(findCompetitorCatalogEntry("Crestron", "TOTALLY-FAKE-9000")).toBeNull();
  });
});

describe("normalizeCompetitor", () => {
  it("extracts structured AVoIP facts for DM-NVX-350", () => {
    const entry = findCompetitorCatalogEntry("Crestron", "DM-NVX-350");
    const sheet = normalizeCompetitor(entry!);
    expect(sheet.specClass).toBe("AVOIP");
    expect(sheet.transport).toBe("avoip-1g");
    expect(sheet.resolutionRank).toBeGreaterThanOrEqual(4);
    expect(sheet.hdmiIn).toBe(2);
    expect(sheet.connections?.videoInputs).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: expect.stringMatching(/HDMI/i), count: 2 }),
    ]));
    expect(sheet.citations.length).toBeGreaterThan(0);
    expect(sheet.citations[0].url).toContain("crestron");
  });

  it("keeps structured endpoint identity authoritative across manufacturers", () => {
    const endpointRoles = new Map([
      ["transmitter", "transmitter"],
      ["encoder", "transmitter"],
      ["receiver", "receiver"],
      ["decoder", "receiver"],
      ["transceiver", "transceiver"],
    ]);
    const failures: string[] = [];

    for (const raw of competitorCatalogRaw as Array<Record<string, unknown>>) {
      const declared = String(raw.role ?? "").trim().toLowerCase();
      const expected = endpointRoles.get(declared);
      if (!expected) continue;

      const identity = `${String(raw.sku ?? "")} ${String(raw.name ?? "")}`;
      // A SKU explicitly sold as a kit/pair is a complete pair even when a
      // legacy catalogue row labels its source-side unit as "transmitter".
      if (/\bkit\b|tx\s*[+/]\s*rx|\bpair\b/i.test(identity)) continue;

      const actual = normalizeCompetitor(raw).role;
      if (actual !== expected) {
        failures.push(`${String(raw.brand)} ${String(raw.sku)}: declared ${declared}, normalized ${actual}`);
      }
    }

    expect(failures).toEqual([]);
  });

  it("maps every declared catalogue category without summary text inference", () => {
    const expectedByCategory: Record<string, string[]> = {
      avoip: ["AVOIP"],
      "av-over-ip endpoint": ["AVOIP"],
      "encoder/decoder": ["AVOIP"],
      distribution: ["DISTRIBUTION"],
      "distribution amplifier": ["DISTRIBUTION"],
      switcher: ["PRESENTATION"],
      presentation: ["PRESENTATION"],
      "presentation switcher": ["PRESENTATION"],
      uc: ["PRESENTATION"],
      matrix: ["MATRIX"],
      "matrix switcher": ["MATRIX"],
      "matrix input card": ["MATRIX"],
      "matrix output card": ["MATRIX"],
      "modular matrix chassis": ["MATRIX"],
      processor: ["MATRIX"],
      control: ["CONTROL"],
      software: ["CONTROL"],
      "software platform": ["CONTROL"],
      "software / cloud management": ["CONTROL"],
      extender: ["EXTENDER"],
      "extender kit": ["EXTENDER"],
      "fiber extender": ["EXTENDER"],
      "audio extender": ["EXTENDER"],
      hdbaset: ["HDBASET"],
      audio: ["AUDIO"],
      "wireless presentation": ["WIRELESS_PRESENTATION"],
      wireless_presentation: ["WIRELESS_PRESENTATION"],
      accessories: ["WIRELESS_PRESENTATION"],
      camera: ["CAMERA"],
      "video wall": ["VIDEO_WALL"],
      "video wall processor": ["VIDEO_WALL"],
      multiview: ["MULTIVIEW"],
      "multiview processor": ["MULTIVIEW"],
      "control processor": ["CONTROL"],
      "avoip controller": ["CONTROL"],
    };
    const catalogCategories = new Set(
      (competitorCatalogRaw as Array<Record<string, unknown>>).map((raw) =>
        String(raw.category ?? "").trim().toLowerCase(),
      ),
    );
    expect([...catalogCategories].filter((category) => !(category in expectedByCategory))).toEqual([]);

    const failures: string[] = [];
    for (const raw of competitorCatalogRaw as Array<Record<string, unknown>>) {
      const category = String(raw.category ?? "").trim().toLowerCase();
      const expected = expectedByCategory[category];
      const actual = normalizeCompetitor(raw).specClass;
      const sharedClass = classifyCompetitorProduct(raw).specClass;
      // Structured identity may refine two declared categories: a multi-output
      // matrix multiviewer moves to MATRIX, and a UC wireless hub moves to
      // WIRELESS_PRESENTATION. Both refinements come from the shared model.
      const identityRefinement =
        (category === "multiview processor" && actual === "MATRIX") ||
        (category === "uc" && actual === "WIRELESS_PRESENTATION");
      if (actual !== sharedClass) {
        failures.push(`${String(raw.brand)} ${String(raw.sku)}: engine ${actual} != shared ${sharedClass}`);
      }
      if (!expected || (!expected.includes(actual) && !identityRefinement)) {
        failures.push(`${String(raw.brand)} ${String(raw.sku)}: category ${category}, normalized ${actual}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("assigns explicit control scopes to every control and software category", () => {
    for (const category of ["Control", "CONTROL", "Software", "Software Platform", "Software / Cloud Management"]) {
      expect(classifyCatalogCategory(category)).toEqual({
        specClass: "CONTROL",
        controlCategoryScope: "generic",
      });
    }
    expect(classifyCatalogCategory("Control Processor")).toEqual({
      specClass: "CONTROL",
      controlCategoryScope: "control-processor",
    });
    expect(classifyCatalogCategory("AVoIP Controller")).toEqual({
      specClass: "CONTROL",
      controlCategoryScope: "avoip-controller",
    });
  });

  it("fails closed to UNKNOWN when a catalogue category is not declared", () => {
    expect(classifyCatalogCategory("Unlisted product type")).toEqual({ specClass: "UNKNOWN" });

    const sheet = normalizeCompetitor({
      sku: "TEST-UNKNOWN-CATEGORY",
      brand: "Example",
      name: "Example 4x4 HDBaseT Matrix",
      category: "Unlisted product type",
      subcategory: "HDBaseT matrix switcher",
      technology: "MATRIX",
      summary: "AV over IP matrix switcher with presentation and extender features.",
    });
    expect(sheet.specClass).toBe("UNKNOWN");
  });
});

describe("runSpecShowdown", () => {
  it("fails closed for SKUs outside the verified catalogue", async () => {
    const result = await runSpecShowdown("Crestron", "TOTALLY-FAKE-9000");
    expect(result.coverage).toBe("missing");
  });

  it.each(["UBEX-PRO20-HDMI-F100", "UBEX-PRO20-HDMI-F110"])(
    "ranks a known output gap above an unverified output field for Lightware %s",
    async (sku) => {
      const result = await runSpecShowdown("Lightware", sku);
      expect(result.coverage).toBe("found");
      if (result.coverage !== "found") return;

      const skus = result.matches.map((match) => match.sheet.sku);
      expect(skus).toEqual(["NHD-600-TRX", "NHD-610-RX", "NHD-610-TX"]);
      expect(skus).not.toContain("NHD-600-E-TX");
    },
  );

  it("keeps a known output gap ahead of an unverified count within the same transport tier", () => {
    const matches = [
      rankingMatch("UNVERIFIED", { hdmiOut: "unverified" }, 80),
      rankingMatch("KNOWN-GAP", { hdmiOut: "gap" }, 71),
    ];
    rankShowdownMatches(matches, rankingCompetitor("AVOIP"), new Map());
    expect(matches.map((match) => match.sheet.sku)).toEqual(["KNOWN-GAP", "UNVERIFIED"]);
  });

  it("does not move a wider-transport output gap ahead of a transport match", () => {
    const matches = [
      rankingMatch("TRANSPORT-MATCH-UNVERIFIED", { hdmiOut: "unverified" }, 80, "match"),
      rankingMatch("WIDER-TRANSPORT-GAP", { hdmiOut: "gap" }, 71, "exceeds"),
    ];
    rankShowdownMatches(matches, rankingCompetitor("AVOIP"), new Map());
    expect(matches.map((match) => match.sheet.sku)).toEqual([
      "TRANSPORT-MATCH-UNVERIFIED",
      "WIDER-TRANSPORT-GAP",
    ]);
  });

  it("gives the same order for every input permutation", () => {
    const candidates = [
      rankingMatch("A", { hdmiOut: "gap" }, 60),
      rankingMatch("B", { hdmiOut: "unverified" }, 90),
      rankingMatch("C", { hdmiOut: "match" }, 80),
    ];
    const permutations = [
      [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
    ];
    for (const order of permutations) {
      const matches = order.map((index) => ({ ...candidates[index], verdicts: [...candidates[index].verdicts] }));
      rankShowdownMatches(matches, rankingCompetitor("AVOIP"), new Map());
      expect(matches.map((match) => match.sheet.sku)).toEqual(["B", "C", "A"]);
    }
  });

  it("uses routed outputs for a matrix when the competitor declares routed inputs", () => {
    const matches = [
      rankingMatch("HDMI-GAP-ROUTED-UNVERIFIED", { hdmiOut: "gap", routedOut: "unverified" }, 80),
      rankingMatch("HDMI-UNVERIFIED-ROUTED-GAP", { hdmiOut: "unverified", routedOut: "gap" }, 71),
    ];
    rankShowdownMatches(matches, rankingCompetitor("MATRIX", 4), new Map());
    expect(matches.map((match) => match.sheet.sku)).toEqual([
      "HDMI-UNVERIFIED-ROUTED-GAP",
      "HDMI-GAP-ROUTED-UNVERIFIED",
    ]);
  });

  it("keeps an exact 1GbE transport match ahead of a 10GbE candidate", async () => {
    const result = await runSpecShowdown("ZeeVee", "ZUHD60-2D");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") return;

    const top = result.matches[0];
    expect(top.sheet.transport).toBe("avoip-1g");
    expect(top.verdicts.find((verdict) => verdict.field === "transport")?.verdict).toBe("match");
  });

  it("produces governed NetworkHD candidates for DM-NVX-350 with citations and no invented values", async () => {
    const result = await runSpecShowdown("Crestron", "DM-NVX-350");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") return;
    expect(result.matches.length).toBeGreaterThan(0);

    const top = result.matches[0];
    // Same technology class only — an AVoIP competitor can never be answered
    // with an HDBaseT extender or presentation switcher.
    expect(top.sheet.specClass).toBe("AVOIP");
    expect(top.sheet.sku.startsWith("NHD-")).toBe(true);
    // Rating derives only from comparable (verified) fields.
    expect(top.comparableFields).toBeGreaterThanOrEqual(3);
    expect(top.rating).toBe(Math.round((top.matchedFields / top.comparableFields) * 100));
    // Both sides cited.
    expect(top.sheet.citations.length).toBeGreaterThan(0);
    // Every verdict is one of the four allowed states with real display values.
    for (const verdict of top.verdicts) {
      expect(["match", "exceeds", "gap", "unverified"]).toContain(verdict.verdict);
      expect(verdict.competitorValue.length).toBeGreaterThan(0);
      expect(verdict.wyrestormValue.length).toBeGreaterThan(0);
    }
  });

  it("carries the reviewer trail on a human-verified governed sheet", async () => {
    const entries = await loadWyrestormIndex();
    const entry = entries.find((candidate) => candidate.sku === "MX-0808-SCL");
    expect(entry).toBeDefined();

    const sheet = normalizeWyrestorm(entry!);
    // Human-verified governed profile: the tier and the reviewer trail travel
    // together, with the official source the reviewer confirmed against. (The
    // 2026-08-16 pass was re-signed to the reviewer of record's full name; the
    // 2026-12-29 renewal records the latest re-check of the live page.)
    expect(sheet.verificationStatus).toBe("verified");
    expect(sheet.reviewerEvidence).toMatchObject({
      reviewer: "Steve Goodwin",
      reviewedOn: "2026-12-29",
    });
    expect(sheet.reviewerEvidence?.url).toContain("wyrestorm.com/product/mx-0808-scl");
    // The same trail is visible in the evidence-sources citations.
    expect(sheet.citations.some((citation) => citation.label === "WyreStorm human-reviewed source" && citation.url === sheet.reviewerEvidence?.url)).toBe(true);

    // A machine-transcribed profile never claims a reviewer trail - that
    // honesty rule is pinned hermetically in
    // governedProductTechnicalData.humanVerified.test.ts. FOCUS-100 was
    // confirmed in confirmation pass 3 (2026-09-30), so its sheet now carries
    // the real trail the pass recorded.
    const focus = entries.find((candidate) => candidate.sku === "FOCUS-100");
    expect(focus).toBeDefined();
    expect(normalizeWyrestorm(focus!).reviewerEvidence).toMatchObject({
      reviewer: "Steve Goodwin",
      reviewedOn: "2026-09-30",
    });
  });

  it("does not confuse a paired receiver reference with a complete extender kit", async () => {
    const entry = findCompetitorCatalogEntry("Crestron", "HD-TX-4KZ-211-2G");
    expect(entry).not.toBeNull();
    expect(normalizeCompetitor(entry!).role).toBe("transmitter");

    const result = await runSpecShowdown("Crestron", "HD-TX-4KZ-211-2G");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") return;
    expect(result.matches.some((match) => match.sheet.sku === "EX-40-KVM-5K")).toBe(false);
    expect(result.matches.every((match) => match.sheet.role === "transmitter" || match.sheet.role === "transceiver")).toBe(true);
    expect(result.verified).toBe(false);
  });

  it("never returns discontinued or do-not-spec WyreStorm products", async () => {
    const result = await runSpecShowdown("Crestron", "DM-NVX-350");
    if (result.coverage !== "found") throw new Error("expected coverage");
    for (const match of result.matches) {
      expect(match.sheet.sku).not.toMatch(/^NHD-000/);
    }
  });

  it("rejects wrong-role candidates with explicit blockers", async () => {
    const result = await runSpecShowdown("Crestron", "DM-NVX-350");
    if (result.coverage !== "found") throw new Error("expected coverage");
    for (const reject of result.rejected) {
      expect(reject.blockers.length).toBeGreaterThan(0);
    }
  });

  it("never matches a matrix with fewer routed outputs than the competitor (8x8 vs 8x4)", async () => {
    // Kramer VS-88H2A is an 8-in/8-out matrix. An 8x4 candidate (e.g.
    // MX-0804-EDC) physically cannot drive the competitor's 8 displays, so it
    // must be rejected with an explicit blocker - not surfaced as an 80%
    // "closest technical match" with the output shortfall softened to a gap.
    const result = await runSpecShowdown("Kramer", "VS-88H2A");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") return;

    for (const match of result.matches) {
      if (match.sheet.routedOut != null) {
        expect(match.sheet.routedOut).toBeGreaterThanOrEqual(8);
      }
      expect(match.sheet.sku).not.toBe("MX-0804-EDC");
    }

    const outputReject = result.rejected.find((reject) => reject.sku === "MX-0804-EDC");
    expect(outputReject).toBeDefined();
    expect(outputReject?.blockers.join(" ")).toMatch(/Insufficient routed outputs/i);

    // A genuine 8x8 matrix must survive the gates and lead the shortlist -
    // real matrices were previously classified out of the MATRIX class by the
    // hdbaset/multiview keywords in their category text, leaving no valid
    // candidates at all.
    expect(result.matches.length).toBeGreaterThan(0);
    const top = result.matches[0];
    expect(top.sheet.routedIn).toBeGreaterThanOrEqual(8);
    expect(top.sheet.routedOut).toBeGreaterThanOrEqual(8);
  });

  it("preserves endpoint direction across every approved manufacturer", async () => {
    const violations: string[] = [];
    const approved = (competitorCatalogRaw as Array<Record<string, unknown>>).filter(
      (entry) => entry.approvalStatus === "approved" || entry.status === "approved",
    );

    for (const entry of approved) {
      const competitor = normalizeCompetitor(entry);
      if (!["transmitter", "receiver"].includes(competitor.role)) continue;

      const result = await runSpecShowdown(String(entry.brand ?? ""), String(entry.sku ?? ""));
      if (result.coverage !== "found") continue;

      for (const match of result.matches) {
        // Wireless casting is a TX/RX pair system: the room-side unit is named
        // "TX" by some manufacturers (WyreStorm SW-* base units) and "receiver"
        // by others (ClickShare hubs), so the direction rule is relaxed only
        // when BOTH products are wireless-family and neither is a laptop-side
        // dongle - mirroring detectBlockers. HDBaseT/HDMI TX vs RX stays strict.
        const wirelessPair =
          competitor.transport === "wireless" &&
          match.sheet.transport === "wireless" &&
          competitor.role !== "dongle" &&
          match.sheet.role !== "dongle";
        const allowed = competitor.role === "transmitter"
          ? ["transmitter", "transceiver"]
          : ["receiver", "transceiver"];
        if (!allowed.includes(match.sheet.role) && !wirelessPair) {
          violations.push(
            `${competitor.brand} ${competitor.sku} (${competitor.role}) -> ${match.sheet.sku} (${match.sheet.role})`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);

  it("keeps every approved comparison inside its compatible technology lane", async () => {
    const compatible: Record<string, string[]> = {
      AVOIP: ["AVOIP"],
      HDBASET: ["HDBASET", "EXTENDER"],
      MATRIX: ["MATRIX"],
      DISTRIBUTION: ["DISTRIBUTION"],
      VIDEO_WALL: ["VIDEO_WALL", "AVOIP", "MULTIVIEW"],
      MULTIVIEW: ["MULTIVIEW", "VIDEO_WALL"],
      EXTENDER: ["EXTENDER", "HDBASET"],
      USB_EXTENSION: ["USB_EXTENSION"],
      // The WyreStorm wireless range is classified PRESENTATION while wireless
      // competitors are WIRELESS_PRESENTATION; the two lanes deliberately meet
      // (mirrors CLASS_COMPATIBILITY) so the wireless lead class can produce
      // verified decisions instead of always falling back to review-required.
      WIRELESS_PRESENTATION: ["WIRELESS_PRESENTATION", "PRESENTATION"],
      PRESENTATION: ["PRESENTATION", "WIRELESS_PRESENTATION"],
      AUDIO: ["AUDIO"],
      CONTROL: ["CONTROL"],
      CAMERA: ["CAMERA"],
    };
    const violations: string[] = [];
    const approved = (competitorCatalogRaw as Array<Record<string, unknown>>).filter(
      (entry) => entry.approvalStatus === "approved" || entry.status === "approved",
    );

    for (const entry of approved) {
      const competitor = normalizeCompetitor(entry);
      const result = await runSpecShowdown(String(entry.brand ?? ""), String(entry.sku ?? ""));
      if (result.coverage !== "found") continue;
      for (const match of result.matches) {
        const compatibleLane = (compatible[competitor.specClass] ?? []).includes(match.sheet.specClass);
        // A presentation competitor with a matrix endpoint role may use the
        // dual-purpose Presentation / Room Core matrix through the shared rule.
        // Matrices from other families stay outside this exception.
        const presentationRoomCoreMatrix =
          competitor.specClass === "PRESENTATION" &&
          competitor.role === "matrix" &&
          isPresentationRoomCoreMatrix(match.sheet);
        if (!compatibleLane && !presentationRoomCoreMatrix) {
          violations.push(
            `${competitor.brand} ${competitor.sku} (${competitor.specClass}) -> `
            + `${match.sheet.sku} (${match.sheet.specClass})`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);

  it("never labels partial evidence as a confirmed equivalent", async () => {
    const violations: string[] = [];
    const approved = (competitorCatalogRaw as Array<Record<string, unknown>>).filter(
      (entry) => entry.approvalStatus === "approved" || entry.status === "approved",
    );

    for (const entry of approved) {
      const result = await runSpecShowdown(String(entry.brand ?? ""), String(entry.sku ?? ""));
      if (result.coverage !== "found") continue;
      for (const match of result.matches) {
        if (match.decision !== "confirmed-equivalent") continue;
        const unknown = match.verdicts.filter((verdict) => verdict.verdict === "unverified");
        if (unknown.length > 0 || match.sheet.verificationStatus !== "verified") {
          violations.push(
            `${String(entry.brand)} ${String(entry.sku)} -> ${match.sheet.sku}: `
            + `${unknown.length} unverified fields, candidate ${match.sheet.verificationStatus ?? "unverified"}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);

  it("never proposes an undersized distribution amplifier", async () => {
    const violations: string[] = [];
    const distribution = (competitorCatalogRaw as Array<Record<string, unknown>>).filter(
      (entry) => String(entry.category ?? "").toLowerCase() === "distribution",
    );

    for (const entry of distribution) {
      const competitor = normalizeCompetitor(entry);
      if (competitor.hdmiOut == null) continue;
      const result = await runSpecShowdown(String(entry.brand ?? ""), String(entry.sku ?? ""));
      if (result.coverage !== "found") continue;
      for (const match of result.matches) {
        if (match.sheet.hdmiOut == null || match.sheet.hdmiOut < competitor.hdmiOut) {
          violations.push(
            `${competitor.brand} ${competitor.sku} (${competitor.hdmiOut} outputs) -> `
            + `${match.sheet.sku} (${match.sheet.hdmiOut ?? "unknown"} outputs)`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);
});
