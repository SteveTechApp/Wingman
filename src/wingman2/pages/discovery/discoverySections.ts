import type { DiscoveryQuestion } from "./discoveryTypes";

/**
 * Shared section taxonomy for the expert workspace and guided interview.
 * Expert uses this list for its navigation rail; the guided interview orders
 * questions for a novice conversation and shows these section names as they
 * first appear. A question is filed by subject in `discoverySectionFor`, so
 * adding a question does not require a second section lookup table.
 */
export const DISCOVERY_SECTIONS = [
  { id: "brief", title: "Room brief", description: "Purpose, people and scale" },
  { id: "routing", title: "Sources & connections", description: "Devices, connections, routes, distances, video formats, USB and network transport" },
  { id: "site", title: "Environment", description: "Building structure, room surfaces, access, power and cabling" },
  { id: "outputs", title: "Displays & cameras", description: "Screens, projectors, camera views, positions and use" },
  { id: "audio", title: "Audio", description: "Microphones, speakers, zones, signal paths and processing" },
  { id: "control", title: "Room & AV control", description: "Room operation, AV control, lighting interfaces and user experience" },
  { id: "lighting", title: "Lighting", description: "Daylight, lighting control, screen visibility and AV integration" },
  { id: "commissioning", title: "Commissioning & handover", description: "Testing, acceptance, training, documentation and ownership" },
  { id: "equipment", title: "Equipment schedule", description: "Selected products, placeholders and quantities" },
  { id: "review", title: "Review & validation", description: "Assumptions and items to confirm" },
] as const;

export type DiscoverySectionId = (typeof DISCOVERY_SECTIONS)[number]["id"];

export function discoverySectionFor(question: Pick<DiscoveryQuestion, "id">): DiscoverySectionId {
  const id = question.id;
  if (id === "opportunity" || id === "scale") return "brief";
  if (/^source|wireless-presentation/.test(id)) return "routing";
  if (id === "primary-display" || id === "repeater-displays" || /^(display|video-wall|uc-camera|uc-purpose|uc-platform|uc-camera-count|uc-multi-camera-path|uc-camera-routing|uc-camera-bridge-views|mtr-av-integration)/.test(id)) return "outputs";
  if (["network-path", "avoip-profile", "signal-standard", "usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation", "locations-connections", "source-device-workflows", "byod-connection-points", "multiview-destination", "multiview-operation"].includes(id)) return "routing";
  if (/^(audio|room-acoustics|uc-microphone|uc-audio)/.test(id)) return "audio";
  if (id === "commissioning") return "commissioning";
  if (id === "control" || id === "control-operation" || id === "remote-management") return "control";
  if (id === "site-lighting-provision" || id === "site-lighting-acoustics") return "lighting";
  return "site";
}

export function discoverySectionTitle(id: DiscoverySectionId): string {
  return DISCOVERY_SECTIONS.find((section) => section.id === id)?.title ?? "Environment";
}
