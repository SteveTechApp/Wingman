import { describe, expect, it } from "vitest";
import { currentResultRevision } from "../../../lib/resultRevisionLock";
import { decodeProjectStore, decodeStoredProject } from "./projectCodecs";

const BASE_PROJECT = {
  id: "legacy-project",
  name: "Legacy project",
  owner: "Sales",
  stage: "Finder",
  status: "ready",
  updated: "Today",
  resumeTo: "/wingman/finder",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("project persistence codecs", () => {
  it("retains exact Discovery answers and notes in a saved brief", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: {
        roomModel: {},
        discoveryAnswers: { opportunity: "meeting-room", "uc-purpose": ["video-conferencing", "present-locally"] },
        discoveryNotes: { opportunity: "12 seats" },
      },
    });
    expect(decoded?.discoveryBrief?.discoveryAnswers).toEqual({ opportunity: "meeting-room", "uc-purpose": ["video-conferencing", "present-locally"] });
    expect(decoded?.discoveryBrief?.discoveryNotes).toEqual({ opportunity: "12 seats" });
  });

  it("keeps the decision's display facts across a reload", () => {
    // The handoff writes the display step from these two fields, so a reloaded
    // project that dropped them handed over an empty display answer.
    const roomDecision = {
      archetype: "venue",
      roomType: "Hospitality venue",
      summary: "Several screens, several sources.",
      requirements: [{ key: "display", label: "Multiple displays in zones", quantity: "one per viewing zone", because: "each zone needs its own screen." }],
      verifyOnSite: [],
      assumptions: [],
      changesIf: [],
      market: "",
      questionsAsked: 4,
      unresolved: [],
      displayCount: 4,
    };
    const decoded = decodeStoredProject({ ...BASE_PROJECT, discoveryBrief: { roomDecision } });
    expect(decoded?.discoveryBrief?.roomDecision?.displayCount).toBe(4);

    // A record stored before the count travelled takes its room type's own
    // number rather than handing over an empty display step.
    const legacy = decodeStoredProject({ ...BASE_PROJECT, discoveryBrief: { roomDecision: { ...roomDecision, displayCount: undefined } } });
    expect(legacy?.discoveryBrief?.roomDecision?.displayCount).toBe(4);
  });

  it("reloads a legacy divisible boardroom with the band's own display count", () => {
    const roomDecision = {
      archetype: "divisible-boardroom",
      roomType: "Divisible boardroom",
      summary: "Two rooms when it splits.",
      requirements: [{ key: "display", label: "Displays", quantity: "four displays, two per side", because: "each half needs its own screen." }],
      verifyOnSite: [],
      assumptions: [],
      changesIf: [],
      market: "",
      questionsAsked: 4,
      unresolved: [],
    };
    const small = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: { roomDecision, discoveryAnswers: { "room-occupancy": "8" } },
    });
    expect(small?.discoveryBrief?.roomDecision?.displayCount).toBe(2);
    const large = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: { roomDecision, discoveryAnswers: { "room-occupancy": "12" } },
    });
    expect(large?.discoveryBrief?.roomDecision?.displayCount).toBe(4);
  });

  it("accepts projects saved before omittedProductSkus existed", () => {
    const decoded = decodeStoredProject(BASE_PROJECT);

    expect(decoded).not.toBeNull();
    expect(decoded).not.toHaveProperty("omittedProductSkus");
  });

  it("round-trips a room topology with required unit routes and keeps incomplete legacy rooms", () => {
    const topology = {
      schemaVersion: 1,
      mode: "advanced",
      locations: [{ id: "room", name: "Main room", type: "custom" }],
      devices: [
        { id: "camera", name: "Camera", category: "camera", signalRole: "source", ownership: "third-party", locationId: "room", quantity: 2, thirdParty: true, status: "confirmed", ports: [{ id: "camera-out", direction: "output", name: "HDMI out", connector: "HDMI", services: ["video"], status: "confirmed" }] },
        { id: "display", name: "Display", category: "display", signalRole: "destination", ownership: "wyrestorm", locationId: "room", quantity: 2, thirdParty: false, status: "confirmed", ports: [{ id: "display-in", direction: "input", name: "HDMI in", connector: "HDMI", services: ["video"], status: "confirmed" }] },
      ],
      connections: [{ id: "camera-2-display-2", fromDeviceId: "camera", fromUnit: 2, fromPort: "camera-out", toDeviceId: "display", toUnit: 2, toPort: "display-in", services: ["video"], transport: "hdmi", lengthMode: "unknown", status: "confirmed" }],
      signalRequirements: [{ id: "camera-2-display-2-video", fromDeviceId: "camera", fromUnit: 2, toDeviceId: "display", toUnit: 2, services: ["video"] }],
      generatedFromDiscovery: false,
      createdAt: BASE_PROJECT.createdAt,
      updatedAt: BASE_PROJECT.updatedAt,
    };
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: { savedAt: BASE_PROJECT.updatedAt, topology },
    });

    expect(decoded?.discoveryBrief?.topology?.devices).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "camera", quantity: 2, signalRole: "source", ownership: "third-party" }),
      expect.objectContaining({ id: "display", quantity: 2, signalRole: "destination", ownership: "wyrestorm" }),
    ]));
    expect(decoded?.discoveryBrief?.topology?.connections).toMatchObject([{ id: "camera-2-display-2", fromUnit: 2, toUnit: 2 }]);
    expect(decoded?.discoveryBrief?.topology?.signalRequirements).toMatchObject([{ id: "camera-2-display-2-video", fromUnit: 2, toUnit: 2, services: ["video"] }]);

    const incomplete = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: {
        savedAt: BASE_PROJECT.updatedAt,
        topology: { ...topology, connections: [], signalRequirements: [] },
      },
    });
    expect(incomplete?.discoveryBrief?.topology?.devices).toHaveLength(2);
    expect(incomplete?.discoveryBrief?.topology?.signalRequirements).toEqual([]);
  });

  it("keeps dependency prompts answered as documented dependencies across a reload", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      unquotedDependencySkus: [" tbc-cable-path ", "TBC-HDBASET-PAIR", ""],
    });

    // The decision is what stops the BOM carrying an unpriced line, so a reload
    // has to read it back the way the gate wrote it.
    expect(decoded?.unquotedDependencySkus).toEqual(["TBC-CABLE-PATH", "TBC-HDBASET-PAIR"]);
    // A project saved before the field existed simply has none.
    expect(decodeStoredProject(BASE_PROJECT)).not.toHaveProperty("unquotedDependencySkus");
  });

  it("keeps the photo review stored on a saved wall", () => {
    const surveyReview = {
      reviewedAt: "2026-10-20T14:12:00.000Z",
      photoCount: 1,
      confidence: 0.7,
      rows: [
        { id: "display-1", label: "Panel 1", metres: 6, confidence: 0.8, decision: "accepted" },
        { id: "display-2", label: "Panel 2", metres: 9, confidence: 0.4, decision: "rejected" },
      ],
    };
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      videowall: {
        savedAt: "2026-10-20T14:13:00.000Z",
        wallType: "lcd",
        summary: { version: 2, requirements: { application: "lcd-direct", surveyReview } },
      },
    });

    // The review is part of the design record, so a load cannot quietly drop it.
    expect(
      (decoded?.videowall?.summary as { requirements?: { surveyReview?: unknown } } | undefined)?.requirements?.surveyReview,
    ).toEqual(surveyReview);
  });

  it("keeps the project and template a saved wall records", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      videowall: {
        savedAt: "2026-02-01T00:00:00.000Z",
        wallType: "lcd",
        summary: {},
        projectId: "project-9",
        templateId: "tpl-boardroom",
      },
    });
    expect(decoded?.videowall).toMatchObject({ projectId: "project-9", templateId: "tpl-boardroom" });

    // A wall saved before the links existed is filled from the record it sits in.
    const legacy = decodeStoredProject({
      ...BASE_PROJECT,
      videowall: { savedAt: "2026-02-01T00:00:00.000Z", wallType: "lcd", summary: {} },
    });
    expect(legacy?.videowall?.projectId).toBe("legacy-project");
    expect(legacy?.videowall).not.toHaveProperty("templateId");
  });

  it("backfills a legacy wall's template from its project's room model", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: { savedAt: BASE_PROJECT.updatedAt, roomModel: { sourceTemplateId: "tpl-boardroom" } },
      videowall: { savedAt: "2026-02-01T00:00:00.000Z", wallType: "lcd", summary: {} },
    });
    expect(decoded?.videowall).toMatchObject({ projectId: "legacy-project", templateId: "tpl-boardroom" });

    // A wall that already names its template keeps it, even if the room model moved on.
    const recorded = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: { savedAt: BASE_PROJECT.updatedAt, roomModel: { sourceTemplateId: "tpl-huddle" } },
      videowall: { savedAt: "2026-02-01T00:00:00.000Z", wallType: "lcd", summary: {}, templateId: "tpl-boardroom" },
    });
    expect(recorded?.videowall?.templateId).toBe("tpl-boardroom");
  });

  it("migrates the legacy Finder stage and route to Recommendations", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      workflow: { source: "Finder", lastStep: "Selected", nextRoute: "/wingman/finder", updatedAt: BASE_PROJECT.updatedAt },
    });

    expect(decoded).toMatchObject({
      stage: "Recommendations",
      resumeTo: "/wingman/recommendations",
      workflow: { nextRoute: "/wingman/recommendations" },
    });
  });

  it("drops malformed array containers and malformed array members", () => {
    const decoded = decodeProjectStore({
      projects: [null, "bad", {
        ...BASE_PROJECT,
        productSelections: [null, { title: "missing sku" }, { sku: " valid-sku ", tags: "not-an-array" }],
        compareRuns: [null, "bad", { id: "run-1", warnings: "not-an-array" }],
      }],
      proposalDrafts: { id: "not-an-array" },
      activeProjectId: "missing",
    });

    expect(decoded.projects).toHaveLength(1);
    expect(decoded.projects[0].productSelections).toEqual([
      expect.objectContaining({ sku: "valid-sku", tags: [] }),
    ]);
    expect(decoded.projects[0].compareRuns).toEqual([
      expect.objectContaining({ id: "run-1", warnings: [] }),
    ]);
    expect(decoded.proposalDrafts).toEqual([]);
    expect(decoded.activeProjectId).toBeNull();

    const malformedContainers = decodeStoredProject({
      ...BASE_PROJECT,
      productSelections: { sku: "NOPE" },
      compareRuns: "NOPE",
      requirements: { id: "NOPE" },
    });
    expect(malformedContainers).not.toHaveProperty("productSelections");
    expect(malformedContainers).not.toHaveProperty("compareRuns");
    expect(malformedContainers).not.toHaveProperty("requirements");
  });

  it("preserves versioned proposal and design revision payloads", () => {
    const designRevision = {
      schemaVersion: 1,
      revisionId: "revision-7",
      contentHash: "hash-7",
      extensionOwnedByCompiler: { retained: true },
    };
    const proposalVersions = [{ id: "proposal-v7", versionNumber: 7, opaqueLegacyField: "retained" }];
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      proposal: { title: "Proposal", summary: "Summary", updatedAt: BASE_PROJECT.updatedAt, designRevision },
      proposalVersions,
    });

    expect(decoded?.proposal?.designRevision).toBe(designRevision);
    expect(decoded?.proposalVersions).toBe(proposalVersions);
  });

  it("preserves applicationProposal and verification across a reload", () => {
    const applicationProposal = {
      vertical: "Corporate",
      application: "Boardroom",
      executiveSummary: "Boardroom summary",
      customerNeed: "Hybrid meetings",
      solutionOverview: "Matrix and displays",
      benefits: [{ title: "Simple meetings", detail: "One table connection" }],
      userJourney: ["Join from the table", "Share content"],
      technicalFacts: ["Sources route to both displays"],
      architectureDiagram: "Laptop → Matrix → Displays",
      acceptanceCriteria: ["Every source reaches both displays"],
      verifiedDesignParameters: ["Source count: 4"],
      marketStory: "Reliable collaboration",
      roomVisualUrl: "https://example.test/room.jpg",
      productSpecifications: [{
        sku: "SW-130-TX-UK", name: "Presentation switcher", role: "Presentation", quantity: 1,
        summary: "Switches room sources", keyFeatures: ["HDMI inputs"], validation: ["Confirm firmware"],
      }],
      thirdPartyScope: [{
        category: "Display", description: "Customer display", responsibility: "Customer",
        status: "by-others", quantity: 2, notes: "Customer supplies mounting",
      }],
    };
    const verification = {
      status: "NOT VERIFIED",
      verifiedAt: "2026-12-15T10:00:00.000Z",
      verifiedBy: "Reviewer",
      sourceTemplateId: "tpl-boardroom",
      summary: "Two items need site checks",
      issues: ["Confirm cable route"],
    };
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      proposal: {
        title: "Boardroom AV", summary: "Summary", updatedAt: BASE_PROJECT.updatedAt,
        applicationProposal, verification,
      },
    });

    expect(decoded?.proposal?.applicationProposal).toEqual(applicationProposal);
    expect(decoded?.proposal?.verification).toEqual(verification);
  });

  it("preserves a versioned design-project graph", () => {
    const decision = { schemaVersion: 1, revisionId: "revision-8", contentHash: "decision-8" };
    const designProject = { schemaVersion: 1, projectId: BASE_PROJECT.id, projectName: BASE_PROJECT.name, compiledAt: BASE_PROJECT.updatedAt, contentHash: "dpg1-12345678", stages: [], decision, publication: { canIssue: false, blockers: ["Confirm source"], warnings: [] } };
    expect(decodeStoredProject({ ...BASE_PROJECT, designProject })?.designProject).toEqual(designProject);
  });

  it("keeps project-inputs drift and normalizes design revision source locks on reload", () => {
    const brief = { savedAt: BASE_PROJECT.updatedAt, roomModel: { sources: "2" } };
    const saved = currentResultRevision(brief, { requirements: [], productSelections: [] });
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      discoveryBrief: brief,
      productSelections: [{ sku: "SW-0401-H2", title: "Switch", quantity: 1 }],
      recommendationEvidence: {
        updatedAt: BASE_PROJECT.updatedAt,
        source: "Test",
        customerRequirement: "Route video",
        productDirection: "Matrix",
        systemShape: "One source to one display",
        whyThisFits: ["Matches the room"],
        evidenceUsed: [],
        quoteChecks: [],
        missingInformation: [],
        requiredDependencies: [],
        optionalUpgrades: [],
        alternatives: [],
        customerSafeWording: [],
        internalGuidance: [],
        quoteSafetyStatus: "validate-before-quote",
        quoteSafetyMessage: "Validate",
        confidence: "medium",
        inputRevision: saved,
        stale: true,
        staleKinds: ["project-inputs"],
        staleReasons: ["Project requirements or product selections changed since this result was saved."],
      },
      proposal: {
        title: "Proposal",
        summary: "Summary",
        updatedAt: BASE_PROJECT.updatedAt,
        designRevision: {
          schemaVersion: 1,
          revisionId: "revision-9",
          contentHash: "hash-9",
          sourceRevision: saved,
          extensionOwnedByCompiler: { retained: true },
        },
      },
    });

    expect(decoded?.recommendationEvidence?.staleKinds).toEqual(["project-inputs"]);
    expect(decoded?.recommendationEvidence?.staleReasons).toEqual([
      "Project requirements or product selections changed since this result was saved.",
    ]);
    expect(decoded?.proposal?.designRevision?.sourceRevision).toEqual(saved);
    expect((decoded?.proposal?.designRevision as { extensionOwnedByCompiler?: unknown } | undefined)?.extensionOwnedByCompiler).toEqual({ retained: true });
  });

  it("normalizes valid sync conflicts and removes malformed or empty conflicts", () => {
    const valid = decodeStoredProject({
      ...BASE_PROJECT,
      syncConflict: {
        fields: ["proposal", "", "proposal", "requirements"],
        detectedAt: "2026-01-03T00:00:00.000Z",
      },
    });
    expect(valid?.syncConflict).toEqual({
      fields: ["proposal", "requirements"],
      detectedAt: "2026-01-03T00:00:00.000Z",
    });

    expect(decodeStoredProject({ ...BASE_PROJECT, syncConflict: "invalid" })).not.toHaveProperty("syncConflict");
    expect(decodeStoredProject({
      ...BASE_PROJECT,
      syncConflict: { fields: [], detectedAt: "2026-01-03T00:00:00.000Z" },
    })).not.toHaveProperty("syncConflict");
  });

  it("keeps when each removed product was removed, and reads a bare legacy SKU list", () => {
    const decoded = decodeStoredProject({
      ...BASE_PROJECT,
      productSelections: [{ sku: "MX-0404-SCL", addedAt: "2026-01-03T00:00:00.000Z" }],
      productOmissions: [
        { sku: " rx-70-4k ", at: "2026-01-04T00:00:00.000Z" },
        { sku: "RX-70-4K", at: "2026-01-02T00:00:00.000Z" },
      ],
    });

    // One entry per SKU, keeping the moment the removal was last made: that
    // stamp is what the sync merge compares a selection against.
    expect(decoded?.productOmissions).toEqual([{ sku: "RX-70-4K", at: "2026-01-04T00:00:00.000Z" }]);

    // A document written before omissions carried a time still keeps its
    // removals: they are only older evidence, never newer than a selection.
    const legacy = decodeStoredProject({ ...BASE_PROJECT, omittedProductSkus: ["mx-0404-scl"] });
    expect(legacy?.productOmissions).toEqual([{ sku: "MX-0404-SCL" }]);
    expect(legacy).not.toHaveProperty("omittedProductSkus");
  });
});

it("records a legacy wall migration once and honours deliberate cleared ownership", () => {
  const project = decodeStoredProject({ ...BASE_PROJECT, videowall: { wallType: "lcd", savedAt: BASE_PROJECT.updatedAt, summary: {} } })!;
  expect(project.videowall?.projectId).toBe(BASE_PROJECT.id);
  expect(project.videowall?.ownershipMigratedAt).toBeTruthy();
  expect(decodeStoredProject(project)?.videowall?.ownershipMigratedAt).toBe(project.videowall?.ownershipMigratedAt);
  const cleared = decodeStoredProject({ ...project, videowall: { ...project.videowall, projectId: undefined, ownershipCleared: true } });
  expect(cleared?.videowall?.projectId).toBeUndefined();
});

it("preserves the authored network quantity across a project reload", () => {
  const saved = decodeStoredProject({
    ...BASE_PROJECT, proposal: { title: "Building", products: [], bomRows: [
      { sku: "NHD-500-E-RX", qty: 96, networkBaseQty: 2 },
      { sku: "M4300-XSM4324CS-24X", qty: 2, networkBaseQty: 5 },
    ] },
  });
  expect(saved?.proposal?.bomRows?.map(row => row.networkBaseQty)).toEqual([2, undefined]);
});
