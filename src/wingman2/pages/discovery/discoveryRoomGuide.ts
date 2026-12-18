import { roomTemplates, type RoomTemplate } from "../../lib/roomTemplates";
import { getDiscoveryEnvironment } from "./discoveryMarketContext";
import type { DiscoveryOption } from "./discoveryTypes";

type QuestionGuidance = {
  typical: string;
  options?: readonly string[];
  optionDetails?: Readonly<Partial<Record<string, Partial<Omit<DiscoveryOption, "value">>>>>;
  capturePlaceholder?: string;
  note?: string;
  question?: string;
};
const choices = (typical: string, ...options: string[]): QuestionGuidance => ({ typical, options });

// A second design for a space answers a different room, so it can change what the
// walk asks. Only the questions the design settles are overridden here; the rest
// keep the space's own guidance. The key is the design id a rep picked.
export const designWorkflows: Record<string, Record<string, QuestionGuidance>> = {
  "corporate-boardroom-laptop-first-matrix": {
    "source-device-workflows": choices("Confirm which visitor laptops present into the room. This design has no room computer, so the laptop is the only source; add fixed room devices separately only when confirmed.", "user-laptops"),
    "primary-display": choices("Confirm the two front displays and whether they show the same laptop picture or use USB-C MST for two extended desktops.", "dual-large-flat-panels", "single-large-flat-panel"),
    "byod-connection-points": choices("Confirm the visitor laptop connections at the table (HDMI and USB-C) and whether MST, charging or wireless sharing is required.", "byod-hdmi-input", "byod-usbc-input", "byod-usbc-mst", "byod-usbc-power", "byod-wireless-receiver"),
    "uc-purpose": choices("Confirm calls run on the presenter's laptop with no separate room UC system or room computer.", "no-uc"),
    usb: choices("Confirm whether fixed room USB devices (camera, microphone or touch) are provided for visiting laptops. With none, the laptop uses its own camera and microphone; MX-0402-MST-V2 switches confirmed room USB devices separately from video.", "no-usb", "byod-byom", "switchable-host-usb"),
    "wireless-presentation-operation": choices("If wireless sharing is needed, confirm whether it is presentation-only or wireless UC/BYOM using room camera and microphone; wireless changes the core from MX-0402-MST-V2 to SW-640L-TX-W.", "no-wireless-presentation", "guest-no-network", "button-dongle-workflow"),
    control: choices("Confirm how presenters select HDMI/USB-C and whether a simple keypad, touch panel or Synergy Flow preset control is needed.", "simple-auto", "wall-keypad", "touch-panel", "presets-schedules"),
  },
  // The same rule for the other designs whose only source is a visiting laptop:
  // the bar carries the call, so a dedicated room computer is not in the schedule.
  "corporate-huddle-apollo": {
    "source-device-workflows": choices("Confirm the visiting laptop is the only source. This design has no room computer, so the laptop runs the call through the bar.", "user-laptops"),
    usb: choices("Confirm the laptop runs the call and uses the bar's camera, microphones and speakers over one USB connection.", "byod-byom"),
    "uc-purpose": choices("Confirm that calls and content both come from the visiting laptop through the bar, with no separate room system.", "video-conferencing"),
  },
  "healthcare-telemedicine-consult-room-apollo": {
    "source-device-workflows": choices("Confirm which approved clinical laptop runs the consultation. This design has no room computer, so the laptop is the only source.", "user-laptops"),
    usb: choices("Confirm the clinical laptop runs the consultation and uses the bar's camera, microphones and speakers over one USB connection.", "byod-byom"),
  },
  "residential-home-office-byod": {
    "source-device-workflows": choices("Confirm the work laptop is the only source. This design has no room computer, so the laptop is also the call host.", "user-laptops"),
    usb: choices("Confirm the work laptop runs the call and uses the bar's camera, microphones and speakers over one USB connection.", "byod-byom"),
  },
  "corporate-townhall-audience-screen-networkhd100": {
    usb: choices("Confirm that nobody needs to touch the audience screen. This design has no room computer and no touch path, so the screen only shows what the matrix sends.", "no-usb"),
  },
};

// Each workflow promotes governed questions into the short interview. The
// canonical visibility rules still decide when their prerequisites are met.
const workflows = {
  meeting: {
    "source-device-workflows": choices("Start with guest laptops and check whether there is a dedicated room computer.", "user-laptops", "room-pc-uc-source"),
    "byod-connection-points": choices("Check whether guests need to share a picture only or also use the room camera and microphone.", "byod-hdmi-input", "byod-usbc-input", "byod-hdmi-usb-host", "byod-wireless-receiver"),
    "uc-purpose": choices("Confirm whether people share content locally, join calls from a laptop, or use a dedicated room system.", "video-conferencing"),
    "primary-display": choices("Check what people at the table will watch. A second screen is useful only if it needs to show something different or improves visibility.", "single-large-flat-panel", "dual-large-flat-panels"),
    usb: choices("Check who needs to use the room camera or microphone and which computer will run the call.", "byod-byom", "room-pc-uc", "switchable-host-usb"),
    control: choices("Think about how someone walks in, starts sharing, picks between laptop connections and adjusts the volume.", "simple-auto", "wall-keypad", "touch-panel", "front-panel-remote"),
    "uc-camera": { typical: "Check who needs to be seen at the far end, including anyone at a whiteboard." },
    "uc-microphones": { typical: "Check far-end speech pickup across the table and any seats away from it." },
    "control-operation": { typical: "A guest should be able to start a session, share and adjust volume. Check who owns call controls." },
  },
  huddle: {
    "primary-display": choices("Ask what everyone at the table will look at during a quick meeting.", "single-large-flat-panel"),
    control: choices("Check whether someone can share their laptop and adjust the sound without room training.", "simple-auto", "front-panel-remote"),
  },
  divisible: {
    "source-device-workflows": choices("Confirm sources installed in each partition and whether any feed is shared across partitions when combined.", "user-laptops", "room-pc-uc-source", "operational-workstations"),
    "byod-connection-points": choices("Check how presenters connect in each partition and in the combined room, and whether shared room USB devices follow the selected laptop.", "byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"),
    usb: choices("Confirm which fixed USB peripherals belong to each partition and which host owns them in separated and combined modes.", "switchable-host-usb", "byod-byom", "room-pc-uc", "usb3-high-bandwidth-path"),
    "wireless-presentation-operation": choices("Confirm whether wireless sharing is presentation-only or wireless UC/BYOM, and how it behaves in each partition and combined mode.", "guest-no-network", "button-dongle-workflow", "managed-staff-casting"),
    "display-behaviour": choices("Check which screens follow the presenter in combined mode and which need separate sources when divided.", "independent-routing-per-display", "same-content-all-displays"),
    "audio-zones": choices("Check separate microphone and loudspeaker zones, and what joins when the partition opens.", "combinable-audio-zones"),
    control: choices("Confirm how operators choose between separate and combined modes and whether partition state is sensed or selected manually.", "touch-panel", "wall-keypad", "presets-schedules", "independent-display-routing"),
    "control-operation": { typical: "Confirm independent and combined presets, and how the room knows the partition state." },
    "locations-connections": { typical: "Check video, audio and conferencing host ownership in each operating mode, and map every partition's sources, displays and USB path.", note: "Which sources, displays, USB hosts and call hosts must work in each mode? Which signals must stay isolated when partitions are closed? What interlock prevents an invalid route?" },
    commissioning: { typical: "Test the required and prohibited routes with the rooms separate and combined, including each partition individually for a 3-way room." },
  },
  teaching: {
    "source-device-workflows": choices("Check the lectern computer, instructor laptop and any document camera or specialist teaching source.", "room-pc-uc-source", "user-laptops", "teaching-visualisers"),
    "byod-connection-points": choices("Check how a teacher or visiting presenter shares from a laptop at the lectern or teaching desk.", "byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"),
    "primary-display": choices("Check what students will look at from their seats.", "single-large-flat-panel", "single-projector", "dual-large-flat-panels"),
    "uc-purpose": choices("Check if the teacher needs a microphone, students join remotely, or a lesson needs to be recorded.", "microphones-only", "video-conferencing", "recording-streaming"),
    usb: choices("Check whether a teaching computer needs to use a touch display or the room’s devices.", "interactive-usb", "room-pc-uc"),
    control: choices("Confirm how a teacher starts the session, changes the source and controls the sound.", "simple-auto", "wall-keypad", "touch-panel"),
    "repeater-displays": { typical: "Check whether rear seats or a teaching station need a separate view or a repeat of the front picture." },
    "control-operation": { typical: "Confirm who selects a source, turns the room on and requests support during a class." },
  },
  capture: {
    "uc-purpose": choices("Check whether the session uses microphones in the room, is recorded, goes out live to viewers or includes remote participants.", "microphones-only", "recording-streaming", "live-stream-out", "video-conferencing"),
    "uc-camera": { typical: "Confirm presenter, demonstration and audience views before choosing camera positions." },
    "uc-camera-count": { typical: "Count the camera angles needed at the same time as well as the installed cameras." },
    "uc-multi-camera-path": { typical: "Confirm how the camera feeds are selected or combined for each destination." },
    "uc-camera-routing": { typical: "Check which feeds reach the local displays, meeting host, recorder or production system." },
    "uc-microphones": { typical: "Separate presenter, audience and programme audio requirements for the room and the recording or stream." },
    "audio-route": { typical: "Check which audio feeds go to the speakers, calls and programme output." },
  },
  operations: {
    "source-device-workflows": {
      ...choices("List the computers and feeds operators need to view. Include an existing system if it supplies a separate picture.", "operational-workstations", "network-remote-feeds", "customer-existing-source"),
      optionDetails: {
        "operational-workstations": { label: "Operator workstations", help: "Confirm which computers at the desks or in the equipment rack supply a picture." },
        "network-remote-feeds": { label: "Feeds from another room or site", help: "Identify the originating system and where its feed enters the control room." },
      },
    },
    "display-behaviour": choices("Check which screens operators control separately, what everyone shares, and how many sources need to appear together.", "independent-routing-per-display", "multiview-on-one-output", "video-wall-or-processor-feed"),
    "primary-display": choices("Identify the shared display or operator displays people will use to monitor feeds.", "dual-large-flat-panels", "three-large-flat-panels", "lcd-video-wall", "led-video-wall"),
    "uc-purpose": {
      ...choices("Check whether existing camera feeds need to appear on operator or shared screens.", "camera-distribution-only"),
      question: "Do operators need to see live camera feeds?",
    },
    usb: choices("Confirm whether operators just watch feeds or also need to control remote computers from their desks.", "remote-kvm"),
    control: choices("Check how operators select feeds and recall layouts during a shift.", "central-operator-control", "presets-schedules", "independent-display-routing"),
    "multiview-destination": { typical: "Separate the shared wall's layout from each operator's local display." },
    "multiview-operation": { typical: "Check when operators recall presets and when they need to build a view during a shift." },
    "usb-kvm-operation": { typical: "Confirm which workstations operators are authorised to control and from which desks." },
    "remote-management": { typical: "Agree who monitors the AV system and who responds when a feed disappears." },
    commissioning: { typical: "Test loss of a source and recovery of the display. Check what operators must still see during an outage.", note: "Which views must stay available, and what fallback or recovery time will the customer accept?" },
  },
  distribution: {
    "source-device-workflows": choices("Start with feeds shared across rooms and devices that supply content locally.", "network-remote-feeds", "signage-media-players", "customer-existing-source"),
    "display-behaviour": choices("Identify what every screen shares and what a room or zone can select independently.", "independent-routing-per-display", "same-content-all-displays"),
    "uc-purpose": choices("Check whether capturing a local camera or microphone feed is part of distributing video across the site.", "no-uc"),
    usb: choices("Check whether any destination needs to control a computer as well as see its picture.", "remote-kvm"),
    "network-path": { typical: "Confirm who owns each network, where rooms share sources, and what video can cross between buildings or sites." },
    "remote-management": { typical: "Agree who owns monitoring, source changes and fault response in each room or site." },
    "locations-connections": { typical: "List local and shared sources and the zones each one serves.", note: "Which rooms or zones share a feed, and where do the sources and the control points sit?" },
  },
  signage: {
    "source-device-workflows": {
      ...choices("Identify media players, live information feeds and any existing content system.", "signage-media-players", "network-remote-feeds", "customer-existing-source"),
      question: "Where does the information on these screens come from?",
    },
    "display-behaviour": choices("Identify where content repeats, where it changes by zone, and what must override the normal schedule.", "independent-routing-per-display", "same-content-all-displays"),
    audio: choices("Check whether the screens will be silent, play their own sound or use separate speakers or announcements.", "display-audio", "room-audio"),
    "uc-purpose": {
      ...choices("For example, check whether anyone speaks into a microphone for announcements.", "microphones-only", "no-uc"),
      question: "Does the site need to capture any sound or video?",
    },
    usb: choices("Check whether anyone needs to interact with a screen to control a connected computer.", "interactive-usb"),
    control: {
      ...choices("Check whether content changes on a schedule or someone manages it centrally.", "presets-schedules", "central-operator-control", "software-app-control"),
      question: "How should people update or change what the screens show?",
    },
    "control-operation": { typical: "Confirm who updates content, recalls presets or overrides the schedule." },
    "remote-management": { typical: "Check who maintains players and screens, and how problems are reported." },
  },
  venue: {
    "source-device-workflows": choices("Start with the programmes, players and visiting sources the staff need during an event.", "broadcast-tv-feeds", "signage-media-players", "user-laptops"),
    "display-behaviour": choices("Check what plays simultaneously, which zones can show different programmes, and where a wall or main display needs a composed view.", "independent-routing-per-display", "video-wall-or-processor-feed", "multiview-on-one-output"),
    "audio-zones": { typical: "Check where sound follows a screen, where music plays separately, and who can change levels." },
    "uc-purpose": choices("Confirm whether the venue needs announcements, event recording or a live feed out to viewers.", "microphones-only", "recording-streaming", "live-stream-out"),
    control: choices("Check who changes sources and volume and whether staff need saved settings for events.", "wall-keypad", "touch-panel", "presets-schedules"),
    "control-operation": { typical: "Check which actions staff need during service and which combinations should be saved as presets." },
  },
  precision: {
    "source-device-workflows": choices("Identify the inspection, simulation, imaging or editing workstations and their existing outputs.", "specialist-simulation-medical", "customer-existing-source", "cameras-production"),
    "signal-standard": { typical: "Confirm readable detail at the viewing distance, the actual source timings and any colour or latency constraints." },
    commissioning: { typical: "Verify the required detail and workflow with representative customer content." },
  },
  production: {
    "source-device-workflows": choices("List cameras, playback, graphics and incoming feeds. Count each feed the operator needs to select.", "cameras-production", "signage-media-players", "network-remote-feeds"),
    "uc-purpose": choices("Check which feeds need local monitoring, which are recorded and which go out live.", "camera-distribution-only", "recording-streaming", "live-stream-out"),
    "display-behaviour": choices("Separate preview and programme outputs. Confirm which monitors need several feeds on one screen.", "independent-routing-per-display", "multiview-on-one-output"),
    usb: choices("Check if a capture device needs to connect to a production computer, and whether the cable run needs testing.", "usb3-high-bandwidth-path", "usb-extension-required"),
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
    "primary-display": choices("Check where people will watch films, TV or games and which screen is the main one.", "single-large-flat-panel", "single-projector"),
    "uc-purpose": choices("Check whether the room needs to capture a camera or microphone feed as well as playing content.", "no-uc"),
    usb: choices("Check whether any display or peripheral needs to connect back to a computer.", "no-usb"),
    control: choices("Confirm whether viewers choose sources with a remote, a wall control or an app.", "front-panel-remote", "wall-keypad", "software-app-control"),
    "audio-zones": { typical: "Confirm where sound follows the television and which rooms need their own listening zones." },
    "control-operation": { typical: "Check whether people want a local remote, a wall control or a single interface for shared sources." },
  },
  hall: {
    "source-device-workflows": choices("Check the presenter’s laptop, playback and any live camera feed the audience needs to see.", "user-laptops", "signage-media-players", "cameras-production"),
    "primary-display": choices("Check what people can see from the back of the hall.", "single-projector", "single-large-flat-panel", "led-video-wall"),
    "repeater-displays": { typical: "Count extra audience screens, stage monitors showing the presenter’s material, and overflow screens." },
    "audio-programme": { typical: "Check whether the room needs clear speech, music playback or sound for live performance." },
  },
  screening: {
    "source-device-workflows": choices("Start with film playback devices, any media server and the customer’s existing equipment.", "signage-media-players", "customer-existing-source"),
    "signal-standard": choices("Check what the playback device and projector or screen support. Record any HDR or protected film formats.", "4k60-hdr-hdcp", "4k60-standard", "1080p-standard-hdmi"),
    "audio-programme": { typical: "Confirm whether the screening room needs stereo or surround sound, and who supplies it." },
  },
} satisfies Record<string, Record<string, QuestionGuidance>>;

type WorkflowName = keyof typeof workflows;

// Exact room-to-reference links. The reference supplies its complete authored
// schedule. The workflow names define the questions specific to this room type.
const references: Record<string, readonly [templateId: string, ...workflowNames: WorkflowName[]]> = {
  "corporate/huddle": ["corporate-huddle-apollo", "meeting", "huddle"],
  "corporate/meeting": ["corporate-teams-room-medium-apollo", "meeting"],
  "corporate/divisible": ["corporate-boardroom-networkhd500", "meeting", "divisible"],
  "corporate/training": ["corporate-training-suite-matrix-uc", "meeting", "teaching"],
  "corporate/town-hall": ["corporate-townhall-audience-screen-networkhd100", "distribution", "teaching", "capture", "hall"],
  "corporate/reception": ["corporate-reception-welcome-matrix", "signage"],
  "corporate/operations": ["control-room-security-operations-networkhd600", "operations"],
  "corporate/campus": ["corporate-campus-distribution-networkhd500", "distribution"],
  "education/classroom": ["education-classroom-hdbaset", "teaching"],
  "education/lecture": ["education-university-lecture-theatre-networkhd500", "teaching", "capture"],
  "education/school-hall": ["education-school-hall-hdbaset-projector", "teaching", "capture", "hall"],
  "education/simulation": ["education-simulation-suite-networkhd100", "teaching", "precision", "capture"],
  "education/esports": ["education-esports-media-lab-networkhd500", "operations", "capture", "production"],
  "education/campus": ["education-campus-distribution-networkhd500", "distribution"],
  "education/library": ["education-library-learning-commons-networkhd100", "distribution", "signage"],
  "government/chamber": ["government-council-chamber-hybrid-streaming", "meeting", "capture"],
  "government/courtroom": ["government-courtroom-hearing-room-matrix", "precision", "capture", "hearing"],
  "government/briefing": ["government-emergency-briefing-room-networkhd500", "teaching", "meeting"],
  "government/control": ["government-control-room-networkhd600", "operations"],
  "emergency/incident": ["emergency-tactical-coordination-hybrid", "meeting", "operations"],
  "emergency/dispatch": ["emergency-dispatch-control-networkhd600", "operations"],
  "emergency/training": ["corporate-training-suite-matrix-uc", "teaching", "capture", "precision"],
  "emergency/station": ["emergency-station-briefing-hdbaset", "teaching"],
  "energy/control": ["energy-operations-dashboard-matrix", "operations"],
  "energy/remote": ["energy-remote-site-monitoring-networkhd500", "distribution", "operations"],
  "energy/engineering": ["engineering-collaboration-hdbaset", "meeting", "precision"],
  "energy/training": ["energy-training-review-matrix", "teaching", "capture"],
  "manufacturing/production": ["manufacturing-production-status-matrix", "signage"],
  "manufacturing/operations": ["manufacturing-control-room-operator-matrix", "operations"],
  "manufacturing/quality": ["manufacturing-quality-review-matrix", "precision", "meeting"],
  "manufacturing/warehouse": ["logistics-dispatch-information-matrix", "signage"],
  "healthcare/teaching": ["healthcare-simulation-lab", "precision", "capture"],
  "healthcare/imaging": ["healthcare-mdt-imaging-review-networkhd500", "meeting", "precision"],
  "healthcare/observation": ["healthcare-theatre-observation-networkhd500", "production", "precision"],
  "healthcare/consultation": ["healthcare-telemedicine-consult-room-apollo", "meeting", "consultation"],
  "healthcare/coordination": ["healthcare-coordination-capacity-matrix", "operations"],
  "healthcare/public": ["healthcare-clinic-waiting-patient-calling-networkhd100", "signage"],
  "hospitality/sports": ["hospitality-sports-bar-networkhd", "venue"],
  "hospitality/restaurant": ["hospitality-restaurant-bar-matrix", "venue"],
  "hospitality/hotel": ["hospitality-ballroom-hybrid", "venue", "divisible", "capture"],
  "hospitality/cinema": ["hospitality-private-cinema-screening-room-matrix", "home", "screening"],
  "hospitality/guest": ["hospitality-guest-areas-signage-matrix", "venue", "signage"],
  "retail/store": ["retail-signage-networkhd100", "signage"],
  "retail/menu-boards": ["retail-qsr-menu-boards-networkhd100", "signage"],
  "retail/experience": ["retail-car-showroom-customer-experience-networkhd500", "signage", "venue"],
  "retail/estate": ["retail-estate-networkhd500", "distribution", "signage"],
  "transport/operations": ["transport-operations-signage", "operations"],
  "transport/passenger": ["transport-passenger-information-matrix", "signage"],
  "transport/training": ["corporate-training-suite-matrix-uc", "teaching", "capture"],
  "venues/arena": ["hospitality-stadium-concourse-vip-nhd500", "distribution", "venue"],
  "venues/auditorium": ["venue-auditorium-presentation-overflow-networkhd500", "venue", "capture"],
  "venues/worship": ["worship-small-sanctuary-hdbaset", "capture", "hall"],
  "venues/event": ["hospitality-ballroom-hybrid", "venue", "capture"],
  "broadcast/studio": ["broadcast-interview-production-studio", "precision", "capture", "production"],
  "broadcast/podcast": ["broadcast-podcast-content-studio-ndi-networkhd500", "capture", "production"],
  "broadcast/gallery": ["broadcast-production-gallery-networkhd600", "operations", "capture", "production"],
  "broadcast/newsroom": ["broadcast-newsroom-networkhd500", "operations", "signage"],
  "broadcast/edit-review": ["broadcast-edit-review-matrix", "screening", "precision"],
  "residential/living": ["residential-media-matrix", "home"],
  "residential/whole-home": ["residential-multiroom-entertainment-matrix", "distribution", "home"],
  "residential/home-office": ["residential-home-office-byod", "meeting", "huddle"],
};

const equipmentChecks: Partial<Record<WorkflowName, readonly string[]>> = {
  divisible: ["Local inputs, display feeds and call endpoints for each half", "Audio DSP and speaker zones that can separate or combine", "Control presets and a way to detect or select the partition state"],
  distribution: ["Source ingest at each site that originates a feed", "Decoding or local extension at each destination", "Managed switching, uplinks and local control sized to each network and building"],
  operations: ["Operator screens and a shared display or wall", "Source routing and optional KVM for the workstations in scope", "Spare or fallback paths for the views the customer needs during a fault"],
};

const roomConnections: Readonly<Partial<Record<string, Record<string, QuestionGuidance>>>> = {
  "education/school-hall": {
    "source-device-workflows": {
      question: "Which devices will staff and presenters use in the hall?",
      ...choices("In the reference design, the school computer and visiting laptop share the hall projector. Choose which devices the school will use.", "room-pc-uc-source", "user-laptops"),
      optionDetails: {
        "room-pc-uc-source": { label: "School computer", help: "Staff use the fixed PC for slides or videos. The reference hall takes its HDMI output at the stage." },
        "user-laptops": { label: "Presenter’s laptop", help: "Staff or visiting presenters share slides from their own laptop at the stage or lectern." },
        "cameras-production": { help: "Choose this if the audience needs to see a live camera picture on the hall screen." },
      },
      capturePlaceholder: "Example: Keep the school PC at the stage. Visiting presenters plug in beside the lectern.",
    },
    "byod-connection-points": {
      question: "How will presenters connect a laptop at the stage?",
      ...choices("Confirm which cables visiting presenters need. The reference hall uses USB-C video at the stage.", "byod-usbc-input", "byod-hdmi-input"),
      optionDetails: {
        "byod-usbc-input": { help: "Share slides and sound from a laptop that supports video over USB-C." },
        "byod-hdmi-input": { help: "Share picture and sound from a laptop with HDMI output or a suitable adapter." },
        "byod-lectern-panel": { label: "Connection panel at the stage or lectern" },
      },
    },
  },
  "venues/arena": {
    "source-device-workflows": {
      question: "Where will the concourse and VIP screens get their content?",
      ...choices("The stadium reference distributes live event or TV feeds and signage from the central equipment area. Confirm what needs to reach the screens.", "broadcast-tv-feeds", "signage-media-players"),
      optionDetails: {
        "broadcast-tv-feeds": { label: "Live event or TV feed", help: "Confirm each approved programme feed the concourse or VIP staff need to select." },
        "signage-media-players": { label: "Signage and public information players", help: "Confirm where notices, schedules and promotional content originate." },
      },
      capturePlaceholder: "Example: The central rack receives event TV. A separate player supplies notices for the concourse screens.",
    },
  },
};

export type DiscoveryRoomGuide = {
  roomLabel: string;
  cue: string;
  template: RoomTemplate;
  equipmentChecks: readonly string[];
  questions: Readonly<Partial<Record<string, QuestionGuidance>>>;
};

/**
 * A space starts from one reference design. Where a second design answers the
 * same room without that room's starting assumption — a boardroom whose only
 * source is a visiting laptop — it is listed here and the rep can preview it.
 */
const referenceAlternatives: Readonly<Record<string, readonly string[]>> = {
  "corporate/meeting": ["corporate-boardroom-laptop-first-matrix"],
};

export function getDiscoveryRoomGuideAlternatives(marketId: string, environmentId: string): DiscoveryRoomGuide[] {
  return (referenceAlternatives[`${marketId}/${environmentId}`] ?? [])
    .map((templateId) => getDiscoveryRoomGuide(marketId, environmentId, templateId))
    .filter((guide): guide is DiscoveryRoomGuide => Boolean(guide));
}

export function getDiscoveryRoomGuide(marketId: string, environmentId: string, chosenTemplateId?: string): DiscoveryRoomGuide | undefined {
  const environment = getDiscoveryEnvironment(marketId, environmentId);
  const reference = references[`${marketId}/${environmentId}`];
  if (!environment || !reference) return;
  const [primaryTemplateId, ...workflowNames] = reference;
  const templateId = chosenTemplateId ?? primaryTemplateId;
  const allowed = templateId === primaryTemplateId || (referenceAlternatives[`${marketId}/${environmentId}`] ?? []).includes(templateId);
  if (!allowed) return;
  const template = roomTemplates.find(item => item.id === templateId);
  if (!template) return;
  return {
    roomLabel: environment.label,
    cue: environment.cue,
    template,
    equipmentChecks: workflowNames.flatMap(name => equipmentChecks[name] ?? []),
    questions: Object.assign({}, ...workflowNames.map(name => workflows[name]), roomConnections[`${marketId}/${environmentId}`], designWorkflows[templateId]),
  };
}
