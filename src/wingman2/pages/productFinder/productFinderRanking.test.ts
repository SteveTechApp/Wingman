import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { WingmanProductLike } from "../../lib/productClassification";
import { selectWingmanProducts } from "../../lib/productSelectorEngine";
import { finderFeatureQuestions, meetsFinderFeatureAnswers, readFinderFeatureFacts } from "./productFinderFeatures";
import { rankProductFinderCandidates, rankProductFinderPool, type FinderConnection, type FinderNeed } from "./productFinderRanking";
import { getFinderWorkflowQuestions, isFinderConnectionPriority, isFinderRefinement } from "./productFinderWorkflows";

// Exercise the same summary and selector as the page. The per-SKU technical
// detail is deliberately absent from these records.
const payload = JSON.parse(readFileSync(resolve("public/product-intelligence-summary.json"), "utf8")) as {
  products: WingmanProductLike[];
};
const manifest = JSON.parse(readFileSync(resolve("public/product-intelligence-details.json"), "utf8")) as {
  products: Record<string, { path: string }>;
};

function withDetails(product: WingmanProductLike): WingmanProductLike {
  const key = product.sku?.replace(/[^A-Z0-9]/g, "") ?? "";
  const entry = manifest.products[key];
  if (!entry) return product;
  const detail = JSON.parse(readFileSync(resolve("public", entry.path.slice(1)), "utf8")) as { technicalProfile: unknown };
  return { ...product, technicalProfile: detail.technicalProfile };
}
const decisions = selectWingmanProducts(payload.products, {
  mode: "finder",
  includeAccessories: false,
  includeCables: false,
  includeDependencies: false,
  includeDiscontinued: false,
  includeBrowseOnly: false,
});

function find(need: FinderNeed, answers: Record<string, string> = {}, connection?: FinderConnection) {
  return rankProductFinderCandidates(decisions, need, connection ? [connection] : [], answers);
}

describe("Product Finder with the shipped catalogue summary", () => {
  it.each([
    ["duplicate-two", "EXP-SP-0102-H2", 2],
    ["duplicate-three-four", "SP-0104-H2", 4],
    ["duplicate-five-plus", "SP-0108-SCL", 8],
  ] as const)("finds %s HDMI splitters at the selected scale", (answer, expectedSku, outputs) => {
    const matches = find("duplicate", {
      "duplicate-outputs": answer,
      "duplicate-behaviour": "duplicate-same",
    }, "hdmi");

    expect(matches.map((match) => match.sku)).toContain(expectedSku);
    expect(matches[0].finderReasons.join(" ")).toContain(`${outputs} video output`);
    expect(matches.map((match) => match.sku)).not.toContain("SP-618");
    expect(matches.map((match) => match.sku)).not.toContain("SP-0102-H2");
    if (answer === "duplicate-three-four") {
      expect(matches.map((match) => match.sku).sort()).toEqual(["EXP-SP-0104-H2", "SP-0104-H2"]);
    }
  });

  it("finds a matrix instead of a splitter when displays need separate sources", () => {
    const matches = find("duplicate", {
      "duplicate-outputs": "duplicate-three-four",
      "duplicate-behaviour": "duplicate-different",
    }, "hdmi");

    expect(matches[0].finderReasons.join(" ")).toMatch(/matrix routing.*4 video outputs/);
    expect(matches.every((match) => !match.sku.includes("SP-"))).toBe(true);
  });

  it("counts independent routes on an HDBaseT matrix without adding the mirrored HDMI connector", () => {
    const matches = find("matrix", { "matrix-capacity": "matrix-small" }, "hdbaset");
    const kit = matches.find((match) => match.sku === "MXV-0404-H2A-KIT-V2");

    expect(kit?.finderReasons.join(" ")).toContain("4 video inputs and 4 video outputs");
    const medium = find("matrix", { "matrix-capacity": "matrix-medium" }, "hdbaset");
    expect(medium.map((match) => match.sku)).toContain("MXV-0808-H2A-70-V3");
    expect(medium.map((match) => match.sku)).not.toContain("MX-1007-HYB");
  });

  it("sizes matrix transport by routed destinations rather than physical HDMI jacks", () => {
    const detailed = decisions.map((decision) => ({ ...decision, product: withDetails(decision.product) }));
    const counts = { "matrix-source-count": "4", "matrix-display-count": "4" };
    const route = (transport: string, extra = {}) => rankProductFinderCandidates(detailed, "matrix", [], {
      ...counts, "matrix-transport": transport, ...extra,
    }).map(({ sku }) => sku);

    expect(route("matrix-transport-hdmi")).toContain("MX-0404-HDMI");
    expect(route("matrix-transport-hdmi")).not.toContain("MXV-0404-H2A-KIT-V2");
    expect(route("matrix-transport-hdbaset")).toContain("MXV-0404-H2A-KIT-V2");
    expect(route("matrix-transport-hdbaset")).not.toContain("MX-0404-KIT");
    expect(route("matrix-transport-mixed", { "matrix-hdmi-count": "1" })).toEqual(["MX-0404-KIT"]);
    expect(route("matrix-transport-mixed", { "matrix-hdmi-count": "4" })).toEqual([]);
    expect(route("matrix-transport-networkhd", { "matrix-display-count": "1" })).toContain("MX-1007-HYB");
  });

  it.each([
    ["single-canvas", "wall-up-to-four", "SW-0204-VW"],
    ["single-canvas", "wall-five-to-eight", "SW-0206-VW"],
    ["multiview", "wall-up-to-four", "NHD-0401-MV"],
  ])("finds dedicated processing for %s at %s", (layout, capacity, expectedSku) => {
    const matches = find("wall", { "wall-layout": layout, "wall-size": capacity }, "hdmi");

    expect(matches[0]?.sku).toBe(expectedSku);
    expect(matches.map((match) => match.sku)).not.toContain("MX-0404-HDMI");
  });

  it("requires evidence for a direct-view LED processor and its output count", () => {
    expect(find("wall", { "wall-layout": "led-canvas", "wall-size": "wall-up-to-four" }, "hdmi")).toEqual([]);
  });

  it("ranks USB-only extension and evidenced long-reach video for their signal paths", () => {
    const usb = find("extend", { "extend-signal": "extend-usb", "extend-distance": "extend-100" }, "usb-kvm");
    expect(usb.slice(0, 2).map((match) => match.sku)).toContain("EX-100-USB3");
    const video = find("extend", { "extend-signal": "extend-video", "extend-distance": "extend-long" }, "fibre");
    expect(["EXF-10KM-5K", "EXF-300-H2"]).toContain(video[0]?.sku);
    expect(video[0].finderReasons.join(" ")).toContain("Documented mode covers");
    expect(video.some((match) => match.sku.startsWith("MX-"))).toBe(false);
  });

  it("moves from copper to fibre as the required 4K+control run changes", () => {
    const options = { "extension-format": ["uhdFull"], "extension-services": ["serial"] };
    const matches = (run: string, cable: string) => rankProductFinderPool(decisions, "extend", [], {
      "extend-signal": "extend-video", "extend-distance": "extend-100", "extend-run-metres": run,
    }, {}, { ...options, "extension-cable": [cable] }).map(({ sku }) => sku);

    expect(matches("40", "cat6a")).toContain("EX-40-H2-ARC");
    expect(matches("41", "cat6a")).not.toContain("EX-40-H2-ARC");
    expect(matches("100", "cat6a")).toContain("EX3-100-EARC");
    expect(matches("101", "cat6a")).toEqual([]);
    expect(matches("101", "om3")).toEqual(["EXF-300-H2"]);
    expect(matches("301", "om3")).toEqual([]);
  });

  it("surfaces a USB 3.x extender when a single host needs remote peripherals", () => {
    const matches = find("usb", { "usb-standard": "usb-three", "usb-topology": "usb-one-host" }, "usb-kvm");
    expect(matches.slice(0, 2).map((match) => match.sku)).toContain("EX-100-USB3");
    expect(matches.some((match) => match.sku.startsWith("APO-"))).toBe(false);
  });

  it("requires the selected USB data rate on the extender itself", () => {
    const detailed = decisions.map((decision) => ({ ...decision, product: withDetails(decision.product) }));
    const answers = { "extend-signal": "extend-usb", "extend-distance": "extend-100" };
    const usb5 = rankProductFinderCandidates(detailed, "extend", [], { ...answers, "usb-standard": "usb-three" });
    expect(usb5.map(({ sku }) => sku)).toContain("EX-100-USB3");
    expect(usb5.map(({ sku }) => sku)).not.toContain("EX-60-USB2");
    const usb10 = rankProductFinderCandidates(detailed, "extend", [], { ...answers, "usb-standard": "usb-ten" });
    expect(usb10.map(({ sku }) => sku)).not.toContain("EX-100-USB3");
    const hdmiAndUsb = rankProductFinderCandidates(detailed, "extend", [], {
      ...answers, "extend-signal": "extend-av-usb", "usb-standard": "usb-three",
    });
    expect(hdmiAndUsb).toEqual([]);
  });

  it("qualifies camera, audio and control hardware by their actual function", () => {
    expect(find("camera", { "camera-interface": "camera-ndi", "camera-operation": "camera-ptz" })[0]?.sku).toBe("CAM-210-NDI-PTZ");
    expect(find("sound", { "audio-function": "audio-amplify", "audio-transport": "audio-dante" })[0]?.sku).toMatch(/^AMP-.*-DNT$/);
    expect(find("sound", { "audio-function": "audio-amplify" })[0]?.sku).toBe("AMP-2120");
    expect(find("sound", { "audio-function": "audio-process" })[0]?.sku).toBe("DSP-88-DNT");
    expect(find("control", { "control-targets": "control-room", "control-interface": "control-serial" })[0]?.sku).toMatch(/^(?:SYN-|TS-)/);
  });

  it("includes standalone control hardware while retaining expansion-module policy", () => {
    expect(decisions.find(({ sku }) => sku === "SYN-CTL-FL10")?.eligible).toBe(true);
    expect(decisions.find(({ sku }) => sku === "SYN-CTL-HUB-IO-10")?.eligible).toBe(false);
  });

  it("uses the combination registry to choose the lead with a visible reason", () => {
    const amp = decisions.find(({ sku }) => sku === "AMP-2120")!;
    expect(amp).toBeTruthy();
    const preferred: typeof amp = {
      ...amp,
      profile: { ...amp.profile, productRole: "primary" },
    };
    const alternative: typeof amp = {
      ...amp,
      sku: "AMP-260-DNT",
      canonicalSku: "AMP-260-DNT",
      product: { ...amp.product, sku: "AMP-260-DNT" },
      profile: { ...amp.profile, productRole: "primary" },
    };
    const generic = rankProductFinderPool([alternative, preferred], "sound", [], {
      "audio-function": "audio-amplify",
    });

    expect(generic.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(generic[0].finderScore).toBe(generic[1].finderScore + 8);
    expect(generic[0].finderReasons).toContain(
      "Matches documented combination: Room audio amplification with AMP-2120 or AMP-260-DNT.",
    );

    const dante = rankProductFinderPool([preferred, alternative], "sound", [], {
      "audio-function": "audio-amplify",
      "audio-transport": "audio-dante",
    });
    expect(dante.map(({ sku }) => sku)).toEqual(["AMP-260-DNT", "AMP-2120"]);
    expect(dante[0].finderScore).toBe(dante[1].finderScore + 8);
  });

  it.each([
    {
      label: "sound feature answer AES67",
      need: "sound" as FinderNeed,
      connections: [] as FinderConnection[],
      workflowAnswers: {} as Record<string, string>,
      featureAnswers: { "audio-output": ["AES67"] } as Record<string, string[]>,
      answerText: "AES67",
      lead: "AMP-260-DNT",
      combinationId: "room-dante-amplification",
      title: "Room audio amplification with AMP-2120 or AMP-260-DNT",
      hints: ["aes67"],
    },
    {
      label: "network feature answer Fibre SFP / SFP+",
      need: "network" as FinderNeed,
      connections: [] as FinderConnection[],
      workflowAnswers: {} as Record<string, string>,
      featureAnswers: { "network-media": ["Fibre SFP / SFP+"] } as Record<string, string[]>,
      answerText: "Fibre SFP / SFP+",
      lead: "NHD-600-TRXF",
      combinationId: "nhd-600-sdvoe",
      title: "NetworkHD 600 10GbE SDVoE, multiview and video wall",
      hints: ["fibre", "sfp"],
    },
    {
      label: "extend workflow answers HDMI video only and Up to 70 m",
      need: "extend" as FinderNeed,
      connections: [] as FinderConnection[],
      workflowAnswers: { "extend-signal": "extend-video", "extend-distance": "extend-70" },
      featureAnswers: {} as Record<string, string[]>,
      answerText: "HDMI video only, Up to 70 m",
      lead: "EX-70-H2",
      combinationId: "long-run-hdmi-extender",
      title: "Long-run HDMI extension with EX extender sets",
      hints: ["70 m"],
    },
    {
      label: "extend connection priority Fibre / optical",
      need: "extend" as FinderNeed,
      connections: ["fibre"] as FinderConnection[],
      workflowAnswers: {} as Record<string, string>,
      featureAnswers: {} as Record<string, string[]>,
      answerText: "Fibre / optical",
      lead: "EXF-300-H2",
      combinationId: "long-run-hdmi-extender",
      title: "Long-run HDMI extension with EX extender sets",
      hints: ["fibre"],
    },
  ])("ranks real Product Finder answer text with only an alternative hint: $label", (row) => {
    const ranked = rankProductFinderPool(
      decisions,
      row.need,
      row.connections,
      row.workflowAnswers,
      {},
      row.featureAnswers,
    );
    const lead = ranked[0]!;
    expect(lead.sku, row.label).toBe(row.lead);
    expect(lead.solutionInfluence, row.label).toMatchObject({
      combinationId: row.combinationId,
      combinationTitle: row.title,
      matchedTerms: [],
      matchedHints: row.hints,
    });
    expect(row.answerText, row.label).not.toContain(row.title);
    expect(lead.finderScore, row.label).toBeGreaterThan(ranked[1]?.finderScore ?? -Infinity);
    expect(lead.finderReasons, row.label).toContain(`Matches documented combination: ${row.title}.`);
  });

  it("does not let negative or unconfirmed structured answers raise a Dante alternative", () => {
    const amp = decisions.find(({ sku }) => sku === "AMP-2120")!;
    const preferred: typeof amp = { ...amp, profile: { ...amp.profile, productRole: "primary" } };
    const alternative: typeof amp = {
      ...amp,
      sku: "AMP-260-DNT",
      canonicalSku: "AMP-260-DNT",
      product: { ...amp.product, sku: "AMP-260-DNT" },
      profile: { ...amp.profile, productRole: "primary" },
    };
    const unknown = rankProductFinderPool([preferred, alternative], "sound", [], {
      "audio-function": "audio-amplify",
      "audio-transport": "audio-transport-unknown",
    });
    expect(unknown.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(unknown[0].solutionInfluence?.matchedHints).toEqual([]);

    const negated = rankProductFinderPool([preferred, alternative], "sound", [], {
      "audio-function": "audio-amplify",
    }, {}, { "extension-cable": ["no-dante"] });
    expect(negated.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(negated[0].solutionInfluence?.matchedHints).toEqual([]);

    const outOfScope = rankProductFinderPool([preferred, alternative], "sound", [], {
      "audio-function": "audio-amplify",
    }, {}, { "extension-cable": ["Dante by others", "AES67 out of scope"] });
    expect(outOfScope.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(outOfScope[0].solutionInfluence?.matchedHints).toEqual([]);
    expect(outOfScope[0].solutionInfluence?.matchedTerms.some((term) => /dante|aes67/i.test(term))).toBe(false);
    expect(outOfScope[0].finderReasons.join(" ")).not.toMatch(/Dante|AES67/i);

    const conflictAnswers = {
      "audio-function": "audio-amplify",
      "audio-transport": "audio-dante",
    };
    const conflicting = rankProductFinderPool([preferred, alternative], "sound", [], conflictAnswers, {}, { "extension-cable": ["no-dante"] });
    const reversedConflict = rankProductFinderPool([alternative, preferred], "sound", [], conflictAnswers, {}, { "extension-cable": ["no-dante"] });
    expect(conflicting.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(reversedConflict.map(({ sku }) => sku)).toEqual(["AMP-2120", "AMP-260-DNT"]);
    expect(conflicting[0].solutionInfluence?.boost ?? 0).toBeGreaterThan(conflicting[1].solutionInfluence?.boost ?? 0);
    expect(conflicting[0].solutionInfluence?.matchedHints).toEqual([]);
    expect(conflicting[0].solutionInfluence?.matchedTerms.some((term) => /dante|aes67/i.test(term))).toBe(false);
    expect(conflicting[1].solutionInfluence?.matchedTerms.some((term) => /dante|aes67/i.test(term))).toBe(false);
  });
});

describe("HDMI splitter requirements", () => {
  const splittersWithDetails = decisions.filter((decision) => decision.eligible && /^(?:EXP-)?SP-/.test(decision.sku))
    .map((decision) => ({ ...decision, product: withDetails(decision.product) }));
  const forFourDisplays = { "duplicate-outputs": "duplicate-three-four", "duplicate-behaviour": "duplicate-same" };
  const forTwoDisplays = { ...forFourDisplays, "duplicate-outputs": "duplicate-two" };

  it("shows both 1×4 models with their evidenced differences when technical requirements are open", () => {
    const matches = rankProductFinderCandidates(splittersWithDetails, "duplicate", ["hdmi"], forFourDisplays);
    const bySku = new Map(matches.map((match) => [match.sku, match.splitterCapabilities]));

    expect(bySku.get("EXP-SP-0104-H2")).toEqual(expect.arrayContaining([
      "Downscaling on every output", "EDID management", "HDCP 2.2", "4K at 60 Hz",
    ]));
    expect(bySku.get("SP-0104-H2")).toEqual(expect.arrayContaining(["EDID management", "4K at 60 Hz"]));
    expect(bySku.get("SP-0104-H2")).not.toContain("Downscaling on every output");
  });

  it("requires scaling, EDID, HDCP version and resolution on the same product", () => {
    const matches = rankProductFinderCandidates(splittersWithDetails, "duplicate", ["hdmi"], forFourDisplays, {
      scaling: "all-output-downscaling", edid: "edid-management", hdcp: "hdcp-2.2", resolution: "4k60",
    });

    expect(matches.map((match) => match.sku)).toEqual(["EXP-SP-0104-H2"]);
  });

  it.each(["8k60", "4k120"])("uses evidenced %s modes and HDCP 2.3 to find the 8K two-output model", (resolution) => {
    const matches = rankProductFinderCandidates(splittersWithDetails, "duplicate", ["hdmi"], forTwoDisplays, {
      hdcp: "hdcp-2.3", resolution,
    });

    expect(matches.map((match) => match.sku)).toEqual(["EXP-SP-0102-8K"]);
  });

  it("keeps incompatible combinations open", () => {
    expect(rankProductFinderCandidates(splittersWithDetails, "duplicate", ["hdmi"], forFourDisplays, {
      hdcp: "hdcp-2.3", resolution: "8k60",
    })).toEqual([]);
    expect(rankProductFinderCandidates(splittersWithDetails, "duplicate", ["hdmi"], forTwoDisplays, {
      hdcp: "hdcp-2.3", scaling: "all-output-downscaling",
    })).toEqual([]);
  });
});

function facts(need: FinderNeed, sku: string) {
  const product = payload.products.find((entry) => entry.sku === sku);
  if (!product) throw new Error(`${sku} is missing from the catalogue test data`);
  return readFinderFeatureFacts(need, withDetails(product));
}

describe("Product group refinements", () => {
  it.each([
    ["present", "SW-640L-TX-W", "presentation-wireless", "AirPlay"],
    ["extend", "EXF-300-H2", "extension-media", "Multimode Fiber"],
    ["duplicate", "SP-0108-SCL", "audio-output", "HDMI audio extraction"],
    ["matrix", "MX-0404-SCL", "video-processing", "Multiview"],
    ["network", "NHD-500-TX-V2", "network-series", "NetworkHD 500"],
    ["camera", "CAM-210-NDI-PTZ", "optical-zoom", "12"],
    ["wall", "SW-0206-VW", "hdcp", "hdcp-2.3"],
    ["sound", "AMP-2120-DNT", "speaker-load", "70 V distributed loudspeakers"],
    ["usb", "EX-100-USB3", "usb-rate", "usb-three"],
    ["control", "SYN-CTL-FL10", "control-io", "RS-485"],
  ] satisfies Array<[FinderNeed, string, string, string]>)(
    "asks the %s group about a specification evidenced by %s", (need, sku, id, value) => {
      expect(meetsFinderFeatureAnswers(facts(need, sku), { [id]: [value] })).toBe(true);
    },
  );

  it("asks about discriminating features while skipping identical specifications", () => {
    const products = [facts("matrix", "MX-0404-HDMI"), facts("matrix", "MX-0404-SCL")];
    const questions = finderFeatureQuestions(products, {});
    expect(questions.map(({ id }) => id)).toContain("video-processing");
    expect(questions.map(({ id }) => id)).not.toContain("hdmi-input-count");
    expect(finderFeatureQuestions([products[0]], {})).toEqual([]);
  });

  it("offers all five installed cable choices even when a product has incomplete evidence", () => {
    const products = [facts("extend", "EX-60-USB2"), facts("extend", "EXF-300-H2")];
    const question = finderFeatureQuestions(products, {}).find(({ id }) => id === "extension-media");

    expect(question?.selection).toBe("single");
    expect(question?.options.map(({ label }) => label)).toEqual(["CAT5a", "CAT6", "CAT6a", "CAT7", "Multimode Fiber"]);
    expect(products[0].find(({ id }) => id === "extension-media")?.options.map(({ value }) => value)).toEqual(["CAT6", "CAT6a", "CAT7"]);
    expect(products[1].find(({ id }) => id === "extension-media")?.options.map(({ value }) => value)).toEqual(["Multimode Fiber"]);
  });

  it("requires exact cable evidence rather than inferring grade or mode from the transport", () => {
    const genericTransport = readFinderFeatureFacts("extend", {
      description: "HDBaseT extension over Category cable with an SFP fiber uplink. Cat7 is not supported.",
      technicalProfile: { evidence: { technicalLines: ["Cable Type: Cat5e/6A"] } },
    });
    const options = genericTransport.find(({ id }) => id === "extension-media")?.options;

    expect(options?.map(({ value }) => value)).toEqual(["CAT6a"]);
  });

  it("requires multiple requested functions on the same model and keeps choices editable", () => {
    const models = [facts("matrix", "MX-0404-HDMI"), facts("matrix", "MX-0404-SCL")];
    const answers = { "video-processing": ["Multiview", "Seamless switching"] };
    expect(models.filter((model) => meetsFinderFeatureAnswers(model, answers))).toEqual([models[1]]);
    expect(finderFeatureQuestions(models, answers).find(({ id }) => id === "video-processing")?.options)
      .toEqual(expect.arrayContaining([{ value: "Multiview", label: "Multiview" }]));
  });

  it("reads MST from the documented USB-C input alongside wireless sharing", () => {
    expect(meetsFinderFeatureAnswers(facts("present", "SW-640L-TX-W"), {
      "presentation-wireless": ["AirPlay"],
      "presentation-workflow": ["Extended desktop / MST"],
    })).toBe(true);
  });

  it("distinguishes wall processing across several physical outputs from one local display output", () => {
    const requirements = { "wall-output-count": ["4"] };
    expect(meetsFinderFeatureAnswers(facts("wall", "SW-0204-VW"), requirements)).toBe(true);
    expect(meetsFinderFeatureAnswers(facts("wall", "NHD-500-RX-V2"), requirements)).toBe(false);
  });

  it("keeps product facts scoped to the selected group and actual evidence", () => {
    expect(facts("control", "SYN-CTL-HUB").map(({ id }) => id)).not.toContain("video-mode");
    expect(meetsFinderFeatureAnswers(facts("extend", "EXF-300-H2"), { "usb-rate": ["usb-ten"] })).toBe(false);
    expect(meetsFinderFeatureAnswers(readFinderFeatureFacts("present", {
      name: "Room controller",
      technicalProfile: { io: { ports: [{ connector: "USB-C", category: "usb", direction: "input", count: 1 }] } },
    }), { "video-input": ["USB-C video"] })).toBe(false);
  });
});

describe("Product Finder question order", () => {
  it("uses what the chosen product already does to remove redundant questions", () => {
    expect(getFinderWorkflowQuestions("matrix", {}).map(({ id }) => id)).toEqual(["matrix-capacity", "matrix-transport"]);
    expect(getFinderWorkflowQuestions("duplicate", {}).map(({ id }) => id)).toEqual(["duplicate-outputs"]);
    expect(isFinderRefinement("matrix", {}, "video-output", "HDMI")).toBe(false);
    expect(isFinderRefinement("matrix", {}, "video-output", "Mirrored HDMI output")).toBe(true);
  });

  it.each(["extend-usb", "extend-av-usb"])("asks the USB standard once on %s", (signal) => {
    const answers = { "extend-signal": signal };
    expect(getFinderWorkflowQuestions("extend", answers).map(({ id }) => id))
      .toEqual(["extend-signal", "usb-standard", "extend-distance"]);
    expect(isFinderConnectionPriority("extend", answers, "hdmi")).toBe(false);
    expect(isFinderConnectionPriority("extend", answers, "usb-kvm")).toBe(false);
    expect(isFinderRefinement("extend", answers, "usb-rate", "usb-three")).toBe(false);
  });

  it("skips the USB question for HDMI-only runs and does not apply a stale USB answer", () => {
    const answers = { "extend-signal": "extend-video", "usb-standard": "usb-ten" };
    expect(getFinderWorkflowQuestions("extend", answers).map(({ id }) => id)).toEqual(["extend-signal", "extend-distance"]);
    expect(find("extend", answers)).toEqual(find("extend", { "extend-signal": "extend-video" }));
  });

  it("keeps connector refinements distinct from USB bandwidth and topology", () => {
    expect(getFinderWorkflowQuestions("usb", {}).map(({ id }) => id)).toEqual(["usb-standard", "usb-topology"]);
    expect(isFinderRefinement("usb", {}, "usb-operation", "Remote USB peripherals")).toBe(false);
    expect(isFinderRefinement("usb", {}, "usb-ports", "USB-C")).toBe(true);
    expect(isFinderConnectionPriority("usb", {}, "usb-kvm")).toBe(false);
  });
});
