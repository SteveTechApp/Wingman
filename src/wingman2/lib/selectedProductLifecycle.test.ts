import { describe, expect, it } from "vitest";
import { retiredSelectedProduct } from "./selectedProductLifecycle";

describe("retiredSelectedProduct", () => {
  it("returns the lifecycle successor for a superseded SKU", () => {
    const retired = retiredSelectedProduct("MXV-0808-H2A-V2");
    expect(retired?.lifecycle.supersededBy).toBe("MXV-0808-H2A-MK2");
    expect(retired?.successor?.sku).toBe("MXV-0808-H2A-MK2");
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
    expect(retiredSelectedProduct("MXV-0808-H2A-MK2")).toBeNull();
    expect(retiredSelectedProduct("  ")).toBeNull();
  });
});
