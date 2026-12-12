import { PurposeFirstRecommendation } from "./recommendations/PurposeFirstRecommendation";
import { useWorkflowPage } from "../components/WorkflowPages";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Boxes, Check, CheckCircle2, Link2, PackageCheck, PencilLine, Plus, RefreshCw, Route, ShieldCheck, XCircle } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  RecommendationBrandLandscape,
  RecommendationHandoffLinks,
  RecommendationHandoffPanel,
} from "./recommendations/RecommendationHandoffStage";

import { routeCatalogByKey } from "../app/routeCatalog";
import { refreshDesignProject } from "../data/projectStore";
import { PageHero } from "../components/PageHero";
import { SectionCard } from "../components/SectionCard";
import { CarriedRoomFacts } from "../components/CarriedRoomFacts";
import { RoomDecisionRequirements } from "../components/RoomDecisionReading";
import {
  saveProductSelectionToCurrentProject,
  saveDiscoveryBriefToProject,
  readProjectStore,
  setActiveProjectId,
  useProjectStore,
  type StoredDiscoveryBrief,
  type StoredProductSelection,
} from "../features/projects";
import {
  discoveryBriefToFinderNeed,
  readLatestDiscoveryBrief,
  readLatestDiscoverySnapshot,
  resolveDiscoverySnapshotProject,
  writeLatestDiscoverySnapshot,
  type FinderNeedDraft,
} from "../data/workflowHandoff";
import { discoveryResolveQuestionUrl, discoveryResumeUrl } from "../lib/discoveryResume";
import { useUiMode } from "../data/uiMode";
import { deriveDiscoveryRoomDecision } from "./discovery/discoveryBriefBuilder";
import {
  type SystemSlot,
} from "../lib/discoverySystemDesign";
import {
  resolveRecommendationSystemSlots,
  loadRecommendationsDecisionBoundary,
  type RecommendationDecision,
} from "../features/recommendations";
import { resolveProductTechnicalData } from "../lib/governedProductTechnicalData";
import { normaliseSkuKey } from "../lib/skuAliasResolver";
import { GovernedDataBadge } from "../components/GovernedDataBadge";
import { GovernedSpecEvidence } from "../components/GovernedSpecEvidence";
import { VerifyBeforeQuoteNote } from "../components/VerifyBeforeQuoteNote";
import { ProductAssuranceBadge } from "../components/ProductAssuranceBadge";
import { useWingmanProfile } from "../data/wingmanProfile";
import { buildDesignAssuranceLedger, getProductAssurance } from "../lib/productAssurance";
import { suggestComplementaryProducts } from "../lib/systemBundler";
import { generateSuggestedKits, detectMissingAccessories } from "../lib/suggestedKit";
import { collectCompetitorBrandLosses } from "../lib/feedbackInformedGuidance";
import {
  findStrandedQuickStartDefaults,
  removeDiscoveryAnswerValue,
  isUnknownDiscoveryValue,
  wmDiscoveryAnswerToText,
  wmDiscoveryHasAnswer,
  type StrandedQuickStartDefault,
} from "./discovery/discoveryAnswerUtils";
import { getVisibleDiscoveryQuestions } from "./discovery/discoveryQuestions";
import {
  recommendationCandidateAllowed,
  shouldShowRecommendationAlternatives,
} from "../lib/recommendationSafety";
import { evaluateDiscoveryDecisionIntegrity } from "../lib/discoveryDecisionIntegrity";
import { readQuickStartSeedRecord } from "./discovery/useQuickStartConflictSignals";
import { findQuickStartApplicationDrift } from "./discovery/discoveryQuickStart";
import { buildDiscoveryRecommendationEvidence } from "../lib/recommendationEvidence";
import { groupRecommendationChecks, groupVerificationTopics } from "../lib/recommendationResolution";
import { listedDiscoverySourceCount } from "../lib/discoverySourceCount";
import { derivedDiscoveryDisplayFeeds } from "../lib/discoveryDisplayCount";
import { DISPLAY_ROLES_QUESTION, readDiscoveryDisplayRoles } from "../lib/discoveryDisplayRoles";
import { operationalQuestion } from "./discovery/operationalDiscovery";
import {
  DiscoveryStrandedDefaultsNotice,
  type DiscoveryApplicationDrift,
} from "./discovery/DiscoveryStrandedDefaultsNotice";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discovery/discoveryTypes";
import { discoverySnapshotFromProject } from "./discovery/discoverySnapshotFromProject";

type LoadState = "loading" | "ready" | "missing" | "error";
type RecommendationStage = "overview" | "resolve" | "build" | "validate" | "handoff";

const recommendationStages: Array<{
  id: RecommendationStage;
  label: string;
  description: string;
}> = [
  { id: "overview", label: "Overview", description: "See the matching basis and current quote position." },
  { id: "resolve", label: "Resolve", description: "Complete the details that affect recommendation safety." },
  { id: "build", label: "Build", description: "Review the proposed roles, products and quantities." },
  { id: "validate", label: "Validate", description: "Check accessories, dependencies and release gates." },
  { id: "handoff", label: "Handoff", description: "Add the system to the project or continue to response pack." },
];

// The saved room model carries derived text per question (displayBehaviour,
// usbTransport, …) rendered from the answers. When a removed app-applied value
// must not survive as a confirmed requirement, these are the owning fields to
// drop from the room model. Shared by the two rail removal actions.
const roomModelFieldByQuestion: Record<string, string[]> = {
  displays: ["displayCount"],
  "primary-display": ["primaryDisplayArrangement"],
  "repeater-displays": ["repeaterDisplayCount"],
  "display-behaviour": ["displayBehaviour", "displayArrangement", "displays", "repeaterDisplayPurpose"],
  "source-count": ["sourceCount"],
  "source-connection": ["sourceProfile", "sourceConnections"],
  "usb-transport": ["usbTransport", "usbNeeds", "usbOwnership"],
  "audio-path": ["audioPath", "audioNeeds"],
  "cable-run": ["cableRun", "longestRun", "distanceInfrastructureNotes"],
  network: ["networkAvailability", "network"],
};

function text(value: unknown, fallback = "") {
  const output = String(value ?? "").trim();
  return output || fallback;
}

function list(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => text(item)).filter(Boolean)
    : [];
}

function productField(decision: RecommendationDecision, key: string) {
  return text((decision.product as Record<string, unknown>)[key]);
}

function productTitle(decision: RecommendationDecision) {
  return (
    productField(decision, "title") ||
    productField(decision, "name") ||
    decision.sku
  );
}

function productDescription(decision: RecommendationDecision) {
  return (
    productField(decision, "description") ||
    "Open the product call card to review the governed product detail."
  );
}

function selectionFromDecision(
  decision: RecommendationDecision,
  quantity?: number,
  systemRole?: string,
): StoredProductSelection {
  const status =
    decision.status === "compatible"
      ? "recommended"
      : decision.status === "blocked"
        ? "caution"
        : "alternative";

  return {
    sku: decision.sku,
    systemRole,
    quantity,
    title: productTitle(decision),
    family: productField(decision, "family"),
    category:
      productField(decision, "category") ||
      decision.profile.productClass.replace(/-/g, " "),
    status,
    tags: list((decision.product as Record<string, unknown>).tags),
    addedAt: new Date().toISOString(),
    source: "Discovery Recommendations",
    evidence: decision.reasons,
    cautions: decision.warningReasons,
  };
}

function quoteStatusLabel(brief: StoredDiscoveryBrief | null) {
  if (brief?.quoteSafetyStatus === "quote-ready") return "Quote-ready draft";
  if (brief?.quoteSafetyStatus === "validate-before-quote") {
    return "Validate before quote";
  }
  return "Do not quote yet";
}

export function RecommendationsPage() {
  const { activeProject } = useProjectStore();
  const { isGuided } = useUiMode();
  const [params] = useSearchParams();
  const roomProjectId = params.get("roomFlow") === "purpose" ? params.get("projectId") : null;
  const readActiveProjectDiscoverySnapshot = () => {
    const latest = readLatestDiscoverySnapshot();
    // Recommendations may be used directly from a Discovery session before
    // a rep creates or selects a saved project. Keep that local handoff; once
    // a project is active, only accept its matching snapshot or its own stored
    // Discovery state so a different project's answers cannot leak across.
    if (!activeProject) return latest;
    if (latest && resolveDiscoverySnapshotProject(latest)?.id === activeProject.id) return latest;
    return discoverySnapshotFromProject(activeProject);
  };
  const { profile } = useWingmanProfile();
  const [brief, setBrief] = useState<StoredDiscoveryBrief | null>(null);
  const [need, setNeed] = useState<Partial<FinderNeedDraft>>({});
  const [decisions, setDecisions] = useState<RecommendationDecision[]>([]);
  const [slotPool, setSlotPool] = useState<RecommendationDecision[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [message, setMessage] = useState("");
  const { current: stage, go: setStage } = useWorkflowPage(recommendationStages);
  const [showAlternatives, setShowAlternatives] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const roomProject = roomProjectId ? readProjectStore().projects.find(project => project.id === roomProjectId) : undefined;
    if (roomProject && readProjectStore().activeProjectId !== roomProject.id) setActiveProjectId(roomProject.id);
    const latestBrief = roomProjectId ? roomProject?.discoveryBrief : readLatestDiscoveryBrief();

    if (!latestBrief) {
      setLoadState("missing");
      return () => {
        cancelled = true;
      };
    }

    const nextNeed = discoveryBriefToFinderNeed(latestBrief);

    if (!nextNeed) {
      setBrief(latestBrief);
      setLoadState("missing");
      return () => {
        cancelled = true;
      };
    }

    setBrief(latestBrief);
    setNeed(nextNeed);
    setLoadState("loading");

    loadRecommendationsDecisionBoundary(latestBrief, nextNeed)
      .then(({ decisions: nextDecisions, slotPool: nextSlotPool }) => {
        if (cancelled) return;
        setDecisions(nextDecisions);
        setSlotPool(nextSlotPool);
        setLoadState("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("[wingman] Recommendations: product selector load failed", error);
        setLoadState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [roomProjectId]);

  const matches = useMemo(
    () =>
      decisions
        .filter((decision) => decision.eligible)
        .filter((decision) => decision.status !== "dependency")
        .slice(0, 12),
    [decisions],
  );

  // Data tier behind each match card, resolved from the same governed engine
  // the Compare, Pitch and Catalog surfaces use, so the badge on every
  // recommendation tells the same story (verified vs official vs inferred).
  const governedTiers = useMemo(() => {
    const tiers = new Map<string, string>();
    for (const decision of decisions) {
      tiers.set(normaliseSkuKey(decision.sku), resolveProductTechnicalData(decision.product).sourceTier);
    }
    return tiers;
  }, [decisions]);

  // A room brief describes a system, not a product. Decompose it into the slots
  // the system needs and resolve each one, so a Discovery that captured four
  // sources and six displays produces encoders, decoders and a controller
  // rather than twelve alternatives for a single unnamed box.
  const systemBrief = useMemo<StoredDiscoveryBrief | null>(() => {
    const videoWallBelongsToBrief =
      brief?.savedAt && activeProject?.discoveryBrief?.savedAt === brief.savedAt;
    if (!brief || !activeProject?.videowall || !videoWallBelongsToBrief) return brief;
    return {
      ...brief,
      roomModel: {
        ...(brief.roomModel ?? {}),
        wallType: activeProject.videowall.wallType,
        configuredVideowall: activeProject.videowall.summary,
      },
    };
  }, [activeProject?.discoveryBrief?.savedAt, activeProject?.videowall, brief]);
  const { design, marketReference, systemSlots } = useMemo(
    () => resolveRecommendationSystemSlots(systemBrief, slotPool),
    [systemBrief, slotPool],
  );

  // A role holds one product, so the project's own selection is the authority on
  // what fills it. Without this the card kept offering the engine's best fit
  // after a rep had chosen an alternative, and the room ended up with two.
  const chosenByRole = useMemo(() => {
    const map = new Map<string, StoredProductSelection>();
    for (const selection of activeProject?.productSelections ?? []) {
      const role = String(selection.systemRole ?? "").trim().toLowerCase();
      if (role) map.set(role, selection);
    }
    return map;
  }, [activeProject?.productSelections]);
  // A selection written before products recorded their role still fills a role
  // when it is one of that role's own candidates: the room already holds it, and
  // reading it as unfilled is how a rep came to add a second product for it.
  const unroledSelections = useMemo(
    () => (activeProject?.productSelections ?? []).filter((selection) => !String(selection.systemRole ?? "").trim()),
    [activeProject?.productSelections],
  );
  const chosenFor = (slot: SystemSlot, candidates: RecommendationDecision[] = []) => {
    const roled = chosenByRole.get(slot.kind.trim().toLowerCase());
    if (roled) return roled;
    if (!candidates.length) return undefined;
    const candidateSkus = new Set(candidates.map((decision) => normaliseSkuKey(decision.sku)));
    return unroledSelections.find((selection) => candidateSkus.has(normaliseSkuKey(selection.sku)));
  };

  const unfilledSlots = useMemo(
    () => systemSlots.filter((entry) => entry.slot.supply === "wyrestorm" && !entry.ucCovered && !entry.candidates.length && !chosenFor(entry.slot, entry.candidates)),
    [systemSlots, chosenByRole, unroledSelections],
  );

  function addSlotToProject(slot: SystemSlot, decision: RecommendationDecision, candidates: RecommendationDecision[]) {
    if (selectionBlockedByStrand) return;
    const selection = selectionFromDecision(decision, slot.quantity, slot.kind);
    const replaced = chosenFor(slot, candidates);
    const savedProject = saveProductSelectionToCurrentProject(
      {
        ...selection,
        source: `Discovery system design - ${slot.label}`,
        evidence: [
          `Fills the ${slot.label} slot (qty ${slot.quantity}): ${slot.purpose}`,
          ...(selection.evidence ?? []),
        ],
      },
      // The role's other candidates belong to the role too, so a product added
      // for it before roles were stored is replaced rather than left beside it.
      { roleSiblingSkus: candidates.map((candidate) => candidate.sku) },
    );

    const replacing = replaced && normaliseSkuKey(replaced.sku) !== normaliseSkuKey(decision.sku);
    setMessage(
      savedProject
        ? replacing
          ? `${decision.sku} replaced ${replaced.sku} as ${slot.label} (qty ${slot.quantity}).`
          : `${decision.sku} added to ${savedProject.name} as ${slot.label} (qty ${slot.quantity}).`
        : `${decision.sku} could not be added to a project.`,
    );
  }

  function addWholeSystemToProject(): boolean {
    if (selectionBlockedByStrand || !activeProject) return false;
    const omitted = new Set((activeProject?.productOmissions ?? []).map((entry) => entry.sku.trim().toUpperCase()));
    // A role the rep has already filled keeps their product: the batch must not
    // add the engine's best fit on top of a deliberate choice.
    const filled = systemSlots.filter((entry) => entry.candidates.length && !chosenFor(entry.slot, entry.candidates) && !omitted.has(entry.candidates[0].sku.trim().toUpperCase()));

    if (!filled.length) {
      const alreadySelected = systemSlots.some((entry) => entry.slot.supply === "wyrestorm" && chosenFor(entry.slot, entry.candidates));
      if (alreadySelected) {
        refreshDesignProject(activeProject.id);
        setMessage("The selected system is already in the project. Its design record is up to date.");
        return true;
      }
      setMessage("No system slots could be filled from the catalogue yet. Resolve a product role before building the proposal.");
      return false;
    }

    const selectionsBySku = new Map<string, {
      decision: RecommendationDecision;
      quantity: number;
      slotEvidence: string[];
      systemRole: string;
    }>();

    for (const entry of filled) {
      const decision = entry.candidates[0];
      const existing = selectionsBySku.get(decision.sku);
      const slotEvidence = `Fills the ${entry.slot.label} slot (qty ${entry.slot.quantity}): ${entry.slot.purpose}`;

      if (existing) {
        existing.quantity += entry.slot.quantity;
        existing.slotEvidence.push(slotEvidence);
      } else {
        selectionsBySku.set(decision.sku, {
          decision,
          quantity: entry.slot.quantity,
          slotEvidence: [slotEvidence],
          systemRole: entry.slot.kind,
        });
      }
    }

    let saved = 0;
    let projectName = "";

    for (const entry of selectionsBySku.values()) {
      const selection = selectionFromDecision(entry.decision, entry.quantity, entry.systemRole);
      const savedProject = saveProductSelectionToCurrentProject({
        ...selection,
        source: "Discovery system design - whole system",
        evidence: [
          ...entry.slotEvidence,
          ...(selection.evidence ?? []),
        ],
      });

      if (savedProject) {
        saved += 1;
        projectName = savedProject.name;
      }
    }

    const skipped = unfilledSlots.length;
    refreshDesignProject(activeProject.id);
    setMessage(
      saved
        ? `${saved} product${saved === 1 ? "" : "s"} added to ${projectName}.${
            skipped ? ` ${skipped} slot${skipped === 1 ? "" : "s"} still need a product.` : ""
          }`
        : "The system could not be added to a project.",
    );
    return saved > 0;
  }

  function buildProposalDraft() {
    if (!activeProject || (roomProjectId && activeProject.id !== roomProjectId)) {
      setMessage("Save the Discovery brief to a project before building its proposal.");
      return;
    }
    // The room and its cable schedule are useful in a draft while the equipment
    // roles are still open. The proposal readiness checks govern issue.
    if (!addWholeSystemToProject()) refreshDesignProject(activeProject.id);
    navigate(roomProjectId
      ? `${routeCatalogByKey.proposal.path}?${new URLSearchParams({ projectId: roomProjectId, roomFlow: "purpose" })}`
      : routeCatalogByKey.proposal.path);
  }

  const roomModel = useMemo(() => brief?.roomModel ?? {}, [brief]);
  const roomDecision = useMemo(() => {
    if (!brief) return undefined;
    const derived = deriveDiscoveryRoomDecision((brief.discoveryAnswers ?? {}) as DiscoveryAnswers);
    if (!brief.roomDecision) return derived;
    const contradictions = [...new Set([
      ...(brief.roomDecision.contradictions ?? []),
      ...(derived?.contradictions ?? []),
    ])];
    return contradictions.length ? { ...brief.roomDecision, contradictions } : brief.roomDecision;
  }, [brief]);

  // Run the full assurance ledger against the active project's product
  // selections so chain, regional, power, network and feedback checks surface
  // at selection time — not only at proposal export.
  const assurance = useMemo(() => {
    const products = activeProject?.productSelections ?? [];
    if (!products.length) return null;
    const requirementText = [
      need.technicalRequirement,
      need.productPath,
      need.distance,
      need.resolution,
      need.usb,
      roomModel.outcome,
      roomModel.application,
      roomModel.summary,
    ].filter(Boolean).join(" ");
    return buildDesignAssuranceLedger({
      products,
      requirementText,
      discoveryPercent: brief?.capturedPercent ?? (brief ? 100 : 0),
      topology: activeProject?.discoveryBrief?.topology,
      region: profile.region,
      feedback: activeProject?.feedback,
    });
  }, [activeProject, brief, need, roomModel, profile.region]);

  // Detect missing complementary products (TX/RX pairs, UC completeness, etc.)
  const bundleSuggestions = useMemo(() => {
    const products = activeProject?.productSelections ?? [];
    if (!products.length) return [];
    const requirementText = [
      need.technicalRequirement,
      roomModel.outcome,
      roomModel.application,
      roomModel.summary,
    ].filter(Boolean).join(" ");
    return suggestComplementaryProducts(products, requirementText);
  }, [activeProject, need, roomModel]);

  // Generate suggested kits based on room model
  const suggestedKits = useMemo(() => {
    const products = activeProject?.productSelections ?? [];
    return generateSuggestedKits(products, brief);
  }, [activeProject, brief]);

  // Detect missing accessories
  const missingAccessories = useMemo(() => {
    const products = activeProject?.productSelections ?? [];
    return detectMissingAccessories(products, brief);
  }, [activeProject, brief]);

  // Collect competitor brand losses from deal outcomes for battle card priority
  const brandLosses = useMemo(() => collectCompetitorBrandLosses(), []);

  const missingInformation = brief?.missingInformation ?? [];
  const discoveryAnswers = useMemo(() => {
    const snapshot = readActiveProjectDiscoverySnapshot();
    return (snapshot?.state.answers as DiscoveryAnswers | undefined) ?? brief?.discoveryAnswers ?? {};
  }, [activeProject?.id, brief]);
  const visibleDiscoveryQuestions = useMemo(() => {
    const application = text(discoveryAnswers.opportunity, text(brief?.roomModel?.application, "not-sure"));
    return getVisibleDiscoveryQuestions(application, discoveryAnswers);
  }, [discoveryAnswers, brief]);
  const { roomQuestions, verification } = groupRecommendationChecks(missingInformation, visibleDiscoveryQuestions, (id) => {
    if (id === "sources" && listedDiscoverySourceCount(discoveryAnswers) !== undefined) return true;
    if (id === DISPLAY_ROLES_QUESTION) return readDiscoveryDisplayRoles(discoveryAnswers).length > 0
      && Boolean(derivedDiscoveryDisplayFeeds(discoveryAnswers));
    if (id === "displays" && derivedDiscoveryDisplayFeeds(discoveryAnswers)) return true;
    const answer = discoveryAnswers[id];
    return wmDiscoveryHasAnswer(answer) && !isUnknownDiscoveryValue(wmDiscoveryAnswerToText(answer));
  });
  const firstRoomQuestions = roomQuestions.slice(0, 3);
  const moreRoomQuestions = roomQuestions.slice(3);
  const renderRoomQuestions = (questions: typeof roomQuestions) => (
    <ul className="wm-rec-check-list">
      {questions.map(question => (
        <li className="is-answerable" key={question.id}>
          <div className="wm-rec-check-summary">
            <span className="wm-rec-check-icon"><AlertTriangle size={16} aria-hidden="true" /></span>
            <div className="wm-rec-check-copy">
              <strong>{operationalQuestion(question).question}</strong>
            </div>
          </div>
          <div className="wm-rec-check-actions">
            <Link className="wm-ui-button wm-ui-button-secondary" to={discoveryResolveQuestionUrl(question.id, activeProject?.id)}>
              Answer in Discovery: {question.shortLabel}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );

  // Stranded quick-start defaults (a captured answer whose option a later
  // answer hid) and post-seed application drift (untouched quick-start answers
  // still following the previous application's profile) sit in the saved brief
  // and would distort the design, so both surface on the resolve rail with the
  // same notice the discovery page uses. Detection mirrors DiscoveryPage:
  // full visible question set, origin-aware through the persisted records.
  const strandedAnswers = useMemo((): StrandedQuickStartDefault[] => {
    const draft = readActiveProjectDiscoverySnapshot();
    if (!draft) return [];
    const draftAnswers = (draft.state.answers as DiscoveryAnswers | undefined) ?? {};
    const appliedDefaults = (draft.state.appliedDefaults as Partial<DiscoveryAnswers> | undefined) ?? {};
    return findStrandedQuickStartDefaults(getVisibleDiscoveryQuestions("not-sure", draftAnswers), draftAnswers, appliedDefaults);
  }, [activeProject?.id, brief]);
  const [strandedCleared, setStrandedCleared] = useState(false);
  const navigate = useNavigate();
  const visibleStrandedAnswers = strandedCleared ? [] : strandedAnswers;
  // Recomputed after the remove-stranded action (strandedCleared flips) so a
  // removed value that was also a drift item stops flagging.
  const applicationDrift = useMemo((): DiscoveryApplicationDrift | null => {
    if (strandedCleared) return null;
    const draft = readActiveProjectDiscoverySnapshot();
    if (!draft) return null;
    const seed = readQuickStartSeedRecord(draft.state.quickStartSeed);
    if (!seed) return null;
    const draftAnswers = (draft.state.answers as DiscoveryAnswers | undefined) ?? {};
    const application = text(draftAnswers.opportunity, "not-sure");
    const items = findQuickStartApplicationDrift(seed, draftAnswers, application);
    return items.length ? { previousApplication: seed.application, application, items } : null;
  }, [activeProject?.id, brief, strandedCleared]);
  // Product selection is refused while the brief still carries a stranded
  // default OR an untouched quick-start answer still following a previous
  // application's profile (the discovery integrity gate marked it
  // do-not-quote-yet): a recommendation built on a distorted brief must not be
  // selectable. The resolve rail above names the offending answers so the rep
  // can clear or re-choose them here or on the discovery page.
  const selectionBlockedByStrand = visibleStrandedAnswers.length > 0 || (applicationDrift?.items.length ?? 0) > 0;

  // Remove-stranded from the recommendations rail: clear every untouched
  // app-applied default from the persisted draft (so discovery resumes clean),
  // rebuild the brief from the remaining answers, re-run the decision-integrity
  // gate, persist through the same save path discovery uses, and recalculate
  // the recommendations. Rep-typed stranded answers stay — they are resolved
  // by re-choosing on the discovery page instead.
  function removeStrandedFromBrief() {
    const draft = readActiveProjectDiscoverySnapshot();
    if (!draft) return;
    const draftAnswers = { ...((draft.state.answers as DiscoveryAnswers | undefined) ?? {}) };
    const appliedDefaults = (draft.state.appliedDefaults as Partial<DiscoveryAnswers> | undefined) ?? {};
    const untouched = findStrandedQuickStartDefaults(getVisibleDiscoveryQuestions("not-sure", draftAnswers), draftAnswers, appliedDefaults)
      .filter((item) => item.origin === "quick-start");
    if (!untouched.length) return;

    let nextAnswers = draftAnswers;
    for (const item of untouched) {
      nextAnswers = removeDiscoveryAnswerValue(nextAnswers, item.questionId, item.optionValue);
    }
    const nextNotes = { ...((draft.state.notes as DiscoveryNotes | undefined) ?? {}) };
    const nextAppliedDefaults = { ...appliedDefaults };
    for (const item of untouched) {
      delete nextAppliedDefaults[item.questionId];
    }

    writeLatestDiscoverySnapshot({
      ...draft,
      state: { ...draft.state, answers: nextAnswers, appliedDefaults: nextAppliedDefaults, notes: nextNotes },
    });

    const application = text(nextAnswers.opportunity, "not-sure");
    const questions = getVisibleDiscoveryQuestions(application, nextAnswers);
    const persistedSeed = readQuickStartSeedRecord(draft.state.quickStartSeed);
    const integrity = evaluateDiscoveryDecisionIntegrity(questions, nextAnswers, nextNotes, questions, nextAppliedDefaults, persistedSeed);
    // The saved room model carries derived text per question (displayBehaviour,
    // usbTransport, …) rendered from the answers. A removed stranded value must
    // not survive there as a confirmed requirement, so drop the owning field.
    const removedQuestionIds = new Set(untouched.map((item) => item.questionId));
    const nextRoomModel: Record<string, unknown> = {
      ...((draft.brief?.roomModel ?? {}) as Record<string, unknown>),
    };
    for (const questionId of removedQuestionIds) {
      for (const field of roomModelFieldByQuestion[questionId] ?? []) {
        delete nextRoomModel[field];
      }
    }
    const nextBrief: StoredDiscoveryBrief = {
      ...(draft.brief ?? {}),
      roomModel: nextRoomModel,
      missingInformation: integrity.issues.map((issue) => issue.followUpQuestion),
      quoteSafetyStatus: integrity.canProceedToRecommendation ? "validate-before-quote" : "do-not-quote-yet",
    };
    const nextEvidence = buildDiscoveryRecommendationEvidence(nextBrief);
    const finalBrief: StoredDiscoveryBrief = {
      ...nextBrief,
      quoteSafetyStatus: integrity.canProceedToRecommendation ? nextEvidence.quoteSafetyStatus : "do-not-quote-yet",
      recommendationEvidence: nextEvidence,
    };
    writeLatestDiscoverySnapshot({
      ...draft,
      state: { ...draft.state, answers: nextAnswers, appliedDefaults: nextAppliedDefaults, notes: nextNotes },
      brief: finalBrief,
      savedAt: new Date().toISOString(),
    });
    saveDiscoveryBriefToProject(finalBrief, activeProject?.id);

    setStrandedCleared(true);
    // Rebuild the need from the CLEANED brief so the compatibility engine no
    // longer scores the requirement against the removed answer's behaviour
    // (reloadRecommendations alone would re-derive it from the stale need).
    const nextNeed = discoveryBriefToFinderNeed(finalBrief);
    if (nextNeed) setNeed(nextNeed);
    reloadRecommendations();
    setMessage(
      `Removed ${untouched.length} stranded answer${untouched.length === 1 ? "" : "s"}. Re-choose them on the discovery page if the room still needs them.`,
    );
  }

  // Remove-drift from the recommendations rail: clear every untouched
  // quick-start answer still following the previous application's profile
  // from the persisted draft, rebuild the brief, re-run the integrity gate,
  // and recalculate. Mirrors removeStrandedFromBrief; retyped answers stay.
  function removeDriftFromBrief() {
    const drift = applicationDrift;
    if (!drift || drift.items.length === 0) return;
    const draft = readActiveProjectDiscoverySnapshot();
    if (!draft) return;
    const seed = readQuickStartSeedRecord(draft.state.quickStartSeed);
    if (!seed) return;
    const draftAnswers = { ...((draft.state.answers as DiscoveryAnswers | undefined) ?? {}) };
    const appliedDefaults = { ...((draft.state.appliedDefaults as Partial<DiscoveryAnswers> | undefined) ?? {}) };
    let nextAnswers = draftAnswers;
    for (const item of drift.items) {
      const seeded = seed.answers[item.questionId];
      if (typeof seeded === "string") nextAnswers = removeDiscoveryAnswerValue(nextAnswers, item.questionId, seeded);
      delete appliedDefaults[item.questionId];
    }
    const nextNotes = { ...((draft.state.notes as DiscoveryNotes | undefined) ?? {}) };
    const questions = getVisibleDiscoveryQuestions(text(nextAnswers.opportunity, "not-sure"), nextAnswers);
    const integrity = evaluateDiscoveryDecisionIntegrity(questions, nextAnswers, nextNotes, questions, appliedDefaults, seed);
    const removedQuestionIds = new Set(drift.items.map((item) => item.questionId));
    const nextRoomModel: Record<string, unknown> = {
      ...((draft.brief?.roomModel ?? {}) as Record<string, unknown>),
    };
    for (const questionId of removedQuestionIds) {
      for (const field of roomModelFieldByQuestion[questionId] ?? []) {
        delete nextRoomModel[field];
      }
    }
    const nextBrief: StoredDiscoveryBrief = {
      ...(draft.brief ?? {}),
      roomModel: nextRoomModel,
      missingInformation: integrity.issues.map((issue) => issue.followUpQuestion),
      quoteSafetyStatus: integrity.canProceedToRecommendation ? "validate-before-quote" : "do-not-quote-yet",
    };
    const nextEvidence = buildDiscoveryRecommendationEvidence(nextBrief);
    const finalBrief: StoredDiscoveryBrief = {
      ...nextBrief,
      quoteSafetyStatus: integrity.canProceedToRecommendation ? nextEvidence.quoteSafetyStatus : "do-not-quote-yet",
      recommendationEvidence: nextEvidence,
    };
    writeLatestDiscoverySnapshot({
      ...draft,
      state: { ...draft.state, answers: nextAnswers, appliedDefaults, notes: nextNotes },
      brief: finalBrief,
      savedAt: new Date().toISOString(),
    });
    saveDiscoveryBriefToProject(finalBrief, activeProject?.id);
    setStrandedCleared(true);
    const nextNeed = discoveryBriefToFinderNeed(finalBrief);
    if (nextNeed) setNeed(nextNeed);
    reloadRecommendations();
    setMessage(
      `Removed ${drift.items.length} pre-filled answer${drift.items.length === 1 ? "" : "s"} that still followed the old profile. Re-choose them on the discovery page if the room still needs them.`,
    );
  }

  const requirementSummary = [
    need.technicalRequirement,
    need.productPath,
    need.distance,
    need.resolution,
    need.usb,
  ].filter(Boolean);
  const requiredSystemSlots = systemSlots.filter(({ slot }) => slot.required);
  const resolvedSystemSlots = requiredSystemSlots.filter(
    ({ slot, candidates, ucCovered }) => ucCovered || slot.supply === "external" || candidates.length > 0 || Boolean(chosenFor(slot, candidates)),
  );
  const systemUnitCount = systemSlots.reduce((total, { slot, ucCovered }) => total + (ucCovered ? 0 : slot.quantity), 0);

  function addToProject(decision: RecommendationDecision) {
    if (selectionBlockedByStrand) return;
    const savedProject = saveProductSelectionToCurrentProject(
      selectionFromDecision(decision),
    );

    setMessage(
      savedProject
        ? `${decision.sku} added to ${savedProject.name}.`
        : `${decision.sku} could not be added to a project.`,
    );
  }

  function reloadRecommendations() {
    const latestBrief = readLatestDiscoveryBrief();
    const nextNeed = discoveryBriefToFinderNeed(latestBrief);

    if (!latestBrief || !nextNeed) {
      setLoadState("missing");
      return;
    }

    setBrief(latestBrief);
    setNeed(nextNeed);
    setLoadState("loading");
    setMessage("");

    loadRecommendationsDecisionBoundary(latestBrief, nextNeed)
      .then(({ decisions: nextDecisions, slotPool: nextSlotPool }) => {
        setDecisions(nextDecisions);
        setSlotPool(nextSlotPool);
        setLoadState("ready");
      })
      .catch((error) => {
        console.error("[wingman] Recommendations: product selector reload failed", error);
        setLoadState("error");
      });
  }

  function openStage(nextStage: RecommendationStage) {
    setStage(nextStage);
    window.requestAnimationFrame(() => {
      const content = document.querySelector(".wm-rec-stage-content");
      if (content && typeof content.scrollIntoView === "function") {
        content.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  const hasResolveWork = missingInformation.length > 0 || visibleStrandedAnswers.length > 0 || Boolean(applicationDrift?.items.length);
  const overviewNextStage: RecommendationStage = hasResolveWork ? "resolve" : unfilledSlots.length ? "build" : "validate";
  const overviewNextAction = hasResolveWork
    ? roomQuestions.length
      ? `Review ${roomQuestions.length} room question${roomQuestions.length === 1 ? "" : "s"}`
      : "Review remaining details"
    : unfilledSlots.length
      ? "Resolve unfilled product roles"
      : "Review system validation";
  const purposeOverview = isGuided && roomProjectId && stage === "overview";

  return (
    <main
      className="wm-page wm-recommendations-page"
      data-wingman-page="true"
      data-wingman-page-key="recommendations"
    >
      <PageHero
        eyebrow="Discovery recommendations"
        title="Recommended system"
        purpose={purposeOverview ? "Review the setup and create a proposal draft for this room." : "Wingman has translated the Discovery brief into the product roles, quantities and dependencies needed to make the design work as one system."}
        nextMove={purposeOverview ? "Open checks carry into the draft for confirmation." : "Review the proposed architecture, confirm unresolved checks, then add the complete system to the active project."}
      />

      {brief && loadState === "ready" && !purposeOverview ? (
        <nav className="wm-rec-stage-picker" aria-label="Recommendation stages">
          
          <div className="wm-rec-stage-picker__tabs" role="tablist" aria-label="Recommendation review steps">
            {recommendationStages.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={stage === item.id}
                className={stage === item.id ? "is-active" : ""}
                onClick={() => openStage(item.id)}
              >
                <span>{index + 1}</span>
                <strong>{item.label}</strong>
                
              </button>
            ))}
          </div>
        </nav>
      ) : null}

      {loadState === "missing" ? (
        <SectionCard
          title="Complete Discovery first"
          subtitle="Recommendations require a saved Discovery brief so the selector has a room, application and technical requirement to evaluate."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Link
              className="wm-ui-button wm-ui-button-primary rounded-xl px-4 py-3 text-center font-black"
              to={routeCatalogByKey.discovery.path}
            >
              Open Discovery
            </Link>
            <Link
              className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 text-center font-black"
              to={routeCatalogByKey.catalogBrowser.path}
            >
              Browse the catalogue instead
            </Link>
          </div>
        </SectionCard>
      ) : null}

      {loadState === "loading" ? (
        <SectionCard
          title="Calculating recommendations"
          subtitle="Wingman is applying product-class, lifecycle, role and compatibility gates."
        >
          <div className="flex items-center gap-3 p-4">
            <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>Loading the governed product index and matching the Discovery brief.</span>
          </div>
        </SectionCard>
      ) : null}

      {loadState === "error" ? (
        <SectionCard
          title="Recommendations could not be calculated"
          subtitle="The saved Discovery brief remains available. Retry the product selector or review the brief."
        >
          <div className="flex flex-wrap gap-3">
            <button
              className="wm-ui-button wm-ui-button-primary rounded-xl px-4 py-3 font-black"
              type="button"
              onClick={reloadRecommendations}
            >
              Retry recommendations
            </button>
            <Link
              className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 font-black"
              to={routeCatalogByKey.discovery.path}
            >
              Review Discovery
            </Link>
          </div>
        </SectionCard>
      ) : null}

      {brief && loadState === "ready" ? (
        <>
          <div className="wm-rec-stage-content" data-recommendation-stage={stage}>
          {purposeOverview ? (
            <PurposeFirstRecommendation architecture={design.architectureReason} projectId={roomProjectId}
              slots={systemSlots} chosenFor={chosenFor} hasOpenRoles={requiredSystemSlots.length > resolvedSystemSlots.length}
              questionCount={roomQuestions.length} questions={renderRoomQuestions(roomQuestions)} verification={verification}
              onBuildProposal={buildProposalDraft} onReviewSystem={() => openStage("build")} />
          ) : stage === "overview" ? (
          <>
          <div className="wm-rec-context-card">
          <SectionCard
            title="Requirement used for matching"
            subtitle="The saved Discovery brief is the source for this recommendation. Review the compact decision summary here, then open a stage when you need the supporting record."
          >
            <div className="wm-rec-requirement-grid">
              <article className="wm-rec-requirement">
                <span className="wm-ui-kicker">Application</span>
                <strong className="mt-2 block">
                  {text(roomModel.application, text(roomModel.roomType, "Not confirmed"))}
                </strong>
              </article>
              <article className="wm-rec-requirement">
                <span className="wm-ui-kicker">Matching basis</span>
                <strong className="mt-2 block">
                  {requirementSummary.slice(0, 3).join(" · ") || "General product direction"}
                </strong>
              </article>
              <article className="wm-rec-requirement">
                <span className="wm-ui-kicker">Quote status</span>
                <strong className="mt-2 block">{quoteStatusLabel(brief)}</strong>
              </article>
            </div>

            {/* The requirement reasons and their answer traces are the same
                lines the capture and review print; Recommendations reads them
                from the shared child rather than keeping a second wording. */}
            {roomDecision ? <RoomDecisionRequirements decision={roomDecision} /> : null}
            <CarriedRoomFacts
              answers={(brief.discoveryAnswers ?? {}) as Record<string, unknown>}
              // The stored decision is the record's own; a brief saved before a
              // build wrote one is re-read from its answers rather than shown as
              // a recommendation with no room.
              decision={roomDecision}
            />

            <div className="wm-rec-context-actions">
              <Link
                className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 font-black"
                to={routeCatalogByKey.discovery.path}
              >
                Review Discovery
              </Link>
              <button
                className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 font-black"
                type="button"
                onClick={reloadRecommendations}
              >
                Recalculate
              </button>
              <Link
                className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 font-black"
                to={routeCatalogByKey.catalogBrowser.path}
              >
                Browse full catalogue
              </Link>
            </div>
          </SectionCard>
          </div>

          <section className="wm-rec-overview-system wm-ui-card" aria-labelledby="wm-rec-overview-system-title">
            <div>
              <p className="wm-ui-kicker">System snapshot</p>
              <h2 id="wm-rec-overview-system-title">{design.slots.length} roles, {systemUnitCount} units, one complete design</h2>
              <p>Wingman has separated the brief into signal, room and control roles. Review unresolved inputs before selecting products.</p>
            </div>
            <div className="wm-rec-overview-system__stats">
              <strong>{resolvedSystemSlots.length}/{requiredSystemSlots.length}</strong>
              <span>required roles resolved</span>
            </div>
            <button className="wm-ui-button wm-ui-button-primary" type="button" onClick={() => openStage(overviewNextStage)}>
              {overviewNextAction}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </section>
          </>
          ) : null}

          {stage === "resolve" ? (
          <>
          {visibleStrandedAnswers.length > 0 && (
            <DiscoveryStrandedDefaultsNotice
              items={visibleStrandedAnswers}
              applicationDrift={applicationDrift}
              onRemoveStranded={removeStrandedFromBrief}
              onRemoveDrift={removeDriftFromBrief}
              onOpenStep={(questionId) => navigate(`${routeCatalogByKey.discovery.path}?edit=${encodeURIComponent(questionId)}`)}
            />
          )}
          {missingInformation.length > 0 && <div className="wm-rec-checks-card">
            <SectionCard
              title="Move the design forward"
              subtitle="Answer the room questions you know. You can review the draft design while checks remain open."
            >
              <div className="wm-rec-resolution-summary" role="status" data-testid="recommendation-resolution-summary">
                <strong>{roomQuestions.length ? `${roomQuestions.length} room question${roomQuestions.length === 1 ? "" : "s"} to review` : "No room questions to answer"}</strong>
                <button className="wm-ui-button wm-ui-button-secondary" type="button" onClick={reloadRecommendations}>
                  <RefreshCw size={14} aria-hidden="true" /> Recalculate system
                </button>
              </div>
              {firstRoomQuestions.length > 0 && renderRoomQuestions(firstRoomQuestions)}
              {moreRoomQuestions.length > 0 && <details className="mt-4">
                <summary className="cursor-pointer font-semibold">Show {moreRoomQuestions.length} more room {moreRoomQuestions.length === 1 ? "question" : "questions"}</summary>
                {renderRoomQuestions(moreRoomQuestions)}
              </details>}
              {verification.length > 0 && <details className="mt-4">
                <summary className="cursor-pointer font-semibold">Site and technical follow-up</summary>
                <div className="wm-rec-follow-up-note">
                  <strong>Keep open for verification</strong>
                  <span>Ask the installer or design team to review these details before finalising the design.</span>
                  <Link to={activeProject ? discoveryResumeUrl(activeProject.id) : routeCatalogByKey.discovery.path}>Review the room brief</Link>
                </div>
                {groupVerificationTopics(verification).map(([topic, items]) => (
                  <details className="mt-3" key={topic}>
                    <summary className="cursor-pointer">{topic} ({items.length})</summary>
                    <ul className="wm-rec-check-list">
                      {items.map(item => <li key={item}><div className="wm-rec-check-copy"><p>{item}</p></div></li>)}
                    </ul>
                  </details>
                ))}
              </details>}
              {design.slots.length > 0 && <button className="wm-ui-button wm-ui-button-primary mt-4" type="button" onClick={() => openStage("build")}>
                Review draft system <ArrowRight size={16} aria-hidden="true" />
              </button>}
            </SectionCard>
          </div>}
          </>
          ) : null}
          {stage === "resolve" && !missingInformation.length && !visibleStrandedAnswers.length && !applicationDrift?.items.length ? (
            <SectionCard title="Discovery details are complete" subtitle="No unresolved Discovery checks are blocking the current recommendation.">
              <button className="wm-ui-button wm-ui-button-primary" type="button" onClick={() => openStage(unfilledSlots.length ? "build" : "validate")}>Continue to {unfilledSlots.length ? "system design" : "validation"} <ArrowRight size={16} aria-hidden="true" /></button>
            </SectionCard>
          ) : null}

          {stage === "build" && !design.slots.length ? (
            <SectionCard title="Confirm room details first" subtitle="Review the open questions so Wingman can recommend equipment for this room.">
              <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={() => openStage("resolve")}>Review open questions</button>
            </SectionCard>
          ) : null}

          {stage === "build" && design.slots.length ? (
            <section className="wm-rec-system wm-ui-card" aria-labelledby="wm-rec-system-title">
              <header className="wm-rec-system-header">
                <div className="wm-rec-system-heading">
                  <span className="wm-rec-system-icon"><Boxes size={25} aria-hidden="true" /></span>
                  <div>
                    <p className="wm-ui-kicker">Proposed system architecture</p>
                    <h2 id="wm-rec-system-title">What the complete solution needs</h2>
                    <p>{design.architectureReason} Each card below is a different job in the system—not an alternative to the whole design.</p>
                  </div>
                </div>
                <div className="wm-rec-system-stats" aria-label="System design status">
                  <span><strong>{resolvedSystemSlots.length}/{requiredSystemSlots.length}</strong> required roles resolved</span>
                  <span><strong>{systemUnitCount}</strong> total units</span>
                  <span className={unfilledSlots.length ? "is-warning" : "is-ready"}>
                    {unfilledSlots.length ? `${unfilledSlots.length} role${unfilledSlots.length === 1 ? "" : "s"} need review` : "System roles covered"}
                  </span>
                  <button
                    type="button"
                    className="wm-ui-button wm-ui-button-secondary"
                    onClick={() => setShowAlternatives((current) => !current)}
                    aria-pressed={showAlternatives}
                  >
                    {showAlternatives ? "Hide alternatives" : "Show alternatives"}
                  </button>
                </div>
              </header>

              {marketReference ? (
                <div className="wm-rec-slot-evidence">
                  <Route size={15} aria-hidden="true" />
                  <div>
                    <strong>{marketReference.title}</strong>
                    <p>{marketReference.signalPath}</p>
                    {marketReference.checks.map(check => <p key={check}>{check}</p>)}
                    <small>{marketReference.source}</small>
                  </div>
                </div>
              ) : null}

              <div className="wm-rec-system-flow" aria-label="System signal path">
                {systemSlots.map(({ slot }, index) => (
                  <div className="wm-rec-flow-step" key={`flow-${slot.kind}`}>
                    <span>{index + 1}</span>
                    <strong>{slot.label}</strong>
                    {index < systemSlots.length - 1 ? <ArrowRight size={16} aria-hidden="true" /> : null}
                  </div>
                ))}
              </div>

              <div className="wm-rec-slot-list">
                {systemSlots.map(({ slot, candidates, ucCovered }, index) => {
                  const lead = candidates[0];
                  // The rep's own pick is what the card shows once a role is
                  // filled, and the engine's lead moves into the swap list: a
                  // role holds one product, so the other candidates are the
                  // ways to change it rather than a second thing to add.
                  const chosen = chosenFor(slot, candidates);
                  // What the card speaks for is the rep's pick when the role is
                  // filled and the engine's lead otherwise; the remaining
                  // candidates are the ways to change it, not a second add.
                  const displayed = chosen
                    ? { sku: chosen.sku, title: chosen.title || chosen.sku }
                    : lead
                      ? { sku: lead.sku, title: productTitle(lead) }
                      : null;
                  const shownKey = displayed ? normaliseSkuKey(displayed.sku) : "";
                  const alternatives = shouldShowRecommendationAlternatives(showAlternatives)
                    ? candidates.filter((decision) => normaliseSkuKey(decision.sku) !== shownKey)
                    : [];
                  return (
                    <article className={`wm-rec-slot${slot.supply === "external" ? " is-external" : ""}${!lead && slot.supply === "wyrestorm" && !ucCovered ? " is-unresolved" : ""}${ucCovered ? " is-uc-covered" : ""}`} key={slot.kind}>
                      <div className="wm-rec-slot-index">{index + 1}</div>
                      <div className="wm-rec-slot-copy">
                        <div className="wm-rec-slot-title-row">
                          <div>
                            <span className="wm-rec-slot-role">System role</span>
                            <h3>{slot.label}</h3>
                          </div>
                          <div className="wm-rec-slot-badges">
                            <span className={slot.required ? "is-required" : "is-optional"}>{slot.required ? "Required" : "Optional"}</span>
                            <span>Qty {slot.quantity}</span>
                          </div>
                        </div>
                        <p className="wm-rec-slot-purpose">{slot.purpose}</p>

                        {slot.supply === "external" ? (
                          <div className="wm-rec-external-dependency">
                            <Link2 size={20} aria-hidden="true" />
                            <div>
                              <strong>Mandatory external dependency</strong>
                              <span>Specify the LED manufacturer’s processor/controller separately. It is required, but it is not a WyreStorm product.</span>
                            </div>
                          </div>
                        ) : displayed ? (
                          <div className="wm-rec-lead-product">
                            <div className="wm-rec-product-check"><Check size={18} aria-hidden="true" /></div>
                            <div>
                              <span>{chosen ? "Selected for this role" : "Best fit for this role"}</span>
                              <strong>{displayed.sku}</strong>
                              <p>{displayed.title}</p>
                            </div>
                            {chosen || !lead ? null : (
                              <button
                                type="button"
                                className="wm-ui-button wm-ui-button-secondary"
                                disabled={selectionBlockedByStrand}
                                title={selectionBlockedByStrand ? "Resolve the stranded discovery answers before selecting a product." : undefined}
                                onClick={() => addSlotToProject(slot, lead, candidates)}
                              >
                                Add role
                              </button>
                            )}
                          </div>
                        ) : ucCovered ? (
                          <div className="wm-rec-uc-covered">
                            <Check size={20} aria-hidden="true" />
                            <div><strong>Covered by UC all-in-one</strong><span>This role is built into the selected UC video bar or speakerphone. No separate product is needed.</span></div>
                          </div>
                        ) : (
                          <div className="wm-rec-unresolved">
                            <AlertTriangle size={20} aria-hidden="true" />
                            <div><strong>Product not resolved</strong><span>This role still belongs on the quote. Validate it with pre-sales before sending.</span></div>
                          </div>
                        )}

                        <div className="wm-rec-slot-evidence"><Route size={15} aria-hidden="true" /><span>Included because {slot.derivedFrom.join(" · ")}</span></div>

                        {alternatives.length ? (
                          <details className="wm-rec-alternatives">
                            <summary>
                              {chosen
                                ? "Change the product for this role"
                                : `Compare ${alternatives.length} alternative${alternatives.length === 1 ? "" : "s"} for this role`}
                            </summary>
                            <div>
                              {alternatives.map((decision) => (
                                <div className="wm-rec-alternative" key={decision.sku}>
                                  <span><strong>{decision.sku}</strong>{productTitle(decision)}</span>
                                  <button
                                    type="button"
                                    disabled={selectionBlockedByStrand}
                                    title={selectionBlockedByStrand ? "Resolve the stranded discovery answers before selecting a product." : undefined}
                                    onClick={() => addSlotToProject(slot, decision, candidates)}
                                  >
                                    Use this instead
                                  </button>
                                </div>
                              ))}
                            </div>
                          </details>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>

              {design.openQuestions.length ? (
                <aside className="wm-rec-open-questions">
                  <div><AlertTriangle size={20} aria-hidden="true" /><strong>Confirm before final quote</strong></div>
                  <ul>{design.openQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
                </aside>
              ) : null}

              <footer className="wm-rec-system-footer">
                <div><PackageCheck size={22} aria-hidden="true" /><span><strong>Add the proposed WyreStorm system</strong><small>Adds the best-fit product and correct quantity for every resolved role.</small></span></div>
                <button
                  className="wm-ui-button wm-ui-button-primary"
                  type="button"
                  disabled={selectionBlockedByStrand}
                  title={selectionBlockedByStrand ? "Resolve the stranded discovery answers before selecting a product." : undefined}
                  onClick={addWholeSystemToProject}
                >
                  {selectionBlockedByStrand ? "Resolve stranded answers first" : "Add complete system to project"}
                </button>
              </footer>
            </section>
          ) : null}

          {stage === "validate" ? (
          <details className="wm-rec-advanced-matches">
            <summary>Advanced: explore all matching products</summary>
          <SectionCard
            title="Additional governed product matches"
            subtitle={
              matches.length
                ? `${matches.length} governed lead candidate${matches.length === 1 ? "" : "s"} matched the saved requirement.`
                : "No eligible product passed the current compatibility gates."
            }
          >
            {matches.length ? (
              <div className="grid gap-4 xl:grid-cols-2">
                {matches.map((decision, index) => (
                  <article
                    className="wm-ui-card rounded-2xl border p-5"
                    key={decision.sku}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span className="wm-ui-kicker">
                          {index === 0 ? "Primary direction" : "Alternative"}
                        </span>
                        <h2 className="wm-ui-title mt-1 text-2xl font-black">{decision.sku}</h2>
                        <p className="mt-1 font-bold">{productTitle(decision)}</p>
                      </div>
                      {decision.status === "compatible" ? (
                        <CheckCircle2 className="h-6 w-6 shrink-0" aria-label="Compatible" />
                      ) : (
                        <ShieldCheck className="h-6 w-6 shrink-0" aria-label="Review required" />
                      )}
                    </div>

                    <p className="wm-ui-copy mt-4 text-sm leading-6">
                      {productDescription(decision)}
                    </p>

                    <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="font-black">Product class</dt>
                        <dd>{decision.profile.productClass.replace(/-/g, " ")}</dd>
                      </div>
                      <div>
                        <dt className="font-black">Lifecycle</dt>
                        <dd>{decision.lifecycleLabel}</dd>
                      </div>
                    </dl>

                    {decision.profile.specEvidence.io ||
                    decision.profile.specEvidence.usb ||
                    decision.profile.specEvidence.reach ? (
                      <div className="mt-4 rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-xs font-black uppercase tracking-wide text-slate-400">
                            Why it passed the gates
                          </strong>
                          <GovernedDataBadge tier={governedTiers.get(normaliseSkuKey(decision.sku))} />
                        </div>
                        <GovernedSpecEvidence evidence={decision.profile.specEvidence} />
                      </div>
                    ) : null}

                    {decision.reasons.length ? (
                      <ul className="mt-4 grid gap-1 text-sm">
                        {decision.reasons.slice(0, 3).map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    ) : null}

                    {decision.warningReasons.length ? (
                      <div className="mt-4 rounded-xl border p-3 text-sm">
                        <strong>Validate before selection</strong>
                        <ul className="mt-2 grid gap-1">
                          {decision.warningReasons.slice(0, 3).map((warning) => (
                            <li key={warning}>• {warning}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {/* Per-SKU assurance badge */}
                    <ProductAssuranceBadge
                      sku={decision.sku}
                      productAssurance={getProductAssurance(decision.sku)}
                      assuranceItems={assurance?.items ?? []}
                      compact={false}
                      maxWarnings={2}
                    />

                    <div className="mt-5 flex flex-wrap gap-3">
                      <button
                        className="wm-ui-button wm-ui-button-primary rounded-xl px-4 py-3 font-black"
                        type="button"
                        disabled={selectionBlockedByStrand}
                        title={
                          selectionBlockedByStrand
                            ? "Resolve the stranded discovery answers before selecting a product."
                            : undefined
                        }
                        onClick={() => addToProject(decision)}
                      >
                        {selectionBlockedByStrand ? "Resolve stranded answers first" : "Add to project"}
                      </button>
                      <Link
                        className="wm-ui-button wm-ui-button-secondary rounded-xl px-4 py-3 font-black"
                        to={`${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(decision.sku)}`}
                      >
                        Open product card
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border p-5">
                <strong className="wm-ui-title">No safe product direction yet.</strong>
                <p className="wm-ui-copy mt-2">
                  Review the missing information or broaden the architecture in Discovery before selecting a SKU.
                </p>
              </div>
            )}
          </SectionCard>
          </details>
          ) : null}

          {/* Missing Accessories Alerts */}
          {stage === "validate" && missingAccessories.length > 0 && (
            <section className="wm-ui-card rounded-2xl border p-5">
              <header className="mb-4">
                <p className="wm-ui-kicker">Before you quote</p>
                <h2 className="wm-ui-title text-xl font-black">Missing accessories detected</h2>
                <p className="wm-ui-copy text-sm">These items are missing from the BOM and may block a complete quote.</p>
              </header>
              <div>
                {missingAccessories.map((accessory) => (
                  <div
                    key={accessory.sku + accessory.category}
                    className={`wm-missing-accessory wm-missing-accessory--${accessory.severity}`}
                  >
                    <div className="wm-missing-accessory__icon">
                      {accessory.severity === "blocker" ? (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="wm-missing-accessory__content">
                      <p className="wm-missing-accessory__title">
                        {accessory.sku} — {accessory.name}
                      </p>
                      <p className="wm-missing-accessory__reason">{accessory.reason}</p>
                      {accessory.pairedWith && (
                        <p className="wm-missing-accessory__paired">Paired with: {accessory.pairedWith}</p>
                      )}
                    </div>
                    {accessory.sku !== "SPEAKER-REQ" && accessory.sku !== "NETWORK-INFRA" && accessory.sku !== "CABLE-INFRA" && (
                      <button
                        type="button"
                        className="wm-ui-button wm-ui-button-primary shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold"
                        onClick={() => {
                          if (!activeProject) return;
                          saveProductSelectionToCurrentProject({
                            sku: accessory.sku,
                            title: accessory.name,
                            source: "missing-accessory-detection",
                            evidence: [accessory.reason],
                          });
                          setMessage(`Added ${accessory.sku} to the project.`);
                        }}
                      >
                        <Plus className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Suggested Kits */}
          {stage === "handoff" && suggestedKits.length > 0 && (
            <section className="wm-ui-card rounded-2xl border p-5">
              <header className="mb-4">
                <p className="wm-ui-kicker">Suggested kits</p>
                <h2 className="wm-ui-title text-xl font-black">Complete system bundles</h2>
                <p className="wm-ui-copy text-sm">Based on your room model, these product bundles would complete the system. Add all products in a kit with one click.</p>
              </header>
              <div className="wm-suggested-kit-grid">
                {suggestedKits.map((kit) => (
                  <div key={kit.id} className="wm-suggested-kit">
                    <div className="wm-suggested-kit__header">
                      <div className="wm-suggested-kit__title">
                        <div className="wm-suggested-kit__icon">
                          <PackageCheck className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <h3 className="wm-suggested-kit__name">{kit.name}</h3>
                      </div>
                      <span className={`wm-suggested-kit__severity wm-suggested-kit__severity--${kit.severity}`}>
                        {kit.severity}
                      </span>
                    </div>
                    <p className="wm-suggested-kit__description">{kit.description}</p>
                    <div className="wm-suggested-kit__products">
                      {kit.products.map((product) => (
                        <div key={product.sku} className="wm-suggested-kit__product">
                          <span className="wm-suggested-kit__product-qty">{product.quantity}×</span>
                          <div className="wm-suggested-kit__product-info">
                            <p className="wm-suggested-kit__product-name">
                              {product.sku} — {product.name}
                            </p>
                            <p className="wm-suggested-kit__product-role">{product.role}</p>
                            <p className="wm-suggested-kit__product-reason">{product.reason}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="wm-suggested-kit__actions">
                      <button
                        type="button"
                        className="wm-ui-button wm-ui-button-primary rounded-xl px-4 py-2 font-bold"
                        onClick={() => {
                          if (!activeProject) return;
                          kit.products.forEach((product) => {
                            if (product.sku !== "CABLE-INFRA" && product.sku !== "NETWORK-INFRA") {
                              saveProductSelectionToCurrentProject({
                                sku: product.sku,
                                title: product.name,
                                source: `suggested-kit-${kit.id}`,
                                evidence: [product.reason],
                              });
                            }
                          });
                          setMessage(`Added ${kit.name} kit to the project (${kit.totalProducts} products).`);
                        }}
                      >
                        <Plus className="mr-1 inline h-4 w-4" aria-hidden="true" />
                        Add entire kit
                      </button>
                    </div>
                    <div className="wm-suggested-kit__based-on">
                      <strong>Based on:</strong> {kit.basedOn.join(" · ")}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {stage === "validate" && bundleSuggestions.length > 0 && (
            <section className="wm-ui-card rounded-2xl border p-5">
              <header className="mb-4">
                <p className="wm-ui-kicker">Complete this system</p>
                <h2 className="wm-ui-title text-xl font-black">Missing accessories &amp; companions</h2>
                <p className="wm-ui-copy text-sm">These products are commonly paired with what you have selected. Add them before quoting to avoid incomplete systems.</p>
              </header>
              <ul className="grid gap-3">
                {bundleSuggestions.map((suggestion) => (
                  <li key={suggestion.sku + suggestion.pairedWith} className={`flex items-start gap-3 rounded-xl border p-3 ${
                    suggestion.severity === "blocker"
                      ? "border-red-500/40 bg-red-950/30"
                      : "border-amber-500/30 bg-amber-950/20"
                  }`}>
                    <div className="mt-0.5 shrink-0">
                      {suggestion.severity === "blocker" ? (
                        <AlertTriangle className="h-4 w-4 text-red-400" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">
                        <span className={suggestion.severity === "blocker" ? "text-red-300" : "text-amber-300"}>{suggestion.sku}</span>
                        {" "}&middot;{" "}{suggestion.name}
                      </p>
                      <p className="mt-1 text-xs opacity-80">{suggestion.reason}</p>
                      {suggestion.pairedWith && (
                        <p className="mt-0.5 text-xs opacity-50">Paired with: {suggestion.pairedWith}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      className="wm-ui-button wm-ui-button-primary shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold"
                      onClick={() => {
                        if (!activeProject || suggestion.sku === "speakers" || suggestion.sku === "receivers") return;
                        saveProductSelectionToCurrentProject({
                          sku: suggestion.sku,
                          title: suggestion.name,
                          source: "system-bundler",
                          evidence: [suggestion.reason],
                        });
                        setMessage(`Added ${suggestion.sku} to the project.`);
                      }}
                    >
                      <Plus className="mr-1 inline h-3 w-3" aria-hidden="true" />
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {stage === "handoff" && brandLosses.length > 0 && (
            <RecommendationBrandLandscape brands={brandLosses} />
          )}

          {stage === "validate" && assurance && (assurance.blockers.length || assurance.warnings.length) ? (
            <section className="wm-ui-card rounded-2xl border p-5">
              <header className="mb-4">
                <p className="wm-ui-kicker">System assurance checks</p>
                <h2 className="wm-ui-title text-xl font-black">Technical release gates</h2>
                <p className="wm-ui-copy text-sm">These checks run against the products already in the active project and surface issues the selector alone cannot see.</p>
              </header>
              {assurance.blockers.length ? (
                <div className="mb-4 rounded-xl border border-red-500/40 bg-red-950/40 p-4">
                  <strong className="text-sm font-black text-red-400">Must resolve before quoting</strong>
                  <ul className="mt-2 grid gap-2 text-sm">
                    {assurance.blockers.map((item) => (
                      <li key={item.id} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                        <span>
                          {item.sku ? <strong>{item.sku}: </strong> : null}
                          {item.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {assurance.warnings.length ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-4">
                  <strong className="text-sm font-black text-amber-400">Validate before quoting</strong>
                  <ul className="mt-2 grid gap-2 text-sm">
                    {assurance.warnings.map((item) => (
                      <li key={item.id} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                        <span>
                          {item.sku ? <strong>{item.sku}: </strong> : null}
                          {item.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {stage === "handoff" ? (
            <RecommendationHandoffPanel
              unfilledCount={unfilledSlots.length}
              onReviewSystem={() => openStage("build")}
              onAddWholeSystem={addWholeSystemToProject}
              onBuildProposal={buildProposalDraft}
            />
          ) : null}

          {message ? (
            <div className="wm-ui-card mt-4 rounded-xl border p-4 font-bold" role="status">
              {message}
            </div>
          ) : null}

          {stage === "handoff" ? (
            <RecommendationHandoffLinks activeProjectId={activeProject?.id ?? null} />
          ) : null}

          <VerifyBeforeQuoteNote className="mt-4" />
          </div>
        </>
      ) : null}
    </main>
  );
}

export default RecommendationsPage;
