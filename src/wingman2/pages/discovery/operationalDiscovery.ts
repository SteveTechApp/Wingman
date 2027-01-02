import { displayRoleQuantityField, readDiscoveryDisplayRoles } from "../../lib/discoveryDisplayRoles";
import { CAMERA_LABELS, cameraCountKey } from "../../lib/discoveryCameraBridges";
import { updateRoomPlan } from "../../lib/projectRoomGeometry";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import { generateProjectTopologyFromDiscovery, type ProjectTopology } from "../../lib/projectTopology";
import { derivedDiscoveryDisplayFeeds, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import type { DiscoveryNotes } from "./discoveryTypes";
import { getFullDiscoveryOptions, isLegacyHiddenQuestion } from "./discoveryQuestions";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { applyDiscoveryPurposeScale, keepExplicitDiscoveryAnswer } from "./discoveryMarketContext";
import { wmDiscoveryAnswerToText, wmDiscoveryNormaliseAnswerList, wmDiscoveryToggleMultiSelectAnswer } from "./discoveryAnswerUtils";

const wording: Record<string, [string, string]> = {
  opportunity: ["What will people do in this space?", "Choose the closest everyday use. Your market and room type give Wingman the context."],
  scale: ["How big is the space people will use?", "Record length, width and ceiling height separately, then describe the seating and layout."],
  sources: ["About how many different video sources need to connect?", "Count each separate device or feed once, such as a room PC, laptop connection, camera system or signage player. Choose an approximate range; we will list device types next."],
  "source-connection": ["Which ways of connecting or sharing should the room support?", "Choose all that apply: built-in room sources, people's own devices or video feeds from the AV network."],
  "primary-display": ["What are the room's main displays or projection surfaces?", "Choose the primary arrangement first. Repeater screens are captured separately."],
  displays: ["How many video feed endpoints are needed in total?", "Count every primary and repeater feed. A video wall or blended projection surface may use one processor feed."],
  "repeater-displays": ["How many extra screens should repeat or extend the main viewing area?", "Choose none, a range, or leave the count open for the room survey."],
  "display-behaviour": ["How should the primary and repeater displays behave?", "Choose mirrored content, independent routes, wall processing or multiview. For repeaters, select overflow or room-wide visibility when either applies."],
  "signal-standard": ["What kind of picture does the room need?", "If the screen models are not known, leave the picture specification for review."],
  "uc-purpose": ["Will people make video calls, record or stream from this room?", "Select every use that applies. This tells Wingman whether to ask about cameras, microphones, capture and network feeds."],
  "uc-platform": ["How will people start a video call?", "Will they bring a laptop or use a dedicated room meeting system?"],
  "mtr-av-integration": ["What should the room meeting system share with the other screens?", "Should it send pictures, receive presentations, or work separately?"],
  "uc-camera": ["What kinds of camera views should people have?", "Choose every type that fits: a fixed view, a camera people can turn and zoom, or cameras that send video over the AV network. We will ask how many next."],
  "uc-camera-count": ["How many physical cameras will connect?", "Count each camera once, even when it has several presets or outputs. Include existing cameras."],
  "uc-camera-routing": ["Where should the camera pictures appear?", "In the call, on room screens, in a recording, or several of these?"],
  "uc-multi-camera-path": ["How should the room bridge its cameras?", "Choose a USB and HDMI bridge, a bridge with NDI inputs, or NetworkHD distribution. Leave the choice open if the interfaces still need to be checked."],
  "uc-microphones": ["Where will people speak from?", "Seated at a table, walking around, at a lectern or throughout the audience?"],
  "uc-microphone-count": ["How many speaking positions need their own microphone?", "Describe how many people need to be heard at once."],
  "uc-microphone-connection": ["How will the microphones connect?", "If you do not know their connections, record the models or leave this for review."],
  "uc-audio-processing": ["Should speech reach people in the room as well as people on a call?", "A designer must check echo control, microphone mixing and the speaker feed."],
  audio: ["Where should the room's sound come out?", "Pick the closest answer. Speaker type, loudness and separate mixes are asked next, and only if the room needs its own sound."],
  "audio-route": ["Where does the sound come from, and where should it go?", "Think about a video on the screen: which box takes its sound and sends it to the room, the call, a recording or the building audio network?"],
  "audio-zones": ["Do different areas need their own sound and volume?", "Name the areas and explain whether they ever join into one larger room."],
  "audio-programme": ["What listening experience do you want?", "Clear speech, background music, films and live performances need different speaker systems."],
  "room-acoustics": ["What does the room sound like today?", "Is speech clear, is there an echo, or is there distracting background noise?"],
  control: ["How should people choose sources and operate the room?", "Say who operates it and where: at the screen, wall keypad, touch panel, app or central control desk. Explain whether different screens can show different sources, whether operation is automatic, and for a divisible room how separate and combined modes are chosen and interlocked."],
  "network-path": ["Who will look after connections between rooms?", "Ask the IT team whether existing building connections can carry the pictures. It is fine to leave this open."],
  "locations-connections": ["Where will each input and fixed device be installed?", "Choose every applicable position: central communications rack, room rack, cupboard, lectern, table, display, another room or building, or AV network. Add source-to-display routes and approximate distances; exact measurements can wait for the site survey."],
  commissioning: ["What should be checked and handed over when the room is ready?", "Choose the tests, training or records the customer expects. If another contractor is responsible, say so."],
  "avoip-profile": ["What matters most when sharing pictures across the site?", "Describe readable detail, responsiveness and how many different pictures people need at once."],
  "source-device-workflows": ["What devices or video feeds should the room connect?", "Select every kind that applies: equipment built into the room, devices people bring, cameras, or feeds from the AV network or another room. Exact models, connection methods and positions can be added later."],
  "wireless-presentation-operation": ["How should people share from a laptop or phone without plugging in a video cable?", "Choose the ways people should be able to present. This may need a wireless receiver or plug-in sharing button/dongle; IT and guest access rules can be confirmed later."],
  "multiview-destination": ["Who needs to see several pictures together?", "Identify each screen or audience that needs a combined view."],
  "multiview-operation": ["How should someone arrange those pictures?", "Fixed layouts, presets, or an operator changing the layout during use?"],
  "video-wall-technology": ["What kind of large display is planned?", "A group of separate screens or one continuous LED surface? Leave the technology open if undecided."],
  "video-wall-purpose": ["What should the large display show?", "One large picture, several pictures, live monitoring or scheduled information?"],
};
const optionWording: Record<string, string> = {
  "fixed-hdmi-sources": "Use sources built into the room",
  "laptops-wireless-inputs": "Let people present from their own devices",
  "network-video-sources": "Show video feeds from the AV network",
  "unknown-source-connectors": "Not decided yet",
  "single-large-flat-panel": "One large flat panel display",
  "dual-large-flat-panels": "Two large flat panel displays",
  "three-large-flat-panels": "Three large flat panel displays",
  "single-projector": "One projector",
  "dual-projectors": "Two projectors",
  "lcd-video-wall": "LCD video wall",
  "led-video-wall": "LED video wall",
  "other-primary-display": "Another primary display arrangement",
  "unknown-primary-display": "Not yet confirmed — primary display",
  "no-repeater-displays": "No repeater screens",
  "one-two-repeater-displays": "1–2 repeater screens",
  "three-four-repeater-displays": "3–4 repeater screens",
  "five-eight-repeater-displays": "5–8 repeater screens",
  "nine-plus-repeater-displays": "9+ repeater screens",
  "unknown-repeater-displays": "Not yet confirmed — repeater count",
  "overflow-viewing": "Repeater screens for overflow seating",
  "room-wide-visibility": "Repeat the primary picture for room-wide visibility",
  "4k60-standard": "Sharp detail on modern screens (4K at 60 Hz)", "1080p-standard-hdmi": "Everyday presentations and video (1080p)",
  "4k-dci-resolution": "Cinema or production-grade 4K detail",
  "8k-resolution": "Exceptional detail on very large or close-viewed screens (8K)",
  "4k60-hdr-hdcp": "Premium film playback and colour (4K HDR at 60 Hz)", "legacy-edid-risk": "A mix of older and newer screens (mixed resolutions)",
  "byom-user-laptop": "Join using the visitor's laptop", "microsoft-teams-room": "A dedicated Microsoft Teams room",
  "zoom-room": "A dedicated Zoom room", "room-pc-conferencing": "Join using the room computer",
  "fixed-usb-camera": "One fixed camera view", "usb-ptz-camera": "A camera that can turn and zoom, connected to the call computer",
  "hdmi-ptz-camera": "A camera that can turn and zoom, also feeding the room video system",
  "ndi-network-camera": "Cameras shared over the building network",
  "simple-auto": "Start automatically or with one button", "front-panel-remote": "Use a handheld remote or equipment buttons",
  "touch-panel": "Use a simple room touch screen", "software-app-control": "Use an app or browser",
  "third-party-control": "Use our preferred room control system",
  "control-existing-av": "Keep control of the existing AV equipment",
  "corporate-av-vlan": "IT will provide connections on the organisation's network",
  "dedicated-av-lan": "The AV installer will provide a separate network",
  "no-network-distribution": "Everything stays within local cable routes",
  "room-audio": "Through room speakers", "display-audio": "From the screens' own speakers",
  "dante-network-audio": "Through the building's audio network", "no-room-audio": "No separate room sound",
  "extract-at-source": "The player itself has a sound output", "extract-at-switcher": "The video box separates the sound",
  "extract-at-display": "The screen sends the sound on", "route-to-room-amplifier": "The room speakers and amplifier play it",
  "route-to-uc-host": "The meeting computer joins with it", "route-to-recorder": "A recorder or stream captures it",
  "route-to-dante": "It joins the building audio network", "route-to-display-speakers": "The screen's own speakers play it",
  "no-programme-audio-route": "No other device carries programme sound", "unknown-audio-route": "Not known yet",
  "dsp-aec-automix": "Several microphones on a call, with echo control and automatic mixing",
  "local-voice-reinforcement": "Amplify the presenter's voice in the room",
  "independent-record-mix": "Recording needs its own sound mix",
  "audio-bridge-usb-dante-analogue": "Connect existing room sound to the call or recording system",
  "multiple-audio-zones": "Different areas need different sound", "operator-audio-control": "A technician will mix or mute microphones",
  "usb-microphone-path": "Microphones connect by USB",
  "analogue-microphone-path": "Microphones connect to a separate audio mixer",
  "analogue-line-level-path": "An existing mixer provides the microphone sound",
  "phantom-powered-microphone": "Existing microphones need power from their mixer",
  "digital-audio-microphone-path": "An existing digital mixer provides sound",
  "dante-microphone-path": "Microphones use the building's audio network",
  "proprietary-network-microphone": "Microphones belong to an existing branded system",
  "commissioning-functional-test": "Check that every screen, camera, speaker and room control works",
  "commissioning-acceptance-criteria": "The customer needs to test and sign off the finished room",
  "commissioning-user-training": "Show everyday users how to use the room",
  "commissioning-operator-training": "Train the people who support or operate the system",
  "commissioning-as-built-records": "Hand over drawings, settings and connection records",
  "commissioning-by-others": "Another contractor will test and hand over the system",
  "commissioning-unknown": "Not known yet — confirm before handover",
};
export function operationalQuestion(question: DiscoveryQuestion): DiscoveryQuestion {
  if (question.contextualCopy) return question;
  const copy = wording[question.id];
  const byOthersRoute = question.id === "audio-route" && question.options.length > 0
    && question.options.every((option) => option.value.startsWith("switcher-feed-"));
  return { ...question, question: byOthersRoute ? "What audio feed should the video switching provide to the separate audio system?" : copy?.[0] || question.question,
    prompt: byOthersRoute ? "Audio design is by others. Confirm only the feed the video system must hand over; add the receiving location or interface in the optional note if known." : copy?.[1] || question.prompt,
    options: question.options.map(option => ({ ...option, label: optionWording[option.value] || option.label })) };
}

/** Expand the old combined source profile into the independent room features. */
export function normalizeLegacyDiscoveryAnswers(answers: DiscoveryAnswers): DiscoveryAnswers {
  let selected = wmDiscoveryNormaliseAnswerList(answers["source-connection"]);
  const legacyLightingAcoustics = String(answers["site-lighting-acoustics"] ?? "").trim();
  const next: DiscoveryAnswers = { ...answers };
  if (selected.includes("mixed-hdmi-usbc")) {
    selected = Array.from(new Set([
      ...selected.filter(value => value !== "mixed-hdmi-usbc"),
      "fixed-hdmi-sources",
      "laptops-wireless-inputs",
    ]));
    next["source-connection"] = selected;
  }
  const legacyWorkflowSources = wmDiscoveryNormaliseAnswerList(answers["source-device-workflows"]);
  if (legacyWorkflowSources.includes("wireless-casting-source")) {
    const migratedWorkflowSources = legacyWorkflowSources.filter(value => value !== "wireless-casting-source");
    if (migratedWorkflowSources.length) next["source-device-workflows"] = migratedWorkflowSources;
    else delete next["source-device-workflows"];
    selected = Array.from(new Set([...selected, "laptops-wireless-inputs"]));
    next["source-connection"] = selected;
    next["byod-connection-points"] = Array.from(new Set([
      ...wmDiscoveryNormaliseAnswerList(answers["byod-connection-points"]),
      "byod-wireless-receiver",
    ]));
  }
  if (legacyLightingAcoustics) {
    next["site-lighting-daylight"] ||= legacyLightingAcoustics;
    next["site-acoustic-noise"] ||= legacyLightingAcoustics;
    delete next["site-lighting-acoustics"];
  }
  return next;
}

/** Keep the legacy source-origin profile in step with the recorded device
 * choices while Focused mode hides that overlapping profile question. */
export function sourceProfileForDeviceWorkflows(value: unknown): string[] {
  const devices = wmDiscoveryNormaliseAnswerList(value);
  const profile: string[] = [];
  // Device families are captured directly; do not infer HDMI just because a
  // source is installed in the room. Retain only the old profile flags for
  // user-provided and network-fed sources.
  if (devices.some(device => ["user-laptops", "mobile-tablet-sources"].includes(device))) profile.push("laptops-wireless-inputs");
  if (devices.some(device => ["network-remote-feeds", "avoip-feed-in", "avoip-feed-out"].includes(device))) profile.push("network-video-sources");
  if (!profile.length && devices.includes("unknown-source-devices")) profile.push("unknown-source-connectors");
  return profile;
}

export function syncSourceProfileFromDeviceWorkflows(answers: DiscoveryAnswers): DiscoveryAnswers {
  const next = { ...answers };
  const profile = sourceProfileForDeviceWorkflows(answers["source-device-workflows"]);
  if (profile.length) next["source-connection"] = profile;
  else delete next["source-connection"];
  return next;
}

export function updateOperationalAnswer(
  previous: DiscoveryAnswers,
  question: DiscoveryQuestion,
  value: string,
  syncSourceProfile = false,
): DiscoveryAnswers {
  if (!question.options.some((option) => option.value === value) && getFullDiscoveryOptions(question.id).some((option) => option.value === value)) {
    return previous;
  }
  const sourceFeatures = question.id === "source-connection"
    ? normalizeLegacyDiscoveryAnswers(previous)["source-connection"]
    : previous[question.id];
  const next: DiscoveryAnswers = { ...previous, [question.id]: question.selectionMode === "multiple"
    ? wmDiscoveryToggleMultiSelectAnswer(question, sourceFeatures, value) : value };
  return reconcileOperationalAnswer(previous, next, question.id, syncSourceProfile);
}

export function reconcileOperationalAnswer(
  previous: DiscoveryAnswers,
  next: DiscoveryAnswers,
  questionId: string,
  syncSourceProfile: boolean,
): DiscoveryAnswers {
  next = applyDiscoveryPurposeScale(keepExplicitDiscoveryAnswer(next, questionId));
  if (syncSourceProfile && questionId === "source-device-workflows") {
    next = syncSourceProfileFromDeviceWorkflows(next);
  }
  if (questionId === "audio") {
    const wasByOthers = [previous.audio].flat().includes("audio-by-others");
    const isByOthers = [next.audio].flat().includes("audio-by-others");
    if (wasByOthers !== isByOthers) delete next["audio-route"];
  }
  const exactField: Record<string, string> = {
    sources: "source-count-exact", displays: "display-count-exact",
    "uc-camera-count": "camera-count-exact", "uc-microphone-count": "microphone-feed-count-exact",
  };
  const field = exactField[questionId];
  if (field && next[field]) {
    const band = wmDiscoveryAnswerToText(next[questionId]);
    const count = Number(next[field]);
    const ranges: Record<string, [number, number]> = {
      one: [1, 1], "two-four": [2, 4], "three-four": [3, 4], "three-eight": [3, 8],
      two: [2, 2], "five-eight": [5, 8], "five-plus": [5, 256], "nine-plus": [9, 256],
    };
    const name = Object.keys(ranges).sort((a, b) => b.length - a.length).find(prefix => band.startsWith(`${prefix}-`));
    if (!name || count < ranges[name][0] || count > ranges[name][1]) delete next[field];
  }
  // Removing an incompatible answer can close its own follow-ups. Recompute
  // until the remaining governed answers all belong to the active paths.
  let pruned: boolean;
  let visible;
  do {
    pruned = false;
    const questions = resolveDiscovery(next, { application: wmDiscoveryAnswerToText(next.opportunity) }).questions;
    visible = new Map(questions.map(question => [question.id, question.options]));
    for (const [key, answer] of Object.entries(next)) {
      const governedOptions = getFullDiscoveryOptions(key);
      if (!governedOptions.length || isLegacyHiddenQuestion(key)
        || (key === "displays" && readDiscoveryDisplayRoles(next).length)) continue;
      const allowedOptions = visible.get(key);
      const selected = wmDiscoveryNormaliseAnswerList(answer);
      const remaining = selected.filter(value => allowedOptions?.some(option => option.value === value)
        || (allowedOptions && !governedOptions.some(option => option.value === value)));
      if (allowedOptions && remaining.length === selected.length) continue;

      if (remaining.length > 0) next[key] = Array.isArray(answer) ? remaining : remaining[0];
      else {
        delete next[key];
        if (exactField[key]) delete next[exactField[key]];
      }
      pruned = true;
    }
  } while (pruned);
  // An exact count can be entered without choosing its approximate range.
  // Close that count with the parent workflow even if there was no range to remove.
  for (const id of ["uc-camera-count", "uc-microphone-count"]) {
    if (!visible.has(id)) delete next[exactField[id]];
  }
  const cameras = wmDiscoveryNormaliseAnswerList(next["uc-camera"]);
  for (const type of Object.keys(CAMERA_LABELS)) {
    if (!visible.has("uc-camera-count") || cameras.length < 2 || !cameras.includes(type)) delete next[cameraCountKey(type)];
  }
  const activeRoles = new Set(readDiscoveryDisplayRoles(next).map(role => role.value));
  for (const role of readDiscoveryDisplayRoles(previous)) {
    if (!activeRoles.has(role.value)) delete next[displayRoleQuantityField(role.value)];
  }
  const exactDisplayCount = Number(next["display-count-exact"]);
  const displayFeeds = derivedDiscoveryDisplayFeeds(next);
  if (!activeRoles.size && next["display-count-exact"] &&
    (exactDisplayCount < minimumDiscoveryDisplayFeeds(next) || exactDisplayCount > (displayFeeds?.max ?? Infinity))) {
    delete next["display-count-exact"];
  }
  return next;
}

/**
 * Apply an exact count to its governed band in one place. Both capture depths
 * ask for the same quantity, so the range ceiling, the band lookup and the
 * reconciliation cannot drift between them.
 */
export function applyExactQuantity(
  previous: DiscoveryAnswers,
  question: DiscoveryQuestion | undefined,
  field: string,
  bands: ReadonlyArray<readonly [number, string]>,
  value: string,
  min = 1,
): DiscoveryAnswers | undefined {
  if (!question) return undefined;
  const count = Number(value);
  if (value && (!Number.isInteger(count) || count < Math.max(1, min) || count > 256)) return undefined;
  const band = bands.find(([maximum]) => count <= maximum)?.[1];
  if (value && !question.options.some(option => option.value === band)) return undefined;
  const next = { ...previous };
  if (!value || !band) {
    delete next[field];
    return next;
  }
  next[field] = value;
  next[question.id] = band;
  return reconcileOperationalAnswer(previous, next, question.id, false);
}

export function refreshRoomLayout(answers: DiscoveryAnswers, notes: DiscoveryNotes, existing: ProjectTopology): ProjectTopology {
  const generated = generateProjectTopologyFromDiscovery({ answers, notes, application: wmDiscoveryAnswerToText(answers.opportunity) });
  const generatedIds = new Set(generated.devices.map(device => device.id));
  const removedInput = (id: string) => typeof answers["physical-source-inputs"] === "string" &&
    id.startsWith("device-input-") && !generatedIds.has(id);
  const pathStillExists = (path: { fromDeviceId: string; toDeviceId: string }) =>
    !removedInput(path.fromDeviceId) && !removedInput(path.toDeviceId);
  const signalRequirements = existing.signalRequirements?.filter(pathStillExists);
  const signalExclusions = existing.signalExclusions?.filter(pathStillExists);
  const generatedConnections = new Map(generated.connections.map(route => [route.id, route]));
  const authoredRoutes = existing.connections.filter(route => {
    if (!pathStillExists(route)) return false;
    if (route.generatedByDiscovery !== undefined) return !route.generatedByDiscovery;
    const proposed = generatedConnections.get(route.id);
    return !existing.generatedFromDiscovery || !/^connection-\d+$/.test(route.id) || route.status === "confirmed" ||
      Boolean(route.fromPort || route.toPort || route.lengthMode === "confirmed") ||
      (proposed?.fromDeviceId === route.fromDeviceId && proposed.toDeviceId === route.toDeviceId &&
        (route.transport !== proposed.transport || route.services.join() !== proposed.services.join()));
  });
  const authoredRouteIds = new Set(authoredRoutes.map(route => route.id));
  const physicalPath = (route: ProjectTopology["connections"][number]) =>
    JSON.stringify([route.fromDeviceId, route.fromUnit ?? 1, route.toDeviceId, route.toUnit ?? 1]);
  const authoredPaths = new Set(authoredRoutes.map(physicalPath));
  const proposedRoutes = generated.connections
    .filter(route => !authoredPaths.has(physicalPath(route)))
    .map(route => {
      let id = route.id;
      while (authoredRouteIds.has(id)) id = `discovery-${id}`;
      return id === route.id ? route : { ...route, id };
    });
  const protectedDeviceIds = new Set([...authoredRoutes, ...(signalRequirements ?? []), ...(signalExclusions ?? [])]
    .flatMap(route => [route.fromDeviceId, route.toDeviceId]));
  const retained = existing.devices.filter(device => !removedInput(device.id) && (!device.generatedByDiscovery ||
    device.status === "confirmed" || protectedDeviceIds.has(device.id)));
  const retainedIds = new Set(retained.map(device => device.id));
  const previousDevices = new Map(existing.devices.map(device => [device.id, device]));
  const refreshedDevices = generated.devices.filter(device => !retainedIds.has(device.id)).map(device => {
    const unitLocationIds = previousDevices.get(device.id)?.unitLocationIds;
    return unitLocationIds ? { ...device, unitLocationIds, locationId: device.quantity === 1 ? unitLocationIds[1] ?? device.locationId : device.locationId } : device;
  });
  const existingLocationIds = new Set(existing.locations.map(location => location.id));
  const refreshed: ProjectTopology = {
    ...generated,
    mode: existing.mode,
    createdAt: existing.createdAt,
    locations: [...existing.locations, ...generated.locations.filter(location => !existingLocationIds.has(location.id))],
    devices: [...refreshedDevices, ...retained],
    connections: [...proposedRoutes, ...authoredRoutes],
    signalRequirements,
    operatingModes: existing.operatingModes,
    signalExclusions,
    technicalCheckRecords: existing.technicalCheckRecords,
  };
  return existing.roomPlan ? updateRoomPlan(refreshed, existing.roomPlan) : refreshed;
}
export function supportingRoomScope(answers: DiscoveryAnswers, topology: ProjectTopology): string[] {
  const contains = (id: string, value: string) => [answers[id]].flat().includes(value);
  const scopes = ["Displays or projectors: model, image size, viewing distance and mounting",
    "Cabling and adapters: connectors, route lengths, wall plates and containment",
    "Mounting, rack space and power: fixing surfaces, access, ventilation and power outlets"];
  if (answers.audio && !contains("audio", "no-room-audio")) scopes.push("Speakers, amplification and audio processing: coverage, listening areas and signal compatibility");
  if (answers["uc-purpose"] && !contains("uc-purpose", "no-uc")) scopes.push("Cameras and microphones: coverage, mounting, meeting host, recording and audio paths");
  if (answers.control) scopes.push("Room control: start-up, source selection, volume, shutdown and integration");
  if (contains("network-path", "corporate-av-vlan") || contains("network-path", "dedicated-av-lan")) scopes.push("Network switching: AV capacity, power, configuration and IT ownership");
  if (contains("display-behaviour", "video-wall-or-processor-feed")) scopes.push("Video wall: screen layout, processor, mounting, calibration and service access");
  scopes.push(...topology.devices.flatMap(device => device.notes?.split("\n").filter(line => line.startsWith("Accessories / dependencies:")) || []));
  return scopes;
}
export function roomEquipmentSchedule(topology: ProjectTopology): string[] {
  return topology.devices.map(device => {
    const identity = [device.manufacturer, device.sku].filter(Boolean).join(" ") || device.name;
    const ports = device.ports?.length
      ? device.ports.map(port => `${port.direction}: ${port.name}${port.connector ? ` (${port.connector})` : " (connector / protocol to confirm)"}${port.services.length ? ` [${port.services.join(" + ")}]` : " [services to confirm]"}${port.status === "unknown" ? " — to confirm" : port.status === "assumed" ? " — assumed, validate" : ""}`).join("; ")
      : "interfaces not captured";
    const owner = device.ownership === "unassigned" ? "owner to assign" : device.ownership === "third-party" ? "customer / third-party" : device.ownership === "wyrestorm" ? "WyreStorm" : device.thirdParty ? "customer / third-party" : "owner not recorded";
    return `${device.quantity} × ${identity} — ${device.signalRole || device.category}, ${topology.locations.find(location => location.id === device.locationId)?.name || "Location to confirm"}; ${owner}; ${device.status === "confirmed" ? "recorded as confirmed" : "suitability to confirm"}; interfaces: ${ports}${device.notes ? `. ${device.notes.replaceAll("\n", "; ")}` : ""}`;
  });
}

export function roomTemplateEquipment(topology: ProjectTopology): import('../../lib/customRoomTemplates').CreateCustomRoomTemplateInput['bom'] {
  return topology.devices.map(device => ({
    id: device.id, sku: device.ownership === "unassigned" ? "TBC" : device.thirdParty ? `BY-OTHERS-${device.id}` : device.sku || 'CUSTOM',
    description: device.name, role: device.category, qty: device.quantity, type: 'Validate',
    status: 'validate', manufacturer: device.manufacturer, model: device.sku,
    productRelationship: device.productRelationship,
    substitution: device.substitution,
    evidence: device.notes || 'Selected during Discovery; specifications require review.',
    notes: `Location: ${topology.locations.find(location => location.id === device.locationId)?.name || 'To confirm'}. ${device.notes || ''}`,
    owner: device.ownership === "unassigned" ? "to-confirm" : device.ownership === "third-party" || device.thirdParty ? 'integrator' : 'wyrestorm',
  }));
}

/** Merge newly generated topology rows into a template BOM without losing its researched SKU evidence. */
export function mergeRoomTemplateEquipment(
  existing: import('../../lib/roomTemplates').TemplateBomRow[] = [],
  generated: import('../../lib/customRoomTemplates').CreateCustomRoomTemplateInput['bom'] = [],
): import('../../lib/roomTemplates').TemplateBomRow[] {
  const byId = new Map((generated ?? []).map(row => [row.id, row]));
  const merged = existing.map(row => {
    const next = byId.get(row.id);
    if (!next) return { ...row };
    byId.delete(row.id);
    if (next.substitution || row.substitution) {
      return { ...row, ...next, substitution: next.substitution, sourceUrl: undefined, sourceCheckedOn: undefined, specifications: undefined };
    }
    return {
      ...row,
      sku: next.sku || row.sku,
      description: next.description || row.description,
      role: next.role || row.role,
      qty: next.qty,
      manufacturer: next.manufacturer || row.manufacturer,
      model: next.model || row.model,
      owner: next.owner || row.owner,
      productRelationship: next.productRelationship || row.productRelationship,
      evidence: row.evidence || next.evidence,
      notes: [row.notes, next.notes].filter(Boolean).join(" "),
    };
  });
  return [...merged, ...byId.values()];
}
