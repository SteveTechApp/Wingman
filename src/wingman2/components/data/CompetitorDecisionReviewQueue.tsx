import { useCallback, useEffect, useMemo, useState } from "react";
import {
  approveCompetitorDecision,
  fetchCompetitorDecisionQueue,
  type CompetitorDecisionQueueItem,
  type CompetitorDecisionQueueResponse,
} from "../../api/wingmanApi";
import {
  type CompareDecisionType,
  type CompareDecisionTargetOverride,
} from "../../lib/competitorMatchDecisionLedger";
import {
  governedDecisionTypeBaseLabel,
  governedDecisionTypeLabel,
} from "../../lib/governedCompareRuntime";

const REVIEWABLE_DECISION_TYPES: CompareDecisionType[] = [
  "closest-technical-match",
  "architecture-alternative",
  "no-suitable-match",
];

function validEvidenceUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function DecisionQueueRow({
  item,
  reviewerDefault,
  onApproved,
}: {
  item: CompetitorDecisionQueueItem;
  reviewerDefault: string;
  onApproved: (item: CompetitorDecisionQueueItem, decisionType: string, sku: string | null) => void;
}) {
  const needsReviewedOverride = item.decisionType === "review-required";
  const reviewedTypes = item.canConfirmEquivalent
    ? (["confirmed-equivalent", ...REVIEWABLE_DECISION_TYPES] as CompareDecisionType[])
    : REVIEWABLE_DECISION_TYPES;
  const [reviewer, setReviewer] = useState(reviewerDefault);
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [choice, setChoice] = useState(needsReviewedOverride ? "" : "engine");
  const [overrideSku, setOverrideSku] = useState(item.wyrestormSku ?? "");
  const [overrideReason, setOverrideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const showsOverrideFields = choice !== "engine" && choice !== "";

  async function approve() {
    setMessage("");
    if (!reviewer.trim()) {
      setMessage("Enter the reviewer name before approving this decision.");
      return;
    }
    if (!validEvidenceUrl(evidenceUrl.trim())) {
      setMessage("Add a valid manufacturer or datasheet source URL.");
      return;
    }
    if (needsReviewedOverride && !choice) {
      setMessage("Select a supported reviewed decision type before approving.");
      return;
    }

    let reviewedOverride: CompareDecisionTargetOverride | undefined;
    if (showsOverrideFields) {
      const decisionType = choice as CompareDecisionType;
      const reason = overrideReason.trim();
      const targetSku =
        decisionType === "no-suitable-match"
          ? null
          : overrideSku.trim().toUpperCase() || null;
      if (!reason) {
        setMessage("Enter the reason for the reviewed decision.");
        return;
      }
      if (decisionType !== "no-suitable-match" && !targetSku) {
        setMessage("Enter the WyreStorm SKU for the reviewed decision type.");
        return;
      }
      reviewedOverride = { decisionType, wyrestormSku: targetSku, reason };
    }

    setBusy(true);
    try {
      const response = await approveCompetitorDecision({
        competitorManufacturer: item.competitorManufacturer,
        competitorSku: item.competitorSku,
        reviewer: reviewer.trim(),
        evidenceUrl: evidenceUrl.trim(),
        ...(reviewedOverride ? { reviewedOverride } : {}),
      });
      if (!response.ok) {
        setMessage(response.error || "The decision could not be approved.");
        return;
      }
      onApproved(
        item,
        reviewedOverride?.decisionType ?? item.decisionType,
        reviewedOverride ? reviewedOverride.wyrestormSku : item.wyrestormSku,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The decision could not be approved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className="wm-section-card wm-ui-section"
      data-review-status="pending"
      data-review-required={needsReviewedOverride ? "true" : undefined}
      aria-label={`${item.competitorManufacturer} ${item.competitorSku}`}
    >
      <header className="wm-data-table-card">
        <div>
          <h3>{item.competitorManufacturer} {item.competitorSku}</h3>
          <p>
            Engine decision: {governedDecisionTypeBaseLabel(item.decisionType as CompareDecisionType)}
            {item.wyrestormSku ? ` - ${item.wyrestormSku}` : ""}
            {" · "}
            {item.productClass || "Unknown class"} / {item.endpointRole || "unknown role"} / {item.transportClass || "unknown transport"}
          </p>
        </div>
        <span className="wm-status is-validate">Pending review</span>
      </header>

      <p className="wm-ui-copy">
        Max resolution: {item.maxResolution || "not recorded"} · Inputs: {item.inputCount ?? "not recorded"} · Routed outputs: {item.routedOutputCount ?? "not recorded"}
      </p>

      {needsReviewedOverride ? (
        <p className="wm-ui-copy">
          This row is held for technical review. A review-required decision cannot be approved as-is. Select a supported reviewed decision type and record the reason.
        </p>
      ) : null}

      {item.reviewedOverride ? (
        <p className="wm-ui-copy">
          Existing reviewed target: {governedDecisionTypeBaseLabel(item.reviewedOverride.decisionType)}
          {item.reviewedOverride.wyrestormSku ? ` - ${item.reviewedOverride.wyrestormSku}` : ""}.
          Reason: {item.reviewedOverride.reason}
        </p>
      ) : null}

      <div className="wm-form-grid">
        <label className="wm-field">
          Reviewer
          <input
            className="wm-input"
            value={reviewer}
            disabled={busy}
            onChange={(event) => setReviewer(event.target.value)}
            placeholder="Name of technical reviewer"
          />
        </label>
        <label className="wm-field">
          Manufacturer or datasheet source
          <input
            className="wm-input"
            value={evidenceUrl}
            disabled={busy}
            onChange={(event) => setEvidenceUrl(event.target.value)}
            placeholder="https://manufacturer.example/product"
          />
        </label>
        <label className="wm-field">
          Reviewed decision type
          <select
            className="wm-input"
            value={choice}
            disabled={busy}
            onChange={(event) => {
              const next = event.target.value;
              setChoice(next);
              if (next === "no-suitable-match") setOverrideSku("");
              else if (next !== "engine" && !overrideSku) setOverrideSku(item.wyrestormSku ?? "");
            }}
          >
            {!needsReviewedOverride ? (
              <option value="engine">Approve decision as recorded</option>
            ) : (
              <option value="">Select reviewed decision type…</option>
            )}
            {reviewedTypes.map((decisionType) => (
              <option key={decisionType} value={decisionType}>
                {governedDecisionTypeBaseLabel(decisionType)}
              </option>
            ))}
          </select>
        </label>
        {showsOverrideFields ? (
          <>
            <label className="wm-field">
              Reviewed WyreStorm SKU
              <input
                className="wm-input"
                value={overrideSku}
                disabled={busy || choice === "no-suitable-match"}
                onChange={(event) => setOverrideSku(event.target.value)}
                placeholder="e.g. SW-620-TX-W"
              />
            </label>
            <label className="wm-field">
              Reviewed decision reason
              <input
                className="wm-input"
                value={overrideReason}
                disabled={busy}
                onChange={(event) => setOverrideReason(event.target.value)}
                placeholder="Why this reviewed decision is correct"
              />
            </label>
          </>
        ) : null}
      </div>

      <div className="wm-data-row-actions">
        <button
          type="button"
          className="wm-button wm-button-primary"
          disabled={busy}
          onClick={() => void approve()}
        >
          {busy ? "Approving decision…" : choice !== "engine" ? "Approve reviewed decision" : "Approve decision"}
        </button>
      </div>
      {message ? <p className="wm-ui-copy" role="alert">{message}</p> : null}
    </article>
  );
}

export function CompetitorDecisionReviewQueue({
  reviewerDefault = "",
}: {
  reviewerDefault?: string;
}) {
  const [queue, setQueue] = useState<CompetitorDecisionQueueItem[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0 });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response: CompetitorDecisionQueueResponse = await fetchCompetitorDecisionQueue(100);
      if (!response.ok) {
        throw new Error(response.error || "Unable to load the compare decision review queue.");
      }
      setQueue(response.queue ?? []);
      setCounts({
        pending: response.pending ?? response.queue?.length ?? 0,
        approved: response.approved ?? 0,
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load the compare decision review queue.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleQueue = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return queue;
    return queue.filter((item) =>
      [
        item.competitorManufacturer,
        item.competitorSku,
        item.productClass,
        item.endpointRole,
        item.transportClass,
        item.decisionType,
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [queue, query]);

  function handleApproved(item: CompetitorDecisionQueueItem, decisionType: string, sku: string | null) {
    setQueue((current) => current.filter((entry) => entry.id !== item.id));
    setCounts((current) => ({
      pending: Math.max(0, current.pending - 1),
      approved: current.approved + 1,
    }));
    setMessage(
      `Approved ${item.competitorManufacturer} ${item.competitorSku}: ${governedDecisionTypeLabel(decisionType as CompareDecisionType)}${sku ? ` - ${sku}` : ""}. Recorded in the governed decision ledger.`,
    );
  }

  return (
    <section
      className="wm-section-card wm-ui-card"
      aria-label="Competitor decision review queue"
    >
      <header className="wm-data-catalogue-header">
        <div>
          <h2>Compare decision review queue</h2>
          <p>
            {counts.pending} pending · {counts.approved} approved. Only workspace admins can approve decisions. Approvals update the shared governed ledger used by Compare.
          </p>
        </div>
        <div>
          <button
            type="button"
            className="wm-button wm-button-secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            Refresh queue
          </button>
        </div>
      </header>

      <label className="wm-field">
        Search pending decisions
        <input
          className="wm-input"
          value={query}
          disabled={loading}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search manufacturer, SKU, class or transport"
        />
      </label>

      {message ? <p className="wm-ui-copy" role="status">{message}</p> : null}
      {error ? <p className="wm-ui-copy" role="alert">{error}</p> : null}
      {loading ? <p className="wm-ui-copy">Loading pending compare decisions…</p> : null}
      {!loading && !error && queue.length === 0 ? (
        <p className="wm-ui-copy">No pending compare decisions. Every governed decision is reviewed.</p>
      ) : null}
      {!loading && queue.length > 0 && visibleQueue.length === 0 ? (
        <p className="wm-ui-copy">No pending compare decisions match this search.</p>
      ) : null}
      {!loading && counts.pending > queue.length ? (
        <p className="wm-ui-copy">
          Showing the first {queue.length} of {counts.pending} pending decisions. Approve or refresh to load the next set.
        </p>
      ) : null}
      {!loading && visibleQueue.length > 0 ? (
        <div className="wm-form-grid">
          {visibleQueue.map((item) => (
            <DecisionQueueRow
              key={item.id}
              item={item}
              reviewerDefault={reviewerDefault}
              onApproved={handleApproved}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
