import { networkBandwidth } from "./networkBandwidth";
import type { StoredProductSelection } from "../data/projectStore";
import type { DesignAssuranceItem } from "./productAssurance";
import { normaliseProjectTopology } from "./projectTopology";
import { isAvoipNetworkSwitchSku, planAvoipSwitches } from "./avoipSwitchSizing";

export type NetworkInfrastructureAssuranceInput = {
  products: StoredProductSelection[];
  /** The captured project topology, when available. */
  topology?: unknown;
  /** Requirement text used to detect network language (managed switch, VLAN, 10G). */
  requirementText?: string;
  /** Discovery source/display counts used when only a switch is selected. */
  sourceCount?: number | null;
  displayCount?: number | null;
};

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function networkHdFamily(sku: string): string | null {
  const match = sku.match(/^NHD-(1(?:20|24|28|50)|5(?:00|10)|6(?:00|10))/);
  if (!match) return null;
  const series = match[1];
  if (series.startsWith("1")) return "100";
  if (series.startsWith("5")) return "500";
  if (series.startsWith("6")) return "600";
  return null;
}

/**
 * AV-over-IP infrastructure awareness. The topology captures cables and
 * distances, but the moment NetworkHD / AVoIP endpoints are selected the
 * network itself becomes part of the signal path - and a governed endpoint
 * profile says nothing about the customer's switch. These checks make the
 * network an explicit design item:
 *
 * - Every NetworkHD design needs a managed switch with multicast/IGMP
 *   snooping and a VLAN plan. Unproven infrastructure is a blocker until the
 *   switch class is evidenced.
 * - NetworkHD 600 is a 10GbE system; a 1GbE-only assumption must be flagged.
 * - Endpoint count x per-stream bandwidth needs a sanity check against a
 *   typical 1GbE backbone.
 */
export function buildNetworkInfrastructureAssurance(input: NetworkInfrastructureAssuranceInput): DesignAssuranceItem[] {
  const items: DesignAssuranceItem[] = [];
  const families = new Set<string>();
  let endpointCount = 0;

  for (const product of input.products) {
    const family = networkHdFamily(text(product.sku).toUpperCase());
    if (family) {
      families.add(family);
      const quantity = Number(product.quantity);
      endpointCount += Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1;
    }
  }

  const topology = normaliseProjectTopology(input.topology);
  const switchPlan = planAvoipSwitches({
    topology,
    products: input.products,
    sourceCount: input.sourceCount,
    displayCount: input.displayCount,
  });
  switchPlan?.powerIssues.forEach((message, index) => items.push({
    message, domain: "network", severity: "blocker", id: `network-power-${index}`,
  }));
  networkBandwidth(topology).issues.forEach((issue, index) => items.push({
    ...issue, domain: "network", id: `network-load-${index}`,
  }));
  if (!families.size && !switchPlan) {
    const hasAvoipTransport = topology.connections.some(
      (connection) => connection.transport === "ip-av-vlan" || connection.transport === "shared-ip-network",
    );
    if (!hasAvoipTransport) return items;
  }

  if (switchPlan?.inputSource === "selected endpoints" && switchPlan.missingEndpointCount > 0) {
    const missing = switchPlan.missingEndpointCount;
    items.push({
      id: "network-endpoint-shortfall",
      severity: "blocker",
      domain: "network",
      message: `Switch sizing includes ${missing} unselected endpoint${missing === 1 ? "" : "s"}. Verify encoder and decoder allocations for ${input.sourceCount ?? "unconfirmed"} sources and ${input.displayCount ?? "unconfirmed"} displays against the equipment list and any local paths.`,
    });
  }

  const requirementText = (input.requirementText ?? "").toLowerCase();
  const hasSelectedAvoipSwitch = input.products.some((product) => isAvoipNetworkSwitchSku(text(product.sku)));
  // A requested, denied or unconfirmed capability is not site evidence.
  const clauses = requirementText.split(/[.;!?\n]+/);
  const tenGig = /\b10\s*g(?:be|bps|b|ig(?:abit)?)?\b/;
  const managed = /\b(?:managed\s+(?:switch(?:es)?|network)|av vlan|igmp|multicast|dedicated av network)\b/;
  const uncertain = /\b(?:no|not|without|unavailable|unsupported|unknown|unconfirmed|unverified|disabled|lacks?|needs?|requires?|required|pending|tbc)\b/;
  const deniedSpeed = clauses.some(line => (tenGig.test(line) && uncertain.test(line))
    || /\b1\s*g(?:be|bps|b)?[- ]only\b/.test(line));
  const deniedNetwork = clauses.some(line => managed.test(line) && uncertain.test(line));
  const networkProven = clauses.some(line => managed.test(line) && !uncertain.test(line))
    || Boolean(switchPlan?.hasSelectedSwitch)
    || hasSelectedAvoipSwitch;
  const topologyNetworkProven = topology.connections.some(
    (connection) => connection.transport === "ip-av-vlan" && Boolean(connection.networkSegmentId),
  );

  if (switchPlan?.hasSelectedSwitch && !switchPlan.selectedSwitchCoversPlan && switchPlan.recommendations.length) {
    items.push({
      id: "network-avoip-switch-capacity",
      severity: "blocker",
      domain: "network",
      message: `AV-over-IP switch plan: ${switchPlan.summary} ${switchPlan.uplinkGuidance}`,
    });
  } else if (deniedNetwork || (!networkProven && !topologyNetworkProven)) {
    const planDetail = switchPlan && switchPlan.recommendations.length
      ? ` ${switchPlan.summary} ${switchPlan.uplinkGuidance}`
      : "";
    items.push({
      id: "network-igmp-switch-unproven",
      severity: "blocker",
      domain: "network",
      message: `This design includes AV-over-IP endpoints, but the network infrastructure is not proven. Wingman recommends a managed switch with IGMP snooping and a dedicated AV VLAN.${planDetail}`,
    });
  }

  const uses600 = families.has("600");
  const tenGigProven = !deniedSpeed && (clauses.some(line => tenGig.test(line))
    || Boolean(switchPlan?.selectedTenGigSwitch));
  if (uses600 && !tenGigProven) {
    items.push({
      id: "network-nhd600-ten-gig",
      severity: "blocker",
      domain: "network",
      message: "NetworkHD 600 is a 10GbE AV-over-IP system. Confirm the switching and cabling plan is 10GbE (or the architecture genuinely uses the fibre/10G transceiver path) before quoting.",
    });
  }

  // Bandwidth sanity: a 1GbE backbone carries a handful of 4K streams; the
  // exact per-stream figure depends on codec, so this stays a warning that
  // forces the switch-capacity conversation rather than a hard number.
  const plannedEndpointCount = Math.max(endpointCount, switchPlan?.endpointCount ?? 0);
  if (plannedEndpointCount > 8 && !tenGigProven) {
    items.push({
      id: "network-bandwidth-endpoint-count",
      severity: "warning",
      domain: "network",
      message: `${plannedEndpointCount} AV-over-IP endpoints are selected. Validate the switch backplane and uplink capacity against the per-stream bandwidth for the chosen codec before quoting.`,
    });
  }

  return items;
}
