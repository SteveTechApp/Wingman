import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { buildFollowUpDraft, followUpOpenQuestions, toFollowUpQuestion } from "./followUpDraft";

function makeProject(overrides: Partial<StoredProject> = {}): StoredProject {
  return {
    id: "proj-boardroom",
    name: "Acme Boardroom",
    owner: "Steve",
    stage: "Proposal Builder",
    status: "recommended",
    updated: "Just now",
    resumeTo: "/wingman/proposal",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function roomDecision(
  overrides: Partial<NonNullable<NonNullable<StoredProject["discoveryBrief"]>["roomDecision"]>> = {},
): NonNullable<NonNullable<StoredProject["discoveryBrief"]>["roomDecision"]> {
  return {
    archetype: "meeting-dual",
    roomType: "Meeting room, two screens",
    summary: "A fixed table, two screens showing different things, local presenters and a joined call.",
    requirements: [
      {
        key: "display",
        label: "Two displays",
        quantity: "two same-size screens, side by side or one per end",
        because: "the room shows people and content at once.",
        askedBy: "What is the approximate room or system scale?",
      },
    ],
    verifyOnSite: ["Seat positions and sight lines to both screens."],
    assumptions: [],
    changesIf: [],
    market: "",
    questionsAsked: 1,
    unresolved: [],
    displayCount: 2,
    ...overrides,
  };
}

function recommendationEvidence(
  overrides: Partial<NonNullable<StoredProject["recommendationEvidence"]>> = {},
): NonNullable<StoredProject["recommendationEvidence"]> {
  return {
    updatedAt: "2026-12-01T00:00:00.000Z",
    source: "test",
    customerRequirement: "Share content and join calls",
    productDirection: "Contained routing",
    systemShape: "Matrix",
    whyThisFits: [],
    evidenceUsed: [],
    quoteChecks: [],
    missingInformation: [],
    requiredDependencies: [],
    optionalUpgrades: [],
    alternatives: [],
    customerSafeWording: [],
    internalGuidance: [],
    quoteSafetyStatus: "validate-before-quote",
    quoteSafetyMessage: "Validation required",
    confidence: "medium",
    ...overrides,
  };
}

function governedDependency(
  overrides: Partial<NonNullable<NonNullable<StoredProject["proposal"]>["governedDependencies"]>[number]> = {},
): NonNullable<NonNullable<StoredProject["proposal"]>["governedDependencies"]>[number] {
  return {
    id: "dep-1",
    sku: "NHD-CTL-PRO-V2",
    label: "Controller",
    role: "Control",
    qty: 1,
    type: "Required",
    status: "validate",
    confidence: "medium",
    trigger: "NetworkHD design",
    evidence: "Controller layer required",
    validationQuestion: "Which control layer will own source and display switching?",
    customerSafeNote: "Confirm the control layer.",
    ...overrides,
  };
}

describe("buildFollowUpDraft", () => {
  it("uses the room decision, selected products, open checks and proposal next action", () => {
    const project = makeProject({
      discoveryBrief: {
        roomModel: { contactName: "Jane Smith", clientName: "Acme" },
        roomDecision: roomDecision({
          verifyOnSite: [
            "Seat positions and sight lines to both screens.",
            "Cable route between the screens and the equipment position.",
          ],
        }),
        missingInformation: [
          "Confirm the exact number of repeater screens before finalising equipment quantities.",
        ],
      },
      productSelections: [
        { sku: "NHD-500-TX", title: "NetworkHD transmitter", quantity: 2 },
        { sku: "NHD-500-RX", title: "NetworkHD receiver", quantity: 2 },
      ],
      recommendationEvidence: recommendationEvidence({
        missingInformation: ["USB host ownership, peripheral location and transport bandwidth"],
        quoteChecks: ["Validate wall geometry, processor path, scaling behaviour and control before quote."],
        nextBestQuestion: "Should guests connect wirelessly, by cable, or both?",
      }),
      proposal: {
        title: "Acme Boardroom",
        summary: "Boardroom proposal",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
        outputPurpose: {
          motion: "Room/tender BOM",
          summary: "Use Wingman to package the selected WyreStorm product path into a room or tender BOM.",
          customerOutput: "This draft describes the proposed WyreStorm equipment.",
          nextAction:
            "Confirm the outcome, signal path, distance, USB/audio/control needs, then present the recommended SKU.",
        },
        governedDependencies: [governedDependency()],
        bomRows: [
          {
            item: 1,
            sku: "NHD-500-TX",
            description: "NetworkHD transmitter",
            role: "Encoder",
            qty: 2,
            type: "Required",
            status: "included",
            notes: "",
          },
          {
            item: 2,
            sku: "RX-70-4K",
            description: "HDBaseT receiver",
            role: "Display receiver",
            qty: 2,
            type: "Required",
            status: "included",
            notes: "",
          },
          {
            item: 3,
            sku: "SYN-KEY10",
            description: "Optional control keypad",
            role: "Control",
            qty: 1,
            type: "Optional",
            status: "optional",
            notes: "",
          },
          {
            item: 4,
            sku: "SW-620-TX-W",
            description: "Excluded switcher",
            role: "Switching",
            qty: 0,
            type: "Required",
            status: "excluded",
            notes: "",
          },
        ],
      },
    });

    const draft = buildFollowUpDraft(project);

    expect(draft).toContain("Subject: Acme Boardroom — follow-up");
    expect(draft).toContain("Hi Jane Smith,");
    expect(draft).toContain(
      "Room\nMeeting room, two screens — A fixed table, two screens showing different things, local presenters and a joined call.",
    );
    expect(draft).toContain("- Two displays: two same-size screens, side by side or one per end");
    expect(draft).toContain(
      "Selected products\n- 2 × NHD-500-TX — NetworkHD transmitter\n- 2 × RX-70-4K — HDBaseT receiver",
    );
    expect(draft).not.toContain("SYN-KEY10");
    expect(draft).not.toContain("SW-620-TX-W");

    const questionSection = draft.split("Open questions\n")[1].split("\n\nNext step")[0];
    const questionLines = questionSection.split("\n");
    expect(questionLines.length).toBeGreaterThan(0);
    expect(questionLines.every((line) => line.startsWith("- ") && line.endsWith("?"))).toBe(true);
    expect(questionSection).toContain("- Can you confirm seat positions and sight lines to both screens?");
    expect(questionSection).toContain(
      "- Can you confirm cable route between the screens and the equipment position?",
    );
    expect(questionSection).toContain(
      "- Can you confirm the exact number of repeater screens before finalising equipment quantities?",
    );
    expect(questionSection).toContain(
      "- Can you confirm USB host ownership, peripheral location and transport bandwidth?",
    );
    expect(questionSection).toContain(
      "- Can we validate wall geometry, processor path, scaling behaviour and control before quote?",
    );
    expect(questionSection).toContain("- Should guests connect wirelessly, by cable, or both?");
    expect(questionSection).toContain(
      "- Which control layer will own source and display switching?",
    );

    expect(draft).toContain(
      "Next step\nWe will confirm the outcome, signal path, distance and USB, audio and control needs, then share the recommended product.",
    );
    expect(draft).toContain("Best regards,\nSteve");
  });

  it("falls back to selected products and the room model when no proposal exists", () => {
    const project = makeProject({
      discoveryBrief: {
        roomModel: {
          application: "Boardroom",
          summary: "Large room with two displays.",
          contactName: "",
        },
      },
      productSelections: [
        { sku: "SW-620-TX-W", title: "Presentation switcher", quantity: 1 },
        { sku: "RX-70-4K", title: "Display receiver", quantity: 2 },
        { sku: "SYN-KEY10", title: "Removed keypad", quantity: 1 },
      ],
      productOmissions: [{ sku: "SYN-KEY10", at: "2026-12-01T00:00:00.000Z" }],
    });

    const draft = buildFollowUpDraft(project);

    expect(draft).toContain("Hello,");
    expect(draft).toContain("Room\nBoardroom — Large room with two displays.");
    expect(draft).toContain("- 1 × SW-620-TX-W — Presentation switcher");
    expect(draft).toContain("- 2 × RX-70-4K — Display receiver");
    expect(draft).not.toContain("SYN-KEY10");
    expect(draft).not.toContain("Open questions");
    expect(draft).toContain("Next step\nI will follow up with the next step for your project.");
  });

  it("rewrites an internal workflow next action for the customer", () => {
    const project = makeProject({
      proposal: {
        title: "Acme Boardroom",
        summary: "Boardroom",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
        outputPurpose: {
          motion: "Product gap",
          summary: "Discovery has captured the room requirement, but no WyreStorm product has been selected yet.",
          customerOutput: "Pending",
          nextAction:
            "Open Recommendations, load the Discovery brief, select the core WyreStorm product path, then return to Proposal Builder.",
        },
      },
    });

    const draft = buildFollowUpDraft(project);
    expect(draft).not.toContain("Proposal Builder");
    expect(draft).not.toContain("Open Recommendations");
    expect(draft).toContain(
      "Next step\nI will finish the WyreStorm product selection and share a draft proposal for your review.",
    );
  });

  it("turns an imperative proposal next action into a customer sentence", () => {
    const project = makeProject({
      proposal: {
        title: "Acme Boardroom",
        summary: "Boardroom",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
        outputPurpose: {
          motion: "Outcome SKU",
          summary: "Outcome",
          customerOutput: "Recommendation",
          nextAction: "Share the proposal and agree the next step.",
        },
      },
    });

    expect(buildFollowUpDraft(project)).toContain(
      "Next step\nWe will share the proposal and agree the next step.",
    );
  });

  it("reads nested recommendation evidence and falls back to proposal products", () => {
    const project = makeProject({
      discoveryBrief: {
        recommendationEvidence: recommendationEvidence({
          missingInformation: ["Wall layout, source behaviour and canvas needs"],
          quoteChecks: ["Validate wall geometry, processor path and control before quote."],
          nextBestQuestion: "Should guests connect wirelessly, by cable, or both?",
        }),
        nextBestQuestion: "Where are the displays mounted?",
      },
      proposal: {
        title: "Acme Boardroom",
        summary: "Boardroom",
        sections: [],
        products: [
          { sku: "SW-620-TX-W", title: "Presentation switcher", quantity: 1 },
          { sku: "RX-70-4K", title: "Display receiver", quantity: 2 },
        ],
        assumptions: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
        bomRows: [
          {
            item: 1,
            sku: "SYN-KEY10",
            description: "Optional control keypad",
            role: "Control",
            qty: 1,
            type: "Optional",
            status: "optional",
            notes: "",
          },
        ],
      },
    });

    const draft = buildFollowUpDraft(project);
    expect(draft).toContain(
      "Selected products\n- 1 × SW-620-TX-W — Presentation switcher\n- 2 × RX-70-4K — Display receiver",
    );
    expect(draft).toContain("- Can you confirm wall layout, source behaviour and canvas needs?");
    expect(draft).toContain("- Can we validate wall geometry, processor path and control before quote?");
    expect(draft).toContain("- Should guests connect wirelessly, by cable, or both?");
    expect(draft).toContain("- Where are the displays mounted?");
  });

  it("keeps internal review checks out and splits multi-sentence checks", () => {
    const project = makeProject({
      discoveryBrief: {
        missingInformation: [
          "Meeting table desk box. Confirm the box configuration and cable route.",
          "Validate datasheet, lifecycle, firmware, region, accessory, power and mounting requirements.",
          "Dependency check: Confirm the controller layer.",
          "Product-family caution: NetworkHD: Do not move a simple local system to AV-over-IP without confirmed routing need.",
          "Technical evidence required (compatibility): Verify interface compatibility. Confirm both connector types.",
        ],
      },
    });

    const questions = followUpOpenQuestions(project);
    expect(questions).toEqual([
      "Can you confirm meeting table desk box?",
      "Can you confirm the box configuration and cable route?",
    ]);
    const joined = questions.join("\n");
    expect(joined).not.toContain("Dependency check");
    expect(joined).not.toContain("Product-family caution");
    expect(joined).not.toContain("Technical evidence");
    expect(joined).not.toMatch(/datasheet|lifecycle/i);
  });

  it("asks about an unresolved room type instead of stating it as fact", () => {
    const project = makeProject({
      discoveryBrief: {
        roomDecision: roomDecision({ unresolved: ["meeting-single", "meeting-dual"] }),
      },
    });

    const draft = buildFollowUpDraft(project);
    expect(draft).toContain("Room (to confirm)");
    expect(draft).toContain("- Can you confirm which room type fits best?");
  });

  it("rewrites the other internal proposal next actions for the customer", () => {
    const withNextAction = (nextAction: string) =>
      makeProject({
        proposal: {
          title: "Acme Boardroom",
          summary: "Boardroom",
          sections: [],
          products: [],
          assumptions: [],
          updatedAt: "2026-12-01T00:00:00.000Z",
          outputPurpose: {
            motion: "Room/tender BOM",
            summary: "Summary",
            customerOutput: "Draft",
            nextAction,
          },
        },
      });

    expect(
      buildFollowUpDraft(
        withNextAction(
          "Validate the match evidence, then present the WyreStorm replacement path and assumptions.",
        ),
      ),
    ).toContain(
      "Next step\nWe will check the comparison evidence, then share the WyreStorm replacement path and the assumptions behind it.",
    );
    expect(
      buildFollowUpDraft(
        withNextAction(
          "Adjust quantities and optional rows, then validate site-specific dependencies before customer issue.",
        ),
      ),
    ).toContain(
      "Next step\nWe will adjust the quantities and optional items, then validate the site-specific details before issuing the final proposal.",
    );
  });
});

describe("toFollowUpQuestion", () => {
  it("writes open checks as questions instead of facts", () => {
    expect(toFollowUpQuestion("Seat positions and sight lines to both screens.")).toBe(
      "Can you confirm seat positions and sight lines to both screens?",
    );
    expect(
      toFollowUpQuestion("Confirm managed switch configuration, multicast/IGMP and AV VLANs."),
    ).toBe("Can you confirm managed switch configuration, multicast/IGMP and AV VLANs?");
    expect(toFollowUpQuestion("Validate wall geometry, processor path and control before quote.")).toBe(
      "Can we validate wall geometry, processor path and control before quote?",
    );
    expect(
      toFollowUpQuestion(
        "For deployments approaching 900–1,000 combined endpoints or larger, confirm the selected controller and firmware capacity with WyreStorm.",
      ),
    ).toBe(
      "For deployments approaching 900–1,000 combined endpoints or larger, can you confirm the selected controller and firmware capacity with WyreStorm?",
    );
    expect(toFollowUpQuestion("How many displays need a decoder now?")).toBe(
      "How many displays need a decoder now?",
    );
    expect(toFollowUpQuestion("Whether the visitor's laptop drives USB-C video.")).toBe(
      "Can you confirm whether the visitor's laptop drives USB-C video?",
    );
    expect(toFollowUpQuestion("Do not choose AV-over-IP when a matrix is simpler.")).toBe("");
  });

  it("deduplicates repeated checks and drops guidance that is not a check", () => {
    const project = makeProject({
      discoveryBrief: {
        roomDecision: roomDecision({
          verifyOnSite: ["Confirm the cable distance.", "Confirm the cable distance."],
        }),
        missingInformation: ["Confirm the cable distance."],
      },
    });

    expect(followUpOpenQuestions(project)).toEqual(["Can you confirm the cable distance?"]);
  });
});
