import { getWingmanJson, postWingmanJson } from "../api/wingmanApi";
import { clearProductIntelligenceIndexCache } from "../lib/productIntelligenceIndexCache";
import type { CompetitorEquivalenceRecord, ProductTruth } from "../types/productTruth";

export type AdminLifecycle = "live" | "review" | "draft" | "do-not-use" | "discontinued" | "superseded" | "unlisted";
export type ProductPort = { type: string; count: number; label?: string };
export type ProductEvidence = { id?: string; type?: string; label: string; value: string; sourceUrl?: string; notes?: string };
export type ProductIntelligenceRecord = Record<string, unknown> & {
  id?: string; vendorType: "wyrestorm" | "competitor"; brand: string; sku: string; name: string;
  family: string; category: string; summary: string; status: string; lifecycle?: AdminLifecycle;
  inputs: ProductPort[]; outputs: ProductPort[]; mirroredOutputs?: ProductPort[]; features: string[];
  applications?: string[]; dependencies?: string[]; compatibility?: string[]; limitations?: string[];
  salesGuidance?: string; evidence: ProductEvidence[]; notes?: string; updatedAt?: string; reviewedBy?: string;
  archived?: boolean; changeNote?: string;
  confidence?: number; lastReviewedAt?: string; sourceUrls?: string[];
  productTruth?: ProductTruth; equivalence?: CompetitorEquivalenceRecord;
};

type ListResponse = { ok: boolean; records?: ProductIntelligenceRecord[]; total?: number };
type SaveResponse = { ok: boolean; record?: ProductIntelligenceRecord; error?: string };

export const PRODUCT_LIFECYCLES: AdminLifecycle[] = ["live", "review", "draft", "do-not-use", "discontinued", "superseded", "unlisted"];
export const lifecycleToApiStatus = (lifecycle: AdminLifecycle) => lifecycle === "live" ? "approved" : lifecycle === "review" || lifecycle === "draft" || lifecycle === "unlisted" ? "draft" : "expired";
export const isArchivedProduct = (record: ProductIntelligenceRecord) => lifecycleToApiStatus(record.lifecycle || (record.status === "approved" ? "live" : "draft")) === "expired" || record.status === "expired";
export const displayLifecycle = (record: ProductIntelligenceRecord): AdminLifecycle => record.lifecycle || (record.status === "approved" ? "live" : record.status === "expired" ? "do-not-use" : "draft");

export interface ProductIntelligenceRepository {
  list(vendorType?: "wyrestorm" | "competitor"): Promise<ProductIntelligenceRecord[]>;
  save(record: ProductIntelligenceRecord): Promise<ProductIntelligenceRecord>;
  changeLifecycle(record: ProductIntelligenceRecord, lifecycle: AdminLifecycle, editor: string): Promise<ProductIntelligenceRecord>;
}

export const productIntelligenceRepository: ProductIntelligenceRepository = {
  async list(vendorType) {
    const query = vendorType ? `?vendorType=${vendorType}&limit=1000` : "?limit=1000";
    const endpoint = `/api/product-intelligence${query}`;
    const first = await getWingmanJson<ListResponse>(endpoint);
    const records = [...(first.records || [])];
    while (records.length < (first.total ?? 0)) {
      const page = await getWingmanJson<ListResponse>(`${endpoint}&offset=${records.length}`);
      if (!page.records?.length) break;
      records.push(...page.records);
    }
    return records;
  },
  async save(record) {
    const response = await postWingmanJson<SaveResponse>("/api/product-intelligence/upsert", {
      ...record, replaceMode: true, status: lifecycleToApiStatus(record.lifecycle || "draft"),
    });
    if (!response.ok || !response.record) throw new Error(response.error || "The server did not return the saved product.");
    clearProductIntelligenceIndexCache();
    window.dispatchEvent(new CustomEvent("wingman:product-intelligence-updated", { detail: response.record }));
    return response.record;
  },
  async changeLifecycle(record, lifecycle, editor) {
    const response = await postWingmanJson<SaveResponse>("/api/product-intelligence/status", {
      vendorType: record.vendorType, brand: record.brand, sku: record.sku,
      status: lifecycleToApiStatus(lifecycle), reviewedBy: editor,
      lifecycle,
      notes: `${record.notes || ""}\nLifecycle: ${lifecycle}.`.trim(),
    });
    if (!response.ok || !response.record) throw new Error(response.error || "Lifecycle update failed.");
    clearProductIntelligenceIndexCache();
    window.dispatchEvent(new CustomEvent("wingman:product-intelligence-updated", { detail: response.record }));
    return { ...response.record, lifecycle };
  },
};

export function emptyProduct(vendorType: "wyrestorm" | "competitor" = "wyrestorm"): ProductIntelligenceRecord {
  return { vendorType, brand: vendorType === "wyrestorm" ? "WyreStorm" : "", sku: "", name: "", family: "", category: "", summary: "", status: "draft", lifecycle: "draft", inputs: [], outputs: [], mirroredOutputs: [], features: [], applications: [], dependencies: [], compatibility: [], limitations: [], evidence: [], notes: "" };
}
