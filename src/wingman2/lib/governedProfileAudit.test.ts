import { describe, expect, it } from "vitest";
import fixture from "../../../public/product-intelligence-details/cabusbc15.json";
import matrixFixture from "../../../public/product-intelligence-details/mx0808h2amk2.json";
import { applyProfileAuditSuggestions, buildGovernedProfileAudit, type AuditableProfile } from "./governedProfileAudit";

const cable: AuditableProfile = {
  sku: "CAB-USBC-15", productClass: "CABLE", productType: "15m/49ft", role: "USB-C cable",
  transport: ["USB-C"], maxResolution: "3840×2160p @30Hz 4:4:4 8-bit (USB-C Alt Mode)", video: ["5K60Hz"],
  status: "verified", verifiedBy: "An earlier reviewer", verifiedAt: "2026-01-02",
};
const product = { ...fixture, sku: cable.sku };

describe("guided profile audit", () => {
  it("shows usable cable fields and records exact-source suggestions without changing a conflicting timing", () => {
    const audit = buildGovernedProfileAudit(cable, product);
    const byKey = Object.fromEntries(audit.rows.map((row) => [row.key, row]));
    expect(byKey.usb).toMatchObject({ state: "Suggestion", supported: ["USB 3.2 Gen 1 | Superspeed 5Gbps"] });
    expect(byKey.power.supported).toEqual(expect.arrayContaining(["Source power specification: 20V 3A (60w)", "Cable consumption: 1100mW (5v input)"]));
    expect(byKey.maxResolution.state).toBe("Recorded");
    expect(byKey.video.state).toBe("Conflict");
    for (const key of ["network", "control", "io", "audio"]) expect(byKey[key].state).toBe("N/A");

    const drafted = applyProfileAuditSuggestions(cable, audit);
    expect(drafted).toMatchObject({ usb: byKey.usb.supported, power: byKey.power.supported, video: ["5K60Hz"], status: "review-required" });
    expect(drafted.verifiedBy).toBeUndefined();
    expect(drafted.evidence?.at(-1)?.sourceUrl).toBe(audit.sourceUrl);
    const corrected = applyProfileAuditSuggestions(drafted, buildGovernedProfileAudit(drafted, product), "video");
    expect(corrected.video).toContain("3840x2160 @30Hz 4:4:4 8bit");
    expect(corrected.video).not.toContain("5K60Hz");
  });

  it("ignores another SKU's evidence and does not mistake an unknown field for N/A", () => {
    const audit = buildGovernedProfileAudit(cable, { ...product, sku: "CAB-UAOC-15" });
    expect(audit.sourceUrl).toBeUndefined();
    expect(audit.rows.find(({ key }) => key === "usb")?.state).toBe("Check source");
    expect(applyProfileAuditSuggestions(cable, audit)).toBe(cable);
  });

  it("drafts only explicit routed video ports from the matrix specification", () => {
    const profile: AuditableProfile = { sku: "MX-0808-H2A-MK2", role: "HDMI matrix", productClass: "MATRIX" };
    // Only verbatim captured lines qualify for a draft. Reviewed port descriptions are not raw evidence.
    const technicalProfile = matrixFixture.technicalProfile;
    const ports = (["input", "output"] as const).map(direction => ({
      category: "video", connector: "HDMI", count: 8, direction,
      evidence: direction === "input" ? "8x HDMI In" : "8x HDMI Out",
    }));
    const audit = buildGovernedProfileAudit(profile, {
      ...matrixFixture, sku: profile.sku, technicalProfile: { ...technicalProfile, io: { ports } },
    });
    const drafted = applyProfileAuditSuggestions(profile, audit);
    expect(drafted.ports).toEqual([
      { connector: "HDMI", count: 8, direction: "input", category: "video", detail: "8x HDMI In" },
      { connector: "HDMI", count: 8, direction: "output", category: "video", detail: "8x HDMI Out" },
    ]);
  });
});
