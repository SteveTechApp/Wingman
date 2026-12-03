import type { ProductMediaAsset, ProductMediaSet } from "../types/productPositioning";

export type ProductMediaIndex = {
  meta?: {
    generatedAt?: string;
    source?: string;
    productCount?: number;
    mediaRecordCount?: number;
    withFront?: number;
    withRear?: number;
    verifiedFrontBack?: number;
  };
  products: ProductMediaSet[];
  lookup: Record<string, ProductMediaSet>;
};

const mediaIndexSources = [
  "/product-media-index.json",
  "/wingman/product-media-index.json",
];

let productMediaIndexPromise: Promise<ProductMediaIndex | null> | null = null;

function normaliseSku(value: string): string {
  return value.trim().toUpperCase();
}

function isProductMediaIndex(value: unknown): value is ProductMediaIndex {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<ProductMediaIndex>;
  return Array.isArray(candidate.products) && typeof candidate.lookup === "object" && candidate.lookup !== null;
}

async function fetchProductMediaIndex(): Promise<ProductMediaIndex | null> {
  for (const source of mediaIndexSources) {
    try {
      const response = await fetch(source, { cache: "no-store", signal: AbortSignal.timeout(8000) });

      if (!response.ok) {
        continue;
      }

      const data = (await response.json()) as unknown;

      if (isProductMediaIndex(data)) {
        return data;
      }
    } catch {
      // Try the next public path. The app may be hosted under /wingman.
    }
  }

  return null;
}

export function loadProductMediaIndex(): Promise<ProductMediaIndex | null> {
  productMediaIndexPromise ??= fetchProductMediaIndex();
  return productMediaIndexPromise;
}

export function getProductMediaBySku(index: ProductMediaIndex | null, sku: string): ProductMediaSet | undefined {
  if (!index) {
    return undefined;
  }

  const normalisedSku = normaliseSku(sku);
  const exact = index.lookup[normalisedSku];

  if (exact) {
    return exact;
  }

  if (/^NHD-500[-\s]/.test(normalisedSku)) {
    return index.products.find((item) => normaliseSku(item.sku).startsWith("NHD-500-"));
  }

  if (/^MX-0403-H3-MST/.test(normalisedSku)) {
    return index.lookup["MX-0403-H3-MST"] ?? index.lookup["MX-0403-MST"];
  }

  return undefined;
}

// Exact official gallery photos checked to show the kit's main components.
// Some vendor galleries name these files differently from the saleable SKU.
const kitOverviewUrls: Readonly<Record<string, string>> = {
  "EX-100-G2": "https://www.wyrestorm.com/wp-content/uploads/2025/09/EX-100-G2_Group-2048x1152.png",
  "EX-100-H2": "https://www.wyrestorm.com/wp-content/uploads/2021/08/ex-100-h2_rx_reartlt_rndr_bg_stacked_shadow_1-1900x1069.png",
  "EX-100-IW-USBC": "https://www.wyrestorm.com/wp-content/uploads/2024/10/EX-100-IW-USBC_Group-Shadow-2-2048x1217.png",
  "EX-100-KVM": "https://www.wyrestorm.com/wp-content/uploads/2025/07/EX-100-KVM_Group_RearTlt-1-2048x1152.png",
  "EX-100-KVM-8K": "https://www.wyrestorm.com/global/wp-content/uploads/2026/02/EXA-100-KVM-8K_Group_Rndr-1900x1069.png",
  "EX-100-USB3": "https://www.wyrestorm.com/global/wp-content/uploads/2024/07/EX-100-USBC-1.png",
  "EX-35-8K": "https://www.wyrestorm.com/wp-content/uploads/2026/01/EX-35-8K_GroupTlt_Rndr-2048x1152.png",
  "EX-35-H2": "https://www.wyrestorm.com/wp-content/uploads/2021/07/EX-35-H2-v2-1-768x503.png",
  "EX-35-H2-ARC": "https://www.wyrestorm.com/wp-content/uploads/2021/07/EX-35-H2-ARC-1-768x503.png",
  "EX-40-G3": "https://www.wyrestorm.com/wp-content/uploads/2021/06/EX-40-G3-1-768x503.png",
  "EX-40-H2-ARC": "https://www.wyrestorm.com/wp-content/uploads/2026/01/EX-40-H2-ARC_Group_Rndr-2048x1152.png",
  "EX-60-USB2": "https://www.wyrestorm.com/wp-content/uploads/2025/08/EX-60-USB2_Group-2048x1152.png",
  "EX-70-G2": "https://www.wyrestorm.com/wp-content/uploads/2021/07/EX-70-G2-v2-1-768x503.png",
  "EX-70-H2": "https://www.wyrestorm.com/wp-content/uploads/2021/07/Wyrestorm-HDBaseT-Extender-ex-70-h2_v2_6-768x503.png",
  "EX-70-H2C": "https://www.wyrestorm.com/wp-content/uploads/2025/12/EX-70-H2C_Group_Rndr-2048x1152.png",
  "EX-80-KVM": "https://www.wyrestorm.com/wp-content/uploads/2022/11/EX-80-KVM-1-768x503.png",
  "EX3-100-EARC": "https://www.wyrestorm.com/wp-content/uploads/2024/09/EX3-100-EARC_Grouped-2048x1268.png",
  "EXA-100-EARC": "https://www.wyrestorm.com/wp-content/uploads/2025/08/EXA-100-EARC_Grouped-2048x1329.png",
  "EXF-10KM-5K": "https://www.wyrestorm.com/wp-content/uploads/2026/02/EXF-10KM-5K_RX_Group_Rndr-2048x1152.png",
  "EXF-300-H2": "https://www.wyrestorm.com/wp-content/uploads/2021/07/Wyrestorm-extender-EXF-300-H2-16-768x503.png",
  "MX-0808-KIT-V2": "https://www.wyrestorm.com/wp-content/uploads/2022/04/MX-0808-KIT_RearTilt_Ang_Rndr-KIT-1-2048x1152.png",
  "MXV-0404-H2A-KIT-V2": "https://www.wyrestorm.com/global/wp-content/uploads/2021/08/MXV-0404-H2-KIT-1.png",
  "MXV-0808-H2A-KIT": "https://www.wyrestorm.com/wp-content/uploads/2025/06/MXV-0808-H2A-KIT-2048x1152.png",
  "SWX-100-HDBT3": "https://www.wyrestorm.com/wp-content/uploads/2024/06/SWX-100-HDBT3-Fronts-2048x1152.png",
  "SYN-KIT-130-EU": "https://www.wyrestorm.com/wp-content/uploads/2022/11/SYN-KIT-130-EU-768x501.png",
  "SYN-KIT-510-EU": "https://www.wyrestorm.com/wp-content/uploads/2022/11/SYN-KIT-510-EU-Bundle-768x503.png",
};

export function isProductMediaKit(sku: string, productName?: string): boolean {
  const model = normaliseSku(sku);
  return Object.hasOwn(kitOverviewUrls, model)
    || /^(?:EX(?:F|A|3)?-|SWX-)|-KIT(?:-|$)/.test(model)
    || /\b(?:kit|bundle|extender set)\b/i.test(productName ?? "");
}

export function getProductDisplayImage(
  sku: string,
  media: ProductMediaSet | undefined,
  standaloneImage: ProductMediaAsset | undefined,
): ProductMediaAsset | undefined {
  if (!isProductMediaKit(sku, media?.productName)) return standaloneImage;
  const model = normaliseSku(sku);
  if (!Object.hasOwn(kitOverviewUrls, model)) return undefined;
  return {
    url: kitOverviewUrls[model],
    view: "primary",
    alt: `WyreStorm ${model} kit components`,
    sourceUrl: media?.officialProductUrl ?? "",
    confidence: "HIGH",
  };
}
