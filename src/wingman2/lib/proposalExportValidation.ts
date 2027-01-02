import { networkBandwidth } from "./networkBandwidth";
import { buildingRouteConflicts, projectTopologyTechnicalChecks, topologyServicePathFinder } from "./projectTopologyReview";
/**
 * ProposalExportValidation — Gates proposal export on connection reach, power,
 * USB and port checks plus chain completeness.
 *
 * Connection checks come from the shared connection validator so each route is
 * checked against its own devices, ports and length. Returns a list of blockers
 * that must be resolved before allowing DOCX/PDF generation. Non-blocking
 * warnings are also returned for informational purposes.
 */
import type {
  DiscoveryConversationItem,
  StoredProductSelection,
} from "../data/projectStore";
import type { SalesBomRow } from "./salesReadiness";
import { lifecycleCannotBeQuoted } from "./selectedProductLifecycle";
import { resolveProductLifecycle } from "./wyrestormProductLifecycle";
import { wallSurveyDisplayCount, wallSurveyGapText, wallSurveyGaps } from "./wallSurvey";
import { WALL_ENTRY_SENTENCE_NAME } from "./wallEntry";
import { wallTransportPlan, wallTransportRequirements, type WallTransportLink } from "./videowallTransport";
import {
  HDBT_DISPLAY_RUN_LIMIT_METRES,
  quotedHdbtDisplayReceiverRow,
  type DisplayReceiverRow,
} from "./hdbtDisplayReceiver";
import type { WallRequirements } from "./videowallOptions";
import { buildNetworkHdChainAssurance, networkHdFamily } from "./productChainValidation";
import { roomRouteReviewFor, roomRouteReviewIssues } from "./roomRouteReview";
import { buildConnectionAssuranceItems, type ConnectionAssuranceItem } from "./recommendedConnectionValidation";
import {
  normaliseProjectTopology,
  type ProjectConnectionService,
  type ProjectDevice,
} from "./projectTopology";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Every kind of check this gate can raise, as a runtime list as well as a type.
 *
 * The list exists at runtime so `npm run check:export-validation-domains` can
 * ask each domain for the test that proves it, which a type alone cannot be
 * read back from. Adding a check therefore means adding its domain here, where
 * the guard from the module's own test file — and its own registry — meet.
 */
export const EXPORT_VALIDATION_DOMAINS = [
  "reach",
  "power",
  "chain",
  "signal-path",
  "lifecycle",
  "discovery",
  "transport",
  "display-run",
  "survey",
] as const;

export type ExportValidationDomain = (typeof EXPORT_VALIDATION_DOMAINS)[number];

/**
 * The one blocker a dependency prompt raises.
 *
 * Named here so every surface that can clear one — the wizard's gate, the
 * project record and a template's own schedule — looks for the row it offers
 * the answer for rather than matching its own copy of the string.
 */
export const DEPENDENCY_PROMPT_BLOCKER_ID = "chain-tbc-dependencies";

export type ExportValidationBlocker = {
  id: string;
  domain: ExportValidationDomain;
  severity: "blocker" | "warning";
  sku?: string;
  message: string;
  fix: string;
};

export type ExportValidationResult = {
  /** Export may proceed when no blocker remains; warnings stay visible. */
  allowed: boolean;
  /** True only when every blocker and every open/unproven check is cleared. */
  engineeringReady: boolean;
  blockers: ExportValidationBlocker[];
  warnings: ExportValidationBlocker[];
  /** Warning-level checks that still leave the engineering design unproven. */
  openChecks: ExportValidationBlocker[];
  summary: string;
};

// ─── Signal Requirement Path Validation ──────────────────────────────────────

function findRequirementPath(
  topology: ReturnType<typeof normaliseProjectTopology>,
  deviceById: Map<string, ProjectDevice>,
  requirement: { fromDeviceId: string; fromUnit: number; toDeviceId: string; toUnit: number },
  service: ProjectConnectionService,
  modeId: string | undefined,
  requireConfirmed: boolean,
): boolean {
  return Boolean(topologyServicePathFinder(topology, deviceById)(
    requirement.fromDeviceId, requirement.fromUnit, requirement.toDeviceId, requirement.toUnit,
    service, modeId, requireConfirmed,
  ));
}

/**
 * Every explicitly recorded source-to-destination path must be served by a
 * directed, unit-specific chain of connections carrying each required service.
 * Operating modes scope which connections may be used. A path that exists only
 * through assumed or unknown connections is open, not proven. Wingman never
 * infers all-to-all routing to fill a missing chain.
 */
function validateSignalRequirementPaths(topology: unknown): ExportValidationBlocker[] {
  const normalized = normaliseProjectTopology(topology);
  const requirements = normalized.signalRequirements ?? [];
  if (!requirements.length) return [];
  const deviceById = new Map(normalized.devices.map((device) => [device.id, device]));
  const modes = normalized.operatingModes ?? [];
  const validUnit = (device: ProjectDevice | undefined, unit: number) => Boolean(
    device && Number.isInteger(unit) && unit >= 1 && unit <= device.quantity,
  );
  const unitLabel = (device: ProjectDevice | undefined, fallbackId: string, unit: number) =>
    `${device?.name ?? fallbackId}${device && device.quantity > 1 ? ` unit ${unit}` : ""}`;
  const slug = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "-");
  const blockers: ExportValidationBlocker[] = [];

  for (const requirement of requirements) {
    const from = deviceById.get(requirement.fromDeviceId);
    const to = deviceById.get(requirement.toDeviceId);
    const fromLabel = unitLabel(from, requirement.fromDeviceId, requirement.fromUnit);
    const toLabel = unitLabel(to, requirement.toDeviceId, requirement.toUnit);
    if (!from || !to || !validUnit(from, requirement.fromUnit) || !validUnit(to, requirement.toUnit)) {
      blockers.push({
        id: `signal-path-${slug(requirement.id)}-invalid-unit`,
        domain: "signal-path",
        severity: "blocker",
        message: `Required signal path ${requirement.id} (${fromLabel} → ${toLabel}) refers to equipment or a physical unit that is not in the room inventory.`,
        fix: "Record the source and destination units in the room equipment and topology, then connect them with directed route segments.",
      });
      continue;
    }
    if (from.id === to.id && requirement.fromUnit === requirement.toUnit) {
      blockers.push({
        id: `signal-path-${slug(requirement.id)}-same-unit`,
        domain: "signal-path",
        severity: "blocker",
        message: `Required signal path ${requirement.id} starts and ends on ${fromLabel}; a source-to-destination path must connect different physical units.`,
        fix: "Choose a different destination unit for this required path, or remove the requirement if it is not a real route.",
      });
      continue;
    }
    if (!requirement.services.length) {
      blockers.push({
        id: `signal-path-${slug(requirement.id)}-missing-service`,
        domain: "signal-path",
        severity: "blocker",
        message: `Required signal path ${requirement.id} (${fromLabel} → ${toLabel}) does not record which service it must carry.`,
        fix: "Choose at least one service (video, audio, USB, network or control) for this required path.",
      });
      continue;
    }
    const requestedModes = requirement.operatingModeIds?.length
      ? requirement.operatingModeIds
      : modes.map((mode) => mode.id);
    const modeOptions: Array<{ id?: string; name: string }> = requestedModes.length
      ? requestedModes.map((id) => ({ id, name: modes.find((mode) => mode.id === id)?.name ?? id }))
      : [{ name: "" }];
    for (const mode of modeOptions) {
      if (mode.id && !modes.some((entry) => entry.id === mode.id)) {
        blockers.push({
          id: `signal-path-${slug(requirement.id)}-${slug(mode.id)}-unknown-mode`,
          domain: "signal-path",
          severity: "blocker",
          message: `Required signal path ${requirement.id} (${fromLabel} → ${toLabel}) names operating mode “${mode.name}”, which is not recorded in this room design.`,
          fix: "Record the operating mode or correct the required path's mode selection before issuing the design.",
        });
        continue;
      }
      for (const service of requirement.services) {
        const modeSuffix = mode.id ? `-${slug(mode.id)}` : "";
        const serviceSuffix = `-${slug(service)}`;
        const pathId = `signal-path-${slug(requirement.id)}${modeSuffix}${serviceSuffix}`;
        const anyPath = findRequirementPath(normalized, deviceById, requirement, service, mode.id, false);
        if (!anyPath) {
          blockers.push({
            id: `${pathId}-missing`,
            domain: "signal-path",
            severity: "blocker",
            message: `No recorded directed route carries ${service} from ${fromLabel} to ${toLabel}${mode.name ? ` in ${mode.name}` : ""}.`,
            fix: `Add or correct the unit-specific route segments carrying ${service} for this path, or change the required signal path. Wingman does not infer all-to-all routing.`,
          });
          continue;
        }
        const confirmedPath = findRequirementPath(normalized, deviceById, requirement, service, mode.id, true);
        if (!confirmedPath) {
          blockers.push({
            id: `${pathId}-unconfirmed`,
            domain: "signal-path",
            severity: "warning",
            message: `A route carries ${service} from ${fromLabel} to ${toLabel}${mode.name ? ` in ${mode.name}` : ""}, but it relies on a connection that is assumed or unknown rather than confirmed.`,
            fix: `Confirm every connection on this ${service} route (or record a confirmed alternative path) before treating the design as engineering-ready.`,
          });
        }
      }
    }
  }
  return blockers;
}

// ─── Chain Completeness Validation ────────────────────────────────────────────

function validateChainCompleteness(
  products: StoredProductSelection[],
  bomRows: SalesBomRow[],
): ExportValidationBlocker[] {
  const blockers: ExportValidationBlocker[] = [];

  // Check for TX without RX. Standalone wireless presentation switchers carry
  // a TX token but terminate on local displays, so they need no receiver.
  const localWirelessSwitchers = new Set([
    "SW-220-TX-W", "SW-620-TX-W", "SW-620L-TX-W", "SW-640L-TX-W", "SW-660-TX-W",
  ]);
  const conventionalProducts = products.filter(p => !networkHdFamily(p.sku ?? ""));
  const txProducts = conventionalProducts.filter((p) => {
    const sku = p.sku?.toUpperCase() ?? "";
    return (sku.includes("-TX") || sku.includes("TX")) && !localWirelessSwitchers.has(sku);
  });
  const rxProducts = conventionalProducts.filter((p) =>
    p.sku?.toUpperCase().includes("-RX") || p.sku?.toUpperCase().includes("RX"),
  );

  if (txProducts.length > 0 && rxProducts.length === 0) {
    blockers.push({
      id: "chain-tx-without-rx",
      domain: "chain",
      severity: "blocker",
      message: `${txProducts.length} transmitter(s) selected but no receiver(s). Each TX needs a matching RX.`,
      fix: "Add the matching receiver(s) for each transmitter.",
    });
  }

  // Check for matrix without outputs
  const matrixProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("MX-") || p.category?.toLowerCase().includes("matrix"),
  );
  const extenderProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("-TX") || p.sku?.toUpperCase().includes("-RX"),
  );

  if (matrixProducts.length > 0 && extenderProducts.length === 0) {
    blockers.push({
      id: "chain-matrix-no-outputs",
      domain: "chain",
      severity: "warning",
      message: "Matrix switcher selected but no extenders. Confirm displays are within direct HDMI distance.",
      fix: "Add HDBaseT or AVoIP extenders if displays are beyond 10m.",
    });
  }

  // Check for UC device without camera
  const ucProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("UC") || p.category?.toLowerCase().includes("uc"),
  );
  const cameraProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("CAM") || p.category?.toLowerCase().includes("camera"),
  );

  if (ucProducts.length > 0 && cameraProducts.length === 0) {
    blockers.push({
      id: "chain-uc-no-camera",
      domain: "chain",
      severity: "warning",
      message: "UC device selected but no camera. Confirm the UC device has a built-in camera or add one.",
      fix: "Add a WyreStorm camera or confirm the UC device has an integrated camera.",
    });
  }

  // Check for amplifier without speakers
  const ampProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("AMP") || p.category?.toLowerCase().includes("amplifier"),
  );
  const speakerProducts = products.filter((p) =>
    p.sku?.toUpperCase().includes("SPK") || p.category?.toLowerCase().includes("speaker"),
  );

  if (ampProducts.length > 0 && speakerProducts.length === 0) {
    blockers.push({
      id: "chain-amp-no-speakers",
      domain: "chain",
      severity: "warning",
      message: "Amplifier selected but no speakers. Confirm speakers are provided by others or add them.",
      fix: "Add speakers or mark them as 'by others' in the BOM.",
    });
  }

  // Check for missing dependencies — TBC SKU rows block; Validate (BY-OTHERS) rows warn.
  const tbcRows = bomRows.filter((row) => row.sku?.startsWith("TBC-"));
  if (tbcRows.length > 0) {
    blockers.push({
      id: DEPENDENCY_PROMPT_BLOCKER_ID,
      domain: "chain",
      severity: "blocker",
      message: `${tbcRows.length} BOM row(s) are still placeholders (TBC). Resolve these before export.`,
      fix: "Replace TBC placeholders with actual products or confirm they are by-others.",
    });
  }
  const byOthersRows = bomRows.filter((row) => (row.sku?.startsWith("BY-OTHERS") || row.type === "Validate") && !row.sku?.startsWith("TBC-"));
  if (byOthersRows.length > 0) {
    blockers.push({
      id: "chain-by-others-scope",
      domain: "chain",
      severity: "warning",
      message: `${byOthersRows.length} BY-OTHERS item(s) included in scope. Confirm supply responsibility before issuing.`,
      fix: "Confirm by-others items with the customer or their integrator.",
    });
  }

  return blockers;
}

// ─── Lifecycle Validation ─────────────────────────────────────────────────────

/*
 * A selected product the governed lifecycle record says must not be quoted.
 *
 * Lifecycle is a property of the product record (the business list entry: its
 * status, the successor that replaced it, an admin block), not something the
 * technical spec carries, so the check reads `resolveProductLifecycle` — the
 * one record that answers "may this SKU be quoted today?". Asking the
 * technical-data resolver instead read a bare SKU string as an empty product,
 * so its warnings were never lifecycle warnings and this check could not fire.
 *
 * A cable or an unlisted SKU is not a lifecycle failure: cables are quoted, and
 * a by-others or not-yet-governed line is the chain check's business. Only a
 * discontinued, do-not-spec or admin-blocked SKU, or one a current product
 * replaced, stops the document.
 */
function validateLifecycle(products: StoredProductSelection[]): ExportValidationBlocker[] {
  const blockers: ExportValidationBlocker[] = [];

  for (const product of products) {
    const lifecycle = resolveProductLifecycle(product.sku);
    const supersededBy = lifecycle.supersededBy?.trim() || "";

    if (!lifecycleCannotBeQuoted(lifecycle)) continue;

    blockers.push({
      id: `lifecycle-${product.sku}`,
      domain: "lifecycle",
      severity: "blocker",
      sku: product.sku,
      message: lifecycle.note,
      fix: supersededBy
        ? `Quote ${supersededBy} instead, or confirm with WyreStorm that ${product.sku} is still supplied.`
        : `Replace ${product.sku} with a current product, or confirm with WyreStorm that it can still be supplied, before issuing.`,
    });
  }

  return blockers;
}

// ─── Discovery Conversation Validation ────────────────────────────────────────

// Rows kept "as a note only" in the guided interview never map to a governed
// answer — the exact string buildDiscoveryConversation writes when no option
// was selected. Those captures cannot be presented as a settled requirement,
// so they remain explicit open details in the document.
const NOTE_ONLY_ANSWER = "Captured note only";

function validateDiscoveryConversation(
  conversation?: DiscoveryConversationItem[],
): ExportValidationBlocker[] {
  const blockers: ExportValidationBlocker[] = [];
  const rows = conversation ?? [];
  if (rows.length === 0) return blockers;

  // Keep note-only captures visible when they have not mapped to a governed
  // answer — the customer wording is captured, but the requirement itself is
  // still open; it does not require a separate approval step.
  for (const row of rows) {
    if (row.answer === NOTE_ONLY_ANSWER) {
      blockers.push({
        id: `discovery-note-only-${row.stepId}`,
        domain: "discovery",
        severity: "warning",
        message: `Discovery row “${row.question}” is captured as a note only and remains an open design detail.`,
        fix: "Keep the customer's wording in the brief; add a structured answer when the detail is known.",
      });
    }
  }

  // Review pass: every other open row (answered but not yet confirmed with
  // the customer) surfaces as a warning so the pre-export review sees the
  // whole open trail, not just the hard blockers.
  const openRows = rows.filter(
    (row) => row.answer !== NOTE_ONLY_ANSWER && row.confirmed !== true,
  );
  if (openRows.length > 0) {
    blockers.push({
      id: "discovery-open-rows",
      domain: "discovery",
      severity: "warning",
      message: `${openRows.length} discovery conversation row${openRows.length === 1 ? "" : "s"} ${openRows.length === 1 ? "is" : "are"} still marked “to be confirmed” with the customer.`,
      fix: "These details remain labelled as unconfirmed in the document; update them when more information is available.",
    });
  }

  // Low-confidence pass: rows captured from a partial keyword-only match are
  // recorded as "verify before quote" in the exports and surface here as a
  // warning so the pre-export review sees that an answer may have been a
  // guess, not a settled customer requirement.
  const lowRows = rows.filter(
    (row) => row.answer !== NOTE_ONLY_ANSWER && row.confidence === "low",
  );
  if (lowRows.length > 0) {
    blockers.push({
      id: "discovery-low-confidence",
      domain: "discovery",
      severity: "warning",
      message: `${lowRows.length} discovery answer${lowRows.length === 1 ? " was" : "s were"} captured from a low-confidence (partial) match — verify before quote.`,
      fix: "Re-verify the low-confidence rows with the customer in Discovery before sign-off so no guess reaches the quote.",
    });
  }

  return blockers;
}

// ─── Wall Transport Validation ────────────────────────────────────────────────

/**
 * The cable path an over-limit link has to be rebuilt on, in the words an
 * installer can act on. Every fix states the limit the run has to meet, so a
 * rep can see whether shortening, an active cable or another hop is enough.
 */
function transportFix(link: WallTransportLink): string {
  const limit = `${link.limitMetres} m`;
  if (link.cable.includes("loop-through")) {
    return `Shorten this panel-to-panel hop to ${limit}, or insert a fibre extender between these two panels.`;
  }
  if (link.cable.includes("fibre extender")) {
    return `Add a second fibre extender hop so each span is ${limit} or less.`;
  }
  if (link.cable.startsWith("Cat6A")) {
    return `Add a fibre segment or an intermediate switch so this drop is ${limit} or less.`;
  }
  return `Use an active or fibre HDMI cable on this link, or bring the run to ${limit} or less.`;
}

/**
 * Over-limit wall runs as named blockers. A link measured on site names its own
 * run and cable, so the rep knows which end to rebuild; a link sitting exactly
 * on its limit is a warning, because it still fits but leaves no headroom.
 */
export function wallTransportBlockers(
  requirements: WallRequirements | null | undefined,
): ExportValidationBlocker[] {
  // A summary saved before the layout answers existed has no costable run, so
  // it cannot be blocked for one either.
  const usable = wallTransportRequirements(requirements);
  if (!usable) return [];
  const blockers: ExportValidationBlocker[] = [];
  for (const link of wallTransportPlan(usable).allLinks) {
    if (link.status === "ok") continue;
    // A measured run is what the survey found; an allowance is only the design's
    // assumption, and the sentence has to say which one broke the limit.
    const run = link.basis === "measured"
      ? `measured ${link.runMetres} m run`
      : `design allowance of ${link.runMetres} m`;
    if (link.status === "limit") {
      blockers.push({
        id: `transport-${link.id}`,
        domain: "transport",
        severity: "blocker",
        message: `${link.label} cannot carry its run: the ${run} on ${link.cable} at ${link.resolution} exceeds the ${link.limitMetres} m limit.`,
        fix: transportFix(link),
      });
      continue;
    }
    blockers.push({
      id: `transport-watch-${link.id}`,
      domain: "transport",
      severity: "warning",
      message: link.networkTimingCheck
        ? `${link.label} needs an endpoint check for ${link.resolution} over 1GbE.`
        : `${link.label} sits on its transport limit: the ${run} on ${link.cable} at ${link.resolution} is at the ${link.limitMetres} m limit.`,
      fix: link.networkTimingCheck ?? `${transportFix(link)} Confirm the specified cable before issue.`,
    });
  }
  return blockers;
}

/**
 * A display link measured beyond the longest HDBaseT receiver's rating.
 *
 * The receiver is the part the document quotes, so a room measured past its
 * rating cannot issue: the receiver alone does not close the link, and the
 * schedule would present a part that cannot do the job as though it could. The
 * reason on the receiver row says the same thing, but a sentence a rep can read
 * past is not a stop — this is what holds the document.
 *
 * The clearing change is a measured span (a mid-span repeater or a fibre
 * extender pair, so the receiver serves the run it is rated for) or a shorter
 * run, and the template page applies the span change from the blocker itself
 * (`DisplayRunSpanFix` over `displayRunSpanFix`). A room that quotes no HDBaseT
 * receiver — it went to fibre, or dropped the line — has nothing for the rating
 * to block, so nothing is raised.
 */
export function displayRunBlockers({
  runMetres,
  rows,
}: {
  /** The longest display run the survey measured, when one is recorded. */
  runMetres?: number | null;
  /** The rows the document prints, where the proposed display receiver is found. */
  rows: readonly DisplayReceiverRow[];
}): ExportValidationBlocker[] {
  if (typeof runMetres !== "number" || !Number.isFinite(runMetres)) return [];
  const run = Math.round(runMetres);
  if (run <= HDBT_DISPLAY_RUN_LIMIT_METRES) return [];
  const receiver = quotedHdbtDisplayReceiverRow(rows);
  if (!receiver) return [];
  return [{
    id: "display-run-over-limit",
    domain: "display-run",
    severity: "blocker",
    sku: receiver.sku,
    message: `The ${run} m display run is beyond the ${HDBT_DISPLAY_RUN_LIMIT_METRES} m rating of the longest HDBaseT receiver in the range, so the proposed ${receiver.sku} cannot carry this link on its own.`,
    fix: `Carry the link in spans — a mid-span repeater or a fibre extender pair — and record the run the receiver then serves, or shorten the run to ${HDBT_DISPLAY_RUN_LIMIT_METRES} m or less, so the proposal and the survey agree before issue.`,
  }];
}

/**
 * Wall links the survey has not finished: the display housing, run entry or
 * termination is missing.
 *
 * This is a completeness warning, not a blocker — the document prints only the
 * links that carry install detail, so an unfinished survey is still a document
 * the rep can issue, but it is one they should see first. The sentence names the
 * short links and cells the same way the builder's handoff check does, so the
 * two screens cannot disagree about which links are short.
 */
export function wallSurveyCompletenessWarnings(
  requirements: WallRequirements | null | undefined,
): ExportValidationBlocker[] {
  // A summary saved before the layout answers existed has no link list, so it
  // cannot be short of install detail either.
  const usable = wallTransportRequirements(requirements);
  if (!usable) return [];
  const plan = wallTransportPlan(usable);
  const gaps = wallSurveyGaps(plan, usable.linkDetails);
  if (gaps.length === 0) return [];
  return [{
    id: "survey-install-detail",
    domain: "survey",
    severity: "warning",
    message: wallSurveyGapText(gaps, wallSurveyDisplayCount(plan)),
    fix: `Record the display housing, run entry and termination for those links in ${WALL_ENTRY_SENTENCE_NAME}'s transport table or on the survey sheet, so the proposal prints the install detail it has.`,
  }];
}

/**
 * Refuses a document export whose own schedule would print an over-limit wall
 * run. The wrapper calls it before building, so the check cannot be bypassed by
 * a caller that skips the readiness panel.
 */
export function assertWallTransportExportable(requirements: WallRequirements | null | undefined) {
  // Only a run that is over its limit stops the export; a link sitting exactly
  // on the limit is a warning the rep can still issue through.
  const blockers = wallTransportBlockers(requirements).filter((entry) => entry.severity === "blocker");
  if (blockers.length > 0) throw new Error(exportBlockerMessage(blockers));
}

/** One message an export can throw: every named blocker with the fix that clears it. */
export function exportBlockerMessage(blockers: ExportValidationBlocker[]): string {
  const count = blockers.length;
  const details = blockers.map((blocker) => `${blocker.message} Fix: ${blocker.fix}`);
  return `Proposal export blocked — ${count} issue${count === 1 ? "" : "s"} to resolve first. ${details.join(" ")}`;
}

function connectionAssuranceBlocker(item: ConnectionAssuranceItem): ExportValidationBlocker {
  const base = {
    id: item.id,
    severity: item.severity,
    ...(item.sku ? { sku: item.sku } : {}),
    message: item.message,
    fix: "Verify the governed port, transport, reach, power and USB path for this connection, then update the product pairing or route.",
  };
  if (item.id.includes("-reach-")) return { ...base, domain: "reach" };
  if (item.domain === "power") return { ...base, domain: "power" };
  if (item.id.includes("-transport-")) return { ...base, domain: "transport" };
  return { ...base, domain: "chain" };
}

// ─── Main Validation Function ─────────────────────────────────────────────────
type Building = ReturnType<typeof normaliseProjectTopology>;

// A second mode alone cannot prove resilience. Remove one physical component
// at a time and search all confirmed alternatives, including processor inputs.
function sharedFailureWarnings(t: Building): ExportValidationBlocker[] {
  const warnings: ExportValidationBlocker[] = [];
  const modes = t.operatingModes ?? [];
  const standby = (name: string) => /\b(?:fail[- ]?over|backup|standby)\b/i.test(name);
  if (!modes.some(mode => standby(mode.name))) return warnings;
  const devices = new Map(t.devices.map(device => [device.id, device]));
  type Route = Building["connections"][number];
  const cable = (r: Route) => JSON.stringify([r.fromDeviceId, r.fromUnit ?? 1, r.fromPort, r.toDeviceId, r.toUnit ?? 1, r.toPort]);
  const checked = new Set<string>();
  for (const req of t.signalRequirements ?? []) {
    for (const service of req.services) {
      // A room can record the same pairing separately for each operating state.
      const key = JSON.stringify([req.fromDeviceId, req.fromUnit, req.toDeviceId, req.toUnit, service]);
      if (checked.has(key)) continue;
      checked.add(key);
      const matching = (t.signalRequirements ?? []).filter(other => other.fromDeviceId === req.fromDeviceId
        && other.fromUnit === req.fromUnit && other.toDeviceId === req.toDeviceId
        && other.toUnit === req.toUnit && other.services.includes(service));
      const active = modes.filter(mode => matching.some(row => !row.operatingModeIds?.length || row.operatingModeIds.includes(mode.id)));
      const normal = active.filter(mode => !standby(mode.name));
      const backup = active.filter(mode => standby(mode.name));
      if (!backup.length) continue;
      const find = (mode: string, routes: Route[]) => topologyServicePathFinder({ ...t, connections: routes }, devices)(
        req.fromDeviceId, req.fromUnit, req.toDeviceId, req.toUnit, service, mode, true,
      );
      for (const primary of normal) {
        const path = find(primary.id, t.connections);
        if (!path) continue;
        const failures: Array<{ label: string; remove: (route: Route) => boolean }> = [];
        for (const leg of path.slice(0, -1)) {
          const id = leg.toDeviceId;
          const unit = leg.toUnit ?? 1;
          failures.push({
            label: `${devices.get(id)?.name ?? id} unit ${unit}`,
            remove: r => (r.toDeviceId === id && (r.toUnit ?? 1) === unit) || (r.fromDeviceId === id && (r.fromUnit ?? 1) === unit),
          });
        }
        for (const leg of path) {
          const key = cable(leg);
          failures.push({ label: `link ${leg.id}`, remove: r => cable(r) === key });
          if (leg.networkSegmentId) failures.push({ label: `segment ${leg.networkSegmentId}`, remove: r => r.networkSegmentId === leg.networkSegmentId });
        }
        for (const alternate of backup) {
          if (!find(alternate.id, t.connections)) continue;
          const shared = failures.filter(failure => {
            const remaining = t.connections.filter(route => !failure.remove(route));
            return !find(primary.id, remaining) && !find(alternate.id, remaining);
          });
          if (shared.length) warnings.push({
            id: `shared-failure-${req.id}-${service}-${primary.id}-${alternate.id}`, severity: "warning", domain: "signal-path",
            message: `${req.id} (${service}) depends on ${[...new Set(shared.map(item => item.label))].join(", ")} in both ${primary.name} and ${alternate.name}.`,
            fix: "Confirm the intended failure coverage and record independent paths for critical services.",
          });
        }
      }
    }
  }
  return warnings;
}

function buildingReview(value: unknown, rows: SalesBomRow[]): ExportValidationBlocker[] {
  const topology = normaliseProjectTopology(value);
  const issues = buildingRouteConflicts(topology).map((message, index): ExportValidationBlocker => ({
    id: `building-route-${index}`, severity: "blocker", domain: "signal-path", message,
    fix: "Check physical units, socket assignments and isolation rules in each operating mode.",
  }));
  const pending = new Set(topology.devices.some(d => d.substitution)
    ? projectTopologyTechnicalChecks(topology).filter(c => c.status !== "verified").map(c => c.id) : []);
  const inventory = new Map<string, number>();
  for (const device of topology.devices) {
    if (device.substitution) {
      const change = device.substitution;
      const routes = topology.connections.filter(r => r.fromDeviceId === device.id || r.toDeviceId === device.id);
      const quantity = rows.filter(row => (row.model || row.sku).toUpperCase() === change.model.toUpperCase() && row.status !== "excluded" &&
        (!row.manufacturer || row.manufacturer === change.manufacturer))
        .reduce((sum, row) => sum + row.qty, 0);
      if (pending.has("substitution-" + device.id) || device.status !== "confirmed" || quantity < device.quantity ||
          change.model !== device.sku || change.manufacturer !== device.manufacturer ||
          routes.some(route => route.status !== "confirmed")) {
        issues.push({
          id: "equipment-change-" + device.id, severity: "blocker", domain: "signal-path",
          message: `Verify the replacement ${change.manufacturer} ${change.model} and its connections before issue.`,
          fix: "Check the equipment schedule, ports, signal format, distance, control and power in room equipment.",
        });
      }
    }
    if (!device.sku || device.thirdParty || device.ownership !== "wyrestorm" || device.status !== "confirmed") continue;
    const sku = device.sku.trim().toUpperCase();
    inventory.set(sku, (inventory.get(sku) ?? 0) + device.quantity);
  }
  for (const [sku, count] of inventory) {
    const supplied = rows.filter(row => row.type === "Required" && row.sku.trim().toUpperCase() === sku)
      .reduce((total, row) => total + row.qty, 0);
    if (count === supplied) continue;
    issues.push({
      id: `building-quantity-${sku}`, domain: "chain", sku, severity: supplied < count ? "blocker" : "warning",
      message: `${sku}: ${count} confirmed physical units in the design and ${supplied} required in the equipment list.`,
      fix: "Reconcile the room allocations and any spares. Count each shared device once across the building.",
    });
  }
  networkBandwidth(topology).issues.forEach((issue, index) => issues.push({
    ...issue, id: `network-load-${index}`, domain: "signal-path",
    fix: "Check simultaneous routes, multicast groups, usable uplink budgets and switch failover in the cable builder.",
  }));
  return [...issues, ...sharedFailureWarnings(topology)];
}

export function validateProposalExport({
  products,
  bomRows,
  topology,
  routeReview,
  discoveryConversation,
  wallRequirements,
  displayRunMetres,
}: {
  products: StoredProductSelection[];
  bomRows: SalesBomRow[];
  /** The saved room topology; connection and required-path checks normalise it. */
  topology?: unknown;
  routeReview?: { templateId?: unknown; answers?: Record<string, unknown> };
  discoveryConversation?: DiscoveryConversationItem[];
  /** Saved wall design, when the proposal carries one. */
  wallRequirements?: WallRequirements | null;
  /**
   * The run the quoted display receiver serves, when the room records one: a
   * run past the longest receiver's rating holds a document that quotes that
   * receiver. A room that carried the link in spans records the span, which is
   * the figure the rating is measured against.
   */
  displayRunMetres?: number | null;
}): ExportValidationResult {
  const room = roomRouteReviewFor(routeReview?.templateId, routeReview?.answers);
  const uc = [routeReview?.answers?.["uc-purpose"]].flat();
  const conferencing = uc.includes("video-conferencing") || uc.includes("conferencing-recording")
    || (!uc.some(Boolean) && (routeReview?.templateId === "corporate-huddle-apollo"
      || routeReview?.templateId === "corporate-boardroom-networkhd500"));
  const routeIssues = room ? roomRouteReviewIssues(topology, room, conferencing) : [];
  const allBlockers: ExportValidationBlocker[] = [
    ...routeIssues.map((message, index): ExportValidationBlocker => ({
      id: `room-route-review-${index}`, domain: "discovery", severity: "blocker", message,
      fix: "Open room route review, enter the missing route details and record the verification evidence.",
    })),
    ...validateChainCompleteness(products, bomRows),
    ...buildingReview(topology, bomRows),
    ...validateSignalRequirementPaths(topology),
    ...buildNetworkHdChainAssurance({ products, topology, wallRequirements }).map((item): ExportValidationBlocker => ({
      id: item.id, domain: "chain", severity: item.severity === "blocker" ? "blocker" : "warning", message: item.message,
      fix: "Record the endpoint roles and compatible stream path for each NetworkHD family.",
    })),
    ...buildConnectionAssuranceItems(topology).map(connectionAssuranceBlocker),
    ...validateLifecycle(products),
    ...validateDiscoveryConversation(discoveryConversation),
    ...wallTransportBlockers(wallRequirements),
    ...displayRunBlockers({ runMetres: displayRunMetres, rows: bomRows }),
    ...wallSurveyCompletenessWarnings(wallRequirements),
  ];

  const blockers = allBlockers.filter((b) => b.severity === "blocker");
  const warnings = allBlockers.filter((b) => b.severity === "warning");

  // Export only needs the blockers cleared. Engineering readiness also needs
  // every open/unproven check resolved; an allowed export can still carry a
  // warning that holds the design short of issue-ready evidence.
  const allowed = blockers.length === 0;
  const openChecks = warnings;
  const engineeringReady = allowed && openChecks.length === 0;

  const parts: string[] = [];
  if (blockers.length) parts.push(`${blockers.length} blocker(s)`);
  if (warnings.length) parts.push(`${warnings.length} warning(s)`);
  const summary = parts.length ? parts.join(", ") : "All checks passed";

  return {
    allowed,
    engineeringReady,
    blockers,
    warnings,
    openChecks,
    summary,
  };
}
