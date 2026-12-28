import { describe, expect, it } from "vitest";
import { retiredSelectedProduct } from "./selectedProductLifecycle";

describe("retiredSelectedProduct", () => {
  it("keeps discontinued 8x8 revisions separate without an approved successor", () => {
    for (const sku of ["MXV-0808-H2A-V2", "MXV-0808-H2A-V3"]) {
      const retired = retiredSelectedProduct(sku);
      expect(retired?.lifecycle.status).toBe("discontinued");
      expect(retired?.successor).toBeUndefined();
    }
    expect(retiredSelectedProduct("MX-0808-H2A-MK2")).toBeNull();
  });

  it("returns the lifecycle successor for a superseded SKU", () => {
    const retired = retiredSelectedProduct("NHD-500-IW-TX");
    expect(retired?.lifecycle.supersededBy).toBe("NHD-500-IW-TX-V2");
    expect(retired?.successor?.sku).toBe("NHD-500-IW-TX-V2");
    expect(retired?.successor?.lifecycle.recommendable).toBe(true);
  });

  it("returns retired discontinued and do-not-spec products without a successor", () => {
    const discontinued = retiredSelectedProduct("CAM-200-PTZ");
    expect(discontinued?.lifecycle.status).toBe("discontinued");
    expect(discontinued?.successor).toBeUndefined();

    const doNotSpec = retiredSelectedProduct("APO-DG1");
    expect(doNotSpec?.lifecycle.status).toBe("do-not-spec");
    expect(doNotSpec?.successor).toBeUndefined();
  });

  it("returns null for a current product or a blank SKU", () => {
    expect(retiredSelectedProduct("NHD-500-IW-TX-V2")).toBeNull();
    expect(retiredSelectedProduct("  ")).toBeNull();
  });
});
