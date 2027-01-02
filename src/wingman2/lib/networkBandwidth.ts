import { governedVideoRate, streamCodecs, streamTimings } from "./networkStreamRates";
import type { ProjectConnection, ProjectTopology } from "./projectTopologyTypes";

export function readBandwidth(value: unknown): ProjectConnection["bandwidth"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const rate = (input: unknown) => typeof input === "number" && Number.isFinite(input) && input > 0 ? input : undefined;
  const name = (input: unknown) => typeof input === "string" ? input.trim() || undefined : undefined;
  return {
    audioProtocol: row.audioProtocol === "dante" || row.audioProtocol === "aes67" ? row.audioProtocol : undefined,
    delivery: row.delivery === "unicast" || (!row.delivery && row.audioProtocol === "dante") ? "unicast" : "multicast",
    codec: typeof row.codec === "string" && Object.hasOwn(streamCodecs, row.codec)
      ? row.codec as keyof typeof streamCodecs : row.codec ? "custom" : "other",
    streamTiming: streamTimings().find(item => item.value === row.streamTiming)?.value,
    uplink: name(row.uplink), switchId: name(row.switchId), capacityMbps: rate(row.capacityMbps),
    streamMbps: rate(row.streamMbps), multicastGroup: name(row.multicastGroup),
    backupUplink: name(row.backupUplink), backupSwitchId: name(row.backupSwitchId),
    backupCapacityMbps: rate(row.backupCapacityMbps),
  };
}

type Allocation = NonNullable<ProjectConnection["bandwidth"]>;
type Link = { owner?: string; capacity?: number };
type Load = { unicast: number; groups: Map<string, number> };
type Finding = { severity: "warning" | "blocker"; message: string };

export function isAvVideo(route: ProjectConnection) {
  return route.services.includes("video") || route.services.includes("av-over-ip");
}

export function supportsAvUnicast(sku?: string) {
  return !/^NHD-[56]\d{2}-/i.test(sku?.trim() ?? "");
}

export function isNetworkRoute(route: ProjectConnection) {
  return route.services.includes("av-over-ip") || route.services.includes("dante-aes67") || ["ip-av-vlan", "shared-ip-network", "point-to-point-network", "dante-aes67"].includes(route.transport);
}

export function isNetworkAudio(route: ProjectConnection) {
  return !isAvVideo(route) && (route.transport === "dante-aes67" || route.services.includes("dante-aes67"));
}

/** Use the same effective peak for installed and proposed links. */
export function effectiveStreamMbps(route: ProjectConnection, sourceSku?: string) {
  const rate = governedVideoRate(route, sourceSku);
  const manual = route.bandwidth?.streamMbps;
  return rate.fixed ? Math.max(rate.mbps ?? 0, manual ?? 0) : manual || rate.mbps;
}

export function multicastKey(route: ProjectConnection) {
  return JSON.stringify([route.fromDeviceId, route.fromUnit ?? 1, route.fromPort, route.networkSegmentId, route.bandwidth?.multicastGroup]);
}

/** Each uplink ID denotes one direction of a physical link, independent of VLAN.
 * Reassign every flow on a failed switch together, keeping surviving traffic. */
export function networkBandwidth(topology: ProjectTopology) {
  const routes = topology.connections.filter(isNetworkRoute);
  const findings = new Map<string, Finding>();
  const summaries: string[] = [];
  const automatic = new Map<string, number>();
  const report = (message: string, severity: Finding["severity"] = "warning") => findings.set(message, { message, severity });
  const links = new Map<string, Link>();
  const register = (id: string, owner?: string, capacity?: number) => {
    const prior = links.get(id);
    if (prior?.owner && owner && prior.owner !== owner) report(`Uplink ${id} has conflicting switch assignments.`, "blocker");
    if (prior?.capacity && capacity && prior.capacity !== capacity) report(`Uplink ${id} has conflicting usable capacities.`, "blocker");
    links.set(id, { owner: prior?.owner || owner, capacity: prior?.capacity ?? capacity });
  };
  const flows: { route: ProjectConnection; data: Allocation; link: string }[] = [];
  const modes = topology.operatingModes ?? [];
  const devices = new Map(topology.devices.map(device => [device.id, device]));
  const unknown: string[] = [];
  for (const route of routes) {
    const rate = governedVideoRate(route, devices.get(route.fromDeviceId)?.sku);
    const data = { ...route.bandwidth };
    if (rate.conflict) report(`${route.id}: ${rate.conflict}`, "blocker");
    if (rate.mbps) {
      if (data.streamMbps && data.streamMbps < rate.mbps) {
        report(`${route.id}: entered peak ${data.streamMbps} Mbps is below ${rate.basis} (${rate.mbps} Mbps). ${rate.fixed ? "Correct the rate or timing." : "Verify the configured encoder limit."}`, rate.fixed ? "blocker" : "warning");
      }
      data.streamMbps = effectiveStreamMbps(route, devices.get(route.fromDeviceId)?.sku);
      if (data.streamMbps === rate.mbps) {
        const key = `${rate.basis} — ${rate.mbps} Mbps`;
        automatic.set(key, (automatic.get(key) ?? 0) + 1);
      }
    }
    if (isNetworkAudio(route)) {
      if (!data.audioProtocol) report(`Confirm native Dante or AES67 on ${route.id} before sizing audio flows.`);
      if (data.audioProtocol === "dante") {
        data.delivery ??= "unicast";
        report(`Check Dante transmit and receive flow limits, sample rates and clocking on ${route.id}.`);
      } else if (data.audioProtocol === "aes67") {
        report(`Verify AES67 support, clock domain, packet time and sample rate on ${route.id}.`);
        if (data.delivery === "unicast") report(`Confirm endpoint support for AES67 unicast on ${route.id}. Dante AES67 interoperability uses multicast.`);
      }
      if (data.delivery !== "unicast" && !data.multicastGroup) report(`Confirm the audio multicast group on ${route.id}.`);
    } else if (isAvVideo(route) && data.delivery === "unicast") {
      const compatible = [route.fromDeviceId, route.toDeviceId].every(id => supportsAvUnicast(devices.get(id)?.sku));
      if (!compatible || (data.codec !== "h264" && data.codec !== "h265")) {
        report(`Use multicast on ${route.id}. AV-over-IP unicast requires H.264 or H.265 and compatible endpoints.`, "blocker");
      }
    } else if (data?.uplink && isAvVideo(route) && !data.multicastGroup) {
      report(`Confirm the multicast group on ${route.id}. Sizing assumes one stream per source output.`);
    }
    if (!data.uplink) {
      unknown.push(route.id);
      continue;
    }
    register(data.uplink, data.switchId, data.capacityMbps);
    if (data.backupUplink) register(data.backupUplink, data.backupSwitchId, data.backupCapacityMbps);
    else if (data.backupSwitchId || data.backupCapacityMbps) report(`Choose a backup uplink for ${route.id}.`, "blocker");
    if (!data.streamMbps) unknown.push(route.id);
    if (route.operatingModeIds?.some(id => !modes.some(mode => mode.id === id))) {
      report(`Resolve unknown operating modes on ${route.id} before sizing the network.`, "blocker");
    }
    flows.push({ route, data, link: data.uplink });
  }
  for (const [basis, count] of automatic) summaries.push(`${basis} per stream (${count} routes)`);
  if (automatic.size) report("Automatic rates cover encoded video. Verify the assumed timing and reserve capacity for overhead, audio, USB and control traffic.");
  if (unknown.length) report(`Confirm uplink and peak stream rate for ${unknown.length} network routes including ${unknown.slice(0, 3).join(", ")}. Bandwidth totals are incomplete.`);
  for (const [id, link] of links) {
    if (!link.capacity) report(`Confirm usable capacity for uplink ${id}.`);
  }
  for (const mode of modes.length ? modes : [{ id: "", name: "Normal" }]) {
    const active = flows.filter(({ route }) => !route.operatingModeIds?.length || route.operatingModeIds.includes(mode.id));
    const failures = new Set<string>();
    for (const { link, data } of active) {
      const owner = links.get(link)?.owner;
      if (owner) failures.add(owner);
      else report(`Identify the switch for ${link} to check failure capacity.`);
      if (data.backupUplink && !links.get(data.backupUplink)?.owner) report(`Confirm the backup switch for ${data.backupUplink}.`);
    }
    for (const failed of [undefined, ...failures]) {
      const loads = new Map<string, Load>();
      const scenario = failed ? `${mode.name}, ${failed} offline` : mode.name;
      let lost = 0;
      for (const { route, data, link } of active) {
        const reroute = failed && links.get(link)?.owner === failed;
        const target = reroute ? data.backupUplink : link;
        if (!target) { lost++; continue; }
        if (reroute && links.get(target)?.owner === failed) {
          report(`${scenario}: backup uplink ${target} depends on the failed switch.`, "blocker");
          continue;
        }
        if (!data.streamMbps) continue;
        const load: Load = loads.get(target) ?? { unicast: 0, groups: new Map() };
        loads.set(target, load);
        if (data.delivery === "unicast" || (!isAvVideo(route) && !data.multicastGroup)) load.unicast += data.streamMbps;
        else {
          const key = multicastKey(route);
          const prior = load.groups.get(key);
          if (prior && prior !== data.streamMbps) report(`Conflicting rates for multicast group ${data.multicastGroup ?? "to confirm"} on ${target}.`, "blocker");
          load.groups.set(key, Math.max(prior ?? 0, data.streamMbps));
        }
      }
      if (lost) report(`${scenario}: ${lost} routes have no recorded backup uplink.`);
      for (const [id, load] of loads) {
        const total = [...load.groups.values()].reduce((sum, rate) => sum + rate, load.unicast);
        const budget = links.get(id)?.capacity;
        const detail = `${scenario} · ${id} — ${Number(total.toFixed(6))} / ${budget ?? "unknown"} Mbps`;
        summaries.push(detail);
        if (budget && total > budget + 1e-9) report(`${detail} exceeds usable capacity.`, "blocker");
      }
    }
  }
  return { summaries, issues: [...findings.values()] };
}
