import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, ChevronDown, ChevronRight, AlertTriangle, RotateCcw, Download, Pencil, Trash2, X } from "lucide-react";
import governedTechnicalProfiles from "../../../../data/governance/wyrestorm-technical-profiles.json";
import { downloadBlob } from "../../lib/downloadBlob";
import { confirmGovernedProfile } from "../../api/wingmanApi";
import {
  governedProfileFieldApplicability,
  VERIFIED_EVIDENCE_WARN_AFTER_DAYS,
  VERIFIED_EVIDENCE_FAIL_AFTER_DAYS,
  verifiedEvidenceFreshnessFor,
  verifiedEvidenceFreshnessLabel,
  type EvidenceFreshnessState,
} from "../../lib/governedConfirmationBacklog";
import { confirmationGroupView, confirmationRowTagsForSku, type GroupingKind } from "../../lib/governedConfirmationBatches";
import { PagedItems } from "../PagedItems";
import { applyProfileAuditSuggestions, buildGovernedProfileAudit, isCableProfile } from "../../lib/governedProfileAudit";
import { loadProductIntelligenceDetail } from "../../lib/productIntelligenceIndexCache";
import { GuidedProfileAudit } from "./GuidedProfileAudit";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface GovernedProfile {
  [key: string]: unknown;
  sku: string;
  status?: string;
  productClass?: string;
  role?: string;
  productType?: string;
  transport?: string[];
  maxResolution?: string;
  ports?: Array<{
    count?: number;
    connector?: string;
    direction?: string;
    category?: string;
    detail?: string;
  }>;
  video?: string[];
  audio?: string[];
  usb?: string[];
  network?: string[];
  control?: string[];
  physical?: string[];
  power?: string[];
  specs?: Record<string, unknown>;
  inputCount?: number;
  outputCount?: number;
  dependencies?: string[];
  checks?: string[];
  warnings?: string[];
  evidence?: Array<{
    sourceType?: string;
    sourceUrl?: string;
    checkedAt?: string;
    excerpt?: string;
    reviewedOn?: string;
    reviewer?: string;
    note?: string;
  }>;
  verifiedBy?: string;
  verifiedAt?: string;
}



/* ------------------------------------------------------------------ */
/*  Data                                                               */
/* ------------------------------------------------------------------ */

const allProfiles: GovernedProfile[] =
  (governedTechnicalProfiles as { profiles?: GovernedProfile[] }).profiles ?? [];



/* ------------------------------------------------------------------ */
/*  Derived constants                                                  */
/* ------------------------------------------------------------------ */

const PRODUCT_CLASSES = Array.from(
  new Set(allProfiles.map((p) => p.productClass).filter(Boolean))
).sort() as string[];

const STATUSES = Array.from(
  new Set(allProfiles.map((p) => p.status).filter(Boolean))
).sort() as string[];

const profileOptions = (key: keyof GovernedProfile): string[] => Array.from(new Set(
  allProfiles.flatMap((profile) => {
    const value = profile[key];
    return Array.isArray(value) ? value : [value];
  }).filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
)).sort();

const ROLE_OPTIONS = profileOptions("role");
const PRODUCT_TYPE_OPTIONS = profileOptions("productType");
const TRANSPORT_OPTIONS = profileOptions("transport");
const RESOLUTION_OPTIONS = profileOptions("maxResolution");
const CONNECTOR_OPTIONS = Array.from(new Set(allProfiles.flatMap((profile) => profile.ports ?? []).map((port) => port.connector).filter((value): value is string => Boolean(value)))).sort();
const PORT_CATEGORY_OPTIONS = Array.from(new Set(allProfiles.flatMap((profile) => profile.ports ?? []).map((port) => port.category).filter((value): value is string => Boolean(value)))).sort();
const EVIDENCE_TYPE_OPTIONS = Array.from(new Set(allProfiles.flatMap((profile) => profile.evidence ?? []).map((item) => item.sourceType).filter((value): value is string => Boolean(value)))).sort();

const STRUCTURED_STRING_OPTIONS = allProfiles.reduce<Record<string, string[]>>((options, profile) => {
  for (const container of [profile.specs, profile.features] as Array<Record<string, unknown> | undefined>) {
    for (const [key, value] of Object.entries(container ?? {})) {
      if (typeof value !== "string" || !value.trim()) continue;
      options[key] = Array.from(new Set([...(options[key] ?? []), value])).sort();
    }
  }
  return options;
}, {});

const STATUS_ORDER: Record<string, number> = {
  "review-required": 0,
  "verified-with-warning": 1,
  verified: 2,
};

// Row provenance tags (R-batch + T-family chips) come from the groupings
// data, so the map is static for the life of the session - build it once and
// give memoized rows a stable lookup function as a module-level identity.
const rowTagsForSku = (sku: string) => confirmationRowTagsForSku(sku);

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function statusLabel(status?: string): string {
  if (status === "verified") return "Verified";
  if (status === "verified-with-warning") return "Warning";
  if (status === "review-required") return "Review required";
  return status ?? "Unknown";
}

function statusClass(status?: string): string {
  if (status === "verified") return "is-confirmed";
  if (status === "verified-with-warning") return "is-validate";
  return "is-pending";
}

function inputCount(profile: GovernedProfile): number {
  return (
    profile.ports?.filter((p) => p.direction === "input").reduce((s, p) => s + (p.count ?? 1), 0) ??
    0
  );
}

function outputCount(profile: GovernedProfile): number {
  return (
    profile.ports?.filter((p) => p.direction === "output").reduce((s, p) => s + (p.count ?? 1), 0) ??
    0
  );
}

type CapabilityListKey = "video" | "audio" | "usb" | "network" | "control" | "power";

function capabilityListApplicability(profile: GovernedProfile): Record<CapabilityListKey, boolean> {
  if (isCableProfile(profile)) {
    const applicable = new Set(buildGovernedProfileAudit(profile).rows.filter(({ state }) => state !== "N/A").map(({ key }) => key));
    return { video: applicable.has("maxResolution"), audio: false, usb: applicable.has("usb"), network: applicable.has("network"), control: false, power: applicable.has("power") };
  }
  const productClass = String(profile.productClass ?? "").toUpperCase();
  const role = String(profile.role ?? "").toLowerCase();
  const transport = (profile.transport ?? []).join(" ").toLowerCase();
  const ports = profile.ports ?? [];
  const has = (key: CapabilityListKey) => (profile[key] ?? []).length > 0 || ports.some((port) => port.category === key);
  const passive = /mount|bracket|rack|cable management|passive/.test(role);
  return {
    video: !["AUDIO", "CONTROL"].includes(productClass) && !passive && (has("video") || Boolean(profile.maxResolution) || /video|hdmi|hdbaset|camera|presentation|matrix|switcher|avoip|uc/.test(`${role} ${transport} ${productClass.toLowerCase()}`)),
    audio: !passive && (has("audio") || productClass === "AUDIO" || /audio|dante|microphone|speaker|amplifier|uc/.test(`${role} ${transport}`)),
    usb: !passive && (has("usb") || /usb|kvm|uc|camera/.test(`${role} ${transport}`)),
    network: !passive && (has("network") || ["AVOIP", "CONTROL"].includes(productClass) || /network|ethernet|dante|aes67|ndi|wireless|wi-fi|ip/.test(`${role} ${transport}`)),
    control: !passive && (has("control") || ["CONTROL", "MATRIX", "HDBASET", "AVOIP", "PRESENTATION", "SWITCHER"].includes(productClass) || /control|matrix|switcher|hdbaset|avoip/.test(`${role} ${transport}`)),
    power: governedProfileFieldApplicability(profile).power,
  };
}

function defaultPortCategory(profile: GovernedProfile): string {
  const productClass = String(profile.productClass ?? "").toUpperCase();
  if (productClass === "AUDIO") return "audio";
  if (productClass === "CONTROL") return "control";
  if (productClass === "AVOIP") return "network";
  if (productClass === "ACCESSORY") return "power";
  return "video";
}

/* ------------------------------------------------------------------ */
/*  CSV export                                                         */
/* ------------------------------------------------------------------ */

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

function profilesToCsv(profiles: GovernedProfile[]): string {
  const headers = [
    'SKU', 'Product Class', 'Status', 'Role', 'Product Type',
    'Transport', 'Resolution', 'Inputs', 'Outputs', 'Ports',
    'Video Features', 'Audio Features', 'USB', 'Network', 'Control',
    'Physical', 'Dependencies', 'Checks', 'Warnings',
    'Evidence Sources', 'Verified By', 'Verified At',
  ];

  const rows = profiles.map((p) => [
    p.sku,
    p.productClass ?? '',
    p.status ?? '',
    p.role ?? '',
    p.productType ?? '',
    (p.transport ?? []).join('; '),
    p.maxResolution ?? '',
    String(inputCount(p)),
    String(outputCount(p)),
    (p.ports ?? []).map((pt) => `${pt.count ?? 1}x${pt.connector} ${pt.direction}`).join('; '),
    (p.video ?? []).join('; '),
    (p.audio ?? []).join('; '),
    (p.usb ?? []).join('; '),
    (p.network ?? []).join('; '),
    (p.control ?? []).join('; '),
    (p.physical ?? []).join('; '),
    (p.dependencies ?? []).join('; '),
    (p.checks ?? []).join('; '),
    (p.warnings ?? []).join('; '),
    (p.evidence ?? []).map((e) => e.sourceType ?? '').filter(Boolean).join('; '),
    p.verifiedBy ?? '',
    p.verifiedAt ?? '',
  ].map(escapeCsv).join(','));

  return [headers.map(escapeCsv).join(','), ...rows].join('\n');
}

function downloadCsv(content: string, filename: string) {
  downloadBlob(new Blob([content], { type: 'text/csv;charset=utf-8;' }), filename);
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

const WORKING_COPY_KEY = "wingman:governed-profile-working-copy:v1";
type WorkingCopy = Record<string, GovernedProfile | null>;

function readWorkingCopy(key: string): WorkingCopy {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "{}");
    return Object.fromEntries(allProfiles.flatMap(({ sku }) => {
      const draft = saved?.[sku];
      return draft === null || draft?.sku === sku ? [[sku, draft]] : [];
    }));
  } catch { return {}; }
}

export function GovernedProfileBrowser({ reviewer = "ADMIN", workspaceId = "local" }: { reviewer?: string; workspaceId?: string }) {
  const workingCopyKey = `${WORKING_COPY_KEY}:${workspaceId}:${reviewer}`;
  const [workingCopy, setWorkingCopy] = useState(() => readWorkingCopy(workingCopyKey));
  const [publishedProfiles, setPublishedProfiles] = useState(allProfiles);
  const [workingCopyNotice, setWorkingCopyNotice] = useState("");
  const editor = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState<string>("");
  const [grouping, setGrouping] = useState<GroupingKind>("batches");
  const [groupsOpen, setGroupsOpen] = useState(() => window.innerWidth > 720);
  const [expandedSku, setExpandedSku] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState<GovernedProfile | null>(null);
  const [selectedSkus, setSelectedSkus] = useState<Set<string>>(new Set());
  const [preparingAudit, setPreparingAudit] = useState(false);
  const [auditNotice, setAuditNotice] = useState("");
  const [auditConflicts, setAuditConflicts] = useState<Set<string>>(new Set());
  const [onlyAuditConflicts, setOnlyAuditConflicts] = useState(false);
  const [freshnessFilter, setFreshnessFilter] = useState<"" | EvidenceFreshnessState>("");
  const profiles = useMemo(() => publishedProfiles.flatMap((profile) => {
    const draft = workingCopy[profile.sku];
    return draft === null ? [] : [draft ?? profile];
  }), [publishedProfiles, workingCopy]);
  const changedCount = Object.keys(workingCopy).length;

  useEffect(() => {
    try {
      if (changedCount) sessionStorage.setItem(workingCopyKey, JSON.stringify(workingCopy));
      else sessionStorage.removeItem(workingCopyKey);
      setWorkingCopyNotice("");
    } catch {
      setWorkingCopyNotice("This browser could not keep the working copy. Download JSON before leaving this page.");
    }
  }, [changedCount, workingCopy, workingCopyKey]);

  const isEditing = Boolean(editingProfile);
  useEffect(() => {
    if (isEditing) editor.current?.showModal?.();
  }, [isEditing]);

  const groupView = useMemo(() => {
    const view = confirmationGroupView(grouping);
    const published = new Map(publishedProfiles.map((profile) => [profile.sku, profile]));
    const workingSkus = new Set(profiles.map((profile) => profile.sku));
    const signed = (sku: string) => published.get(sku)?.status === "verified" && Boolean(published.get(sku)?.verifiedBy);
    return {
      groups: view.groups.map((group) => {
        const skus = group.skus.filter((sku) => workingSkus.has(sku));
        const verifiedCount = skus.filter(signed).length;
        return { ...group, skus, verifiedCount, awaitingCount: skus.length - verifiedCount };
      }),
      ungrouped: view.ungrouped.filter(({ sku }) => workingSkus.has(sku) && !signed(sku)),
    };
  }, [grouping, profiles, publishedProfiles]);
  const batchScope = groupView.groups.find((group) => group.id === batchFilter);



  const filtered = useMemo(() => {
    let list = profiles;

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((p) => {
        const blob = [
          p.sku,
          p.role,
          p.productType,
          p.productClass,
          p.maxResolution,
          ...(p.transport ?? []),
          ...(p.video ?? []),
          ...(p.audio ?? []),
        ]
          .join(" ")
          .toLowerCase();
        return blob.includes(q);
      });
    }

    if (classFilter) {
      list = list.filter((p) => p.productClass === classFilter);
    }

    if (statusFilter) {
      list = list.filter((p) => p.status === statusFilter);
    }

    if (freshnessFilter) {
      list = list.filter((p) => verifiedEvidenceFreshnessFor(p) === freshnessFilter);
    }

    if (batchScope || batchFilter === "ungrouped") {
      const batchSkus = new Set(batchScope?.skus ?? groupView.ungrouped.map(({ sku }) => sku));
      list = list.filter((p) => batchSkus.has(p.sku));
    }
    if (onlyAuditConflicts) list = list.filter(({ sku }) => auditConflicts.has(sku));

    return [...list].sort((a, b) => {
      const sa = STATUS_ORDER[a.status ?? ""] ?? 9;
      const sb = STATUS_ORDER[b.status ?? ""] ?? 9;
      if (sa !== sb) return sa - sb;
      return a.sku.localeCompare(b.sku);
    });
  }, [query, classFilter, statusFilter, freshnessFilter, batchScope, batchFilter, groupView, profiles, onlyAuditConflicts, auditConflicts]);

  const toggleSelect = useCallback((sku: string) => {
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku); else next.add(sku);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      const allSelected = filtered.every(({ sku }) => prev.has(sku));
      for (const { sku } of filtered) {
        if (allSelected) next.delete(sku); else next.add(sku);
      }
      return next;
    });
  }, [filtered]);

  /** Bulk update status for selected profiles. Persists to audit log + downloadable JSON. */
  const bulkUpdateStatus = useCallback((newStatus: string) => {
    const now = new Date();
    const timestamp = now.toISOString();
    const skusChanged = Array.from(selectedSkus);

    setWorkingCopy((current) => ({ ...current, ...Object.fromEntries(profiles
      .filter(({ sku }) => selectedSkus.has(sku))
      .map((profile) => [profile.sku, { ...profile, status: newStatus }])) }));

    // Record audit entry in localStorage
    try {
      const auditKey = "wingman:governed-profile-audit";
      const existing: Array<Record<string, unknown>> = JSON.parse(localStorage.getItem(auditKey) ?? "[]");
      existing.push({
        timestamp,
        action: "bulk-status-update",
        newStatus,
        skus: skusChanged,
        count: skusChanged.length,
      });
      // Keep last 200 entries
      localStorage.setItem(auditKey, JSON.stringify(existing.slice(-200)));
    } catch { /* localStorage unavailable */ }

    setSelectedSkus(new Set());
  }, [profiles, selectedSkus]);

  const exportCsv = useCallback(() => {
    const csv = profilesToCsv(filtered);
    const timestamp = new Date().toISOString().slice(0, 10);
    downloadCsv(csv, `wyrestorm-governed-profiles-${timestamp}.csv`);
  }, [filtered]);

  function exportJson() {
    const timestamp = new Date().toISOString();
    const payload = { ...governedTechnicalProfiles, updatedAt: timestamp, profiles };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `wyrestorm-technical-profiles-${timestamp.slice(0, 10)}.json`);
  }

  async function prepareSelectedAudits() {
    const selected = profiles.filter(({ sku }) => selectedSkus.has(sku));
    setPreparingAudit(true);
    setAuditNotice(`Checking manufacturer evidence for ${selected.length} selected profiles…`);
    const results: Array<{ draft: GovernedProfile; conflicts: boolean; hasSource: boolean }> = [];
    for (let offset = 0; offset < selected.length; offset += 4) {
      const group = await Promise.all(selected.slice(offset, offset + 4).map(async (profile) => {
        const evidence = await loadProductIntelligenceDetail(profile.sku).catch(() => null);
        const audit = buildGovernedProfileAudit(profile, evidence);
        return { draft: applyProfileAuditSuggestions(profile, audit), conflicts: audit.rows.some(({ state }) => state === "Conflict"), hasSource: !!audit.sourceUrl };
      }));
      results.push(...group);
    }
    const drafts = results.filter(({ draft }, index) => draft !== selected[index]);
    setWorkingCopy((current) => ({ ...current, ...Object.fromEntries(drafts
      .filter(({ draft }) => current[draft.sku] === workingCopy[draft.sku])
      .map(({ draft }) => [draft.sku, draft])) }));
    const conflicts = results.filter((result) => result.conflicts).length;
    const withoutSource = results.filter((result) => !result.hasSource).length;
    setAuditConflicts(new Set(results.filter(({ conflicts }) => conflicts).map(({ draft }) => draft.sku)));
    setAuditNotice(`${drafts.length} evidence drafts prepared. ${conflicts} profiles have conflicting claims. ${withoutSource} lack an exact source capture.`);
    setPreparingAudit(false);
  }

  function resetFilters() {
    setQuery("");
    setClassFilter("");
    setStatusFilter("");
    setFreshnessFilter("");
    setBatchFilter("");
    setOnlyAuditConflicts(false);
  }

  const hasFilters = Boolean(query || classFilter || statusFilter || freshnessFilter || batchFilter || onlyAuditConflicts);
  const selectedMatches = filtered.filter(({ sku }) => selectedSkus.has(sku)).length;

  const classCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of profiles) {
      const cls = p.productClass ?? "OTHER";
      counts[cls] = (counts[cls] ?? 0) + 1;
    }
    return counts;
  }, [profiles]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of profiles) {
      const s = p.status ?? "unknown";
      counts[s] = (counts[s] ?? 0) + 1;
    }
    return counts;
  }, [profiles]);

  // Evidence-freshness lanes over the confirmed backlog: a human-verified
  // profile still ages, and its official-page evidence can go stale or rot.
  // Same thresholds the CI gate enforces, so the dashboard and the gate can
  // never disagree on which profiles need a refresh pass.
  const freshnessCounts = useMemo(() => {
    const counts: Record<string, number> = { stale: 0, expired: 0 };
    for (const p of profiles) {
      const lane = verifiedEvidenceFreshnessFor(p);
      if (lane) counts[lane] += 1;
    }
    return counts as Record<EvidenceFreshnessState, number>;
  }, [profiles]);

  const toggleStatusFilter = useCallback((status: string) => {
    setStatusFilter((current) => current === status ? "" : status);
    setFreshnessFilter("");
  }, []);
  const startEditing = useCallback((profile: GovernedProfile) => {
    setExpandedSku(null);
    setEditingProfile({ ...profile });
  }, []);

  const startEditingSku = useCallback((sku: string) => {
    const profile = profiles.find((candidate) => candidate.sku === sku);
    if (profile) startEditing(profile);
  }, [profiles, startEditing]);

  const toggleRowSku = useCallback((sku: string) => {
    setExpandedSku((current) => current === sku ? null : sku);
  }, []);

  const saveEditedProfile = useCallback(() => {
    if (!editingProfile) return;
    setWorkingCopy((current) => ({ ...current, [editingProfile.sku]: editingProfile }));
    setEditingProfile(null);
  }, [editingProfile]);

  // Sku-keyed and written with functional updates so its identity never
  // changes — otherwise every dialog keystroke (which updates editingProfile)
  // would re-render the whole 206-row table through this callback prop.
  const deleteProfile = useCallback((sku: string) => {
    if (!window.confirm(`Delete governed profile ${sku} from this working set?`)) return;
    setWorkingCopy((current) => ({ ...current, [sku]: null }));
    setSelectedSkus((current) => {
      const next = new Set(current);
      next.delete(sku);
      return next;
    });
    setExpandedSku((current) => (current === sku ? null : current));
    setEditingProfile((current) => (current?.sku === sku ? null : current));
  }, []);


  return (
    <section className="wm-governed-browser" aria-label="Governed profiles">
      <div className="wm-governed-summary" aria-label="Profile review status">
        <div className="wm-governed-summary-count">
          <strong>{profiles.length}</strong><span>Governed profiles</span>
        </div>
        <div className="wm-governed-summary-detail">
          <strong>{statusCounts.verified ?? 0}</strong><span>Verified</span>
        </div>
        {(["review-required", "verified-with-warning"] as const).map((status) => (
          <button type="button" className="wm-governed-summary-filter" key={status}
            aria-label={`Filter by ${statusLabel(status)} status (${statusCounts[status] ?? 0} profiles)`}
            aria-pressed={statusFilter === status} onClick={() => toggleStatusFilter(status)}>
            <strong>{statusCounts[status] ?? 0}</strong>{" "}<span>{status === "review-required" ? "Review required" : "Warnings"}</span>
          </button>
        ))}
        {(["stale", "expired"] as const).filter((lane) => freshnessCounts[lane] > 0).map((lane) => (
          <button type="button" className="wm-governed-summary-filter" key={lane}
            aria-label={`Filter by ${verifiedEvidenceFreshnessLabel(lane)} status (${freshnessCounts[lane]} profiles)`}
            aria-pressed={freshnessFilter === lane}
            onClick={() => { setStatusFilter(""); setFreshnessFilter((current) => current === lane ? "" : lane); }}>
            <strong>{freshnessCounts[lane]}</strong>{" "}<span>{verifiedEvidenceFreshnessLabel(lane)}</span>
          </button>
        ))}
      </div>

      <aside className="wm-governed-batches" role="group" aria-label="Confirmation triage groups">
        <details open={groupsOpen} onToggle={(event) => setGroupsOpen(event.currentTarget.open)}>
        <summary>Review groups</summary>
        <div className="wm-governed-batches__toggle" role="group" aria-label="Group profiles by">
          {(["batches", "families"] as const).map((kind) => (
            <button type="button" className="wm-governed-batches__toggle-option" key={kind}
              aria-pressed={grouping === kind}
              onClick={() => { setGrouping(kind); setBatchFilter(""); }}>
              {kind === "batches" ? "Reviewer batches" : "Product families"}
            </button>
          ))}
        </div>
        <div className="wm-governed-batch-list">
          {groupView.groups.map((group) => (
            <button key={group.id} type="button" className="wm-governed-batch"
              aria-pressed={batchFilter === group.id} title={group.scope}
              onClick={() => setBatchFilter((current) => current === group.id ? "" : group.id)}>
              <span className="wm-governed-batch__id">{group.id}</span>{" "}
              <span className="wm-governed-batch__count">
                {group.awaitingCount > 0 ? `${group.awaitingCount} awaiting · ` : ""}{group.verifiedCount} confirmed
                {group.unknownSkus.length > 0 ? ` · ${group.unknownSkus.length} unknown` : ""}
              </span>
            </button>
          ))}
          {groupView.ungrouped.length > 0 ? (
            <button type="button" className="wm-governed-batch" aria-pressed={batchFilter === "ungrouped"}
              onClick={() => setBatchFilter((current) => current === "ungrouped" ? "" : "ungrouped")}>
              <span className="wm-governed-batch__id">—</span>{" "}
              <span className="wm-governed-batch__count">{groupView.ungrouped.length} ungrouped</span>
            </button>
          ) : null}
        </div>
        </details>
      </aside>

      <div className="wm-governed-results wm-data-table-card wm-section-card">
        <header>
          <div>
            <h2>{batchScope ? `${batchScope.skus.length} governed profiles in ${batchScope.id}`
              : batchFilter === "ungrouped" ? "Ungrouped profiles" : "Technical profiles"}</h2>
            {batchScope ? <p>{batchScope.scope}</p> : null}
          </div>
          <div className="wm-governed-downloads">
            <button type="button" className="wm-button wm-button-secondary" onClick={exportCsv} disabled={!filtered.length}
              title="Download matching profiles as CSV"><Download aria-hidden="true" /> Export CSV</button>
            <button type="button" className="wm-button wm-button-secondary" onClick={exportJson}
              title="Download the full working copy"><Download aria-hidden="true" /> Download JSON</button>
          </div>
        </header>
        <div className="wm-governed-toolbar">
          <label>
            <span>Search profiles</span>
            <span className="wm-data-search"><Search aria-hidden="true" />
              <input aria-label="Search governed profiles" placeholder="SKU, role, transport or resolution" value={query} onChange={(event) => setQuery(event.target.value)} />
            </span>
          </label>
          <label>
            <span>Product class</span>
            <select aria-label="Product class filter" value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
              <option value="">All classes</option>
              {PRODUCT_CLASSES.map((cls) => <option key={cls} value={cls}>{cls} ({classCounts[cls] ?? 0})</option>)}
            </select>
          </label>
          <label>
            <span>Review status</span>
            <select aria-label="Status filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setFreshnessFilter(""); }}>
              <option value="">All statuses</option>
              {STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)} ({statusCounts[status] ?? 0})</option>)}
            </select>
          </label>
        </div>
        <div className="wm-governed-results-bar">
          <span role="status">{filtered.length} of {profiles.length} profiles{freshnessFilter ? ` · ${verifiedEvidenceFreshnessLabel(freshnessFilter)}` : ""}</span>
          {hasFilters ? <button type="button" onClick={resetFilters}>Clear filters</button> : null}
        </div>
        <div className="wm-governed-working-note">
          <p role="status">{workingCopyNotice || (changedCount > 0
            ? `${changedCount} working-copy change${changedCount === 1 ? "" : "s"} kept in this browser tab. Use Download JSON to take them with you.`
            : "Use Edit to review a SKU. Apply edits to a working copy and download them as JSON.")}</p>
          {changedCount > 0 ? <button type="button" className="wm-button wm-button-secondary"
            onClick={() => { if (window.confirm("Discard all changes in this working copy?")) setWorkingCopy({}); }}>
            Discard working copy
          </button> : null}
        </div>
        {auditNotice ? <div className="wm-governed-working-note">
          <p role="status">{auditNotice}</p>
          {auditConflicts.size > 0 ? <button type="button" className="wm-button wm-button-secondary" aria-pressed={onlyAuditConflicts}
            onClick={() => { resetFilters(); setOnlyAuditConflicts(!onlyAuditConflicts); }}>Show conflicts</button> : null}
        </div> : null}
        {selectedSkus.size > 0 ? (
          <div className="wm-governed-bulk-bar">
            <strong>{selectedSkus.size} selected{selectedMatches < selectedSkus.size ? ` (${selectedSkus.size - selectedMatches} outside these filters)` : ""}</strong>
            <div className="wm-governed-bulk-actions">
              <button type="button" className="wm-button wm-button-primary" disabled={preparingAudit} onClick={() => void prepareSelectedAudits()}>
                {preparingAudit ? "Preparing drafts…" : "Prepare evidence drafts"}
              </button>
              <button type="button" className="wm-button wm-button-secondary" onClick={() => bulkUpdateStatus("verified-with-warning")}>
                <AlertTriangle aria-hidden="true" /> Draft warning
              </button>
              <button type="button" className="wm-button wm-button-secondary" onClick={() => bulkUpdateStatus("review-required")}>
                <RotateCcw aria-hidden="true" /> Draft review required
              </button>
              <button type="button" className="wm-button wm-button-secondary" onClick={() => setSelectedSkus(new Set())}>Clear selection</button>
            </div>
          </div>
        ) : null}
        {filtered.length ? (
          <PagedItems items={filtered} pageSize={12} resetKey={JSON.stringify([query, classFilter, statusFilter, freshnessFilter, batchFilter, grouping, onlyAuditConflicts])}>
            {(pageProfiles) => (
              <div className="wm-data-table-scroll">
                <table className="wm-governed-table">
                  <thead><tr>
                    <th scope="col" className="wm-governed-select">
                      <input type="checkbox" aria-label="Select all matching profiles"
                        checked={selectedMatches === filtered.length}
                        ref={(input) => { if (input) input.indeterminate = selectedMatches > 0 && selectedMatches < filtered.length; }}
                        onChange={toggleSelectAll} />
                    </th>
                    <th scope="col">Product</th>
                    <th scope="col">Review</th>
                    <th scope="col" className="wm-governed-technical-column">Transport</th>
                    <th scope="col" className="wm-governed-technical-column">Video / I/O</th>
                    <th scope="col" className="wm-governed-actions-heading">Actions</th>
                  </tr></thead>
                  <tbody>{pageProfiles.map((profile) => (
                    <ProfileRow key={profile.sku} profile={profile} isExpanded={expandedSku === profile.sku}
                      isSelected={selectedSkus.has(profile.sku)} isDraft={Boolean(workingCopy[profile.sku])}
                      onToggle={toggleRowSku} onSelect={toggleSelect} onEdit={startEditingSku} onDelete={deleteProfile} />
                  ))}</tbody>
                </table>
              </div>
            )}
          </PagedItems>
        ) : <p className="wm-governed-empty">No profiles match. <button type="button" onClick={resetFilters}>Show all profiles</button></p>}
      </div>
      {editingProfile ? (
        <dialog ref={editor} className="wm-governed-editor-workspace" aria-labelledby="governed-editor-title"
          open={typeof HTMLDialogElement.prototype.showModal === "undefined"}
          onCancel={(event) => { event.preventDefault(); setEditingProfile(null); }}
          onClick={(event) => { if (event.target === event.currentTarget) setEditingProfile(null); }}>
          <header>
            <div className="wm-governed-editor-workspace-title">
              <h2 id="governed-editor-title">{editingProfile.sku}</h2>
              <p>{editingProfile.productType || editingProfile.role || "Product profile"}</p>
            </div>
            <button type="button" className="wm-button wm-button-secondary" aria-label="Close editor" onClick={() => setEditingProfile(null)}><X aria-hidden="true" /></button>
          </header>
          <div className="wm-governed-editor-workspace-body">
            <ProfileEditor profile={editingProfile} reviewer={reviewer} onChange={setEditingProfile}
              onSave={saveEditedProfile}
              publishedProfile={publishedProfiles.find((profile) => profile.sku === editingProfile.sku)}
              onConfirmed={(confirmation) => {
                setPublishedProfiles((current) => current.map((candidate) => candidate.sku === editingProfile.sku ? {
                  ...candidate, status: "verified", verifiedBy: confirmation.verifiedBy, verifiedAt: confirmation.verifiedAt,
                  confirmedFields: confirmation.fields,
                  evidence: [...(candidate.evidence ?? []), { sourceType: "manufacturer", sourceUrl: confirmation.sourceUrl, reviewedOn: confirmation.verifiedAt.slice(0, 10), reviewer: confirmation.verifiedBy }],
                } : candidate));
                setEditingProfile(null);
              }} />
          </div>
        </dialog>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Profile row (expandable)                                           */
/* ------------------------------------------------------------------ */

// A dialog edit types into this table's parent state; without memoization
// every keystroke re-rendered all 206 rows and made the dialog sluggish in
// jsdom (a measured test-suite flake source).
const ProfileRow = memo(function ProfileRow({
  profile,
  isExpanded,
  isSelected,
  isDraft,
  onToggle,
  onSelect,
  onEdit,
  onDelete,
}: {
  profile: GovernedProfile;
  isExpanded: boolean;
  isSelected: boolean;
  isDraft: boolean;
  onToggle: (sku: string) => void;
  onSelect: (sku: string) => void;
  onEdit: (sku: string) => void;
  onDelete: (sku: string) => void;
}) {
  const inp = profile.inputCount ?? inputCount(profile);
  const out = profile.outputCount ?? outputCount(profile);
  const freshness = verifiedEvidenceFreshnessFor(profile);
  const tags = rowTagsForSku(profile.sku);

  return (
    <>
      <tr className="wm-governed-row">
        <td className="wm-governed-select">
          <input type="checkbox" aria-label={`Select ${profile.sku}`} checked={isSelected} onChange={() => onSelect(profile.sku)} />
        </td>
        <td className="wm-governed-product">
          <button type="button" className="wm-governed-expand" aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${profile.sku} details`} onClick={() => onToggle(profile.sku)}>
            {isExpanded ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
            <strong>{profile.sku}</strong>
          </button>
          <small>{profile.role}</small>
          {tags.length > 0 ? <span className="wm-governed-row-tags" title="Reviewer batch and product family">
            {tags.map((tag) => <span key={tag.kind + tag.id} className="wm-governed-row-tag">{tag.id}</span>)}
          </span> : null}
        </td>
        <td>
          <span className={`wm-status ${statusClass(profile.status)}`}>{statusLabel(profile.status)}</span>
          {freshness || isDraft ? (
            <span className="wm-governed-row-tags">
              {freshness ? <span className="wm-governed-row-tag wm-governed-freshness" data-freshness={freshness}
                title={freshness === "expired"
                  ? `Evidence is ${VERIFIED_EVIDENCE_FAIL_AFTER_DAYS}+ days old or undated`
                  : `Evidence is ${VERIFIED_EVIDENCE_WARN_AFTER_DAYS}+ days old`}>
                {verifiedEvidenceFreshnessLabel(freshness)}
              </span> : null}
              {isDraft ? <span className="wm-governed-draft-tag">Working copy</span> : null}
            </span>
          ) : null}
        </td>
        <td className="wm-governed-technical-column"><small>{profile.transport?.join(", ") || "—"}</small></td>
        <td className="wm-governed-technical-column">
          <small>{profile.maxResolution || "—"}</small>
          {inp || out ? <small>{inp} in / {out} out</small> : null}
        </td>
        <td>
          <div className="wm-governed-row-actions">
            <button type="button" className="wm-button wm-button-secondary"
              onClick={() => onEdit(profile.sku)} aria-label={`Edit ${profile.sku}`}>
              <Pencil aria-hidden="true" /><span>Edit</span>
            </button>
            <button type="button" className="wm-button wm-button-secondary is-delete"
              onClick={() => onDelete(profile.sku)} aria-label={`Delete ${profile.sku}`}
              title={`Remove ${profile.sku} from the working copy`}><Trash2 aria-hidden="true" /></button>
          </div>
        </td>
      </tr>
      {isExpanded ? (
        <tr className="wm-governed-detail-row">
          <td colSpan={6}>
            <div className="wm-governed-detail">
              <div className="wm-governed-detail-grid">
                <div>
                  <h4>Product type</h4>
                  <p>{profile.productType || "—"}</p>
                </div>
                <div><h4>Class</h4><p>{profile.productClass || "—"}</p></div>
                <div>
                  <h4>Transport</h4>
                  <p>{profile.transport?.join(", ") || "—"}</p>
                </div>
                <div>
                  <h4>Resolution</h4>
                  <p>{profile.maxResolution || "—"}</p>
                </div>
                {inp || out ? <div><h4>Inputs and outputs</h4><p>{inp} in / {out} out</p></div> : null}

              </div>



              {profile.ports && profile.ports.length > 0 ? (
                <div className="wm-governed-detail-ports">
                  <h4>Ports ({profile.ports.length})</h4>
                  <div className="wm-governed-port-list">
                    {profile.ports.map((port, i) => (
                      <span key={i} className="wm-governed-port-chip">
                        {port.count ?? 1}× {port.connector}
                        <small>{port.direction}</small>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {profile.video && profile.video.length > 0 ? (
                <div>
                  <h4>Video</h4>
                  <div className="wm-governed-tag-list">
                    {profile.video.map((v, i) => (
                      <span key={i} className="wm-governed-tag">{v}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              {profile.audio && profile.audio.length > 0 ? (
                <div>
                  <h4>Audio</h4>
                  <div className="wm-governed-tag-list">
                    {profile.audio.map((a, i) => (
                      <span key={i} className="wm-governed-tag">{a}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              {profile.network && profile.network.length > 0 ? (
                <div>
                  <h4>Network</h4>
                  <div className="wm-governed-tag-list">
                    {profile.network.map((n, i) => (
                      <span key={i} className="wm-governed-tag">{n}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              {profile.control && profile.control.length > 0 ? (
                <div>
                  <h4>Control</h4>
                  <div className="wm-governed-tag-list">
                    {profile.control.map((c, i) => (
                      <span key={i} className="wm-governed-tag">{c}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              {profile.evidence && profile.evidence.length > 0 ? (
                <div className="wm-governed-detail-evidence">
                  <h4>Evidence ({profile.evidence.length} sources)</h4>
                  <p className="wm-governed-evidence-meta">
                    {profile.verifiedBy ? `Verified by ${profile.verifiedBy}` : "No reviewer"}
                    {profile.verifiedAt
                      ? ` on ${profile.verifiedAt.slice(0, 10)}`
                      : ""}
                  </p>
                  <ul className="wm-governed-evidence-list">
                    {profile.evidence.map((source, index) => (
                      <li key={`${source.sourceUrl ?? source.sourceType ?? "evidence"}-${index}`}>
                        <strong>{source.sourceType ?? "Source"}</strong>
                        {source.sourceUrl ? (
                          <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                            {source.sourceUrl}
                          </a>
                        ) : null}
                        {source.reviewedOn || source.reviewer ? (
                          <small>
                            {source.reviewedOn ? `Reviewed ${source.reviewedOn}` : ""}
                            {source.reviewedOn && source.reviewer ? " by " : ""}
                            {source.reviewer ?? ""}
                          </small>
                        ) : null}
                        {source.note ? <p>{source.note}</p> : null}
                        {source.excerpt ? <blockquote>{source.excerpt}</blockquote> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {profile.checks && profile.checks.length > 0 ? (
                <div>
                  <h4>Checks</h4>
                  <ul className="wm-governed-checks">
                    {profile.checks.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
});

type SignedProfileReview = { verifiedAt: string; verifiedBy: string; fields: string[]; sourceUrl: string };

function ProfileEditor({ profile, publishedProfile, reviewer, onChange, onSave, onConfirmed }: {
  profile: GovernedProfile;
  publishedProfile?: GovernedProfile;
  reviewer: string;
  onChange: (profile: GovernedProfile) => void;
  onSave: () => void;
  onConfirmed: (review: SignedProfileReview) => void;
}) {
  const update = (patch: Partial<GovernedProfile>) => onChange({ ...profile, ...patch });
  const applicable = governedProfileFieldApplicability(profile);
  const [initial] = useState(profile);
  const [capture, setCapture] = useState<Record<string, unknown> | null | undefined>();
  useEffect(() => {
    let active = true;
    void loadProductIntelligenceDetail(profile.sku).catch(() => null).then((result) => { if (active) setCapture(result); });
    return () => { active = false; };
  }, [profile.sku]);
  const audit = useMemo(() => buildGovernedProfileAudit(profile, capture), [profile, capture]);
  const publishedHasConflict = publishedProfile && buildGovernedProfileAudit(publishedProfile, capture).rows.some(({ state }) => state === "Conflict");
  const canReview = publishedProfile && (publishedProfile.status !== "verified" || !publishedProfile.verifiedBy);
  return (
    <div className="wm-governed-editor" aria-label={`Edit ${profile.sku} profile`}>
      <GuidedProfileAudit audit={audit} pending={capture === undefined}
        onApply={() => onChange(applyProfileAuditSuggestions(profile, audit))}
        onResolve={(field) => onChange(applyProfileAuditSuggestions(profile, audit, field))} />
      <div className="wm-governed-editor-actions">
        <p>Save changes to the working copy. Download JSON for governance review.</p>
        <button type="button" className="wm-button wm-button-secondary" onClick={onSave} disabled={profile === initial}>Apply edit</button>
      </div>
      {canReview && publishedHasConflict ? <p className="wm-profile-audit-notice">Resolve conflicts in the published profile before signing it.</p> : null}
      {canReview && !publishedHasConflict && capture !== undefined ? (
        <details className="wm-profile-audit-more">
          <summary>Sign published review</summary>
          <AdminProfileConfirmation profile={publishedProfile} reviewer={reviewer} onConfirmed={onConfirmed} />
        </details>
      ) : null}
      <details className="wm-profile-audit-more">
      <summary>Advanced profile editor</summary>
      <div className="wm-governed-editor-grid">
        <label>SKU<input value={profile.sku} readOnly aria-readonly="true" /></label>
        <GovernedOptionInput label="Role" value={profile.role ?? ""} options={ROLE_OPTIONS} onChange={(role) => update({ role })} />
        <GovernedOptionInput label="Product type" value={profile.productType ?? ""} options={PRODUCT_TYPE_OPTIONS} onChange={(productType) => update({ productType })} />
        <label>Class<select value={profile.productClass ?? ""} onChange={(event) => update({ productClass: event.target.value })}>{PRODUCT_CLASSES.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Status<select value={profile.status ?? ""} onChange={(event) => update({ status: event.target.value })}>{STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label>
        <label>Transport<input value={profile.transport?.join(", ") ?? ""} readOnly aria-readonly="true" title="Edit transport using the governed selector below" /></label>
        {audit.rows.some(({ key, state }) => key === "maxResolution" && state !== "N/A") ? <GovernedOptionInput label="Resolution" value={profile.maxResolution ?? ""} options={RESOLUTION_OPTIONS} onChange={(maxResolution) => update({ maxResolution })} /> : null}
        {applicable["routed-io"] && !isCableProfile(profile) ? <><label>Input count<input type="number" min="0" value={profile.inputCount ?? ""} onChange={(event) => update({ inputCount: event.target.value === "" ? undefined : Number(event.target.value) })} /></label><label>Output count<input type="number" min="0" value={profile.outputCount ?? ""} onChange={(event) => update({ outputCount: event.target.value === "" ? undefined : Number(event.target.value) })} /></label></> : null}
        <label>Verified by<input value={profile.verifiedBy ?? ""} readOnly /></label>
        <label>Verified at<input value={profile.verifiedAt ?? ""} readOnly /></label>
      </div>
      <p className="wm-governed-editor-applicability">Only fields applicable to this product class and role are shown.</p>
      <FullProfileRecordEditor profile={profile} onChange={onChange} />
      </details>
    </div>
  );
}

function GovernedOptionInput({ label, value, options, onChange, idSuffix = "profile" }: { label: string; value: string; options: string[]; onChange: (value: string) => void; idSuffix?: string }) {
  const listId = `governed-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${idSuffix}-options`;
  return <label>{label}<input list={listId} value={value} onChange={(event) => onChange(event.target.value)} /><datalist id={listId}>{options.map((option) => <option key={option} value={option} />)}</datalist></label>;
}

function GovernedMultiValueField({ label, values, options, onChange }: { label: string; values: string[]; options: string[]; onChange: (values: string[]) => void }) {
  const remaining = options.filter((option) => !values.includes(option));
  return <div className="wm-governed-multi-value"><span>{label}</span><div>{values.map((value) => <button type="button" key={value} title={`Remove ${value}`} onClick={() => onChange(values.filter((candidate) => candidate !== value))}>{value}<b aria-hidden="true">×</b></button>)}</div><select aria-label={`Add ${label}`} value="" onChange={(event) => { if (event.target.value) onChange([...values, event.target.value]); }}><option value="">Add governed option…</option>{remaining.map((option) => <option key={option} value={option}>{option}</option>)}</select></div>;
}

function listItems(value: string) {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

function ProfileListInput({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (items: string[]) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft((current) => listItems(current).join("\n") === value ? current : value);
  }, [value]);
  return <textarea aria-label={label} disabled={disabled} placeholder={disabled ? "Not applicable" : "Enter one item per line"}
    value={draft} onChange={(event) => { setDraft(event.target.value); onChange(listItems(event.target.value)); }} />;
}

function FullProfileRecordEditor({ profile, onChange }: { profile: GovernedProfile; onChange: (profile: GovernedProfile) => void }) {
  const [json, setJson] = useState(() => JSON.stringify(profile, null, 2));
  const [message, setMessage] = useState("");
  const capabilityApplicability = capabilityListApplicability(profile);
  const cable = isCableProfile(profile);
  const cableIdentity = [profile.role, profile.productType, ...(profile.transport ?? [])].join(" ");
  const transportOptions = cable ? TRANSPORT_OPTIONS.filter((value) => {
    if (/wall.plate|matrix|exten|kvm/i.test(value)) return false;
    if (/usb[ -]?c\b/i.test(cableIdentity)) return /^usb(?:\s*[234]|[ -]?c\b|$)/i.test(value);
    if (/usb/i.test(cableIdentity)) return /^usb(?:\s*[234]|[ -]?a\b|$)/i.test(value);
    if (/hdmi/i.test(cableIdentity)) return /^hdmi(?:\s+[12]\.|$)/i.test(value);
    return Boolean(profile.transport?.includes(value));
  }) : TRANSPORT_OPTIONS;

  useEffect(() => {
    setJson(JSON.stringify(profile, null, 2));
  }, [profile]);

  function applyFullRecord() {
    try {
      const parsed = JSON.parse(json) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setMessage("The full record must be a JSON object.");
        return;
      }
      const next = parsed as GovernedProfile;
      if (next.sku !== profile.sku) {
        setMessage(`SKU identity is protected. Keep sku as ${profile.sku}.`);
        return;
      }
      onChange(next);
      setMessage("Full record validated. Choose Apply edit to keep the changes in this working set.");
    } catch (error) {
      setMessage(error instanceof Error ? `Invalid JSON: ${error.message}` : "Invalid JSON.");
    }
  }

  const listFields: Array<[keyof GovernedProfile, string]> = [
    ["transport", "Transport"], ["video", "Video capabilities"], ["audio", "Audio capabilities"],
    ["usb", "USB capabilities"], ["network", "Network"], ["control", "Control"], ["power", "Power"],
    ["physical", "Physical"], ["dependencies", "Dependencies"], ["compatibleFamilies", "Compatible families"],
    ["checks", "Review checks"], ["warnings", "Warnings"], ["confirmedFields", "Confirmed fields"],
  ];
  const updatePort = (index: number, patch: Partial<NonNullable<GovernedProfile["ports"]>[number]>) => onChange({ ...profile, ports: (profile.ports ?? []).map((port, current) => current === index ? { ...port, ...patch } : port) });
  const updateEvidence = (index: number, patch: Partial<NonNullable<GovernedProfile["evidence"]>[number]>) => onChange({ ...profile, evidence: (profile.evidence ?? []).map((item, current) => current === index ? { ...item, ...patch } : item) });

  return <div className="wm-governed-record-form">
    <section className="wm-governed-record-section">
      <h4>Capabilities and review data</h4>
      <p>Enter one item per line. Empty lines are removed when the record is saved.</p>
      <div className="wm-governed-record-list-grid">{listFields.map(([key, label]) => {
        if (key === "transport") return <GovernedMultiValueField key={key} label={label} values={profile.transport ?? []} options={transportOptions} onChange={(transport) => onChange({ ...profile, transport })} />;
        const governedKey = key as CapabilityListKey;
        const isCapability = ["video", "audio", "usb", "network", "control", "power"].includes(String(key));
        const applicable = !isCapability || capabilityApplicability[governedKey];
        return <label key={String(key)} className={applicable ? "" : "is-not-applicable"}>{label}{!applicable ? <small>N/A for this product type</small> : null}
          <ProfileListInput label={`${label} for ${profile.sku}`} disabled={!applicable}
            value={applicable && Array.isArray(profile[key]) ? (profile[key] as unknown[]).map(String).join("\n") : ""}
            onChange={(items) => onChange({ ...profile, [key]: items })} />
        </label>;
      })}</div>
    </section>

    <section className="wm-governed-record-section">
      <h4>Structured specifications</h4>
      <p>Edit nested specification objects independently; each container validates before updating the record.</p>
      <div className="wm-governed-structured-grid">
        {(["specs", "features", "chroma"] as const).map((key) => <StructuredRecordField key={key} label={key === "specs" ? "Specifications" : key === "features" ? "Features" : "Chroma"} value={profile[key] ?? {}} onApply={(value) => onChange({ ...profile, [key]: value })} />)}
      </div>
    </section>

    {!cable ? <section className="wm-governed-record-section">
      <div className="wm-governed-record-section-heading"><div><h4>Ports and connectors</h4><p>Review counts, direction, signal category, connector and source detail.</p></div><button type="button" className="wm-btn" onClick={() => onChange({ ...profile, ports: [...(profile.ports ?? []), { count: 1, connector: "", direction: "input", category: defaultPortCategory(profile), detail: "" }] })}>Add port</button></div>
      <div className="wm-governed-repeaters">{(profile.ports ?? []).map((port, index) => <fieldset key={index}><legend>Port {index + 1}</legend>
        <label>Count<input type="number" min="0" value={port.count ?? 1} onChange={(event) => updatePort(index, { count: Number(event.target.value) })} /></label>
        <GovernedOptionInput label="Connector" idSuffix={`port-${index}`} value={port.connector ?? ""} options={CONNECTOR_OPTIONS} onChange={(connector) => updatePort(index, { connector })} />
        <label>Direction<select value={port.direction ?? ""} onChange={(event) => updatePort(index, { direction: event.target.value })}><option value="">Not specified</option><option value="input">Input</option><option value="output">Output</option><option value="bidirectional">Bidirectional</option></select></label>
        <GovernedOptionInput label="Category" idSuffix={`port-${index}`} value={port.category ?? ""} options={PORT_CATEGORY_OPTIONS} onChange={(category) => updatePort(index, { category })} />
        <label className="is-wide">Detail<input value={port.detail ?? ""} onChange={(event) => updatePort(index, { detail: event.target.value })} /></label>
        <button type="button" className="wm-btn wm-btn--ghost is-remove" onClick={() => onChange({ ...profile, ports: (profile.ports ?? []).filter((_, current) => current !== index) })}>Remove port</button>
      </fieldset>)}</div>
    </section> : null}

    <section className="wm-governed-record-section">
      <div className="wm-governed-record-section-heading"><div><h4>Evidence and reviewer trail</h4><p>Every source remains attached to the governed record.</p></div><button type="button" className="wm-btn" onClick={() => onChange({ ...profile, evidence: [...(profile.evidence ?? []), { sourceType: "manufacturer", sourceUrl: "", reviewedOn: "", reviewer: "", note: "" }] })}>Add evidence</button></div>
      <div className="wm-governed-repeaters">{(profile.evidence ?? []).map((item, index) => <fieldset key={index}><legend>Evidence {index + 1}</legend>
        <GovernedOptionInput label="Source type" idSuffix={`evidence-${index}`} value={item.sourceType ?? ""} options={EVIDENCE_TYPE_OPTIONS} onChange={(sourceType) => updateEvidence(index, { sourceType })} />
        <label className="is-wide">Source URL<input type="url" value={item.sourceUrl ?? ""} onChange={(event) => updateEvidence(index, { sourceUrl: event.target.value })} /></label>
        <label>Reviewed on<input type="date" value={item.reviewedOn ?? ""} onChange={(event) => updateEvidence(index, { reviewedOn: event.target.value })} /></label>
        <label>Reviewer<input value={item.reviewer ?? ""} onChange={(event) => updateEvidence(index, { reviewer: event.target.value })} /></label>
        <label className="is-wide">Note<textarea value={item.note ?? ""} onChange={(event) => updateEvidence(index, { note: event.target.value })} /></label>
        <button type="button" className="wm-btn wm-btn--ghost is-remove" onClick={() => onChange({ ...profile, evidence: (profile.evidence ?? []).filter((_, current) => current !== index) })}>Remove evidence</button>
      </fieldset>)}</div>
    </section>

    <details className="wm-governed-full-record">
      <summary>Advanced JSON and unrecognised fields</summary>
      <p>The form above writes back to this complete JSON object. Advanced edits remain available for nested specifications and future fields.</p>
      <textarea aria-label={`Full record JSON for ${profile.sku}`} value={json} onChange={(event) => { setJson(event.target.value); setMessage(""); }} spellCheck={false} />
      <div className="wm-governed-full-record-actions"><button type="button" className="wm-btn" onClick={applyFullRecord}>Validate full record</button><button type="button" className="wm-btn wm-btn--ghost" onClick={() => { setJson(JSON.stringify(profile, null, 2)); setMessage(""); }}>Reset JSON</button></div>
      {message ? <p className="wm-governed-full-record-message" role="status">{message}</p> : null}
    </details>
  </div>;
}

function StructuredRecordField({ label, value, onApply }: { label: string; value: unknown; onApply: (value: unknown) => void }) {
  const [draft, setDraft] = useState(() => JSON.stringify(value, null, 2));
  const [error, setError] = useState("");
  useEffect(() => setDraft(JSON.stringify(value, null, 2)), [value]);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const updateEntry = (key: string, next: unknown, remove = false) => {
      const updated = { ...record };
      if (remove) delete updated[key]; else updated[key] = next;
      onApply(updated);
    };
    return <div className="wm-governed-structured-field wm-governed-structured-field--guided">
      <h5>{label}</h5>
      <p>Use governed choices where available. N/A removes a field that does not apply to this SKU.</p>
      <div className="wm-governed-guided-values">{Object.entries(record).map(([key, entry]) => {
        const fieldLabel = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (character) => character.toUpperCase());
        if (typeof entry === "boolean") return <label key={key}>{fieldLabel}<select aria-label={`${label} ${fieldLabel}`} value={entry ? "yes" : "no"} onChange={(event) => event.target.value === "na" ? updateEntry(key, undefined, true) : updateEntry(key, event.target.value === "yes")}><option value="yes">Yes</option><option value="no">No</option><option value="na">N/A</option></select></label>;
        if (typeof entry === "number") return <label key={key}>{fieldLabel}<input aria-label={`${label} ${fieldLabel}`} type="number" min="0" value={entry} onChange={(event) => updateEntry(key, Number(event.target.value))} /></label>;
        if (typeof entry === "string" && (STRUCTURED_STRING_OPTIONS[key]?.length ?? 0) > 1) return <GovernedOptionInput key={key} label={fieldLabel} idSuffix={`${label}-${key}`} value={entry} options={STRUCTURED_STRING_OPTIONS[key]} onChange={(next) => updateEntry(key, next)} />;
        return <label key={key}>{fieldLabel}<input aria-label={`${label} ${fieldLabel}`} value={typeof entry === "string" ? entry : JSON.stringify(entry)} onChange={(event) => updateEntry(key, event.target.value)} /></label>;
      })}</div>
      {Object.keys(record).length === 0 ? <p className="wm-governed-guided-empty">No governed values apply to this SKU.</p> : null}
    </div>;
  }
  return <div className="wm-governed-structured-field">
    <label>{label}<textarea aria-label={`${label} JSON`} value={draft} onChange={(event) => { setDraft(event.target.value); setError(""); }} spellCheck={false} /></label>
    <button type="button" className="wm-btn wm-btn--ghost" onClick={() => { try { onApply(JSON.parse(draft)); setError(""); } catch { setError(`${label} must be valid JSON.`); } }}>Apply {label.toLowerCase()}</button>
    {error ? <small role="alert">{error}</small> : null}
  </div>;
}

const POWER_SPEC_KEYS = ["poe", "poh", "poc", "internalPsu", "externalPsu", "powerSupply"];

function confirmableFields(profile: GovernedProfile): Array<{ id: string; label: string; value: string }> {
  const fields: Array<{ id: string; label: string; value: string }> = [];
  const applicable = governedProfileFieldApplicability(profile);
  if (applicable["max-resolution"] && profile.maxResolution?.trim()) fields.push({ id: "max-resolution", label: "Max resolution", value: profile.maxResolution });
  const inputs = profile.inputCount ?? inputCount(profile);
  const outputs = profile.outputCount ?? outputCount(profile);
  if (applicable["routed-io"] && (inputs || outputs)) fields.push({ id: "routed-io", label: "Routed I/O", value: `${inputs} in / ${outputs} out` });
  const power = (profile.power ?? []).filter(Boolean).join(" · ") || POWER_SPEC_KEYS.map((key) => profile.specs?.[key]).find((value) => value)?.toString() || "";
  if (applicable.power && power) fields.push({ id: "power", label: "Power", value: power });
  if (fields.length === 0) fields.push({ id: "profile-scope", label: "Profile scope / N/A fields", value: [profile.productClass, profile.role].filter(Boolean).join(" · ") });
  return fields;
}

function AdminProfileConfirmation({ profile, reviewer, onConfirmed }: { profile: GovernedProfile; reviewer: string; onConfirmed: (review: SignedProfileReview) => void }) {
  const fields = confirmableFields(profile);
  const [selected, setSelected] = useState(() => new Set(fields.map((field) => field.id)));
  const defaultEvidence = [...(profile.evidence ?? [])].reverse().find((item) => item.sourceUrl)?.sourceUrl;
  const [evidenceUrl, setEvidenceUrl] = useState(typeof defaultEvidence === "string" ? defaultEvidence : "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function confirmReview() {
    if (!evidenceUrl.trim()) { setMessage("Add the manufacturer or datasheet source used for this review."); return; }
    if (selected.size === 0) { setMessage("Confirm at least one applicable field."); return; }
    setSaving(true);
    setMessage("");
    try {
      const result = await confirmGovernedProfile({ sku: profile.sku, verifiedBy: reviewer, confirmedFields: [...selected], evidenceUrl: evidenceUrl.trim() });
      if (!result.ok) { setMessage(result.error || "Confirmation was rejected."); return; }
      onConfirmed({ verifiedAt: result.verifiedAt || new Date().toISOString(), verifiedBy: result.verifiedBy || reviewer,
        fields: result.confirmedFields ?? [...selected], sourceUrl: evidenceUrl.trim() });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Confirmation failed.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="wm-governed-confirm" aria-label={`Confirm review for ${profile.sku}`}>
    <h4>Administrator review</h4>
    <p>Signed as <strong>{reviewer}</strong>. Verify the published values against the source below. Working-copy edits are separate.</p>
    <div className="wm-governed-confirm-fields">{fields.map((field) => <label key={field.id}>
      <input type="checkbox" aria-label={`Confirm ${field.label}`} checked={selected.has(field.id)} onChange={() => setSelected((current) => { const next = new Set(current); if (next.has(field.id)) next.delete(field.id); else next.add(field.id); return next; })} />
      <span><strong>{field.label}</strong><small>{field.value}</small></span>
    </label>)}</div>
    <label className="wm-governed-confirm-source">Manufacturer or datasheet source<input type="url" value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} placeholder="https://wyrestorm.com/product/..." /></label>
    <button type="button" className="wm-button wm-button-primary" disabled={saving} onClick={() => void confirmReview()}>{saving ? "Confirming…" : "Confirm review and mark verified"}</button>
    {message ? <p role="alert">{message}</p> : null}
  </section>;
}

export default GovernedProfileBrowser;
