import { networkBom, networkProposal, networkRole } from "./networkProposal";
import type {
  DesignRequirementState,
  StoredDesignProductOverview,
  StoredDesignProposalRevision,
  StoredDesignRequirementTrace,
  StoredDesignRoleCoverage,
  StoredProject,
} from "../data/projectStore";
import { projectDeviceLocationId } from "./projectTopology";
import { projectTopologyEvidenceLines } from "./projectTopologyReview";
import { discoveryNetworkDistributionExcluded, isNetworkDistributionProduct } from "./discoveryNetworkScope";
import { currentResultRevision } from "./resultRevisionLock";

const ROLE_DEFINITIONS: Array<{ role: StoredDesignRoleCoverage["role"]; label: string; patterns: RegExp }> = [
  { role: "source", label: "Sources and source connections", patterns: /source|laptop|camera|player|input|transmit|encoder|tx\b/i },
  { role: "processing", label: "Switching and processing", patterns: /switch|matrix|process|scale|multiview|wall|route|apollo|presentation/i },
  { role: "transport", label: "Signal transport", patterns: /transport|extend|hdbaset|fibre|fiber|cable|receiver|transmitter|encoder|decoder|rx\b|tx\b|networkhd/i },
  { role: "destination", label: "Displays and destinations", patterns: /display|projector|\bled\b|destination|output|receiver|decoder|rx\b|record/i },
  { role: "network", label: "Network infrastructure", patterns: /network|avoip|av over ip|networkhd|ethernet|switch/i },
  // USB-C is a video input connector. A USB design role is required only for
  // peripheral transport, host ownership, extension or KVM; treating every
  // USB-C laptop connection as peripheral USB blocks ordinary presentation
  // rooms that have explicitly said no USB transport is needed.
  { role: "usb", label: "USB and host ownership", patterns: /\bUSB(?:\s+(?:host|device|peripheral|extension|[23](?:\.0|\.x)?|KVM))\b|BYOM|KVM|camera/i },
  { role: "audio", label: "Audio path", patterns: /audio|speaker|microphone|dante|aes67|amp|sound/i },
  { role: "control", label: "Control and user operation", patterns: /control|touch|preset|automation|remote/i },
  { role: "power", label: "Power strategy", patterns: /power|poe|poh|psu|watt/i },
];

function text(value: unknown, fallback = "") { const output = String(value ?? "").trim(); return output || fallback; }
function list(value: unknown): string[] { return Array.isArray(value) ? value.map((item) => text(item)).filter(Boolean) : text(value) ? [text(value)] : []; }
function unique(values: string[]) { return Array.from(new Set(values.filter(Boolean))); }
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).filter(([key]) => !["compiledAt", "revisionId", "contentHash"].includes(key)).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  return JSON.stringify(value);
}
export function designProposalHash(value: unknown): string {
  const input = stable(value); let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) { hash ^= input.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `dp1-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function consequence(field: string, value: string) {
  const blob = `${field} ${value}`.toLowerCase();
  if (/source|input/.test(blob)) return "Provide the correct source inputs, formats and connection experience.";
  if (/display|output|wall/.test(blob)) return "Provide the required number of independently controlled destinations and display behaviour.";
  if (/distance|route|location|cable/.test(blob)) return "Select transport and cabling that supports the measured installed route.";
  if (/usb|byod|byom|camera|host/.test(blob)) return "Define USB direction, host ownership, device bandwidth and extension distance.";
  if (/audio|microphone|speaker|dante/.test(blob)) return "Define capture, playback, routing and control for the complete audio path.";
  if (/network|avoip/.test(blob)) return "Confirm network ownership, bandwidth, switching, configuration and support responsibility.";
  if (/control/.test(blob)) return "Define the user actions, control interface, presets and third-party integration.";
  return "Carry this requirement into architecture, equipment selection and acceptance testing.";
}

function requirementsFrom(project: StoredProject): StoredDesignRequirementTrace[] {
  const explicit = (project.requirements ?? []).map((item) => ({
    id: item.id, customerStatement: `${item.label}: ${item.value}`,
    interpretation: item.status === "confirmed" ? `Confirmed requirement: ${item.value}` : `Wingman interpretation requires ${item.status === "unknown" ? "an answer" : "review"}: ${item.value}`,
    designConsequence: item.whyItMatters || consequence(item.category || item.label, item.value), source: item.source,
    state: (item.status === "review" ? "inferred" : item.status) as DesignRequirementState,
    confidence: item.status === "confirmed" ? "high" as const : "low" as const,
  }));
  const seen = new Set(explicit.map((item) => item.id));
  const evidence = (project.discoveryBrief?.decisionEvidence ?? []).filter((item) => !seen.has(item.field)).map((item) => ({
    id: item.field, customerStatement: `${item.field.replace(/-/g, " ")}: ${item.value}`,
    interpretation: item.state === "confirmed" ? `Confirmed requirement: ${item.value}` : `Wingman inferred: ${item.value}`,
    designConsequence: consequence(item.field, item.value), source: item.source, state: item.state, confidence: item.confidence,
  }));
  const roomDecision = project.discoveryBrief?.roomDecision;
  const roomDecisionRequirements = (roomDecision?.requirements ?? []).map((item, index) => ({
    id: `room-decision-${item.key}-${index + 1}`,
    customerStatement: `${item.label}: ${item.quantity}`,
    interpretation: `Room decision for ${roomDecision?.roomType ?? "the room"}: ${item.because}`,
    designConsequence: item.because,
    source: "Room decision",
    state: "inferred" as const,
    confidence: "medium" as const,
  }));
  if (explicit.length || evidence.length || roomDecisionRequirements.length) return [...explicit, ...evidence, ...roomDecisionRequirements];
  return (project.discoveryBrief?.discoveryConversation ?? []).map((item) => ({
    id: item.stepId, customerStatement: item.note || `${item.question}: ${item.answer}`,
    interpretation: `${item.confirmed ? "Confirmed" : "Interpreted"}: ${item.answer}`,
    designConsequence: consequence(item.question, item.answer), source: "Discovery conversation",
    state: item.confirmed ? "confirmed" : "inferred", confidence: item.confidence === "high" ? "high" : item.confidence === "matched" ? "medium" : "low",
  }));
}

function roleCoverage(project: StoredProject, requirements: StoredDesignRequirementTrace[]): StoredDesignRoleCoverage[] {
  const requirementText = requirements.map((item) => `${item.id} ${item.customerStatement} ${item.interpretation}`).join(" ");
  const products = project.proposal?.bomRows?.length ? project.proposal.bomRows : (project.productSelections ?? []).map((item, index) => ({ item: index + 1, sku: item.sku, description: item.title ?? item.sku, role: item.category ?? item.family ?? "", qty: item.quantity ?? 1, status: "selected", notes: "" }));
  const roleText = (item: typeof products[number]) =>
    `${item.sku} ${item.description} ${item.role}`;
  return ROLE_DEFINITIONS.map((definition) => {
    const roomModel = project.discoveryBrief?.roomModel ?? {};
    const controlNotNeeded = definition.role === "control" &&
      list(roomModel.controlNeeds).some(value => /no user control|no control|one-button|handheld remote/i.test(value));
    const usbNotNeeded = definition.role === "usb" && list(roomModel.usbNeeds).some(value => /no USB transport/i.test(value));
    const localOnly = definition.role === "network" && list(roomModel.networkPath).some(value => /no network distribution/i.test(value))
      && !products.some(item => /^(NHD-|BY-OTHERS-NET-)|AV[- ]over[- ]IP/i.test(roleText(item)));
    const required = !localOnly && !controlNotNeeded && !usbNotNeeded && (["source", "processing", "transport", "destination"].includes(definition.role) || definition.patterns.test(requirementText));
    const matchingRequirements = requirements.filter((item) => definition.patterns.test(`${item.id} ${item.customerStatement} ${item.designConsequence}`));
    // Prefer direct equipment roles. Legacy schedules can assign a role in
    // installation notes, but cautions about another endpoint are not proof.
    const direct = products.filter(item => item.sku.startsWith("BY-OTHERS-DISCOVERY-AUDIO-")
      ? definition.role === "audio"
      : definition.patterns.test(roleText(item)));
    const matchingProducts = direct.length ? direct : products.filter(item =>
      !/^(NHD-|BY-OTHERS-DISCOVERY-AUDIO-)/i.test(item.sku) && definition.patterns.test(item.notes ?? ""));

    const byOthers = definition.role === "control" || definition.role === "usb" ? [] : list(roomModel[`${definition.role}Needs`]).concat(list(roomModel[`${definition.role}Path`]));
    return { role: definition.role, label: definition.label, required, covered: matchingProducts.length > 0 || byOthers.length > 0, evidence: unique([...matchingProducts.map((item) => `${item.qty} × ${item.sku}`), ...byOthers]), requirementIds: matchingRequirements.map((item) => item.id) };
  });
}

function productOverviews(project: StoredProject, requirements: StoredDesignRequirementTrace[]): StoredDesignProductOverview[] {
  const rows = project.proposal?.bomRows?.length ? project.proposal.bomRows : (project.productSelections ?? []).map((item, index) => ({ item: index + 1, sku: item.sku, description: item.title ?? item.sku, role: item.category ?? item.family ?? "System product", qty: item.quantity ?? 1, status: "selected", evidence: item.evidence?.join("; "), notes: item.cautions?.join("; ") ?? "" }));
  return rows.filter((row) => row.qty > 0 && !row.sku.startsWith("BY-OTHERS")).map((row) => {
    const blob = `${row.sku} ${row.description} ${row.role}`;
    const matched = requirements.filter((item) => ROLE_DEFINITIONS.some((definition) => definition.patterns.test(blob) && definition.patterns.test(`${item.customerStatement} ${item.designConsequence}`)));
    const dependencies = (project.proposal?.governedDependencies ?? []).filter((item) => item.sourceSku === row.sku || item.sku === row.sku).map((item) => `${item.qty} × ${item.sku}: ${item.label}`);
    return { sku: row.sku, name: row.description, quantity: row.qty, designRole: row.role || "System product", requirementIds: matched.map((item) => item.id), reason: matched.length ? `Selected to address: ${matched.map((item) => item.customerStatement).join("; ")}` : `Selected for the ${row.role || "system"} role.`, proof: row.evidence ? [row.evidence] : [], dependencies, validation: row.notes ? [row.notes] : [] };
  });
}

export function compileDesignProposal(project: StoredProject, compiledAt = new Date().toISOString()): StoredDesignProposalRevision {
  const network = networkProposal(project, project.proposal?.bomRows ?? []);
  const requirements = requirementsFrom(project);
  const coverage = roleCoverage(project, requirements);
  const products = productOverviews(project, requirements);
  const unresolved = requirements.filter((item) => item.state !== "confirmed");
  const missingRoles = coverage.filter((item) => item.required && !item.covered);
  const includedEquipment = project.proposal?.bomRows?.length
    ? project.proposal.bomRows.filter(item => item.qty > 0 && item.status !== "excluded")
    : products.map(product => ({ sku: product.sku, role: product.designRole }));
  const networkConflicts = discoveryNetworkDistributionExcluded(project.discoveryBrief?.roomModel ?? {})
    ? includedEquipment.filter(item => isNetworkDistributionProduct(item.sku, item.role))
      .map(item => `Review ${item.sku}. This product uses AV-over-IP distribution, which Discovery excludes.`)
    : [];
  const blockers = unique([
    ...(requirements.length ? [] : ["Customer requirements have not been captured."]),
    ...requirements.filter((item) => item.state === "conflict" || item.state === "unknown").map((item) => `Resolve ${item.customerStatement}.`),
    ...missingRoles.map((item) => `Complete the ${item.label.toLowerCase()} design role.`),
    ...networkConflicts,
    ...(products.length ? [] : ["Select at least one product or system item."]),
  ]);
  const warnings = unique([...unresolved.filter((item) => item.state === "inferred").map((item) => `Confirm Wingman’s interpretation of ${item.customerStatement}.`), ...(project.proposal?.governanceWarnings ?? []), ...(project.proposal?.validationNotes ?? [])]);
  const customerRequirement = requirements.map((item) => item.customerStatement).join(" · ") || "Customer requirement not captured.";
  const roomDecision = project.discoveryBrief?.roomDecision;
  const decisionArchitecture = roomDecision ? `${roomDecision.roomType}. ${roomDecision.summary}` : "";
  const architecture = text(project.proposal?.salesContent?.architecture || project.proposal?.applicationProposal?.solutionOverview, text(decisionArchitecture || project.discoveryBrief?.inference?.architecture, "Architecture requires confirmation."));
  const decisionAssumptions = [
    ...(roomDecision?.assumptions ?? []),
    ...(roomDecision?.changesIf ?? []).map((item) => `Revisit the room decision if: ${item}`),
  ];
  const decisionWarnings = [
    ...(roomDecision?.verifyOnSite ?? []).map((item) => `Confirm on site: ${item}`),
    ...((roomDecision?.unresolved.length ?? 0) > 0 ? [`Room type still needs confirmation between: ${roomDecision?.unresolved.join(", ")}.`] : []),
  ];
  const draft: StoredDesignProposalRevision = { schemaVersion: 1, revisionId: "", contentHash: "", projectId: project.id, projectName: project.name, sourceRevision: currentResultRevision(project.discoveryBrief, project), compiledAt, customerRequirement, interpretedRequirement: requirements.map((item) => item.interpretation).join(" · ") || "Wingman cannot interpret the requirement yet.", architecture, requirements, roleCoverage: coverage, productOverviews: products, assumptions: unique([...(project.proposal?.assumptions ?? []), ...decisionAssumptions]), blockers, warnings: unique([...warnings, ...decisionWarnings]), canIssue: blockers.length === 0 };
  if (network.schedule) draft.network = network.schedule;
  const topology = project.discoveryBrief?.topology;
  // A physical unit belongs to exactly one location. Shared racks are
  // recorded once rather than repeated in each room they serve.
  if (topology?.locations.some(location => location.roomId || location.buildingId)) {
    const locations = new Map(topology.locations.map(location => [location.id, location]));
    const areas = new Map<string, Map<string, number>>();
    for (const device of topology.devices) {
      for (let unit = 1; unit <= device.quantity; unit++) {
        const location = locations.get(projectDeviceLocationId(device, unit));
        const area = location?.roomId || location?.name || "Location to confirm";
        const name = [location?.buildingId, area].filter(Boolean).join(" / ");
        const items = areas.get(name) ?? new Map<string, number>();
        const label = (device.sku || device.name) + (device.ownership === "third-party" || (!device.ownership && device.thirdParty && !device.substitution) ? " (by others)" : "");
        items.set(label, (items.get(label) ?? 0) + 1);
        areas.set(name, items);
      }
    }
    if (areas.size) draft.areas = Array.from(areas, ([name, items]) => ({
      name, equipment: Array.from(items, ([label, quantity]) => `${quantity} × ${label}`),
    }));
  }
  if (topology?.connections.some((route) => route.generatedByDiscovery === false)) {
    draft.recordedCableRoutes = projectTopologyEvidenceLines(topology);
  }
  const { salesContent, surveyAcceptanceCriteria, applicationProposal: app, displayPlan, bomRows } = project.proposal ?? {};
  const contentHash = designProposalHash({
    ...draft,
    ...(project.proposal ? {
      title: project.proposal.title.trim(), summary: project.proposal.summary.trim(),
      display: [displayPlan?.primaryArrangement || "", displayPlan?.totalFeedCount || "", displayPlan?.repeaterCount || "",
        displayPlan?.behaviour ?? [], displayPlan?.repeaterPurpose ?? []],
      schedule: (bomRows ?? []).map(row => [row.sku, row.qty, row.role, row.description, row.status || "validate", row.type || "", row.evidence || "", row.notes || "Validate before issue."]),
      application: app && [app.customerNeed, app.solutionOverview, app.userJourney, app.benefits, app.technicalFacts, app.acceptanceCriteria],
    } : {}),
    ...(salesContent ? { salesContent } : {}),
    ...(surveyAcceptanceCriteria?.length ? { surveyAcceptanceCriteria } : {}),
  });
  return { ...draft, revisionId: contentHash, contentHash };
}

export function withRefreshedDesignRevision(project: StoredProject, compiledAt = new Date().toISOString()): StoredProject {
  if (!project.proposal) return project;
  const oldRows = project.proposal.bomRows?.length ? project.proposal.bomRows
    : (project.productSelections ?? project.proposal.products).map((product, index) => ({
      item: index + 1, sku: product.sku, description: product.title ?? product.sku,
      role: product.category ?? "System product", qty: product.quantity ?? 1, type: "Required", status: "selected", notes: "",
    }));
  const network = networkProposal(project, oldRows);
  const updatedProposal = network.schedule || oldRows.some(row => row.role === networkRole)
    ? { ...project.proposal, bomRows: networkBom(oldRows, network.additions) }
    : project.proposal;
  const designRevision = compileDesignProposal({ ...project, proposal: updatedProposal }, compiledAt);
  const approvalStillMatches = project.proposal.approvedRevisionHash === designRevision.contentHash;
  const submissionStillMatches = project.proposal.submittedRevisionHash === designRevision.contentHash;
  return {
    ...project,
    proposal: {
      ...updatedProposal,
      designRevision,
      ...(project.proposal.approvalStatus === "approved" && !approvalStillMatches
        ? { approvalStatus: "draft" as const, submittedBy: undefined, submittedAt: undefined, submittedRevisionHash: undefined, approvedBy: undefined, approvedAt: undefined, approvedRevisionHash: undefined, approvalRevision: undefined, approvalComments: "Approval cleared because the design changed." }
        : project.proposal.approvalStatus === "pending" && !submissionStillMatches
          ? { approvalStatus: "draft" as const, submittedBy: undefined, submittedAt: undefined, submittedRevisionHash: undefined, approvalRevision: undefined, approvalComments: "Submission recalled because the design changed." }
          : {}),
    },
    updatedAt: compiledAt,
  };
}
