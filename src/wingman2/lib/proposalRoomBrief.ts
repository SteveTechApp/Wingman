import type { StoredProjectProposal } from "../data/projectStore";
import type { SalesBomRow } from "./salesReadiness";
import { safeProposalWebUrl, type proposalSolutionStory } from "./proposalSalesContent";
import { CUSTOMER_COPY, customerCopyLines, customerCopyText } from "./proposalCopy";

export function proposalIssueStatus(proposal: StoredProjectProposal) {
  const design = proposal.designRevision;
  return proposal.approvalStatus === "approved" && !proposal.stale && design?.canIssue &&
    design.contentHash && proposal.approvedRevisionHash === design.contentHash
    ? "Approved design" : "Draft system proposal — subject to design review and technical validation";
}

export function proposalFileSuffix(proposal: StoredProjectProposal) {
  const part = proposal.documentControl?.part;
  return part === "engineering" ? "engineering-appendix" : part === "customer" ? "customer-proposal" : "proposal";
}

/** The short document uses the same saved customer copy in Word and the browser. */
export function customerSections(proposal: StoredProjectProposal, story: ReturnType<typeof proposalSolutionStory>, rows: SalesBomRow[]) {
  const { overview } = story;
  const summary = customerCopyText(proposal.summary, "The project summary is still being confirmed.");
  const need = customerCopyText(proposal.salesContent?.objectives || proposal.applicationProposal?.customerNeed, "");
  const facts = summary.split(/\n+/).filter(line => /^(Sources|Display roles|Display behaviour|Venue coverage|Environment):/i.test(line));
  const shared = !need || need === summary;
  const requirements = shared ? facts.join("\n") || proposal.designRevision?.customerRequirement || summary : need;
  const scheduled = rows.filter(row => row.qty > 0 && row.type !== "Optional" && row.status !== "excluded");
  const count = (pattern: RegExp) => scheduled.reduce((sum, row) => sum + (pattern.test(row.sku) ? row.qty : 0), 0);
  const encoders = count(/^NHD-.*-TX(?:-|$)/i);
  const decoders = count(/^NHD-.*-RX(?:-|$)/i);
  const network = encoders && decoders
    ? `The proposed WyreStorm NetworkHD system uses ${encoders} encoder${encoders === 1 ? "" : "s"} to put video on the AV network and ${decoders} decoder${decoders === 1 ? "" : "s"} to deliver it to the displays. Confirm the permitted routes, network capacity and operator controls before installation.`
    : "";
  const generated = overview === customerCopyText(`We propose a WyreStorm solution based on the captured architecture: ${proposal.salesContent?.architecture?.trim()}`, "");
  const solution = network && (generated || !(proposal.salesContent?.solutionOverview || proposal.applicationProposal?.solutionOverview))
    ? network : overview;
  const areas = proposal.designRevision?.areas ?? [];
  const schedule = proposal.designRevision?.network;
  const racks = new Set(schedule?.racks.map(row => row[0]).filter(name => name !== "Rack unassigned"));
  const buildings = new Set(areas.filter(area => area.name.includes(" / ")).map(area => area.name.split(" / ")[0]));
  const locationList = areas.length <= 16 ? areas.map(area => area.name).join(", ")
    : [Array.from(buildings).join(", "), "See the engineering appendix for the location list"].filter(Boolean).join(". ");
  const coverage = [
    ...(areas.length ? [`${areas.length} equipment location${areas.length === 1 ? "" : "s"}: ${locationList}.`] : []),
    ...(racks.size > 1 ? [`The network plan spans ${racks.size} racks. Confirm shared infrastructure, power and failover arrangements with the site team.`] : []),
  ];
  const operation = customerCopyLines(story.operation.slice(0, 2).join("\n"), "");
  const acceptance = customerCopyLines([...(proposal.surveyAcceptanceCriteria ?? []), ...story.acceptance].filter((value, index, all) => all.indexOf(value) === index).slice(0, 2).join("\n"), "");
  const benefit = customerCopyText(proposal.applicationProposal?.benefits.find(item => item.detail.trim())?.detail, "");
  const executive = shared && facts.length ? summary.split(/\n+/).filter(line => !facts.includes(line) && !/^Opportunity:/i.test(line)).join("\n") : summary;
  return [
    { title: "Executive Summary", text: network && generated && shared ? "The proposed system distributes video over the AV network so staff can select content for the agreed displays and zones." : executive || summary },
    { title: "Understanding of Requirements", text: requirements },
    ...(coverage.length ? [{ title: "Site Coverage", text: coverage.join("\n") }] : []),
    { title: "Solution Overview", text: [solution, benefit].filter(Boolean).join("\n") },
    ...(operation.length ? [{ title: "Day-to-day Operation", text: operation.join("\n") }] : []),
    ...(acceptance.length ? [{ title: "How We Will Verify the Design", text: acceptance.join("\n") }] : []),
    { title: "Next Steps", text: "Review the engineering appendix for equipment, responsibilities and outstanding site checks. Confirm the installation scope and acceptance criteria before ordering." },
  ];
}

/** Presentation only: never infer room dimensions, manufacturers or shared quantities. */
export function proposalRoomBrief(proposal: StoredProjectProposal, rows: SalesBomRow[]) {
  const application = proposal.applicationProposal;
  const groups = new Map<string, SalesBomRow[]>();
  for (const row of rows) {
    if (row.status === "excluded" || !(row.qty > 0)) continue;
    const role = row.role.trim() || "Equipment — role to be confirmed";
    groups.set(role, [...(groups.get(role) ?? []), row]);
  }
  const facts = application?.technicalFacts.flatMap(fact => customerCopyLines(fact, "")) ?? [];
  const survey = /^(Cable route|Discovery equipment):/i;
  return {
    survey: facts.filter(fact => survey.test(fact)),
    application: application?.application || proposal.title,
    purpose: customerCopyText(proposal.salesContent?.objectives || application?.customerNeed || proposal.summary, ""),
    facts: facts.filter(fact => !survey.test(fact)),
    highlights: application?.benefits.filter((benefit) => benefit.detail.trim()) ?? [],
    groups: [...groups].map(([role, equipment]) => ({ role, equipment })),
  };
}

export function roomBriefHtml(proposal: StoredProjectProposal, rows: SalesBomRow[]) {
  const brief = proposalRoomBrief(proposal, rows);
  const rawImage = proposal.applicationProposal?.roomVisualUrl;
  const image = safeProposalWebUrl(rawImage) || (rawImage?.startsWith("/") && !rawImage.startsWith("//") && typeof window !== "undefined"
    ? safeProposalWebUrl(new URL(rawImage, window.location.origin).href) : undefined);
  const escape = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  return `<section aria-label="Room design overview">
    <h2>Room at a glance</h2><p><strong>${escape(brief.application)}</strong></p>${brief.purpose === customerCopyText(proposal.summary, "") ? "" : `<p>${escape(brief.purpose)}</p>`}
    ${image ? `<figure style="margin:16px 0"><img src="${escape(image)}" alt="${escape(brief.application)} room concept" style="display:block;width:100%;max-height:320px;object-fit:contain" /><figcaption>Illustrative room concept — final layout, equipment locations and finishes require approval.</figcaption></figure>` : ""}
    <h3>Room and design details</h3>
    ${brief.facts.length ? `<ul>${brief.facts.map((fact) => `<li>${escape(fact)}</li>`).join("")}</ul>` : "<p>Room dimensions, capacity and site conditions require confirmation.</p>"}
    ${brief.survey.length ? "<p>See the installation notes for provisional routes, equipment locations and site checks.</p>" : ""}
    ${brief.highlights.length ? `<h3>What this space delivers</h3><ul>${brief.highlights.map((item) => `<li><strong>${escape(item.title)}:</strong> ${escape(item.detail)}</li>`).join("")}</ul>` : ""}
    <h3>In this room</h3><p>Items are grouped by the job each one does in the room, and the number matches the equipment schedule further on. Anything marked optional is still your decision, and work by others is listed under Complete System Design and Responsibilities.</p>
    ${brief.groups.length ? brief.groups.map((group) => `<h4>${escape(group.role)}</h4><table><thead><tr><th>Item</th><th>Model</th><th>Description</th><th>Qty</th><th>Status</th></tr></thead><tbody>${group.equipment.map((row) => `<tr><td>${escape(row.item)}</td><td>${escape(row.sku)}</td><td>${escape(row.description)}</td><td>${escape(row.qty)}</td><td>${escape(row.type)}</td></tr>`).join("")}</tbody></table>`).join("") : `<p>${escape(CUSTOMER_COPY.noEquipment)}</p>`}
  </section>`;
}
