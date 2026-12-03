import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSystemDesign,
  parseCount,
  productMatchesSlot,
  type SystemSlot,
} from "./discoverySystemDesign";
import { extractRawProducts, readClassificationFacts } from "./productStoryEngine";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";

function brief(roomModel: Record<string, unknown>): StoredDiscoveryBrief {
  return { roomModel } as unknown as StoredDiscoveryBrief;
}

const rawProducts = extractRawProducts(
  { products: fullProductIndexRecords },
) as Array<Record<string, unknown>>;

function skusForSlot(slot: SystemSlot): string[] {
  return rawProducts
    .filter((raw) => productMatchesSlot(readClassificationFacts(raw), slot))
    .map((raw) => String(raw.sku));
}

describe("parseCount", () => {
  it("reads a count out of the free text a brief actually stores", () => {
    expect(parseCount("4")).toBe(4);
    expect(parseCount("6 displays")).toBe(6);
    expect(parseCount("6-10")).toBe(6);
  });

  it("returns null rather than guessing 1 when the answer is missing", () => {
    // Defaulting to 1 would silently undersize a system and hide the gap.
    expect(parseCount("")).toBeNull();
    expect(parseCount(undefined)).toBeNull();
    expect(parseCount("not sure")).toBeNull();
    expect(parseCount("0")).toBeNull();
  });
});

describe("a room brief produces a multi-product system, not one SKU", () => {
  it("uses the sports bar's routing facts instead of promoting hospitality guidance to AV-over-IP", () => {
    const design = buildSystemDesign(brief({
      application: "Hospitality",
      outcome: "Sports bar",
      sourceCount: "4",
      displayCount: "8",
      recommendedProductPath: "Matrix or NetworkHD direction depends on number of displays",
    }));

    expect(design.architecture).toBe("matrix");
    expect(design.slots.map(({ kind }) => kind)).toEqual(["matrix"]);
  });

  it("keeps an explicit local network decision even at the display count that normally favours AV-over-IP", () => {
    const design = buildSystemDesign(brief({
      application: "Distributed AV across a campus building",
      sourceCount: "4",
      displayCount: "13",
      networkPathSelection: "no-network-distribution",
    }));

    expect(design.architecture).toBe("matrix");
    expect(design.slots.some(({ kind }) => kind.startsWith("avoip-"))).toBe(false);
  });

  it("uses display count as a scale cue and sizes distributed systems from the brief", () => {
    const designFor = (displayCount: string) => buildSystemDesign(brief({ sourceCount: "50", displayCount }));
    expect(designFor("12").architecture).toBe("matrix");
    expect(designFor("13").architecture).toBe("matrix");
    expect(designFor("13").openQuestions.join(" ")).toContain("Evaluate AV over IP");
    const distributed = buildSystemDesign(brief({ sourceCount: "50", displayCount: "500", networkPathSelection: "dedicated-av-lan" }));
    expect(distributed.slots).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "avoip-encoder", quantity: 50 }),
      expect.objectContaining({ kind: "avoip-decoder", quantity: 500 }),
    ]));
  });

  it("preserves the local wall and composition roles with a legacy no-network answer", () => {
    const design = buildSystemDesign(brief({
      application: "Video wall",
      wallType: "LED",
      displayBehaviour: "Several sources on one output",
      sourceCount: "4",
      displayCount: "1",
      devices: ["Remote source"],
      networkPath: "No network distribution planned",
    }));

    expect(design.slots.map(({ kind }) => kind)).toEqual(["multiview", "wall-processor"]);
  });

  it("uses shared display behaviour independently of input count", () => {
    const mirrored = { displayCount: "4", displayBehaviourSelection: ["same-content-all-displays"] };
    expect(buildSystemDesign(brief({ ...mirrored, sourceCount: "1" })).slots.map(({ kind }) => kind)).toEqual(["splitter"]);
    expect(buildSystemDesign(brief({ ...mirrored, sourceCount: "24" })).slots.map(({ kind }) => kind)).toEqual(["presentation-core", "splitter"]);
    expect(buildSystemDesign(brief({ ...mirrored, sourceCount: "1", displayCount: "13" })).architecture).toBe("distribution");
  });

  it("switches multiple LED sources without composition for a full-wall picture", () => {
    const design = buildSystemDesign(brief({ application: "LED wall", wallType: "LED",
      sourceCount: "6", displayCount: "1", displayBehaviour: "One image across the full wall" }));
    expect(design.slots.map(({ kind }) => kind)).toEqual(["presentation-core", "wall-processor"]);
  });

  it("decomposes a distributed room into encoders, decoders and a controller", () => {
    const design = buildSystemDesign(
      brief({
        application: "Distributed AV across a campus building",
        sourceCount: "4",
        displayCount: "12",
      }),
    );

    expect(design.architecture).toBe("avoip");

    const kinds = design.slots.map((slot) => slot.kind);
    expect(kinds).toContain("avoip-encoder");
    expect(kinds).toContain("avoip-decoder");
    expect(kinds).toContain("avoip-control");

    // Quantities come from the captured counts, which is the whole point of
    // asking for them during Discovery.
    const encoder = design.slots.find((slot) => slot.kind === "avoip-encoder");
    const decoder = design.slots.find((slot) => slot.kind === "avoip-decoder");
    expect(encoder?.quantity).toBe(4);
    expect(decoder?.quantity).toBe(12);
  });

  it("reads a captured dedicated AV network as distributed when no network-path answer was stored", () => {
    const design = buildSystemDesign(brief({
      application: "University lecture theatre and campus overflow distribution",
      outcome: "Route three teaching sources to six displays with independent content.",
      network: "Dedicated managed AV network",
      sourceCount: "3 sources",
      displayCount: "6 displays",
      displayBehaviour: "Different content by display or zone",
      cableRun: "70m",
    }));

    expect(design.architecture).toBe("avoip");
    expect(design.slots.find((slot) => slot.kind === "avoip-encoder")?.quantity).toBe(3);
    expect(design.slots.find((slot) => slot.kind === "avoip-decoder")?.quantity).toBe(6);
  });

  it("does not turn a no-network/all-local narrative into AV-over-IP", () => {
    const design = buildSystemDesign(brief({
      application: "Meeting room",
      network: "No dedicated AV network; all HDMI local",
      sourceCount: "2",
      displayCount: "1",
    }));

    expect(design.architecture).not.toBe("avoip");
    expect(design.slots.some(({ kind }) => kind.startsWith("avoip-"))).toBe(false);
  });

  it("adds a control interface for staff touch control and resolves it to a control product", () => {
    const design = buildSystemDesign(brief({
      application: "Sports bar",
      sourceCount: "4 sources",
      displayCount: "8 displays",
      displayBehaviour: "Different content by display or zone",
      controlNeeds: "Simple staff touch control",
    }));

    const control = design.slots.find((slot) => slot.kind === "control");
    expect(control).toMatchObject({ quantity: 1, required: true });
    const skus = skusForSlot(control!);
    expect(skus).toContain("SYN-TOUCH10-V3");
    expect(skus).not.toContain("NHD-CTL-PRO-V2");
  });

  it("leaves third-party control as an integration check instead of a WyreStorm slot", () => {
    const design = buildSystemDesign(brief({ controlNeeds: ["Third-party control"] }));
    expect(design.slots.some((slot) => slot.kind === "control")).toBe(false);
    expect(design.openQuestions.join(" ")).toMatch(/Verify the room control interface/);
  });

  it("leaves a touch panel supplied by others as an integration check", () => {
    const design = buildSystemDesign(brief({ controlNeeds: ["Touch panel supplied by others"] }));
    expect(design.slots.some((slot) => slot.kind === "control")).toBe(false);
    expect(design.slots.map(({ kind }) => kind)).not.toContain("control");
    expect(design.openQuestions.join(" ")).toMatch(/Verify the room control interface/);
  });

  it("reads 'no third-party control' as in-house, not as external control", () => {
    const design = buildSystemDesign(brief({ controlNeeds: ["No third-party control; staff touch panel"] }));
    expect(design.slots.some((slot) => slot.kind === "control")).toBe(true);
    expect(design.openQuestions.join(" ")).not.toMatch(/Verify the room control interface/);
  });

  it("adds a receiver per display when a matrix system has a long cable run", () => {
    const design = buildSystemDesign(
      brief({ sourceCount: "4", displayCount: "4", cableRun: "60m to the far displays" }),
    );

    expect(design.architecture).toBe("matrix");

    const extension = design.slots.find((slot) => slot.kind === "extension");
    expect(extension, "a 60m run needs extension, not a direct HDMI cable").toBeDefined();
    expect(extension?.quantity).toBe(4);
  });

  it("does not add extension when everything is in the same room", () => {
    const design = buildSystemDesign(
      brief({ sourceCount: "3", displayCount: "2", cableRun: "5m" }),
    );

    expect(design.slots.map((slot) => slot.kind)).not.toContain("extension");
  });

  it("adds camera and microphone slots for a conferencing room", () => {
    const design = buildSystemDesign(
      brief({
        sourceCount: "2",
        displayCount: "1",
        unifiedCommunicationsRequirement: "Yes - Microsoft Teams",
        microphoneCount: "2–4 feeds or pickup zones",
      }),
    );

    const kinds = design.slots.map((slot) => slot.kind);
    expect(kinds).toContain("camera");
    expect(kinds).toContain("microphone");
    // A feed count asks a device to host that many pickup zones; it is not a
    // device count, so the role stays one unit and the evidence carries the
    // band the selector gates and the rep sizes from.
    expect(design.slots.find((slot) => slot.kind === "microphone")?.quantity).toBe(1);
    expect(design.slots.find((slot) => slot.kind === "microphone")?.derivedFrom.join(" "))
      .toContain("2–4 feeds or pickup zones");
  });

  it("asks for the microphone feed count when a conferencing room has not captured it", () => {
    const design = buildSystemDesign(
      brief({ sourceCount: "2", displayCount: "1", unifiedCommunicationsRequirement: "Yes - Microsoft Teams" }),
    );

    expect(design.slots.find((slot) => slot.kind === "microphone")?.quantity).toBe(1);
    expect(design.openQuestions).toContain("How many microphone feeds or pickup zones does the room need?");
  });

  it("builds a configured direct-view LED wall as a system with an external LED processor", () => {
    const design = buildSystemDesign(
      brief({
        application: "Video wall / LED wall",
        wallTechnology: "Direct-view LED wall",
        wallType: "led",
        sourceCount: "6",
        devices: ["Network or remote-room feeds", "Room PC", "Signage player"],
        configuredVideowall: {
          wallType: "led",
          ledAnswers: {
            behaviour: "custom-windows",
            windows: "floating-six",
            sourceLocation: "distributed",
          },
        },
      }),
    );

    expect(design.slots.map((slot) => slot.kind)).toEqual(
      expect.arrayContaining(["avoip-encoder", "multiview", "avoip-control", "wall-processor"]),
    );
    expect(design.slots.find((slot) => slot.kind === "avoip-encoder")?.quantity).toBe(6);
    expect(design.slots.find((slot) => slot.kind === "wall-processor")).toEqual(
      expect.objectContaining({ supply: "external", required: true }),
    );
  });

  it("recognizes an LED primary display selected in Discovery without a Videowall record", () => {
    const design = buildSystemDesign(brief({
      primaryDisplayArrangement: "LED video wall",
      sourceCount: "1",
      displayCount: "1",
    }));

    expect(design.architecture).toBe("video-wall");
    expect(design.slots.find((slot) => slot.kind === "wall-processor")).toEqual(
      expect.objectContaining({ supply: "external", required: true }),
    );
  });

  it("recognizes an LCD primary display selected in Discovery without a Videowall record", () => {
    const design = buildSystemDesign(brief({
      primaryDisplayArrangement: "LCD video wall",
      sourceCount: "1",
      displayCount: "1",
    }));

    expect(design.architecture).toBe("video-wall");
    expect(design.slots.find((slot) => slot.kind === "wall-processor")).toEqual(
      expect.objectContaining({ supply: "wyrestorm", required: true }),
    );
  });

  it("leaves the video-side audio feed on the switcher while audio by others removes audio product slots", () => {
    const design = buildSystemDesign(brief({
      sourceCount: "2",
      displayCount: "1",
      unifiedCommunicationsRequirement: "Yes - Microsoft Teams",
      microphoneNeeds: "Microphones by others",
      audioNeeds: "Room audio system by others",
      audioPath: "Audio handled by others",
      audioDesign: {
        direction: "Room audio design and delivery are by others; Wingman records only the video-system audio handoff.",
        zoning: "Separate audio system and room coverage are by others.",
        audioFeed: "switcher-feed-balanced-analogue",
        signalPath: "Video switching must provide a balanced analogue de-embedded audio output to the separate audio system.",
      },
    }));

    expect(design.slots.map((slot) => slot.kind)).toContain("camera");
    expect(design.slots.map((slot) => slot.kind)).not.toContain("microphone");
    expect(design.slots.map((slot) => slot.kind)).not.toContain("room-audio");
    expect(design.slots.find((slot) => slot.kind === "presentation-core")?.derivedFrom.join(" "))
      .toContain("balanced analogue de-embedded audio output");
    expect(design.openQuestions).not.toContain("Confirm which audio feed video switching must provide to the separate audio system.");
  });

  it("keeps an unconfirmed audio-by-others feed as an open switching requirement", () => {
    const design = buildSystemDesign(brief({
      sourceCount: "2",
      displayCount: "1",
      audioPath: "Audio handled by others",
      audioDesign: {
        direction: "Room audio design and delivery are by others.",
        audioFeed: "switcher-feed-unknown",
        signalPath: "Video switching audio handoff remains to be confirmed.",
      },
    }));

    expect(design.openQuestions).toContain("Confirm which audio feed video switching must provide to the separate audio system.");
    expect(design.slots.map((slot) => slot.kind)).not.toContain("room-audio");
  });

  it("does not lose a confirmed switcher audio feed when the video architecture is not yet resolved", () => {
    const design = buildSystemDesign(brief({
      sourceCount: "1",
      displayCount: "1",
      audioPath: "Audio handled by others",
      audioDesign: {
        direction: "Room audio design and delivery are by others.",
        audioFeed: "switcher-feed-digital",
        signalPath: "Video switching must provide a digital de-embedded audio output to the separate audio system.",
      },
    }));

    expect(design.openQuestions).toContain("Carry the confirmed audio feed into the video-switching product selection.");
    expect(design.slots.map((slot) => slot.kind)).not.toContain("room-audio");
  });

  it("raises open questions instead of inventing counts", () => {
    const design = buildSystemDesign(brief({ application: "Meeting room" }));

    expect(design.architecture).toBe("undetermined");
    expect(design.openQuestions).toContain("How many displays does the room have?");
    expect(design.openQuestions).toContain("How many sources need to reach the screens?");
  });

  it("survives an empty or absent brief without throwing", () => {
    expect(() => buildSystemDesign(null)).not.toThrow();
    expect(buildSystemDesign(null).slots).toEqual([]);
    expect(() => buildSystemDesign(brief({}))).not.toThrow();
  });
});

describe("slots resolve to real catalogue products", () => {
  const design = buildSystemDesign(
    brief({
      application: "Distributed AV",
      sourceCount: "4",
      displayCount: "12",
      unifiedCommunicationsRequirement: "Yes - Teams",
      cableRun: "70m",
      audioNeeds: "Ceiling speakers driven from the rack",
      controlNeeds: "Touch panel",
    }),
  );

  it("fills every slot it declares from the real catalogue", () => {
    const unfilled = design.slots.filter((slot) => skusForSlot(slot).length === 0);
    expect(unfilled.map((slot) => slot.kind)).toEqual([]);
  });

  it("keeps encoders and decoders in separate slots", () => {
    const encoderSlot = design.slots.find((slot) => slot.kind === "avoip-encoder")!;
    const decoderSlot = design.slots.find((slot) => slot.kind === "avoip-decoder")!;

    const encoders = skusForSlot(encoderSlot);
    const decoders = skusForSlot(decoderSlot);

    expect(encoders.length).toBeGreaterThan(0);
    expect(decoders.length).toBeGreaterThan(0);

    // A decoder must never be offered as the encoder, or the system will not
    // work and the quote will look complete.
    const overlap = encoders.filter((sku) => decoders.includes(sku));
    expect(overlap).toEqual([]);
  });

  it("never offers a cable or a mounting bracket as a system product", () => {
    for (const slot of design.slots) {
      const skus = skusForSlot(slot);
      expect(skus.filter((sku) => /^CAB-/i.test(sku)), slot.kind).toEqual([]);
    }
  });

  it("matches nothing when a product carries no governed classification", () => {
    const slot = design.slots[0];
    expect(productMatchesSlot(undefined, slot)).toBe(false);
    expect(productMatchesSlot({}, slot)).toBe(false);
  });
});
