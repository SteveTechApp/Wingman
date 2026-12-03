import { describe, expect, it } from "vitest";
import type { ProductMediaAsset, ProductMediaSet } from "../types/productPositioning";
import { getProductDisplayImage } from "./productMedia";

const componentPhoto: ProductMediaAsset = {
  url: "https://example.com/receiver.png",
  view: "front",
  alt: "Receiver front",
  sourceUrl: "https://example.com/product",
  confidence: "MEDIUM",
};
const media: ProductMediaSet = {
  sku: "EX-100-KVM",
  status: "primary-only",
  front: componentPhoto,
  gallery: [componentPhoto],
  notes: [],
};

describe("representative product photos", () => {
  it("uses the transmitter and receiver overview even when a receiver front view is indexed", () => {
    expect(getProductDisplayImage("EX-100-KVM", media, componentPhoto)).toMatchObject({
      url: expect.stringContaining("EX-100-KVM_Group_RearTlt"),
      alt: "WyreStorm EX-100-KVM kit components",
    });
  });

  it("does not substitute a related kit or a single box for an unverified kit photo", () => {
    expect(getProductDisplayImage("EX-100-KVM-H2", media, componentPhoto)).toBeUndefined();
    expect(getProductDisplayImage("MX-0808-KIT", undefined, componentPhoto)).toBeUndefined();
  });

  it("uses the existing primary photo for a standalone product", () => {
    expect(getProductDisplayImage("NHD-150-RX", undefined, componentPhoto)).toBe(componentPhoto);
  });
});
