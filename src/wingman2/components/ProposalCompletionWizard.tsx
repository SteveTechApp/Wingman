import { effectiveRoomProducts, manualScopeRows } from "../lib/roomEquipmentSchedule";
import { networkBom, networkProposal } from "../lib/networkProposal";
import { ProposalCompletionWizardView } from "./ProposalCompletionWizardView";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import {
  saveProjectProposalToProject,
  mergeProposalVisualBlocks,
  saveRecommendationFeedback,
  updateStoredProject,
  useProjectStore,
  type StoredProject,
  type StoredProjectProposal,
  type StoredRecommendationFeedback,
} from "../features/projects";
import {
  normaliseProjectTopology,
} from "../lib/projectTopology";
import { projectTopologySurveyState } from "../lib/projectTopologyPlanning";
import { buildSiteSurveyChecklist } from "../lib/siteSurveyChecklist";
import { getInstallChecked } from "../lib/siteSurveyStorage";
import { useWingmanProfile, type WingmanProfile } from "../data/wingmanProfile";
import { asText, readDiscovery, savedProposalBomRows, standardAssumptions } from "../lib/proposalCompletionModel";
import { runProposalExport, type ProposalPart, type ProposalExportContext } from "../lib/proposalWizardExports";
import { wallRequirementsFromSummary } from "../lib/videowallOptions";
import { wallSurveyDisplayCount, wallSurveyGapText, wallSurveyGaps } from "../lib/wallSurvey";
import { currentResultRevision } from "../lib/resultRevisionLock";
import { buildInstallationSchedule } from "../lib/installationSchedule";
import { wallTransportPlan, wallTransportRequirements } from "../lib/videowallTransport";
import { servedDisplayRunMetres } from "../lib/hdbtDisplayReceiver";
import { displayRunProjectFix } from "../lib/displayRunFix";
import { dependencyUnquotedProject, pendingDependencyPrompts } from "../lib/dependencyScope";
import {
  validateProposalExport,
  type ExportValidationResult,
} from "../lib/proposalExportValidation";
import {
  computeProposalReadiness,
  createProposalWizardDefaults,
  getProposalDocumentTypeConfig,
  linesFromText,
  loadProposalWizardDraft,
  saveProposalWizardDraft,
  type ProposalWizardDraft,
} from "../lib/proposalWizard";
import { rankProductsByFamilyScores } from "../lib/productFamilyShortlistRanking";
import {
  buildSalesReadinessPackage,
  type SalesBomRow,
} from "../lib/salesReadiness";
import { compileProjectApplicationProposal } from "../lib/proposalCompiler";
import { useSubmitForApproval, useRecallProposal } from "../data/approvalStore";
import { proposalReadiness } from "../lib/proposalReadiness";
import {
  extractUnresolvedDiscoveryItems,
  unresolvedToRisks,
} from "../lib/unresolvedDiscoveryItems";
import { compileDesignProposal } from "../lib/designProposal";

const steps = [
  "Customer and project",
  "Requirements review",
  "Proposed solution",
  "Scope and delivery",
  "Review and export",
];

const SITE_CONDITION_LABELS: Record<string, string> = {
  "site-owner-contacts": "Site, facilities and AV/IT contacts",
  "site-room-use-layout": "Room use, shape and seating layout",
  "site-overall-construction": "Overall construction",
  "site-room-structure": "Room structure and fixing support",
  "site-floor-type": "Floor type",
  "site-ceiling-type": "Ceiling type",
  "site-wall-construction": "Wall construction and fixing surfaces",
  "site-ceiling-construction": "Ceiling construction and overhead access",
  "site-containment-type": "Containment",
  "site-cable-route": "Cable routes",
  "site-power-rack": "Power and equipment space",
  "site-electrical-capacity": "Electrical capacity and interference",
  "site-existing-av-audio": "Existing AV and sound system",
  "site-lighting-daylight": "Daylight and existing lighting",
  "site-acoustic-noise": "Room acoustics and noise",
  "site-view-obstructions": "Sightline obstructions",
  "site-installation-logistics": "Delivery and installation access",
  "site-access-constraints": "Other site and installation restrictions",
};

function deskBoxRequirements(brief: StoredProject["discoveryBrief"]): string[] {
  const requirements = brief?.roomModel?.deskBoxRequirements;
  return Array.isArray(requirements) ? requirements.map(item => asText(item)).filter(Boolean) : [];
}

function discoveryProposalFacts(brief: StoredProject["discoveryBrief"]): string[] {
  const room = brief?.roomModel ?? {};
  const siteConditions = room.siteConditions && typeof room.siteConditions === "object"
    ? room.siteConditions as Record<string, unknown>
    : {};
  const decision = brief?.roomDecision;
  return [
    room.roomDimensions ? `Room dimensions (L × W × H): ${asText(room.roomDimensions)}` : "",
    room.roomOccupancy ? `Expected occupancy: ${asText(room.roomOccupancy)}` : "",
    room.primaryDisplayArrangement ? `Primary display arrangement: ${asText(room.primaryDisplayArrangement)}` : "",
    room.displayCount ? `Total video feed endpoints: ${asText(room.displayCount)}` : "",
    room.repeaterDisplayCount ? `Repeater screen count: ${asText(room.repeaterDisplayCount)}` : "",
    ...(Array.isArray(room.repeaterDisplayPurpose) ? room.repeaterDisplayPurpose.map((item) => `Repeater purpose: ${asText(item)}`) : []),
    ...([
      ["Source positions", room.sourceCount], ["USB and KVM", room.usbNeeds], ["USB device behaviour", room.usbDeviceBehaviour], ["Camera quantity", room.cameraCount],
      ["Control interface", room.controlNeeds], ["Control actions", room.controlOperations], ["Control integration", room.controlIntegration],
      ["Remote support", room.remoteManagement], ["Remote support responsibilities", room.remoteManagementDetails],
      ["Outbound stream feed", room.outboundStreamFeed], ["Outbound stream audience", room.outboundStreamAudience],
      ["Outbound stream details", room.outboundStreamDetails],
    ] as const).flatMap(([label, value]) => {
      const detail = Array.isArray(value) ? value.map(item => asText(item)).filter(Boolean).join(", ") : asText(value);
      return detail ? [`${label}: ${detail}`] : [];
    }),
    ...(Array.isArray(room.cableSchedule) ? room.cableSchedule.map(item => `Cable route: ${asText(item)}`) : []),
    ...deskBoxRequirements(brief),
    room.connectionSummary ? `Captured signal paths: ${asText(room.connectionSummary)}` : "",
    ...(Array.isArray(room.equipmentSchedule) ? room.equipmentSchedule.map((item) => `Discovery equipment: ${asText(item)}`) : []),
    ...Object.entries(SITE_CONDITION_LABELS).flatMap(([key, label]) => siteConditions[key] ? [`${label}: ${asText(siteConditions[key])}`] : []),
    ...(decision ? [`Room decision: ${decision.roomType} — ${decision.summary}`] : []),
    ...(decision?.requirements ?? []).map((item) => `${item.label}: ${item.quantity}. ${item.because}`),
    ...(decision?.verifyOnSite ?? []).map((item) => `Site check: ${item}`),
    ...(decision?.assumptions ?? []).map((item) => `Assumption: ${item}`),
    ...(decision?.changesIf ?? []).map((item) => `Revisit the room decision if: ${item}`),
  ].filter(Boolean);
}

export function ProposalCompletionWizard() {
  const [query] = useSearchParams();
  const { activeProject, projects } = useProjectStore();
  const projectId = query.get("projectId");
  const project = projectId ? projects.find((entry) => entry.id === projectId) : activeProject;
  const { profile } = useWingmanProfile();

  if (!project) {
    return (
      <section className="wm-proposal-empty">
        <h1>Open a project before building a response</h1>
        <p>
          Customer output must remain attached to the correct Discovery brief,
          product selection, assumptions and project record.
        </p>
        <div>
          <Link to={routeCatalogByKey.projects.path}>Open projects</Link>
          <Link to={routeCatalogByKey.discovery.path}>Start Discovery</Link>
        </div>
      </section>
    );
  }

  return (
    <ProposalCompletionWizardContent
      key={project.id}
      project={project}
      projects={projects}
      profile={profile}
      openDraftReview={query.get("roomFlow") === "purpose"}
    />
  );
}

function ProposalCompletionWizardContent({
  project,
  projects,
  profile,
  openDraftReview,
}: {
  project: StoredProject;
  projects: StoredProject[];
  profile: WingmanProfile;
  openDraftReview: boolean;
}) {
  const discovery = useMemo(() => readDiscovery(project), [project]);
  const discoveryWithCompletion = useMemo(
    () => ({
      ...discovery,
      discoveryPercent: Number(project.discoveryBrief?.capturedPercent ?? 0),
    }),
    [discovery, project.discoveryBrief?.capturedPercent],
  );
  const assumptions = useMemo(
    () => standardAssumptions(project),
    [project],
  );
  const familyScores = useMemo(
    () =>
      project.recommendationEvidence?.productFamilyScores ??
      project.discoveryBrief?.recommendationEvidence?.productFamilyScores ??
      [],
    [project],
  );
  const selectedProducts = useMemo(
    () =>
      rankProductsByFamilyScores(
        effectiveRoomProducts(project.productSelections?.length
          ? project.productSelections : project.proposal?.products ?? [], project.discoveryBrief?.topology),
        familyScores,
      ),
    [familyScores, project.productSelections, project.proposal?.products, project.discoveryBrief?.topology],
  );

  // The feedback loop: every project's saved feedback feeds the readiness
  // package so a lesson learned on one opportunity (wrong-fit SKU, missing
  // accessory) informs the next proposal that selects the same product.
  const crossProjectFeedback = useMemo(
    () => projects.flatMap((item) => item.feedback ?? []),
    [projects],
  );

  // Site-survey edits (cable lengths, install checkboxes) live in localStorage
  // and are written by SiteSurveyChecklist / siteSurveyStorage. Tick on the
  // shared survey-edited event and cross-tab storage events so the
  // needs-site-survey flag below reflects the latest on-site confirmation
  // state instead of going stale after a checkbox is toggled. Conflict
  // adoptions and poll merges save from the server side and deliberately do
  // not announce themselves as local edits, so tick on the sync-update event
  // they dispatch as well.
  const [surveyTick, setSurveyTick] = useState(0);
  useEffect(() => {
    const refresh = () => setSurveyTick((tick) => tick + 1);
    window.addEventListener("wingman:survey-edited", refresh);
    window.addEventListener("wingman:survey-sync-update", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("wingman:survey-edited", refresh);
      window.removeEventListener("wingman:survey-sync-update", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const salesReadiness = useMemo(
    () =>
      buildSalesReadinessPackage({
        products: selectedProducts,
        discovery: { ...discoveryWithCompletion, audioDesign: project.discoveryBrief?.roomModel?.audioDesign },
        assumptions:
          project.proposal?.verification
            ? project.proposal.assumptions
            : assumptions,
        ingest: project.ingest,
        compareRun: project.compareRuns?.[0] ?? null,
        topology: project.discoveryBrief?.topology,
        // Prompts this rep has already answered stay out of the BOM, and the
        // document's dependency list still names the question.
        unquotedDependencySkus: project.unquotedDependencySkus,
        region: profile.region,
        feedback: crossProjectFeedback,
      }),
    [
      assumptions,
      crossProjectFeedback,
      discoveryWithCompletion,
      profile.region,
      project.compareRuns,
      project.discoveryBrief?.topology,
      project.discoveryBrief?.roomModel?.audioDesign,
      project.ingest,
      project.proposal,
      project.unquotedDependencySkus,
      selectedProducts,
    ],
  );

  const defaults = useMemo(
    () => {
      const discoveryFingerprint = JSON.stringify([
        project.name,
        discovery.customerName,
        discovery.contactName,
        profile.reportPreparedBy || profile.userName || project.owner,
        discovery.projectTitle,
        discovery.summary,
        discovery.roomSize,
        discovery.sourceCount,
        discovery.sourceConnection,
        discovery.displayCount,
        discovery.displayBehaviour,
        discovery.signal,
        discovery.usb,
        discovery.audio,
        discovery.control,
        discovery.distance,
        discovery.network,
      ]);

      const proposalDefaults = createProposalWizardDefaults({
        projectId: project.id,
        projectName: project.name,
        customerName: discovery.customerName,
        contactName: discovery.contactName,
        discoveryFingerprint,
        preparedBy:
          profile.reportPreparedBy ||
          profile.userName ||
          project.owner,
        executiveSummary: project.proposal?.summary || project.proposal?.applicationProposal?.executiveSummary || discovery.summary,
        architectureNarrative:
          project.proposal?.salesContent?.architecture || discovery.architecture ||
          familyScores[0]?.family ||
          "Architecture to be confirmed from the completed Discovery brief and selected product path.",
        proposedSolution:
          project.proposal?.salesContent?.solutionOverview || project.proposal?.applicationProposal?.solutionOverview,
        assumptions,
        dependencies:
          salesReadiness.governedDependencies.map(
            (item) =>
              `${item.label}: ${item.validationQuestion}`,
          ),
      });
      if (project.proposal?.salesContent) {
        proposalDefaults.customerObjectives = project.proposal.salesContent.objectives;
        proposalDefaults.externalScope = project.proposal.salesContent.externalScope;
      }
      const scope = project.proposal?.applicationProposal?.thirdPartyScope ?? [];
      if (scope.length) {
        proposalDefaults.externalScope = [
          proposalDefaults.externalScope,
          ...scope.map((item) => `${item.category} | ${item.responsibility} | ${item.status} — ${item.description}`),
        ].filter(Boolean).join("\n");
      }
      return proposalDefaults;
    },
    [
      assumptions,
      discovery.architecture,
      discovery.audio,
      discovery.contactName,
      discovery.control,
      discovery.customerName,
      discovery.displayBehaviour,
      discovery.displayCount,
      discovery.distance,
      discovery.network,
      discovery.projectTitle,
      discovery.roomSize,
      discovery.signal,
      discovery.summary,
      discovery.sourceConnection,
      discovery.sourceCount,
      discovery.usb,
      familyScores,
      profile.reportPreparedBy,
      profile.userName,
      project.id,
      project.name,
      project.owner,
      project.proposal?.salesContent,
      project.proposal?.summary,
      project.proposal?.applicationProposal?.solutionOverview,
      project.proposal?.applicationProposal?.executiveSummary,
      project.proposal?.applicationProposal?.thirdPartyScope,
      salesReadiness.governedDependencies,
    ],
  );

  const [activeStep, setActiveStep] = useState(openDraftReview ? steps.length - 1 : 0);
  const [draft, setDraft] = useState<ProposalWizardDraft>(() =>
    loadProposalWizardDraft(project.id, defaults),
  );
  const [exportMessage, setExportMessage] = useState("");
  const [feedbackRating, setFeedbackRating] = useState<StoredRecommendationFeedback["rating"] | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [showValidationDetails, setShowValidationDetails] = useState(false);
  const submitForApproval = useSubmitForApproval();
  const recallProposal = useRecallProposal();

  // Reload the draft ONLY when the discovery source data actually changed.
  // `defaults` recomputes whenever the project store round-trips (the 250 ms
  // proposal autosave), so comparing its identity would wipe a user's typed
  // Step-1 overrides on every keystroke. The fingerprint string covers every
  // discovery/profile/project field that feeds the defaults, so a changed
  // fingerprint is the only condition that requires a refresh.
  useEffect(() => {
    setDraft((current) =>
      current.discoveryFingerprint === defaults.discoveryFingerprint
        ? current
        : loadProposalWizardDraft(project.id, defaults),
    );
  }, [defaults, project.id]);

  const replacements = useMemo(() => manualScopeRows(project.discoveryBrief?.topology), [project.discoveryBrief?.topology]);
  const baseBomRows = salesReadiness.bomRows.length || replacements.length
    ? salesReadiness.bomRows
    : savedProposalBomRows(project.proposal?.bomRows);
  const bomRows = useMemo<SalesBomRow[]>(() => {
      const authored = baseBomRows.map((row) => ({
        ...row,
        qty:
          draft.bomQuantities[row.sku] ??
          row.qty ??
          1,
      }));
      authored.push(...replacements.map((row, index) => ({ ...row, item: authored.length + index + 1 })));
      return networkBom(authored, networkProposal({
        discoveryBrief: project.discoveryBrief, productSelections: selectedProducts, productOmissions: project.productOmissions,
      }, authored).additions);
    }, [baseBomRows, replacements, draft.bomQuantities, project.discoveryBrief, project.productOmissions, selectedProducts]);

  // Keep surveyed installation scope with the proposal schedule.
  const installation = useMemo(
    () => buildInstallationSchedule(wallTransportRequirements(wallRequirementsFromSummary(project.videowall ?? null))),
    [project.videowall],
  );

  const applicationProposal = useMemo(() => {
    const saved = project.proposal?.applicationProposal;
    const live = compileProjectApplicationProposal({
      vertical: asText(project.discoveryBrief?.roomModel?.vertical) || "Commercial AV",
      application: discovery.projectTitle,
      summary: draft.executiveSummary || discovery.summary,
      architecture: draft.architectureNarrative || discovery.architecture,
      products: selectedProducts,
      bomRows,
      assumptions: linesFromText(draft.assumptions),
      audioDesign: project.discoveryBrief?.roomModel?.audioDesign,
    });
    // Generated room facts are a snapshot, not a running history of prior surveys.
    // Older project-generated records predate the explicit source marker.
    const generated = saved?.generatedFromProject || saved?.marketStory?.startsWith("The proposal is focused on ");
    const base = !saved ? live : generated ? {
      ...saved, generatedFromProject: true, technicalFacts: live.technicalFacts,
      architectureDiagram: live.architectureDiagram, productSpecifications: live.productSpecifications,
      thirdPartyScope: live.thirdPartyScope, customerNeed: live.customerNeed, solutionOverview: live.solutionOverview,
      userJourney: live.userJourney,
    } : saved;
    const technicalFacts = Array.from(new Set([...base.technicalFacts, ...discoveryProposalFacts(project.discoveryBrief)]));
    return { ...base, technicalFacts };
  }, [bomRows, discovery.architecture, discovery.projectTitle, discovery.summary, draft.architectureNarrative, draft.assumptions, draft.executiveSummary, project.discoveryBrief, project.proposal?.applicationProposal, selectedProducts]);

  const surveyAcceptanceCriteria = useMemo(() => {
    const room = project.discoveryBrief?.roomModel;
    const requirements = room?.commissioningRequirements;
    return Array.from(new Set([
      ...(Array.isArray(requirements) ? requirements.map(asText).filter(Boolean) : []),
      ...linesFromText(asText(room?.commissioningDetails)),
    ]));
  }, [project.discoveryBrief]);

  const discoveryPercent = Number(
    project.discoveryBrief?.capturedPercent ??
      (project.discoveryBrief ? 100 : 0),
  );

  const readiness = useMemo(
    () =>
      computeProposalReadiness({
        discoveryPercent,
        executiveSummary: draft.executiveSummary,
        proposedSolution: draft.proposedSolution,
        architectureNarrative: draft.architectureNarrative,
        customerName: draft.customerName,
        projectName: draft.projectName,
        preparedBy: draft.preparedBy,
        proposalReference: draft.proposalReference,
        bomRowCount: bomRows.length,
        solutionConfirmed: draft.solutionConfirmed,
        continueWithoutBom: draft.continueWithoutBom,
        reviewConfirmed: draft.reviewConfirmed,
        technicalBlockerCount: salesReadiness.assurance.blockers.length,
      }),
    [
      bomRows.length,
      discoveryPercent,
      draft.architectureNarrative,
      draft.continueWithoutBom,
      draft.customerName,
      draft.executiveSummary,
      draft.preparedBy,
      draft.projectName,
      draft.proposalReference,
      draft.proposedSolution,
      draft.reviewConfirmed,
      draft.solutionConfirmed,
      salesReadiness.assurance.blockers.length,
    ],
  );

  const chainBlockers = useMemo(() => {
    return salesReadiness.assurance.blockers.filter((item) =>
      item.id.startsWith("chain-") ||
      item.domain === "physical"
    );
  }, [salesReadiness.assurance.blockers]);

  // A saved wall carries its own cable-run estimate, so the limits are checked
  // here: a run longer than its transport blocks the export rather than only
  // appearing in the schedule inside the finished document. Summaries saved
  // before the layout answers existed cannot be costed, and the plan would
  // quote an invented run rather than a limit.
  const wallRequirements = useMemo(
    () => wallTransportRequirements(wallRequirementsFromSummary(project.videowall ?? null)),
    [project.videowall],
  );
  const wallTransport = useMemo(
    () => (wallRequirements ? wallTransportPlan(wallRequirements) : null),
    [wallRequirements],
  );
  // Enclosure and termination are what the installer sets out from, so a short
  // survey is named here as well as in the export validation list: the rep sees
  // which links the document will print without install detail.
  const wallSurvey = useMemo(() => {
    if (!wallRequirements || !wallTransport) return null;
    const gaps = wallSurveyGaps(wallTransport, wallRequirements.linkDetails);
    return gaps.length ? { gaps, text: wallSurveyGapText(gaps, wallSurveyDisplayCount(wallTransport)) } : null;
  }, [wallRequirements, wallTransport]);

  const exportValidation = useMemo<ExportValidationResult>(() =>
    validateProposalExport({
      products: selectedProducts,
      bomRows,
      topology: project.discoveryBrief?.topology,
      routeReview: {
        templateId: project.discoveryBrief?.roomModel?.sourceTemplateId,
        answers: project.discoveryBrief?.discoveryAnswers,
      },
      discoveryConversation: project.discoveryBrief?.discoveryConversation,
      wallRequirements,
      // The run this room's survey recorded: a display receiver quoted on a span
      // past its rating cannot carry the link, so the document is held rather
      // than issued around it. A project that recorded no run is not blocked.
      // A project saved from a room carried in spans records the span, so the
      // wizard measures the receiver against the run it actually serves.
      displayRunMetres: servedDisplayRunMetres(project.discoveryBrief?.roomModel),
    }),
    [
      bomRows,
      project.discoveryBrief?.topology,
      project.discoveryBrief?.discoveryAnswers,
      project.discoveryBrief?.discoveryConversation,
      selectedProducts,
      wallRequirements,
      project.discoveryBrief?.roomModel,
    ],
  );

  // The display-run blocker names the change that clears it, and this applies
  // it: the rep exporting from this project is the one holding the survey, so
  // sending them to the template to schedule a repeater asks them to walk to
  // another surface for a decision already made. The write is the project
  // record's own — the set on its schedule and the span on its room model — so
  // the same store change reaches this page and the record.
  const displayRunPlan = useMemo(() => displayRunProjectFix(project)?.plan ?? null, [project]);
  const displayRunFix = displayRunPlan
    ? {
        runMetres: displayRunPlan.runMetres,
        onSchedule: () => {
          let applied = false;
          updateStoredProject(project.id, (current) => {
            const fix = displayRunProjectFix(current);
            if (!fix) return current;
            applied = true;
            return fix.project;
          });
          return applied;
        },
      }
    : null;

  // A dependency prompt has no catalogue part behind it, so the export gate is
  // where its question has to be answered: the rep records it as a documented
  // dependency, and the proposal stops carrying an unsupported product line. Each
  // prompt is answered on its own, because they are separate scope decisions.
  const dependencyPrompts = pendingDependencyPrompts(salesReadiness.governedDependencies, project.unquotedDependencySkus);
  const dependencyScopeFixes = dependencyPrompts.length
    ? {
        dependencies: dependencyPrompts,
        onRecord: (sku: string) => {
          let applied = false;
          updateStoredProject(project.id, (current) => {
            const next = dependencyUnquotedProject(current, sku);
            if (!next) return current;
            applied = true;
            return next;
          });
          return applied;
        },
      }
    : null;

  // Unified product/BOM readiness — same scorer the template path uses.
  const productReadiness = useMemo(
    () =>
      proposalReadiness({
        products: selectedProducts,
        bomRows,
        assumptions,
        exportValidation,
        topology: project.discoveryBrief?.topology,
        discoveryConversation: project.discoveryBrief?.discoveryConversation,
      }),
    [selectedProducts, bomRows, assumptions, exportValidation, project.discoveryBrief],
  );

  // Final readiness: the lower of wizard-completion and product-readiness.
  const finalReadinessScore = Math.min(readiness.score, productReadiness.score);

  const typeConfig = getProposalDocumentTypeConfig(
    draft.documentType,
  );

  // Project storage can return fresh objects after an autosave. Track the
  // rendered visual content so an unchanged save does not schedule another.
  const visualBlocksJson = JSON.stringify(mergeProposalVisualBlocks(project.visualAssets, project.proposal?.visualBlocks));
  const visualBlocks = useMemo(() => JSON.parse(visualBlocksJson) as NonNullable<StoredProjectProposal["visualBlocks"]>, [visualBlocksJson]);
  const proposal = useMemo<StoredProjectProposal>(
    () => {
      const baseProposal: StoredProjectProposal = {
      title:
        draft.projectName ||
        project.name,
      salesContent: { objectives: draft.customerObjectives, solutionOverview: draft.proposedSolution, architecture: draft.architectureNarrative, externalScope: draft.externalScope || "" },
      summary:
        draft.executiveSummary ||
        discovery.summary,
      sections: typeConfig.sections,
      products: selectedProducts,
      displayPlan: {
        primaryArrangement: asText(project.discoveryBrief?.roomModel?.primaryDisplayArrangement),
        totalFeedCount: asText(project.discoveryBrief?.roomModel?.displayCount),
        repeaterCount: asText(project.discoveryBrief?.roomModel?.repeaterDisplayCount),
        repeaterPurpose: Array.isArray(project.discoveryBrief?.roomModel?.repeaterDisplayPurpose)
          ? project.discoveryBrief.roomModel.repeaterDisplayPurpose.map(asText)
          : [],
        behaviour: Array.isArray(project.discoveryBrief?.roomModel?.displayBehaviour)
          ? project.discoveryBrief.roomModel.displayBehaviour.map(asText)
          : project.discoveryBrief?.roomModel?.displayBehaviour
            ? [asText(project.discoveryBrief.roomModel.displayBehaviour)]
            : [],
      },
      productFamilyScores: familyScores,
      assumptions: linesFromText(draft.assumptions),
      outputPurpose: salesReadiness.outputPurpose,
      governedDependencies:
        salesReadiness.governedDependencies,
      bomRows: bomRows.map((row) => ({
        item: row.item,
        sku: row.sku,
        description: row.description,
        role: row.role,
        qty: row.qty,
        ...(row.networkBaseQty !== undefined ? { networkBaseQty: row.networkBaseQty } : {}),
        type: row.type,
        status: row.status,
        evidence: row.evidence,
        notes: row.notes,
      })),
      evidence: Array.from(
        new Set([
          ...deskBoxRequirements(project.discoveryBrief),
          ...salesReadiness.evidence,
          ...(
            project.recommendationEvidence?.evidenceUsed ??
            project.discoveryBrief?.recommendationEvidence?.evidenceUsed ??
            []
          ),
        ]),
      ),
      repGuidance: [
        ...linesFromText(draft.nextSteps),
        ...salesReadiness.repGuidance,
      ].slice(0, 15),
      governanceWarnings: [
        ...salesReadiness.governanceWarnings,
        ...unresolvedToRisks(
          extractUnresolvedDiscoveryItems({
            discoveryConversation: project.discoveryBrief?.discoveryConversation,
            decisionEvidence: project.discoveryBrief?.decisionEvidence,
          }),
        ),
      ],
      validationNotes:
        salesReadiness.validationNotes,
      visualBlocks,
      readinessScore: finalReadinessScore,
      readinessRevision: currentResultRevision(project.discoveryBrief, {
        requirements: project.requirements,
        productSelections: project.productSelections,
      }),
      approvalRevision: project.proposal?.approvalRevision,
      stale: false,
      staleKinds: undefined,
      staleReasons: undefined,
      verification: project.proposal?.verification,
      applicationProposal,
      surveyAcceptanceCriteria,
      companyName: profile.companyName,
      preparedBy: draft.preparedBy,
      proposalFooter: profile.proposalFooter,
      companyLogoDataUrl:
        profile.companyLogoDataUrl,
      contactEmail: profile.email,
      contactPhone: profile.phone,
      discoveryConversation:
        project.discoveryBrief?.discoveryConversation ?? [],
      approvalStatus: project.proposal?.approvalStatus ?? "draft",
      submittedBy: project.proposal?.submittedBy,
      submittedAt: project.proposal?.submittedAt,
      approvedBy: project.proposal?.approvedBy,
      approvedAt: project.proposal?.approvedAt,
      approvalComments: project.proposal?.approvalComments,
      submittedRevisionHash: project.proposal?.submittedRevisionHash,
      approvedRevisionHash: project.proposal?.approvedRevisionHash,
      updatedAt: new Date().toISOString(),
      };
      const designRevision = compileDesignProposal({
        id: project.id, name: project.name, owner: project.owner, ownerId: project.ownerId,
        stage: project.stage, status: project.status, updated: project.createdAt,
        createdAt: project.createdAt, updatedAt: project.createdAt, resumeTo: project.resumeTo,
        requirements: project.requirements, discoveryBrief: project.discoveryBrief,
        productSelections: selectedProducts, productOmissions: project.productOmissions, proposal: baseProposal,
      });
      const approvedMatches = baseProposal.approvedRevisionHash === designRevision.contentHash;
      const submittedMatches = baseProposal.submittedRevisionHash === designRevision.contentHash;
      return {
        ...baseProposal,
        designRevision,
        ...((baseProposal.approvalStatus === "approved" && !approvedMatches) || (baseProposal.approvalStatus === "pending" && !submittedMatches)
          ? { approvalStatus: "draft" as const, approvedBy: undefined, approvedAt: undefined, approvedRevisionHash: undefined, approvalRevision: undefined, submittedBy: undefined, submittedAt: undefined, submittedRevisionHash: undefined, approvalComments: "Approval cleared because the design changed." }
          : {}),
      };
    },
    [
      bomRows,
      discovery.summary,
      draft.assumptions,
      draft.executiveSummary,
      draft.customerObjectives,
      draft.architectureNarrative,
      draft.proposedSolution,
      draft.externalScope,
      draft.nextSteps,
      draft.preparedBy,
      draft.projectName,
      familyScores,
      profile.companyLogoDataUrl,
      profile.companyName,
      profile.email,
      profile.phone,
      profile.proposalFooter,
      project.discoveryBrief,
      project.requirements,
      project.productOmissions,
      project.productSelections,
      project.id,
      project.owner,
      project.ownerId,
      project.stage,
      project.status,
      project.createdAt,
      project.resumeTo,
      project.name,
      applicationProposal,
      surveyAcceptanceCriteria,
      project.proposal?.verification,
      visualBlocks,
      project.proposal?.approvalStatus,
      project.proposal?.submittedBy,
      project.proposal?.submittedAt,
      project.proposal?.approvedBy,
      project.proposal?.approvedAt,
      project.proposal?.approvalComments,
      project.proposal?.approvalRevision,
      project.proposal?.submittedRevisionHash,
      project.proposal?.approvedRevisionHash,
      project.recommendationEvidence?.evidenceUsed,
      finalReadinessScore,
      salesReadiness.evidence,
      salesReadiness.governanceWarnings,
      salesReadiness.governedDependencies,
      salesReadiness.outputPurpose,
      salesReadiness.repGuidance,
      salesReadiness.validationNotes,
      selectedProducts,
      typeConfig.sections,
    ],
  );

  const customerOutputBlocked = chainBlockers.length > 0 || !exportValidation.allowed || Boolean(proposal.designRevision?.blockers.length);

  useEffect(() => {
    saveProposalWizardDraft(draft);
  }, [draft]);

  const hasSavedProposal = Boolean(project.proposal);
  const lastSaved = useRef("");
  useEffect(() => {
    // Saving updates the project store, which rebuilds the proposal. Rewriting
    // that same document every 250 ms prevents the sync debounce from firing.
    const key = JSON.stringify([project.id, proposal], (field, value) =>
      field === "updatedAt" || field === "compiledAt" ? undefined : value);
    if (hasSavedProposal && lastSaved.current === key) return;
    const save = () => {
      lastSaved.current = key;
      saveProjectProposalToProject(proposal, project.id);
    };
    if (openDraftReview && !hasSavedProposal) {
      save();
      return;
    }
    const timer = window.setTimeout(save, 250);

    return () => window.clearTimeout(timer);
  }, [proposal, project.id, hasSavedProposal, openDraftReview]);

  function updateDraft<K extends keyof ProposalWizardDraft>(
    key: K,
    value: ProposalWizardDraft[K],
  ) {
    setDraft((current) => ({
      ...current,
      [key]: value,
      updatedAt: new Date().toISOString(),
    }));
    setExportMessage("");
  }

  const topologyInfraValue = useMemo(() => {
    const topology = normaliseProjectTopology(project.discoveryBrief?.topology);
    if (topology.connections.length === 0) {
      return [discovery.distance, discovery.network]
        .filter(Boolean)
        .join(" - ") || "Not confirmed";
    }

    const hasUsbService = (services: string[]) =>
      services.some((s) => ["usb-2", "usb-3", "usb-kvm"].includes(s));

    // Extract exact figures from the route-planned connections.
    const videoConnections = topology.connections.filter(
      (c) => !hasUsbService(c.services) && c.id !== "planning-exception-path",
    );
    const usbConnections = topology.connections.filter(
      (c) => hasUsbService(c.services),
    );
    const exceptionConnection = topology.connections.find(
      (c) => c.id === "planning-exception-path",
    );

    const videoMetres = videoConnections
      .filter((c) => c.lengthMetres !== undefined && c.lengthMetres > 0)
      .map((c) => c.lengthMetres as number);
    const usbMetres = usbConnections
      .filter((c) => c.lengthMetres !== undefined && c.lengthMetres > 0)
      .map((c) => c.lengthMetres as number);
    const exceptionMetres =
      exceptionConnection?.lengthMetres !== undefined &&
      exceptionConnection.lengthMetres > 0
        ? exceptionConnection.lengthMetres
        : undefined;

    const parts: string[] = [];
    if (videoMetres.length > 0) {
      const maxVideo = Math.max(...videoMetres);
      parts.push(`${maxVideo} m video`);
    }
    if (usbMetres.length > 0) {
      parts.push(`${Math.max(...usbMetres)} m USB`);
    }
    if (exceptionMetres !== undefined) {
      parts.push(`${exceptionMetres} m exception`);
    }

    if (parts.length === 0) {
      // No exact figures from the route planner yet — show the discovery text.
      return [discovery.distance, discovery.network]
        .filter(Boolean)
        .join(" - ") || "Not confirmed";
    }

    const networkPart = discovery.network ? ` | Network: ${discovery.network}` : "";
    return `${parts.join(" | ")}${networkPart}`;
  }, [
    discovery.distance,
    discovery.network,
    project.discoveryBrief?.topology,
  ]);

  const topologySurvey = useMemo(() => {
    // surveyTick invalidates the on-site checklist read from localStorage below.
    void surveyTick;
    const base = projectTopologySurveyState(project.discoveryBrief?.topology);
    const reasons = [...base.reasons];

    // Installation details are confirmed on site (mounting height, power at
    // position, containment, rack space, …). A project with a planned topology
    // stays "needs survey" until those checkboxes are confirmed — exact cable
    // figures alone are not enough for a credible quote. Projects with no
    // topology at all are skipped: there is no design to survey yet.
    const topology = project.discoveryBrief?.topology;
    if ((topology?.connections?.length ?? 0) > 0) {
      const installItems =
        buildSiteSurveyChecklist(project, project.productSelections).installItems ?? [];
      if (installItems.length > 0) {
        const checked = new Set(getInstallChecked(project.id));
        const unconfirmed = installItems.filter((item) => !checked.has(item.id));
        if (unconfirmed.length > 0) {
          reasons.push(
            `Installation details still need on-site confirmation — ${unconfirmed.length} of ${installItems.length} items unchecked (mounting, power, containment, rack position).`,
          );
        }
      }
    }

    return { needsSurvey: reasons.length > 0, reasons };
  }, [project, surveyTick]);

  const requirementRows = [
    { label: "Application", value: discovery.projectTitle, question: "opportunity" },
    { label: "Room / system scale", value: discovery.roomSize, question: "scale" },
    {
      label: "Sources",
      value: [discovery.sourceCount, discovery.sourceConnection]
        .filter(Boolean)
        .join(" - ") || "Not confirmed",
      question: "sources",
    },
    ...deskBoxRequirements(project.discoveryBrief).map((value, index, requirements) => ({
      label: requirements.length === 1 ? "Table BYOD connection" : `Table BYOD connection ${index + 1}`,
      value,
      question: "source-device-workflows",
    })),
    { label: "Displays", value: discovery.displays, question: "displays" },
    { label: "Signal standard", value: discovery.signal, question: "signal-standard" },
    { label: "USB / UC", value: discovery.usb, question: "usb" },
    { label: "Audio", value: discovery.audio || "Not confirmed", question: "audio" },
    { label: "Control", value: discovery.control || "Not confirmed", question: "control" },
    { label: "Budget sensitivity", value: discovery.budget, question: "budget" },
    {
      label: "Infrastructure",
      value: topologyInfraValue,
      question: "locations-connections",
    },
  ];

  // Every output leaves through one guard-and-report path, so a new document
  // cannot forget the readiness check and each button says what arrived.
  const exportContext: ProposalExportContext = {
    proposal,
    bomRows,
    selectedProducts,
    videowall: project.videowall ?? null,
    draft,
    customerOutputBlocked,
    exportValidation,
    chainBlockers,
  };
  const exportDocx = (part: ProposalPart) => runProposalExport("docx", exportContext, setExportMessage, part);
  const exportHtml = (part: ProposalPart) => runProposalExport("html", exportContext, setExportMessage, part);
  const exportPdf = (part: ProposalPart) => runProposalExport("pdf", exportContext, setExportMessage, part);
  const exportCsv = () => runProposalExport("csv", exportContext, setExportMessage);
  const exportDiscoveryBrief = () => runProposalExport("discovery-brief", exportContext, setExportMessage);

  function submitRecommendationFeedback(
    rating: StoredRecommendationFeedback["rating"],
    label: string,
  ) {
    // Attach the lead BOM SKU so the feedback loop can aggregate lessons per
    // product across projects (wrong-fit / missing-accessory history follows
    // the SKU into the next proposal that selects it).
    const leadSku = bomRows[0]?.sku;
    saveRecommendationFeedback(
      leadSku
        ? { scope: "proposal", rating, label, sku: leadSku }
        : { scope: "proposal", rating, label },
    );
    setFeedbackRating(rating);
    setFeedbackMessage("Thanks - this helps improve future recommendations.");
  }

  return <ProposalCompletionWizardView view={{ activeStep, bomRows, customerOutputBlocked, dependencyScopeFixes, discovery, displayRunFix, draft, exportCsv, exportDiscoveryBrief, exportDocx, exportHtml, exportMessage, exportPdf, exportValidation, feedbackMessage, feedbackRating, finalReadinessScore, installation, openDraftReview, profile, project, proposal, readiness, recallProposal, requirementRows, salesReadiness, setActiveStep, setDraft, setExportMessage, setShowValidationDetails, showValidationDetails, steps, submitForApproval, submitRecommendationFeedback, topologySurvey, typeConfig, updateDraft, wallRequirements, wallSurvey, wallTransport }} />;
}

export default ProposalCompletionWizard;
