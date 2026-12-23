/**
 * The panels that state the decision: battle card, minimum cards, governed run,
 * the summary and the live-research status.
 *
 * These are the surfaces a rep reads last, so they carry the verdict's own words
 * and the governed evidence beside them. Presentational, like the search cards:
 * the page owns the run and the selection, this module owns what the decision
 * looks like once it exists.
 */
import { useState } from "react";
import { compareVerdictTier, uniqueText, commercializeCompareCopy } from "../../lib/repScript";
import { HDBASET_PAIR_REPLACEMENT } from "../../lib/compareVerdictPipeline";
import { type ScoredCandidate } from "../../features/compare";
import {
  COMPARE_DECISION_TYPES,
  isApprovedCompetitorDecision,
  saveCompetitorMatchDecision,
  type CompareDecisionType,
  type CompetitorMatchDecision,
} from "../../lib/competitorMatchDecisionLedger";
import { overrideCompetitorDecision } from "../../api/wingmanApi";
import {
  governedDecisionLabel,
  governedDecisionTypeBaseLabel,
  governedDecisionTypeLabel,
} from "../../lib/governedCompareRuntime";
import type { CompareCoreFact, CompetitorProfile, CompetitorSummary } from "./compareTypes";
import { buildCoreComparisonFacts, buildWyrestormSummary } from "./compareComparisonFacts";
import {
  type LiveCompetitorResearchAssessment,
  type LiveCompetitorResearchStatus,
} from "../../lib/liveCompetitorResearch";
import {
  compareDecisionButtonClass,
  compareDecisionIcon,
  compareDecisionTone,
  governedDecisionIdPart,
  governedEndpointRole,
  governedTransportClass,
  isGovernedEvidenceUrl,
} from "./compareDecisionCopy";
import { compareReportedStatus, compareReportedStatusMeta } from "./compareReportedStatus";
import { CompareReportedStatusRail } from "./compareSearchCards";
import { productEvidenceStatus } from "../../lib/productEvidenceFreshness";

export function confirmedEquivalentEvidenceReady(
  candidate: ScoredCandidate | null,
): boolean {
  if (!candidate) return false;
  if (
    candidate.verdict !== "GOOD MATCH" ||
    candidate.blockers.length > 0 ||
    candidate.unknowns.length > 0 ||
    !candidate.necessaryCoverage
  ) {
    return false;
  }
  if (candidate.necessaryCoverage.failed > 0) return false;
  if (candidate.necessaryCoverage.unknown > 0) return false;
  if (candidate.necessaryCoverage.confirmed !== candidate.necessaryCoverage.total) return false;
  if (candidate.solutionType !== "direct-equivalent") return false;
  return true;
}

export type PrimaryBattleCardSide = "competitor" | "wyrestorm";

export function primaryBattleCardFamily(productClass: string): string {
  const value = productClass.toLowerCase();
  if (/control system/i.test(value)) return "Control";
  if (/matrix|switcher|classroom/.test(value)) return "Switcher / matrix";
  if (/av-over-ip|avoip|networkhd|encoder|decoder|transceiver/.test(value)) return "AV-over-IP endpoint";
  if (/hdbaset|extender/.test(value)) return "Extender / HDBaseT";
  if (/distribution|splitter|\bda\b/.test(value)) return "Distribution";
  if (/wireless|\buc\b|byom/.test(value)) return "Wireless / UC";
  if (/multiview|video wall|processor/.test(value)) return "Video processing";
  return "Specialist device";
}

export const PRIMARY_BATTLE_GROUPS = [
  { key: "connections", label: "Connections", fields: ["Inputs", "Outputs", "Other video I/O", "USB", "Control / network"] },
  { key: "capabilities", label: "Capabilities", fields: ["HDMI / HDCP", "Network class", "Automation platform"] },
  { key: "performance", label: "Performance", fields: ["HDBaseT class / reach", "Max resolution", "Transport", "Signal direction"] },
] as const;

export function PrimaryBattleCard({
  side,
  eyebrow,
  heading,
  detail,
  productClass,
  rows,
  matchTone,
  evidenceNote,
  evidenceTitle,
}: {
  side: PrimaryBattleCardSide;
  eyebrow: string;
  heading: string;
  detail: string;
  productClass: string;
  rows: CompareCoreFact[];
  matchTone?: ReturnType<typeof compareVerdictTier>["tone"];
  evidenceNote?: string;
  evidenceTitle?: string;
}) {
  const valueFor = (row: CompareCoreFact): string => row[side] || "Needs verification";
  const visibleGroups = PRIMARY_BATTLE_GROUPS.map((group) => ({
    ...group,
    rows: group.fields
      .map((field) => rows.find((row) => row.label === field))
      .filter((row): row is CompareCoreFact => Boolean(row)),
  })).filter((group) => group.rows.length > 0);

  return (
    <article
      className={`compare-compact-result__product compare-primary-battle-card compare-primary-battle-card--${side} wm-ui-card${side === "wyrestorm" ? " compare-compact-result__product--wyrestorm" : ""}`}
      aria-label={side === "competitor" ? "Competitor product card" : "WyreStorm product card"}
      data-match-tone={side === "wyrestorm" ? matchTone : undefined}
    >
      <header className="compare-primary-battle-card__header">
        <span>{eyebrow}</span>
        <strong>{heading}</strong>
        <small>{detail}</small>
        <p>{primaryBattleCardFamily(productClass)} · {productClass}</p>
        {evidenceNote ? <small data-evidence-note="true" title={evidenceTitle}>{evidenceNote}</small> : null}
      </header>
      <div className="compare-primary-battle-card__sections">
        {visibleGroups.map((group) => (
          <section className={`compare-primary-battle-card__section compare-primary-battle-card__section--${group.key}`} key={group.key} aria-label={group.label}>
            <h3>{group.label}</h3>
            <dl>
              {group.rows.map((row) => (
                <div key={row.label} data-evidence-state={/needs verification|not verified/i.test(valueFor(row)) ? "unverified" : "verified"}>
                  <dt>{row.label}</dt>
                  <dd>{valueFor(row)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </article>
  );
}

function customerPositioningLines(items: string[], limit: number): string[] {
  return uniqueText(
    items
      .filter((item) => !/\beligibility correction\b|\bcandidate inserted\b/i.test(item))
      .map((item) => commercializeCompareCopy(item)),
    limit,
  );
}

const cardColorReference = [
  { status: "match", label: "Match" },
  { status: "partial", label: "Partial match" },
  { status: "no-match", label: "No match" },
] as const;

// WINGMAN_MINIMUM_COMPARE_CARDS_V2
export function MinimumCompareCards({ competitor, competitorProfile, candidate, kitRequired, competitorCheckedOn }: {
  competitor: CompetitorSummary;
  competitorProfile: CompetitorProfile;
  candidate: ScoredCandidate | null;
  kitRequired: boolean;
  competitorCheckedOn?: string;
}) {
  const status = compareReportedStatus(candidate, competitor);
  const statusMeta = compareReportedStatusMeta(status);
  const evidencePending = status === "no-match" && !competitorProfile.resolvedSpec;
  const matchTone = compareVerdictTier(status, { evidencePending }).tone;
  const wyrestorm = candidate ? buildWyrestormSummary(candidate) : null;
  const noMatchFactPriority = (label: string): number => {
    if (/^inputs$/i.test(label)) return 0;
    if (/^outputs$/i.test(label)) return 1;
    return 2;
  };
  const confirmedRoutedFacts = [
    competitorProfile.resolvedSpec?.inputCount
      ? { label: "Inputs", value: `${competitorProfile.resolvedSpec.inputCount}x routed source inputs` }
      : null,
    competitorProfile.resolvedSpec?.outputCount
      ? { label: "Outputs", value: `${competitorProfile.resolvedSpec.outputCount}x routed display outputs` }
      : null,
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact));
  const rows = candidate && wyrestorm
    ? buildCoreComparisonFacts(competitor, competitorProfile, wyrestorm, candidate).slice(0, 12)
    : [...confirmedRoutedFacts, ...competitor.facts.filter((fact) => !confirmedRoutedFacts.some((confirmed) => confirmed.label === fact.label))]
        .sort((a, b) => noMatchFactPriority(a.label) - noMatchFactPriority(b.label))
        .slice(0, 12)
        .map((fact) => ({ label: fact.label, competitor: fact.value, wyrestorm: "", result: "" }));
  const reason = candidate
    ? customerPositioningLines([...candidate.matched, ...candidate.partialMatches], 1)[0] || statusMeta.guidance
    : competitorProfile.resolvedSpec?.inputCount && competitorProfile.resolvedSpec?.outputCount
      ? `No current WyreStorm candidate satisfies the confirmed ${competitorProfile.resolvedSpec.inputCount}x${competitorProfile.resolvedSpec.outputCount} routed I/O requirement without an input or output capacity shortfall.`
    : competitor.warning || "The available evidence does not support a safe WyreStorm equivalent.";
  const closestOnly = Boolean(candidate && status === "no-match");
  const controlMigration = candidate?.positioning === "control-migration";
  const sharedEncoderPath = competitorProfile.resolvedSpec?.domain === "AVOIP"
    && /encoder|transmitter/i.test(competitorProfile.role)
    && /encoder|transmitter/i.test(candidate?.product.role ?? "")
    && rows.some((row) => row.label === "Inputs" && /HDMI input/i.test(row.competitor) && /HDMI input/i.test(row.wyrestorm))
    && rows.some((row) => row.label === "Outputs" && /AV-over-IP output/i.test(row.competitor) && /AV-over-IP output/i.test(row.wyrestorm));
  const transceiverRoleChange = competitorProfile.resolvedSpec?.domain === "AVOIP"
    && /transceiver/i.test(competitorProfile.role)
    && /encoder|transmitter/i.test(candidate?.product.role ?? "");
  const architectureAlternative = candidate?.verdict === "ARCHITECTURE ALTERNATIVE" || candidate?.solutionType === "architecture-alternative";
  const visibleHeading = closestOnly ? "No direct equivalent"
    : controlMigration ? "Room control migration"
      : architectureAlternative ? "Architecture alternative"
        : statusMeta.heading;
  const visibleGuidance = kitRequired
    ? HDBASET_PAIR_REPLACEMENT
    : closestOnly
    ? "The WyreStorm option shown would require changes to the system design. Check the gaps below against the room requirements."
    : architectureAlternative
      ? candidate?.outcomeLabel || "Credible WyreStorm architecture alternative found; do not position it as a one-box direct replacement."
    : transceiverRoleChange
      ? "The WyreStorm encoder covers the source-side role. Any position using the competitor as a receiver requires a compatible decoder."
      : sharedEncoderPath
        ? "Both encode an HDMI source onto the AV network. Confirm receiver compatibility, network requirements and required control connections before quoting."
        : reason;
  const differences = candidate ? [...candidate.mismatches, ...candidate.gaps, ...candidate.blockers] : [];
  const capacityDifferences = differences.filter((item) => /provides \d+ (?:inputs?|outputs?).*needs \d+/i.test(item));
  const importantDifferences = customerPositioningLines(
    candidate && !closestOnly
      ? [...capacityDifferences, ...candidate.blockers, ...candidate.dependencies, ...candidate.mismatches, ...candidate.checks, ...candidate.gaps, ...candidate.unknowns]
      : [...capacityDifferences, ...differences],
    4,
  );
  const differencesHeading = closestOnly ? "Why this is not a direct match" : "What to check before quoting";
  const competitorSpec = competitorProfile.resolvedSpec;
  const competitorEvidenceNote = competitorSpec
    ? `Evidence: ${competitorSpec.sourceLabel ?? `${competitorSpec.specTier} competitor profile`} · ${competitorCheckedOn ? `checked ${competitorCheckedOn.slice(0, 10)}` : "check date not recorded"}${competitorSpec.sourceUrl || competitorSpec.datasheetUrl ? ` · Source: ${competitorSpec.sourceUrl || competitorSpec.datasheetUrl}` : ""}`
    : "Evidence: no structured competitor profile";
  const candidateEvidence = candidate ? productEvidenceStatus(candidate.product.sku) : null;
  return (
    <section className="compare-compact-result wm-ui-section wm-ui-card" aria-label="Compare product cards">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CompareReportedStatusRail status={status} />
        <ul aria-label="WyreStorm card color reference" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {cardColorReference.map(({ status: referenceStatus, label }) => (
            <li key={referenceStatus} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="compare-compact-result__product--wyrestorm inline-block h-4 w-5 shrink-0 rounded border"
                data-match-tone={compareVerdictTier(referenceStatus).tone}
              />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <header className="compare-compact-result__headline"><div><h2 className="wm-ui-title">{visibleHeading}</h2><p className="wm-ui-copy">{visibleGuidance}</p></div></header>
      <div className="compare-compact-result__products">
        <PrimaryBattleCard side="competitor" eyebrow="Competitor product" heading={competitor.heading} detail={competitor.detail} productClass={controlMigration ? "Control system" : competitor.recognisedClass} rows={rows} evidenceNote={competitorEvidenceNote} />
        <span className="compare-compact-result__arrow" aria-hidden="true">→</span>
        {candidate && wyrestorm
          ? <PrimaryBattleCard side="wyrestorm" eyebrow={kitRequired ? "WyreStorm replacement kit" : "WyreStorm alternative"} heading={candidate.product.sku} detail={candidate.product.name} productClass={controlMigration ? "Control system" : wyrestorm.productType} rows={rows} matchTone={matchTone} evidenceNote={candidateEvidence ? `Evidence: ${candidateEvidence.label}` : undefined} evidenceTitle={candidateEvidence?.detail} />
          : <article className="compare-compact-result__product compare-compact-result__product--wyrestorm wm-ui-card" aria-label="No WyreStorm product match" data-match-tone={matchTone}><span>WyreStorm alternative</span><strong>No suitable match</strong><small>Confirm the competitor specification or add evidence before positioning an alternative.</small></article>}
      </div>
      {status !== "match" && importantDifferences.length ? (
        <section className="compare-compact-result__warnings wm-ui-card" aria-label={differencesHeading}>
          <strong>{differencesHeading}</strong>
          <ul>{importantDifferences.map((difference) => <li key={difference}>{difference}</li>)}</ul>
        </section>
      ) : null}
      {candidate?.raiseVerdict?.length ? (
        <section className="compare-compact-result__warnings wm-ui-card" aria-label="What would raise the verdict">
          <strong>What would raise the verdict</strong>
          <ul>{candidate.raiseVerdict.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      ) : null}
    </section>
  );
}

export function GovernedDecisionPanel({
  profile,
  candidate,
  existingDecision,
  onSaved,
  canManageOverride = false,
  isServerLedgerDecision = false,
}: {
  profile: CompetitorProfile;
  candidate: ScoredCandidate | null;
  existingDecision: CompetitorMatchDecision | null;
  onSaved: () => void;
  canManageOverride?: boolean;
  isServerLedgerDecision?: boolean;
}) {
  const initialOverrideType: CompareDecisionType =
    existingDecision?.reviewedOverride?.decisionType ??
    existingDecision?.decisionType ??
    "closest-technical-match";
  const [reviewer, setReviewer] = useState(existingDecision?.reviewer ?? "");
  const [evidenceUrl, setEvidenceUrl] = useState(
    existingDecision?.evidence[0]?.sourceUrl ??
      profile.resolvedSpec?.sourceUrl ??
      "",
  );
  const [overrideDecisionType, setOverrideDecisionType] = useState<CompareDecisionType>(initialOverrideType);
  const [overrideSku, setOverrideSku] = useState(
    initialOverrideType === "no-suitable-match"
      ? ""
      : existingDecision?.reviewedOverride?.wyrestormSku ??
          existingDecision?.wyrestormSku ??
          candidate?.product.sku ??
          "",
  );
  const [overrideReason, setOverrideReason] = useState(
    existingDecision?.reviewedOverride?.reason ?? "",
  );
  const [savingOverride, setSavingOverride] = useState(false);
  const [message, setMessage] = useState("");

  const showOverrideControls =
    canManageOverride &&
    isServerLedgerDecision &&
    isApprovedCompetitorDecision(existingDecision);

  function overrideReviewReady(): boolean {
    if (!reviewer.trim()) {
      setMessage("Enter the reviewer name before changing an override.");
      return false;
    }
    if (!isGovernedEvidenceUrl(evidenceUrl.trim())) {
      setMessage("Add a valid manufacturer or datasheet source URL before changing an override.");
      return false;
    }
    return true;
  }

  async function submitOverride(
    input: Parameters<typeof overrideCompetitorDecision>[0],
    successMessage: string,
    fallbackError: string,
  ): Promise<void> {
    setSavingOverride(true);
    try {
      const saved = await overrideCompetitorDecision(input);
      if (!saved.ok) {
        setMessage(saved.error || fallbackError);
        return;
      }
      setMessage(successMessage);
      onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : fallbackError);
    } finally {
      setSavingOverride(false);
    }
  }

  async function saveReviewedOverride(): Promise<void> {
    if (!existingDecision || !isApprovedCompetitorDecision(existingDecision)) return;
    if (!overrideReviewReady()) return;

    const reason = overrideReason.trim();
    if (!reason) {
      setMessage("Enter the reason for the reviewed override.");
      return;
    }
    const decisionType = overrideDecisionType;
    const wyrestormSku =
      decisionType === "no-suitable-match"
        ? null
        : overrideSku.trim().toUpperCase() || null;
    if (decisionType !== "no-suitable-match" && !wyrestormSku) {
      setMessage("Enter the WyreStorm SKU for this override decision type.");
      return;
    }

    await submitOverride(
      {
        competitorManufacturer: profile.brand,
        competitorSku: profile.sku,
        reviewer: reviewer.trim(),
        evidenceUrl: evidenceUrl.trim(),
        reviewedOverride: { decisionType, wyrestormSku, reason },
      },
      `Reviewed override saved: ${governedDecisionTypeLabel(decisionType)}${wyrestormSku ? ` - ${wyrestormSku}` : ""}.`,
      "The reviewed override could not be saved.",
    );
  }

  async function clearReviewedOverride(): Promise<void> {
    if (!existingDecision?.reviewedOverride) return;
    if (!overrideReviewReady()) return;

    await submitOverride(
      {
        competitorManufacturer: profile.brand,
        competitorSku: profile.sku,
        reviewer: reviewer.trim(),
        evidenceUrl: evidenceUrl.trim(),
        clearReviewedOverride: true,
      },
      "Reviewed override cleared; target returned to the engine snapshot.",
      "The reviewed override could not be cleared.",
    );
  }

  function saveDecision(decisionType: CompareDecisionType): void {
    if (typeof window === "undefined") return;

    if (decisionType === "confirmed-equivalent") {
      setMessage(
        confirmedEquivalentEvidenceReady(candidate)
          ? "Confirmed equivalents require server approval from the admin review queue in Data Manager."
          : "Confirmed equivalent is only available when every necessary requirement is evidenced, no blockers or unknowns remain, and the result is a direct equivalent.",
      );
      return;
    }

    const reviewerName = reviewer.trim();

    if (
      decisionType !== "no-suitable-match" &&
      decisionType !== "review-required" &&
      !candidate
    ) {
      setMessage("No WyreStorm candidate is available for this decision.");
      return;
    }

    const now = new Date().toISOString();
    const wyrestormSku =
      decisionType === "no-suitable-match" ? null : candidate?.product.sku ?? null;
    const sourceUrl = evidenceUrl.trim();
    const specs = profile.resolvedSpec?.specs;

    const governedDecision: CompetitorMatchDecision = {
      id: [
        governedDecisionIdPart(profile.brand),
        governedDecisionIdPart(profile.sku),
        governedDecisionIdPart(wyrestormSku ?? decisionType),
      ].join("--"),
      competitorManufacturer: profile.brand,
      competitorSku: profile.sku,
      fingerprint: {
        productClass: profile.productClass || "Unknown product class",
        endpointRole: governedEndpointRole(profile),
        transportClass: governedTransportClass(profile),
        codec: profile.requestedTags.find((tag) => /jpeg|h\.?26|sdvoe/i.test(tag)) ?? null,
        maxResolution: profile.resolvedSpec?.maxResolution ?? null,
        chroma: profile.resolvedSpec?.chroma ?? null,
        hdr: profile.videoTags.some((tag) => /hdr/i.test(tag)) || null,
        inputCount: profile.resolvedSpec?.inputCount ?? null,
        routedOutputCount: profile.resolvedSpec?.outputCount ?? null,
        mirroredOutputCount: null,
        loopOutputCount: null,
        usb: specs?.usbStandard ?? (profile.requestedTags.includes("usb") ? "USB requirement present" : null),
        audio: specs?.dante ? "Dante" : specs?.audioDeEmbed ? "Audio de-embed" : null,
        control: specs?.ethernetControl ? "Ethernet control" : specs?.rs232 ? "RS-232" : null,
        dependencies: candidate?.dependencies ?? [],
        notes: profile.resolvedSpec?.profileWarnings ?? [],
      },
      wyrestormSku,
      decisionType,
      reviewStatus: "pending-review",
      reviewer: reviewerName || null,
      reviewedAt: null,
      matchedPoints: candidate?.matched ?? [],
      importantDifferences: uniqueText([
        ...(candidate?.mismatches ?? []),
        ...(candidate?.partialMatches ?? []),
        ...(candidate?.gaps ?? []),
      ], 12),
      dependencies: candidate?.dependencies ?? [],
      quoteBlockers: candidate?.blockers ?? [],
      evidence: isGovernedEvidenceUrl(sourceUrl)
        ? [
            {
              sourceUrl,
              sourceType: "manufacturer",
              checkedAt: now,
              note: "Local review submission from Compare; awaiting workspace admin approval.",
            },
          ]
        : [],
      createdAt: existingDecision?.createdAt ?? now,
      updatedAt: now,
    };

    saveCompetitorMatchDecision(window.localStorage, governedDecision);
    setMessage(
      "Saved locally as a pending review note. It does not govern automatic matching or enter the server review queue; a workspace admin must record the approval in Data Manager.",
    );
    onSaved();
  }

  const hasApprovedDecision = isApprovedCompetitorDecision(existingDecision);
  const confirmedEquivalentEvidence = confirmedEquivalentEvidenceReady(candidate);

  return (
    <section className="compare-native-card wm-ui-section wm-ui-card" data-wingman-governed-decision>
      <div className="compare-native-section-title wm-ui-title">
        <h3 className="wm-ui-title">Governed match decision</h3>
        <p className="wm-ui-copy">
          Approved server decisions override automatic ranking for this manufacturer and SKU. Browser-local entries are review notes stored only in this browser; workspace admins approve decisions in the server review queue in Data Manager.
        </p>
      </div>

      {existingDecision ? (
        <p className={`wm-ui-copy compare-governed-status compare-governed-status--${compareDecisionTone(existingDecision.decisionType)}`}>
          <span className="compare-decision-icon" aria-hidden="true">{compareDecisionIcon(existingDecision.decisionType)}</span>
          <strong>{hasApprovedDecision ? "Current decision:" : "Local review note:"}</strong> {governedDecisionLabel(existingDecision)}
          {existingDecision.wyrestormSku ? ` - ${existingDecision.wyrestormSku}` : ""}
          {existingDecision.reviewer ? ` | Reviewer: ${existingDecision.reviewer}` : ""}
        </p>
      ) : (
        <p className="wm-ui-copy">
          No approved server decision is stored yet. Automatic results remain advisory until a workspace admin approves a decision in Data Manager.
        </p>
      )}

      <div className="wm-form-grid">
        <label className="wm-field">
          Reviewer
          <input
            className="wm-input"
            value={reviewer}
            onChange={(event) => setReviewer(event.target.value)}
            placeholder="Name of technical reviewer"
          />
        </label>
        <label className="wm-field">
          Manufacturer or datasheet source
          <input
            className="wm-input"
            value={evidenceUrl}
            onChange={(event) => setEvidenceUrl(event.target.value)}
            placeholder="https://manufacturer.example/product"
          />
        </label>
      </div>

      <p className="wm-ui-copy">
        These buttons save a browser-local pending review note. They do not approve a decision, enter the server review queue, or change live matching.
      </p>
      <div className="compare-native-action-row wm-ui-action-row wm-ui-card">
        <button
          type="button"
          className={`compare-native-secondary-action wm-ui-button ${compareDecisionButtonClass("confirmed-equivalent", existingDecision)}`}
          disabled
          title={
            confirmedEquivalentEvidence
              ? "Confirmed equivalents require server approval from the admin review queue in Data Manager."
              : "Confirmed equivalent is only available when every necessary requirement is evidenced, no blockers or unknowns remain, and the result is a direct equivalent."
          }
          aria-pressed={hasApprovedDecision && existingDecision?.decisionType === "confirmed-equivalent"}
        >
          <span className="compare-decision-icon" aria-hidden="true">✓</span>
          Confirm equivalent (admin review)
        </button>
        <button
          type="button"
          className={`compare-native-secondary-action wm-ui-button ${compareDecisionButtonClass("closest-technical-match", existingDecision)}`}
          disabled={!candidate}
          onClick={() => saveDecision("closest-technical-match")}
          aria-pressed={existingDecision?.decisionType === "closest-technical-match"}
        >
          <span className="compare-decision-icon" aria-hidden="true">≈</span>
          Save closest match for review
        </button>
        <button
          type="button"
          className={`compare-native-secondary-action wm-ui-button ${compareDecisionButtonClass("architecture-alternative", existingDecision)}`}
          disabled={!candidate}
          onClick={() => saveDecision("architecture-alternative")}
          aria-pressed={existingDecision?.decisionType === "architecture-alternative"}
        >
          <span className="compare-decision-icon" aria-hidden="true">⇄</span>
          Save architecture alternative for review
        </button>
        <button
          type="button"
          className={`compare-native-secondary-action wm-ui-button ${compareDecisionButtonClass("review-required", existingDecision)}`}
          onClick={() => saveDecision("review-required")}
          aria-pressed={existingDecision?.decisionType === "review-required"}
        >
          <span className="compare-decision-icon" aria-hidden="true">!</span>
          Flag review required
        </button>
        <button
          type="button"
          className={`compare-native-secondary-action wm-ui-button ${compareDecisionButtonClass("no-suitable-match", existingDecision)}`}
          onClick={() => saveDecision("no-suitable-match")}
          aria-pressed={existingDecision?.decisionType === "no-suitable-match"}
        >
          <span className="compare-decision-icon" aria-hidden="true">×</span>
          Save no-match for review
        </button>
      </div>

      {showOverrideControls ? (
        <section className="wm-ui-card wm-ui-section" aria-label="Operator override" data-wingman-decision-override>
          <h4 className="wm-ui-title">Operator override</h4>
          <p className="wm-ui-copy">
            Amend the reviewed target on this approved decision, or clear it back to the engine snapshot. The shared decision ledger is updated.
          </p>
          <div className="wm-form-grid">
            <label className="wm-field">
              Override decision type
              <select
                className="wm-input"
                value={overrideDecisionType}
                disabled={savingOverride}
                onChange={(event) => {
                  const next = event.target.value as CompareDecisionType;
                  setOverrideDecisionType(next);
                  if (next === "no-suitable-match") setOverrideSku("");
                }}
              >
                {COMPARE_DECISION_TYPES.filter((decisionType) => decisionType !== "review-required").map((decisionType) => (
                  <option key={decisionType} value={decisionType}>
                    {governedDecisionTypeBaseLabel(decisionType)}
                  </option>
                ))}
              </select>
            </label>
            <label className="wm-field">
              Override WyreStorm SKU
              <input
                className="wm-input"
                value={overrideSku}
                disabled={savingOverride || overrideDecisionType === "no-suitable-match"}
                onChange={(event) => setOverrideSku(event.target.value)}
                placeholder="e.g. SW-620-TX-W"
              />
            </label>
            <label className="wm-field">
              Override reason
              <input
                className="wm-input"
                value={overrideReason}
                disabled={savingOverride}
                onChange={(event) => setOverrideReason(event.target.value)}
                placeholder="Why the reviewed target differs from the engine"
              />
            </label>
          </div>
          <div className="compare-native-action-row wm-ui-action-row wm-ui-card">
            <button
              type="button"
              className="compare-native-secondary-action wm-ui-button compare-decision-button compare-decision-button--neutral"
              disabled={savingOverride}
              onClick={() => void saveReviewedOverride()}
            >
              {savingOverride ? "Saving override…" : "Save override"}
            </button>
            {existingDecision?.reviewedOverride ? (
              <button
                type="button"
                className="compare-native-secondary-action wm-ui-button compare-decision-button compare-decision-button--neutral"
                disabled={savingOverride}
                onClick={() => void clearReviewedOverride()}
              >
                Clear override
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {message ? <p className="wm-ui-copy">{message}</p> : null}
    </section>
  );
}

export function CompareSummaryPanel({ summary, requestLiveLookup, sourceUrl }: { summary: string; requestLiveLookup: boolean; sourceUrl: string }) {
  return (
    <details className="wm-ui-card wm-ui-copy">
      <summary>Copyable summary</summary>
      <pre>{summary}</pre>
      {requestLiveLookup ? <p className="wm-ui-copy">Live lookup recommended for source validation. {sourceUrl}</p> : null}
    </details>
  );
}

export function LiveResearchStatusCard({
  status,
  assessment,
  error,
  needsSignIn,
  onRetry,
}: {
  status: LiveCompetitorResearchStatus;
  assessment: LiveCompetitorResearchAssessment | null;
  error: string;
  needsSignIn: boolean;
  onRetry: () => void;
}) {
  if (status === "idle") return null;

  const stored = assessment?.sourceMode === "stored-intelligence";
  const heading =
    status === "loading"
      ? "Checking competitor intelligence"
      : status === "error"
        ? needsSignIn ? "Sign in to run live competitor research" : "Competitor research could not complete"
        : stored
          ? "Approved competitor intelligence loaded"
          : assessment?.outcome === "candidate"
            ? "Live research found a WyreStorm direction"
            : "Live research found no safe WyreStorm direction";

  const detail =
    status === "loading"
      ? "Wingman is checking approved competitor intelligence first, then live product evidence when needed."
      : status === "error"
        ? needsSignIn
          ? "Sign in under Workspace sync, then return here and retry. The comparison can still use available local evidence."
          : error || "Competitor research is unavailable. Use the evidence tools below to confirm the product manually."
        : stored
          ? assessment?.summary || "The approved competitor profile is now being used by Compare."
          : assessment?.outcome === "candidate"
            ? `${assessment.candidateSku} is a researched direction only. Review the evidence before adding it to the proposal.`
            : assessment?.summary || "No safe WyreStorm product match was established from the researched evidence.";

  return (
    <section
      className="wm-ui-card wm-ui-section"
      role="status"
      data-live-research-status={status}
    >
      <strong>{heading}</strong>
      <p className="wm-ui-copy">{detail}</p>
      {status === "error" ? (
        <div className="wm-ui-action-row">
          {needsSignIn ? (
            <a className="wm-ui-button wm-ui-button-secondary" href="/wingman/settings" target="_blank" rel="noopener noreferrer">
              Open Workspace settings in a new tab
            </a>
          ) : null}
          <button className="wm-ui-button wm-ui-button-secondary" type="button" onClick={onRetry}>Retry live research</button>
        </div>
      ) : null}
      {assessment?.sourceUrl ? (
        <a
          className="compare-native-secondary-action wm-ui-button wm-ui-button-secondary"
          href={assessment.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Open researched source
        </a>
      ) : null}
    </section>
  );
}
