import { useState } from "react";
import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { SectionCard } from "../components/SectionCard";
import { buildMultiSkuResponseDraft, type MultiSkuCompetitorAnalysis } from "../lib/documentIngest/multiSkuCompetitorIngest";
import type { DocumentSkuTriageRow } from "../lib/documentIngest/skuTriage";
import type { VisualAttachmentAnalysis } from "../lib/visionAttachments";

type BulkTab = "products" | "groups" | "risks" | "source";

const BULK_TABS: Array<{ id: BulkTab; label: string }> = [
  { id: "products", label: "Products" },
  { id: "groups", label: "Product groups" },
  { id: "risks", label: "Risks & response" },
  { id: "source", label: "Source details" },
];

function statusLabel(status: DocumentSkuTriageRow["status"]): string {
  return status.replace(/_/g, " ");
}

const SOURCE_ROLES = new Set(["transmitter", "kit"]);
const DISPLAY_ROLES = new Set(["receiver", "kit"]);

export function BulkEnquiryResults({
  analysis,
  visualAttachments,
  onSave,
  onReset,
  onQuantityChange,
}: {
  analysis: MultiSkuCompetitorAnalysis;
  visualAttachments: VisualAttachmentAnalysis[];
  onSave: () => void;
  onReset: () => void;
  onQuantityChange: (rowId: string, quantity: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<BulkTab>("products");
  const [showQueue, setShowQueue] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [saved, setSaved] = useState(false);
  const [responseDraft, setResponseDraft] = useState("");
  const [showDiscoveryQuestions, setShowDiscoveryQuestions] = useState(false);
  const { triage } = analysis;
  const productRows = triage.rows.filter((row) => row.status !== "not_wyrestorm_addressable");
  const queueRows = triage.rows.filter((row) => row.batchCompareEligible);
  const ignoredRows = triage.rows.filter((row) => row.status === "not_wyrestorm_addressable" && row.retainAsProjectContext);

  const setQuantity = (rowId: string, value: number) => {
    const clamped = Number.isFinite(value) && value >= 0 ? Math.min(999, Math.round(value)) : 0;
    onQuantityChange(rowId, clamped);
  };

  const inferredSourceCount = productRows
    .filter((row) => SOURCE_ROLES.has(row.role))
    .reduce((total, row) => total + (row.quantity ?? 1), 0);
  const inferredDisplayCount = productRows
    .filter((row) => DISPLAY_ROLES.has(row.role))
    .reduce((total, row) => total + (row.quantity ?? 1), 0);
  const uncountedRowCount = productRows.filter((row) => !SOURCE_ROLES.has(row.role) && !DISPLAY_ROLES.has(row.role)).length;

  return (
    <SectionCard
      title="Review the bulk enquiry"
      subtitle="Competitor SKUs are intelligence inputs only - review the WyreStorm direction before quoting."
      rightSlot={
        <button type="button" className="wingman-hero-action" onClick={onReset}>
          Start over
        </button>
      }
    >
      <div
        role="tablist"
        aria-label="Bulk enquiry sections"
        className="mb-4 flex flex-wrap gap-2"
      >
        {BULK_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={
              activeTab === tab.id
                ? "rounded-full bg-cyan-300 px-4 py-2 text-sm font-black text-slate-950"
                : "rounded-full border border-cyan-300 px-4 py-2 text-sm font-black text-cyan-100"
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "products" ? (
        <div role="tabpanel" aria-label="Products" className="grid gap-4">
          <section className="rounded-3xl border border-cyan-500/30 bg-cyan-500/10 p-5">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-200">Inferred room design</p>
            <p className="mt-2 text-sm leading-6 text-white/85">
              Sources: {inferredSourceCount} · Displays: {inferredDisplayCount}
            </p>
            <p className="mt-2 text-sm leading-6 text-white/60">
              Inferred from BOM roles - one transmitter or extender kit counts as one source, one receiver or extender kit counts as one display. Shared infrastructure (matrix), accessories and unclear items ({uncountedRowCount}) are not counted. Edit the quantities below before committing this to the design.
            </p>
          </section>

          <section className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Product selection</p>
            <p className="mt-1 text-sm leading-6 text-white/55">
              Every extracted line, classified by WyreStorm-addressable direction. Noise and non-addressable context is kept out by default. Edit quantities to correct the inferred count.
            </p>
            <div className="mt-4 max-h-96 overflow-y-auto rounded-2xl border border-[#29465e]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="p-2 text-xs font-black uppercase tracking-[0.1em] text-cyan-300">SKU</th>
                    <th className="p-2 text-xs font-black uppercase tracking-[0.1em] text-cyan-300">Description</th>
                    <th className="p-2 text-xs font-black uppercase tracking-[0.1em] text-cyan-300">Qty</th>
                    <th className="p-2 text-xs font-black uppercase tracking-[0.1em] text-cyan-300">Status</th>
                    <th className="p-2 text-xs font-black uppercase tracking-[0.1em] text-cyan-300">WyreStorm direction</th>
                  </tr>
                </thead>
                <tbody>
                  {productRows.map((row) => (
                    <tr key={row.id} className="border-t border-[#29465e]">
                      <td className="p-2 font-semibold text-white">{row.sku}</td>
                      <td className="p-2 text-white/70">{row.rawItem}</td>
                      <td className="p-2 text-white/70">
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={row.quantity ?? 1}
                          onChange={(event) => setQuantity(row.id, Number(event.target.value))}
                          aria-label={`Quantity for ${row.sku || row.rawItem}`}
                          className="w-16 rounded-lg border border-[#29465e] bg-[#081724] px-2 py-1 text-sm text-white"
                        />
                      </td>
                      <td className="p-2 text-white/70">{statusLabel(row.status)}</td>
                      <td className="p-2 text-white/70">{row.wyrestormDirection}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="rounded-full border border-cyan-300 px-4 py-2 text-sm font-black text-cyan-100"
              onClick={() => setShowQueue((current) => !current)}
            >
              {showQueue ? "Hide selected comparisons" : `Review selected comparisons (${queueRows.length})`}
            </button>
            <button
              type="button"
              className="rounded-full border border-cyan-300 px-4 py-2 text-sm font-black text-cyan-100"
              onClick={() => setShowIgnored((current) => !current)}
            >
              {showIgnored ? "Hide ignored items" : "Review ignored items"}
            </button>
          </div>

          {showQueue ? (
            <section className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Selected comparison queue</p>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-white/75">
                {queueRows.map((row) => (
                  <li key={row.id} className="rounded-2xl border border-[#29465e] bg-[#081724] p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-white">{row.sku}</p>
                        <p>{row.wyrestormDirection}</p>
                      </div>
                      <Link
                        className="wm-ui-button wm-ui-button-secondary rounded-xl px-3 py-2 font-black"
                        to={`${routeCatalogByKey.compare.path}?${new URLSearchParams({
                          ...(row.brand ? { brand: row.brand } : {}),
                          sku: row.sku,
                          context: row.rawItem,
                          source: "document-ingest-batch",
                        }).toString()}`}
                      >
                        Compare {row.sku}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {showIgnored ? (
            <section className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Ignored items (retained as project context)</p>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-white/75">
                {ignoredRows.map((row) => (
                  <li key={row.id} className="rounded-2xl border border-[#29465e] bg-[#081724] p-3">
                    <p className="font-semibold text-white">{row.sku || row.rawItem}</p>
                    <p>{row.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {activeTab === "groups" ? (
        <div role="tabpanel" aria-label="Product groups" className="grid gap-3">
          {analysis.productSets.map((group) => (
            <article key={group.id} className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
              <p className="text-sm font-black text-white">{group.title}</p>
              <p className="mt-1 text-sm leading-6 text-white/70">{group.summary}</p>
              <p className="mt-3 text-sm leading-6 text-white/75">{group.salesDirection}</p>
            </article>
          ))}
        </div>
      ) : null}

      {activeTab === "risks" ? (
        <div role="tabpanel" aria-label="Risks and response" className="grid gap-4">
          <article className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Quote risks</p>
            <ul className="mt-4 space-y-2 text-sm leading-6 text-white/75">
              {analysis.quoteRisks.map((risk) => (
                <li key={risk} className="rounded-2xl border border-[#29465e] bg-[#081724] p-3">{risk}</li>
              ))}
            </ul>
          </article>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="rounded-full border border-cyan-300 px-4 py-2 text-sm font-black text-cyan-100"
              onClick={() => setResponseDraft(buildMultiSkuResponseDraft(analysis))}
            >
              Generate sales response
            </button>
            <button
              type="button"
              className="rounded-full border border-cyan-300 px-4 py-2 text-sm font-black text-cyan-100"
              onClick={() => setShowDiscoveryQuestions(true)}
            >
              Generate discovery questions
            </button>
          </div>

          {responseDraft ? (
            <article className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Sales response draft</p>
              <p className="mt-3 text-sm leading-6 text-white/75">{responseDraft}</p>
            </article>
          ) : null}

          {showDiscoveryQuestions ? (
            <article className="rounded-3xl border border-[#29465e] bg-[#071522] p-5">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Discovery questions</p>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-white/75">
                {analysis.discoveryQuestions.map((question) => (
                  <li key={question} className="rounded-2xl border border-[#29465e] bg-[#081724] p-3">{question}</li>
                ))}
              </ul>
            </article>
          ) : null}
        </div>
      ) : null}

      {activeTab === "source" ? (
        <div role="tabpanel" aria-label="Source details" className="grid gap-2">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Document type</p>
          <p className="text-sm text-white/75">{analysis.documentType}</p>
          <p className="text-sm text-white/75">{analysis.manufacturer} / {analysis.accountCustomer}</p>
          {analysis.senderContext ? <p className="text-sm text-white/60">{analysis.senderContext}</p> : null}
          {analysis.subject ? <p className="text-sm text-white/60">Subject: {analysis.subject}</p> : null}
          <p className="text-sm text-white/60">Source kind: {analysis.sourceKind}</p>

          {visualAttachments.length ? (
            <div className="mt-4 grid gap-2">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-300">Visual context</p>
              <ul className="grid gap-2">
                {visualAttachments.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-[#29465e] bg-[#081724] p-3">
                    <p className="font-semibold text-white">{item.fileName}</p>
                    <p className="mt-1 text-sm text-white/60">{item.summary}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6 grid gap-3 rounded-3xl border border-cyan-500/30 bg-cyan-500/10 p-5">
        <p className="text-sm leading-6 text-white/85">
          Competitor SKUs were not added to the WyreStorm BOM or product selections - they remain intelligence inputs until confirmed.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="rounded-full bg-cyan-300 px-4 py-2 text-sm font-black text-slate-950"
            onClick={() => {
              onSave();
              setSaved(true);
            }}
          >
            Save opportunity
          </button>
          {saved ? <span className="text-sm font-semibold text-cyan-200">Saved.</span> : null}
        </div>
      </div>
    </SectionCard>
  );
}
