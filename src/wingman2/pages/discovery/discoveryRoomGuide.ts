import { roomTemplates, type RoomTemplate } from "../../lib/roomTemplates";
import { getDiscoveryEnvironment } from "./discoveryMarketContext";

type QuestionGuidance = { typical: string; options?: readonly string[]; note?: string };
const choices = (typical: string, ...options: string[]): QuestionGuidance => ({ typical, options });

// Each workflow promotes governed questions into the short interview. The
// canonical visibility rules still decide when their prerequisites are met.
const workflows = {
  meeting: {
    "source-device-workflows": choices("Start with guest laptops and check whether there is a dedicated room computer.", "user-laptops", "room-pc-uc-source"),
    "uc-purpose": choices("Confirm whether people share content locally, join calls from a laptop, or use a dedicated room system.", "video-conferencing"),
    "uc-camera": { typical: "Check who needs to be seen at the far end, including anyone at a whiteboard." },
    "uc-microphones": { typical: "Check far-end speech pickup across the table and any seats away from it." },
    "control-operation": { typical: "A guest should be able to start a session, share and adjust volume. Check who owns call controls." },
  },
  divisible: {
    "display-behaviour": choices("Check which screens follow the presenter in combined mode and which need separate sources when divided.", "independent-routing-per-display", "same-content-all-displays"),
    "audio-zones": choices("Check separate microphone and loudspeaker zones, and what joins when the partition opens.", "combinable-audio-zones"),
    "control-operation": { typical: "Confirm independent and combined presets, and how the room knows the partition state." },
    "locations-connections": { typical: "Check video, audio and conferencing host ownership in each operating mode.", note: "Which sources, displays and call hosts must work in each mode? Which signals must stay isolated?" },
    commissioning: { typical: "Test the required and prohibited routes with the rooms separate and combined." },
  },
  teaching: {
    "source-device-workflows": choices("Check the lectern computer, instructor laptop and any document camera or specialist teaching source.", "room-pc-uc-source", "user-laptops", "teaching-visualisers"),
    "repeater-displays": { typical: "Check whether rear seats or a teaching station need a separate view or a repeat of the front picture." },
    "control-operation": { typical: "Confirm who selects a source, turns the room on and requests support during a class." },
  },
  capture: {
    "uc-purpose": choices("Check whether the session is interactive, recorded, streamed live, or a combination.", "recording-streaming", "live-stream-out", "conferencing-recording"),
    "uc-camera": { typical: "Confirm presenter, demonstration and audience views before choosing camera positions." },
    "uc-camera-count": { typical: "Count the camera angles needed at the same time as well as the installed cameras." },
    "uc-multi-camera-path": { typical: "Confirm how the camera feeds are selected or combined for each destination." },
    "uc-camera-routing": { typical: "Check which feeds reach the local displays, meeting host, recorder or production system." },
    "uc-microphones": { typical: "Separate presenter, audience and programme audio requirements for the room and the recording or stream." },
    "audio-route": { typical: "Check which audio feeds go to the speakers, calls and programme output." },
  },
  operations: {
    "source-device-workflows": choices("Count operator computers, incoming video feeds and any specialist systems. Identify which are kept or supplied by others.", "room-pc-uc-source", "network-remote-feeds", "customer-existing-source"),
    "display-behaviour": choices("Check which screens operators control separately, what everyone shares, and how many sources need to appear together.", "independent-routing-per-display", "multiview-on-one-output", "video-wall-or-processor-feed"),
    "multiview-destination": { typical: "Separate the shared wall's layout from each operator's local display." },
    "multiview-operation": { typical: "Check when operators recall presets and when they need to build a view during a shift." },
    "usb-kvm-operation": { typical: "Confirm which workstations operators are authorised to control and from which desks." },
    "remote-management": { typical: "Agree who monitors the AV system and who responds when a feed disappears." },
    commissioning: { typical: "Test loss of a source and recovery of the display. Check what operators must still see during an outage.", note: "Which views must stay available, and what fallback or recovery time will the customer accept?" },
  },
  distribution: {
    "display-behaviour": choices("Identify what every screen shares and what a room or zone can select independently.", "independent-routing-per-display", "same-content-all-displays"),
    "network-path": { typical: "Confirm who owns each network, where rooms share sources, and what video can cross between buildings or sites." },
    "remote-management": { typical: "Agree who owns monitoring, source changes and fault response in each room or site." },
    "locations-connections": { typical: "List local and shared sources and the zones each one serves.", note: "Which rooms or zones share a feed, and where do the sources and the control points sit?" },
  },
  signage: {
    "source-device-workflows": choices("Identify the media players, live information feeds and any existing content system.", "signage-media-players", "network-remote-feeds"),
    "display-behaviour": choices("Identify where content repeats, where it changes by zone, and what must override the normal schedule.", "independent-routing-per-display", "same-content-all-displays"),
    "control-operation": { typical: "Confirm who updates content, recalls presets or overrides the schedule." },
    "remote-management": { typical: "Check who maintains players and screens, and how problems are reported." },
  },
  venue: {
    "source-device-workflows": choices("Start with the programmes, players and visiting sources the staff need during an event.", "broadcast-tv-feeds", "signage-media-players", "user-laptops"),
    "display-behaviour": choices("Check what plays simultaneously, which zones can show different programmes, and where a wall or main display needs a composed view.", "independent-routing-per-display", "video-wall-or-processor-feed", "multiview-on-one-output"),
    "audio-zones": { typical: "Check where sound follows a screen, where music plays separately, and who can change levels." },
    "control-operation": { typical: "Check which actions staff need during service and which combinations should be saved as presets." },
  },
  precision: {
    "source-device-workflows": choices("Identify the inspection, simulation, imaging or editing workstations and their existing outputs.", "specialist-simulation-medical", "customer-existing-source", "cameras-production"),
    "signal-standard": { typical: "Confirm readable detail at the viewing distance, the actual source timings and any colour or latency constraints." },
    commissioning: { typical: "Verify the required detail and workflow with representative customer content." },
  },
  production: {
    "source-device-workflows": choices("List cameras, playback, graphics and incoming feeds. Count each feed the operator needs to select.", "cameras-production", "signage-media-players", "network-remote-feeds"),
    "locations-connections": { typical: "Separate production, preview and programme monitoring paths.", note: "Where should preview, programme and recording outputs go?" },
  },
  hearing: {
    "source-device-workflows": choices("Check evidence presentation, remote participants and any existing recording equipment.", "user-laptops", "cameras-production", "customer-existing-source"),
    "display-behaviour": choices("Confirm who can view each feed. Separate public displays from participant-only views.", "independent-routing-per-display"),
    "locations-connections": { typical: "Locate witness, counsel and clerk inputs. Confirm where controlled feeds can be viewed or recorded.", note: "Which feeds are restricted, and who can release them to each destination?" },
  },
  consultation: {
    "uc-purpose": choices("Check whether the space hosts remote consultations, shares information locally or needs both. Confirm who owns the call and recording policy.", "video-conferencing"),
    "display-behaviour": { typical: "Confirm where the clinician and patient should see the content, and whether any screen needs a separate private view." },
  },
  home: {
    "source-device-workflows": choices("Identify the TV service, media and games hardware people want to use, including sources shared from a rack.", "broadcast-tv-feeds", "signage-media-players", "customer-existing-source"),
    "audio-zones": { typical: "Confirm where sound follows the television and which rooms need their own listening zones." },
    "control-operation": { typical: "Check whether people want a local remote, a wall control or a single interface for shared sources." },
  },
} satisfies Record<string, Record<string, QuestionGuidance>>;

type WorkflowName = keyof typeof workflows;

// Exact room-to-reference links. The reference supplies its complete authored
// schedule. The workflow names define the questions specific to this room type.
const references: Record<string, readonly [templateId: string, ...workflowNames: WorkflowName[]]> = {
  "corporate/meeting": ["corporate-teams-room-medium-apollo", "meeting"],
  "corporate/divisible": ["corporate-boardroom-networkhd500", "meeting", "divisible"],
  "corporate/training": ["corporate-training-suite-matrix-uc", "meeting", "teaching"],
  "corporate/town-hall": ["corporate-reception-townhall-networkhd100", "teaching", "capture", "distribution"],
  "corporate/operations": ["control-room-security-operations-networkhd600", "operations"],
  "corporate/campus": ["corporate-agile-collaboration-zone-networkhd500", "distribution"],
  "education/classroom": ["education-classroom-hdbaset", "teaching"],
  "education/lecture": ["education-university-lecture-theatre-networkhd500", "teaching", "capture"],
  "education/simulation": ["education-stem-science-lab-networkhd100", "teaching", "precision", "capture"],
  "education/campus": ["education-library-learning-commons-networkhd100", "distribution"],
  "government/chamber": ["government-council-chamber-hybrid-streaming", "meeting", "capture"],
  "government/courtroom": ["government-courtroom-hearing-room-matrix", "precision", "capture", "hearing"],
  "government/briefing": ["government-emergency-briefing-room-networkhd500", "teaching", "meeting"],
  "government/control": ["government-control-room-networkhd600", "operations"],
  "emergency/incident": ["emergency-tactical-coordination-hybrid", "meeting", "operations"],
  "emergency/dispatch": ["emergency-dispatch-control-networkhd600", "operations"],
  "emergency/training": ["corporate-training-suite-matrix-uc", "teaching", "capture", "precision"],
  "emergency/station": ["emergency-station-briefing-hdbaset", "teaching"],
  "energy/control": ["energy-operations-dashboard-matrix", "operations"],
  "energy/remote": ["energy-operations-dashboard-matrix", "distribution", "operations"],
  "energy/engineering": ["energy-shift-briefing-hdbaset", "meeting", "precision"],
  "energy/training": ["energy-training-review-matrix", "teaching", "capture"],
  "manufacturing/production": ["manufacturing-production-status-matrix", "signage"],
  "manufacturing/operations": ["manufacturing-production-status-matrix", "operations"],
  "manufacturing/quality": ["manufacturing-quality-review-matrix", "precision", "meeting"],
  "manufacturing/warehouse": ["logistics-dispatch-information-matrix", "signage"],
  "healthcare/teaching": ["healthcare-simulation-lab", "precision", "capture"],
  "healthcare/consultation": ["healthcare-telemedicine-consult-room-apollo", "meeting", "consultation"],
  "healthcare/coordination": ["control-room-network-operations-centre-networkhd600", "operations"],
  "healthcare/public": ["healthcare-clinic-waiting-patient-calling-networkhd100", "signage"],
  "hospitality/sports": ["hospitality-sports-bar-networkhd", "venue"],
  "hospitality/hotel": ["hospitality-ballroom-hybrid", "venue", "divisible", "capture"],
  "hospitality/guest": ["hospitality-restaurant-bar-matrix", "venue", "signage"],
  "retail/store": ["retail-signage-networkhd100", "signage"],
  "retail/experience": ["retail-car-showroom-customer-experience-networkhd500", "signage", "venue"],
  "retail/estate": ["retail-signage-networkhd100", "signage", "distribution"],
  "transport/operations": ["transport-operations-signage", "operations"],
  "transport/passenger": ["transport-passenger-information-matrix", "signage"],
  "transport/training": ["corporate-training-suite-matrix-uc", "teaching", "capture"],
  "venues/arena": ["hospitality-stadium-concourse-vip-nhd500", "venue", "distribution"],
  "venues/auditorium": ["venue-worship-overflow-networkhd500", "venue", "capture"],
  "venues/event": ["hospitality-ballroom-hybrid", "venue", "capture"],
  "broadcast/studio": ["broadcast-interview-production-studio", "precision", "capture", "production"],
  "broadcast/gallery": ["broadcast-podcast-content-studio-ndi-networkhd500", "operations", "capture", "production"],
  "broadcast/newsroom": ["broadcast-edit-review-matrix", "operations", "signage"],
  "residential/living": ["residential-media-matrix", "home"],
  "residential/whole-home": ["residential-multiroom-entertainment-matrix", "home", "distribution"],
};

const equipmentChecks: Partial<Record<WorkflowName, readonly string[]>> = {
  divisible: ["Local inputs, display feeds and call endpoints for each half", "Audio DSP and speaker zones that can separate or combine", "Control presets and a way to detect or select the partition state"],
  distribution: ["Source ingest at each site that originates a feed", "Decoding or local extension at each destination", "Managed switching, uplinks and local control sized to each network and building"],
  operations: ["Operator screens and a shared display or wall", "Source routing and optional KVM for the workstations in scope", "Spare or fallback paths for the views the customer needs during a fault"],
};

export type DiscoveryRoomGuide = {
  roomLabel: string;
  cue: string;
  template: RoomTemplate;
  equipmentChecks: readonly string[];
  questions: Readonly<Partial<Record<string, QuestionGuidance>>>;
};

export function getDiscoveryRoomGuide(marketId: string, environmentId: string): DiscoveryRoomGuide | undefined {
  const environment = getDiscoveryEnvironment(marketId, environmentId);
  const reference = references[`${marketId}/${environmentId}`];
  if (!environment || !reference) return;
  const [templateId, ...workflowNames] = reference;
  const template = roomTemplates.find(item => item.id === templateId);
  if (!template) return;
  return {
    roomLabel: environment.label,
    cue: environment.cue,
    template,
    equipmentChecks: workflowNames.flatMap(name => equipmentChecks[name] ?? []),
    questions: Object.assign({}, ...workflowNames.map(name => workflows[name])),
  };
}
