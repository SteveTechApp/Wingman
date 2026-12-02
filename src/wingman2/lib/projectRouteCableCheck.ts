import { COPPER_ETHERNET_CHANNEL_METRES, PASSIVE_HDMI_PLANNING_METRES, hdBaseTCheck } from "./avCableLimits";
import type { ProjectConnection, ProjectDevice } from "./projectTopology";

export function projectRouteCableCheck(connection: ProjectConnection, from?: ProjectDevice, to?: ProjectDevice) {
  const { transport, cableCategory, videoTiming } = connection;
  const length = connection.lengthMode === "unknown" ? undefined : connection.lengthMetres;
  const fromConnector = from?.ports?.find(port => port.id === connection.fromPort)?.connector ?? "";
  const toConnector = to?.ports?.find(port => port.id === connection.toPort)?.connector ?? "";
  const ports = [fromConnector, toConnector].filter(Boolean);
  const copperPorts = ports.length === 2 && ports.every(connector => /rj45|copper ethernet/i.test(connector));
  const ethernet = transport === "ip-av-vlan" || transport === "shared-ip-network"
    || transport === "point-to-point-network" || transport === "dante-aes67";
  const hdbt = transport === "hdbaset-2" || transport === "hdbaset-3";
  const usb = connection.services.some(service => service === "usb-2" || service === "usb-3" || service === "usb-kvm");
  if (hdbt) {
    const switchEndpoint = [from, to].some(device => device?.category === "network");
    if (switchEndpoint || ports.some(connector => /ethernet|lan/i.test(connector) && !/hdbaset|hdbt/i.test(connector))) {
      return { blocked: true, detail: "Connect a matched HDBaseT transmitter directly to its receiver. The HDBaseT cable cannot terminate on an Ethernet switch or LAN port." };
    }
    if (connection.services.includes("usb-3")) {
      return { blocked: false, detail: "Verify native USB 3 support on the exact transmitter and receiver or use a separate USB 3 path. The HDBaseT generation alone cannot confirm this service." };
    }
    const fit = hdBaseTCheck(transport, videoTiming, cableCategory);
    const exceeds = length !== undefined && fit.limitMetres !== null && length > fit.limitMetres;
    return { blocked: fit.incompatible || exceeds, detail: exceeds ? `${length} m exceeds the ${fit.limitMetres} m HDBaseT planning ceiling for this timing and cable.` : fit.detail };
  }
  if (ethernet) {
    if (ports.some(connector => /hdbaset|hdbt/i.test(connector))) {
      return { blocked: true, detail: "An HDBaseT port cannot connect to an Ethernet network. Use the encoder or decoder Ethernet port for an AV-over-IP drop." };
    }
    if (cableCategory || copperPorts) {
      if (length !== undefined && length > COPPER_ETHERNET_CHANNEL_METRES) {
        return { blocked: true, detail: `${length} m exceeds the 100 m copper Ethernet channel ceiling. Use a supported fibre link or survey separate switch-to-endpoint channels.` };
      }
      return { blocked: false, detail: "Allow up to 100 m per copper Ethernet channel, including patch cords. Confirm cable category, negotiated speed and endpoint capabilities." };
    }
    return { blocked: false, detail: "Record switch-to-endpoint channels separately. Each copper Ethernet channel is limited to 100 m including patch cords. Verify the optics and fibre limits for optical links." };
  }
  if (transport === "hdmi" && usb) {
    return { blocked: true, detail: "HDMI carries picture and sound. Add a separate USB host-to-peripheral path or use a supported combined connection." };
  }
  if (transport === "hdmi" && videoTiming) {
    const passiveAllowance = videoTiming === "1080p60" || videoTiming === "4k60-444" ? PASSIVE_HDMI_PLANNING_METRES[videoTiming] : null;
    if (passiveAllowance !== null && length !== undefined && length > passiveAllowance) {
      return { blocked: false, detail: `${length} m exceeds the ${passiveAllowance} m passive HDMI planning allowance at this timing. Verify an active HDMI cable or a matched extender.` };
    }
  }
  if (transport === "usb-c" && connection.services.includes("video")) {
    return { blocked: false, detail: "Check that both USB-C ports and the cable support video. Confirm USB data speed and charging separately when required." };
  }
  if (transport === "usb-data" || transport === "usb-extender") {
    return { blocked: false, detail: "Trace the USB device to its host and verify connector, data rate and cable reach. Confirm any hub or extender supports the peripheral type." };
  }
  return null;
}
