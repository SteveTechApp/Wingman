import { useEffect, useMemo, useState } from "react";
import { RefreshCcw } from "lucide-react";
import { postWingmanJson } from "../../api/wingmanApi";
import { clearProductIntelligenceIndexCache } from "../../lib/productIntelligenceIndexCache";
import type { ProductIntelligenceRecord } from "../../data/productIntelligenceRepository";

type RefreshJob = {
  id: string;
  manufacturer: string;
  state: "running" | "completed" | "failed";
  total: number;
  scanned: number;
  updated: number;
  error?: string;
};

const refreshEndpoint = "/api/product-intelligence/refresh";

export function ManufacturerRefresh({ records, reload }: { records: ProductIntelligenceRecord[]; reload: () => Promise<void> }) {
  const [selected, setSelected] = useState("");
  const [starting, setStarting] = useState(false);
  const [job, setJob] = useState<RefreshJob>();
  const [error, setError] = useState("");
  const choices = useMemo(() => {
    const brands = new Map<string, { vendorType: string; manufacturer: string }>();
    for (const { vendorType, brand } of records) {
      if (brand) brands.set(`${vendorType}:${brand.toLowerCase()}`, { vendorType, manufacturer: brand });
    }
    return [...brands].sort(([, a], [, b]) => a.manufacturer.localeCompare(b.manufacturer));
  }, [records]);

  const running = job?.state === "running";
  useEffect(() => {
    if (!job || job.state !== "running") return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const { job: next } = await postWingmanJson<{ job: RefreshJob }>(refreshEndpoint, { jobId: job.id });
        if (!active) return;
        setJob(next);
        if (next.state === "completed" && next.updated) {
          clearProductIntelligenceIndexCache();
          await reload();
        }
      } catch (failure) {
        if (!active) return;
        setJob(undefined);
        setError(failure instanceof Error ? failure.message : "Could not read the refresh status.");
      }
    }, 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [job, reload]);

  async function refresh() {
    const choice = choices.find(([key]) => key === selected)?.[1];
    if (!choice || starting || running) return;
    setStarting(true);
    setError("");
    setJob(undefined);
    try {
      const result = await postWingmanJson<{ job: RefreshJob }>(refreshEndpoint, choice);
      setJob(result.job);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not start the refresh.");
    } finally {
      setStarting(false);
    }
  }

  return <section className="wm-data-toolbar wm-manufacturer-refresh wm-section-card" aria-label="Manufacturer data refresh">
    <label>Manufacturer to refresh <select value={selected} onChange={(event) => setSelected(event.target.value)} disabled={starting || running}>
      <option value="">Choose manufacturer</option>
      {choices.map(([key, choice]) => <option key={key} value={key}>{choice.manufacturer}</option>)}
    </select></label>
    <button className="wm-button wm-button-secondary" type="button" disabled={!selected || starting || running} onClick={() => void refresh()}>
      <RefreshCcw aria-hidden="true" /> Refresh manufacturer data
    </button>
    <p role="status">{error || (starting ? "Starting scan…" : job?.state === "failed" ? job.error : running
      ? `Scanning ${job.manufacturer}… ${job.scanned} of ${job.total} records checked.`
      : job ? `${job.manufacturer}: ${job.updated} of ${job.total} local records updated. ${job.total - job.updated} had no usable manufacturer source.` : "Scan manufacturer sources for existing local products.")}</p>
  </section>;
}
