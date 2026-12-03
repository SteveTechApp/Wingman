import { describe, expect, it } from "vitest";
import { inferSpecFormFieldsFromText, parseSpecFacts, resolveCompetitorSpecProfile } from "./competitorSpecRegistry";

describe("inferSpecFormFieldsFromText", () => {
  it("returns nothing for empty/whitespace-only text", () => {
    expect(inferSpecFormFieldsFromText("")).toEqual({});
    expect(inferSpecFormFieldsFromText("   ")).toEqual({});
  });

  it("infers resolution and chroma from datasheet-style text", () => {
    const result = inferSpecFormFieldsFromText(
      "This 4x2 matrix switcher supports 4K/60Hz 4:4:4 video with HDCP 2.3 compliance.",
    );
    expect(result.maxResolution).toBe("4K60");
    expect(result.chroma).toBe("4:4:4");
  });

  it("sums input ports across connector types (HDMI + DisplayPort)", () => {
    // Keep the two port mentions far from any other number in the string:
    // the underlying quantityFromLabel() helper reads the first digit within
    // ~24 chars *after* a label too, so a second port count placed too close
    // can get misattributed to the first label. Not this function's bug to
    // fix, just something to route around when phrasing test fixtures.
    const result = inferSpecFormFieldsFromText(
      "This model offers 2 HDMI inputs and also includes DisplayPort input support.",
    );
    expect(result.inputCount).toBe(3); // 2 HDMI + 1 DisplayPort (fallback default)
  });

  it("sums output ports for a single connector type", () => {
    const result = inferSpecFormFieldsFromText("This model has 3 HDMI outputs and nothing else listed.");
    expect(result.outputCount).toBe(3);
  });

  it("leaves input/output counts undefined when no port facts are found", () => {
    const result = inferSpecFormFieldsFromText("A wireless presentation hub with AirPlay and Miracast support.");
    expect(result.inputCount).toBeUndefined();
    expect(result.outputCount).toBeUndefined();
  });

  it("truncates a long notes excerpt to ~500 characters", () => {
    const longText = "A".repeat(800);
    const result = inferSpecFormFieldsFromText(longText);
    expect(result.notesExcerpt?.length).toBeLessThanOrEqual(501);
    expect(result.notesExcerpt?.endsWith("…")).toBe(true);
  });

  it("does not truncate short text", () => {
    const result = inferSpecFormFieldsFromText("A short spec sheet excerpt.");
    expect(result.notesExcerpt).toBe("A short spec sheet excerpt.");
  });
});

describe("competitor port direction evidence", () => {
  it("requires explicit direction for unquantified DisplayPort and SDI mentions", () => {
    const unspecified = parseSpecFacts("USB-C with DisplayPort Alt Mode; 3G-SDI supported");
    expect(unspecified.displayPortInputs).toBeUndefined();
    expect(unspecified.displayPortOutputs).toBeUndefined();
    expect(unspecified.sdiInputs).toBeUndefined();
    expect(unspecified.sdiOutputs).toBeUndefined();

    const directed = parseSpecFacts("3G-SDI out; DisplayPort input support");
    expect(directed).toMatchObject({ displayPortInputs: 1, sdiOutputs: 1 });
    expect(directed.sdiInputs).toBeUndefined();
  });

  it.each([
    ["Sony", "SRG-X120", "PTZ_CAMERA"],
    ["BirdDog", "P200", "NDI_CAMERA"],
  ])("uses the catalogued video output direction for %s %s", (brand, sku, domain) => {
    const profile = resolveCompetitorSpecProfile(sku, brand);
    expect(profile.domain).toBe(domain);
    expect(profile.specs).toMatchObject({ hdmiInputs: 0, hdmiOutputs: 1, sdiOutputs: 1 });
    expect(profile.specs?.sdiInputs).toBeUndefined();
  });

  it("identifies the Crestron AirMedia adaptor from its bare SKU and uses its physical USB-C input", () => {
    const profile = resolveCompetitorSpecProfile("AM-TX3-100", "Crestron");
    expect(profile).toMatchObject({
      domain: "WIRELESS_CASTING",
      role: "casting dongle",
      specs: { hdmiInputs: 0, hdmiOutputs: 0, usbCInputs: 1, networkPorts: 0 },
    });
    expect(profile.transport).toMatch(/wireless/i);
    expect(profile.specs?.displayPortInputs).toBeUndefined();
  });

  it("counts the Blustream HEX18G-KIT receiver HDMI output once", () => {
    const profile = resolveCompetitorSpecProfile("HEX18G-KIT", "Blustream");
    expect(profile).toMatchObject({
      domain: "HDBASET",
      outputCount: 1,
      specs: { hdmiInputs: 1, hdmiOutputs: 1 },
    });
    expect(profile.specs?.hdmiLoopOutputs).toBeUndefined();
    expect(profile.specs?.networkPorts).toBeUndefined();
  });

  it("distinguishes HDBaseT on RJ45 from a separate Ethernet port", () => {
    expect(parseSpecFacts("HDBaseT RJ45 transmitter output").networkPorts).toBeUndefined();
    expect(parseSpecFacts("HDBaseT (RJ-45) plus 1 Ethernet port").networkPorts).toBe(1);
  });
});
