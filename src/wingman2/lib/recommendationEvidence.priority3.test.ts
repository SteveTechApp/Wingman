import { describe, expect, it } from "vitest";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { buildAvDecisionEvidence } from "./avDecisionEvidence";
import { buildRecommendationEvidence } from "./recommendationEvidence";

function discoveryBrief(roomModel: Record<string, unknown>): StoredDiscoveryBrief {
  return {
    roomModel,
    inference: {},
  } as unknown as StoredDiscoveryBrief;
}

function joined(values: unknown[]) {
  return values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map((value) => String(value ?? ""))
    .join(" ")
    .toLowerCase();
}

describe("Priority 3 recommendation architecture scenarios", () => {
  it("keeps NetworkHD out of the recommendation and quote dependencies when the captured network answer excludes it", () => {
    const discovery = discoveryBrief({
      applicationType: "Hospitality",
      roomType: "Sports bar",
      sourceCount: 4,
      displayCount: 12,
      networkPathSelection: "no-network-distribution",
      networkAvailability: "Unknown",
      outcome: "Local distribution to TVs and operator multiview",
      notes: "Customer declined NetworkHD 600 and a new network.",
      unifiedCommunicationsRequirement: "No camera or microphone requirements",
      usbNeeds: ["No USB transport required"],
    });
    const evidence = buildRecommendationEvidence({ source: "Discovery", discoveryBrief: discovery });
    expect(evidence.systemShape).toContain("Contained routing direction");
    expect(evidence.productFamilyScores?.map(({ family }) => family) ?? []).not.toContain("NetworkHD");
    expect(joined([evidence.requiredDependencies, evidence.missingInformation, evidence.optionalUpgrades])).not.toMatch(/networkhd|multicast|av vlan/);
    expect(evidence.productDirection).toBe("local video distribution");
    expect(joined([evidence.requiredDependencies, evidence.missingInformation])).not.toMatch(/usb host|usb peripheral/);

    const conflict = buildRecommendationEvidence({
      source: "Discovery",
      discoveryBrief: discovery,
      product: { sku: "NHD-600-TRX", family: "AV over IP" },
    });
    expect(conflict.quoteSafetyStatus).toBe("do-not-quote-yet");
    expect(joined(conflict.quoteChecks)).toContain("selected product conflicts with the network answer");
    expect(joined(conflict.requiredDependencies)).not.toMatch(/networkhd|multicast|av vlan/);
  });

  it("does not reopen peripheral USB for a video-only meeting room that explicitly declined it", () => {
    const evidence = buildRecommendationEvidence({
      source: "Discovery",
      discoveryBrief: discoveryBrief({
        applicationType: "Meeting room",
        outcome: "Staff presentations from a BYOD laptop",
        sourceCount: 2,
        displayCount: 1,
        unifiedCommunicationsRequirement: "No camera or microphone requirements",
        usbNeeds: ["No USB transport required"],
      }),
    });
    expect(evidence.systemShape).toContain("presentation inputs");
    expect(joined([evidence.requiredDependencies, evidence.missingInformation])).not.toMatch(/usb host|usb peripheral/);
  });

  it("keeps a meeting room USB-C/BYOM brief on a meeting-room path rather than defaulting to AVoIP", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Small meeting room with USB-C laptop input, BYOM conferencing, camera, speakerphone and one display.",
      discoveryBrief: discoveryBrief({
        applicationType: "Meeting room",
        roomType: "Small meeting room",
        sourceCount: 2,
        displayCount: 1,
        displays: "1 display",
        usbTransport: "USB-C laptop host to room camera and speakerphone",
        usbOwnership: "User laptop owns the USB session",
        audioPath: "Room speakerphone",
        controlNeeds: "Simple room control",
        networkAvailability: "Local network available, but not required for video transport",
      }),
      product: {
        sku: "MX-0402-MST",
        title: "Meeting-room presentation switcher",
        family: "Presentation Switchers",
        category: "Meeting room",
        summary: "USB-C and HDMI presentation switching for meeting rooms.",
        tags: ["usb-c", "byom", "meeting room"],
      },
    });

    expect(evidence.systemShape).toContain("Meeting-room direction");
    expect(evidence.systemShape).not.toContain("NetworkHD direction");
    expect(joined(evidence.requiredDependencies)).toContain("usb");
    expect(joined(evidence.customerSafeWording)).toContain("captured room requirement");
  });

  it("keeps contained hospitality TV distribution on matrix or switcher direction when routing is local and fixed", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Sports bar with local sources feeding eight displays over contained cable routes.",
      discoveryBrief: discoveryBrief({
        applicationType: "Hospitality",
        roomType: "Sports bar",
        sourceCount: 4,
        displayCount: 8,
        displays: "Eight displays",
        displayBehaviour: "Contained routing with simple source selection",
        distanceInfrastructureNotes: "Contained local rack and display cabling",
        resolutionRequirement: "4K60",
        audioPath: "Display audio plus bar audio feed",
        controlNeeds: "Simple source selection",
      }),
      product: {
        sku: "MX-0808-KIT",
        title: "8x8 matrix kit",
        family: "Matrix",
        category: "Hospitality distribution",
        summary: "Contained HDMI/HDBaseT matrix direction for hospitality TV distribution.",
        tags: ["matrix", "hospitality", "sports bar"],
      },
    });

    expect(evidence.systemShape).toContain("Contained routing direction");
    expect(evidence.systemShape).not.toContain("NetworkHD direction");
    expect(joined(evidence.optionalUpgrades)).toContain("matrix");
    expect(joined(evidence.alternatives)).toContain("datasheet");
  });

  it("forces HE teaching room recommendations to expose USB, audio and control checks", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Higher education teaching room with lectern PC, USB-C laptop, Teams capture, microphones, confidence display and touch control.",
      discoveryBrief: discoveryBrief({
        applicationType: "Higher education",
        roomType: "Teaching room",
        sourceCount: 4,
        displayCount: 2,
        displays: "Main display and confidence display",
        displayBehaviour: "Teaching output plus confidence monitor",
        usbTransport: "USB routing for camera and capture devices",
        audioPath: "Room microphones and programme audio",
        controlNeeds: "Lectern touch panel and device control",
        networkAvailability: "Managed university network available",
        resolutionRequirement: "4K60",
      }),
      product: {
        sku: "MX-1007-HYB",
        title: "Hybrid teaching room switcher",
        family: "Hybrid Matrix",
        category: "Education",
        summary: "Hybrid presentation, USB, audio and control direction for teaching spaces.",
        tags: ["education", "usb", "audio", "control"],
      },
    });

    const evidenceBlob = joined([
      evidence.systemShape,
      evidence.evidenceUsed,
      evidence.requiredDependencies,
      evidence.quoteChecks,
      evidence.customerSafeWording,
    ]);

    expect(evidenceBlob).toContain("usb");
    expect(evidenceBlob).toContain("audio");
    expect(evidenceBlob).toContain("control");
    expect(evidence.quoteSafetyStatus).not.toBe("quote-ready");
  });

  it("treats LED wall work as a dedicated processor validation path before AVoIP", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Casino LED wall needing source presets and processor path into a Novastar LED processor.",
      discoveryBrief: discoveryBrief({
        applicationType: "Casino",
        roomType: "Gaming floor",
        sourceCount: 4,
        displayCount: 1,
        videoWallRequirement: "LED wall through Novastar processor",
        displayBehaviour: "Preset source layouts and full canvas output",
        distanceInfrastructureNotes: "Rack to LED processor",
        resolutionRequirement: "4K60 source canvas",
        controlNeeds: "Preset layout control",
      }),
      product: {
        sku: "NHD-0401-MV",
        title: "4-input multiview processor",
        family: "Multiview",
        category: "Video wall support",
        summary: "Multiview canvas source processing for LED wall processor workflows.",
        tags: ["led wall", "multiview", "novastar"],
      },
    });

    expect(evidence.systemShape).toContain("dedicated processor path");
    expect(joined(evidence.optionalUpgrades)).toContain("sw-0206-vw");
    expect(joined(evidence.alternatives)).toContain("do not assume av-over-ip");
    expect(joined(evidence.missingInformation)).toContain("wall layout");
  });

  it("adds NetworkHD controller and managed-network checks for genuine flexible multi-room AVoIP", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Flexible multi-room AV-over-IP distribution with remote sources and displays across managed network switches.",
      discoveryBrief: discoveryBrief({
        applicationType: "Multi-room distribution",
        roomType: "Distributed AV estate",
        sourceCount: 6,
        displayCount: 18,
        displays: "Displays across multiple rooms",
        displayBehaviour: "Any source to any display",
        distanceInfrastructureNotes: "Networked building distribution",
        networkAvailability: "Managed network available with AV VLAN",
        resolutionRequirement: "4K60",
        controlNeeds: "Centralised route control",
      }),
      product: {
        sku: "NHD-500-TX",
        title: "NetworkHD 500 encoder",
        family: "NetworkHD 500",
        category: "AV-over-IP",
        summary: "Premium 4K60 AV-over-IP for flexible distributed routing.",
        tags: ["NetworkHD", "AVoIP", "managed network"],
      },
    });

    const dependencyBlob = joined(evidence.requiredDependencies);
    const evidenceBlob = joined([evidence.systemShape, evidence.quoteChecks, evidence.alternatives]);

    expect(evidence.systemShape).toContain("NetworkHD direction");
    expect(dependencyBlob).toContain("nhd-ctl-pro");
    expect(dependencyBlob).toContain("managed network");
    expect(evidenceBlob).toContain("series interoperability");
  });

  it("keeps a Teams boardroom BYOD brief on a presentation and USB-led path instead of defaulting to matrix or AVoIP", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "Microsoft Teams boardroom with BYOD laptop takeover, USB camera, table microphones, dual displays and table USB-C input.",
      discoveryBrief: discoveryBrief({
        applicationType: "Meeting room",
        roomType: "Boardroom",
        sourceCount: 3,
        displayCount: 2,
        displays: "Dual display Teams room",
        usbTransport: "BYOD laptop needs USB camera and microphones",
        usbOwnership: "User laptop takes ownership of room USB peripherals",
        audioPath: "Table microphones and room audio",
        controlNeeds: "Simple boardroom source and meeting control",
        resolutionRequirement: "4K60",
      }),
      product: {
        sku: "MX-1007-HYB",
        title: "Hybrid presentation and AV routing switcher",
        family: "Presentation / UC",
        category: "Meeting room",
        summary: "USB-C, BYOD and room AV switching for Teams spaces.",
        tags: ["presentation", "usb-c", "byod", "teams", "uc"],
      },
    });

    const evidenceBlob = joined([
      evidence.systemShape,
      evidence.customerSafeWording,
      evidence.requiredDependencies,
      evidence.quoteChecks,
    ]);

    expect(evidence.systemShape).toContain("Meeting-room direction");
    expect(evidence.systemShape).not.toContain("Contained routing direction");
    expect(evidence.systemShape).not.toContain("NetworkHD direction");
    expect(evidenceBlob).toContain("usb");
    expect(evidenceBlob).toContain("camera");
    expect(evidence.productFamilyScores?.[0]?.family).toBe("Presentation / UC");
    expect(evidence.quoteSafetyStatus).not.toBe("quote-ready");
  });

  it("keeps an NDI camera workflow on camera and bridge direction instead of leading with controller-only infrastructure", () => {
    const evidence = buildRecommendationEvidence({
      source: "Priority 3 scenario",
      query: "NDI camera workflow feeding lecture capture and streaming with a PTZ camera and bridge into the AV system.",
      discoveryBrief: discoveryBrief({
        applicationType: "Streaming / capture",
        roomType: "Lecture capture room",
        sourceCount: 2,
        displayCount: 1,
        displays: "Confidence display",
        usbTransport: "USB path for host capture and control",
        networkAvailability: "Managed network available for NDI and streaming",
        audioPath: "Microphones and programme audio",
        controlNeeds: "PTZ presets and operator control",
      }),
      product: {
        sku: "CAM-210-NDI-PTZ",
        title: "NDI PTZ camera",
        family: "Unified Communication",
        category: "NDI / camera",
        summary: "NDI PTZ camera for streaming and lecture capture.",
        tags: ["ndi", "camera", "ptz", "streaming"],
      },
    });

    const dependencyBlob = joined(evidence.requiredDependencies);
    const wordingBlob = joined([evidence.customerSafeWording, evidence.internalGuidance, evidence.alternatives]);

    expect(evidence.customerRequirement.toLowerCase()).toContain("ndi");
    expect(evidence.productDirection).toContain("CAM-210-NDI-PTZ");
    expect(evidence.productDirection).not.toContain("NHD-CTL-PRO");
    expect(dependencyBlob).toContain("nhd-ctl-pro");
    expect(dependencyBlob).toContain("network");
    expect(wordingBlob).not.toContain("controller-only");
    expect(wordingBlob).not.toContain("rack-only");
    expect(evidence.quoteSafetyStatus).not.toBe("quote-ready");
  });
  it("uses product-family scoring before SKU selection for meeting rooms", () => {
    const evidence = buildRecommendationEvidence({
      source: "priority3-family-scoring-test",
      product: {
        sku: "APO-VX20-UC",
        name: "APO-VX20-UC",
        family: "Presentation / UC",
      },
      query: "Small meeting room with USB-C, BYOM laptop, camera, speakerphone and one display",
    });

    const customerText = evidence.customerSafeWording.join(" ");
    const internalText = evidence.internalGuidance.join(" ");
    const evidenceText = evidence.evidenceUsed.join(" ");

    expect(customerText).toContain("leading product-family path is Presentation / UC");
    expect(internalText).toContain("Use product-family scoring before SKU selection");
    expect(evidenceText).toContain("Product-family score: Presentation / UC");
  });

  it("scores dedicated video wall processor first for LED wall briefs", () => {
    const evidence = buildRecommendationEvidence({
      source: "priority3-family-scoring-test",
      product: {
        sku: "SW-0206-VW",
        name: "SW-0206-VW",
        family: "Video wall processor",
      },
      query: "Casino LED wall using a Novastar processor path with four sources and preset layouts",
    });

    const customerText = evidence.customerSafeWording.join(" ");
    const evidenceText = evidence.evidenceUsed.join(" ");

    expect(customerText).toContain("leading product-family path is Video wall processor");
    expect(evidenceText).toContain("Product-family score: Video wall processor");
    expect(evidence.quoteChecks.join(" ")).toContain("Product-family caution: NetworkHD");
  });

  it("stores product-family scores as structured evidence", () => {
    const evidence = buildRecommendationEvidence({
      source: "priority3-structured-family-score-test",
      product: {
        sku: "APO-VX20-UC",
        name: "APO-VX20-UC",
        family: "Presentation / UC",
      },
      query: "Small meeting room with USB-C, BYOM laptop, camera, speakerphone and one display",
    });

    expect(evidence.productFamilyScores?.[0]?.family).toBe("Presentation / UC");
    expect(evidence.productFamilyScores?.[0]?.score).toBeGreaterThan(70);
    expect(evidence.productFamilyScores?.[0]?.reasons.join(" ")).toContain("Meeting-room workflow");
  });

});

describe("stranded brief quote-safety mapping", () => {
  const pitchProduct = {
    sku: "MX-0402-MST",
    title: "Meeting-room presentation switcher",
    family: "Presentation Switchers",
    category: "Meeting room",
    summary: "USB-C and HDMI presentation switching for meeting rooms.",
    tags: ["usb-c", "byom", "meeting room"],
  };

  it("forces do-not-quote-yet when the discovery brief was stranded by the integrity gate", () => {
    const strandedBrief = {
      roomModel: {
        applicationType: "Meeting room",
        roomType: "Small meeting room",
        sourceCount: 2,
        displayCount: 1,
        displays: "1 display",
        usbTransport: "USB-C laptop host to room camera and speakerphone",
      },
      inference: {},
      // The discovery integrity gate downgraded the brief (e.g. a captured
      // answer whose option a later answer hid).
      quoteSafetyStatus: "do-not-quote-yet",
      missingInformation: [],
    } as unknown as StoredDiscoveryBrief;

    const evidence = buildRecommendationEvidence({
      source: "stranded-brief-mapping-test",
      query: "Small meeting room with USB-C BYOM conferencing and one display.",
      discoveryBrief: strandedBrief,
      product: pitchProduct,
    });

    expect(evidence.quoteSafetyStatus).toBe("do-not-quote-yet");
    expect(evidence.confidence).toBe("low");
    expect(evidence.quoteSafetyMessage).toBe(
      "Do not quote yet - the discovery brief still carries an answer that no longer fits your current answers. Resolve it on the discovery page first.",
    );
  });

  it("keeps the normal tiers when the discovery brief is not stranded", () => {
    const cleanBrief = {
      roomModel: {
        applicationType: "Local presentation",
        roomType: "Presentation room",
        sourceCount: 2,
        displayCount: 1,
        displays: "1 display",
        resolutionRequirement: "1080p60",
        cableRun: "3 m HDMI patch lead",
        usbOwnership: "No USB transport required",
        usbTransport: "No USB transport required",
        audioPath: "Audio carried to the display over HDMI",
        controlNeeds: "Simple room control",
        networkAvailability: "Local network available, but not required for video transport",
      },
      inference: {},
      quoteSafetyStatus: "quote-ready",
      missingInformation: [],
    } as unknown as StoredDiscoveryBrief;

    const evidence = buildRecommendationEvidence({
      source: "stranded-brief-mapping-test",
      query: "Local HDMI presentation switching to one 1080p display on a 3 m HDMI cable.",
      discoveryBrief: cleanBrief,
      product: { sku: "MX-0402-MST", title: "Local HDMI presentation switcher", summary: "4K HDMI switching" },
    });

    expect(evidence.quoteSafetyStatus).not.toBe("do-not-quote-yet");
    expect(evidence.quoteSafetyMessage).not.toContain("no longer fits");
  });
});


describe("NetworkHD evidence boundaries", () => {
  it("requires confirmation of the site's network independently of the endpoint spec", () => {
    const result = buildAvDecisionEvidence({
      requirementText: "Distribute video from a control room to 4 displays.",
      productSku: "NHD-600-TRXF",
      productText: "NetworkHD SDVoE transceiver with 10GbE SFP+ network connection",
    });
    expect(result.issues.map(issue => issue.id)).toContain("networkhd-600-without-10g-network");
  });

  it("does not translate a visually lossless JPEG 2000 claim into a 10GbE dependency", () => {
    const result = buildAvDecisionEvidence({
      requirementText: "Existing managed 1GbE network for video distribution.",
      productSku: "NHD-500-TX-V2",
      productText: "NetworkHD encoder for visually lossless JPEG 2000",
    });
    expect(result.issues.map(issue => issue.id)).not.toContain("networkhd-600-without-10g-network");
  });

  it("blocks explicit uncompressed 4K60 4:4:4 on the documented lightly compressed mode", () => {
    const result = buildAvDecisionEvidence({
      requirementText: "Existing 10GbE managed switch. Uncompressed 4K60 4:4:4 required.",
      productSku: "NHD-600-TRXF",
    });
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "networkhd-600-uncompressed-4k60-not-supported", severity: "blocker" }),
    ]));
  });
});


it("keeps cable length and product specifications separate from display count", () => {
  const decision = buildAvDecisionEvidence({
    requirementText: "One display on a 3 m HDMI cable.",
    displayCount: 1,
    productSku: "MX-0402-MST",
    productText: "4x2 HDMI matrix with a 4K output.",
  });
  expect(decision.issues.map(issue => issue.id)).not.toContain("matrix-output-capacity-exceeded");
});
