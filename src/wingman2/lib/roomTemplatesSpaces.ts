import type { RoomDeploymentDesign } from "./roomTemplateDeployment";
import type { RoomAudioDesign } from "./roomTemplateAudio";

/**
 * Reference designs for the space types whose first template was a different
 * room. Each design here answers the expectation declared for that space in
 * `spaceExpectations.ts`, so the Simplified starting point is the room the rep
 * was asked about rather than the nearest authored neighbour.
 */

const construction = "Assume reinforced display fixings, accessible cable containment, ventilated secure equipment storage and controlled daylight; survey acoustics, mains and maintenance access.";

const silent: RoomAudioDesign = {
  approach: "silent", experience: "Visual information is silent in this concept; all display speakers remain muted and any site audio stays separate.", zones: [],
  microphones: "No microphones are included.", processing: "No audio processing is included.",
  connectivity: "No programme audio connection is included.", dante: false, aec: false,
  programmeFeeds: 0, routing: "Paging and emergency announcements remain on the separately approved site system.",
};

const monitorAudio: RoomAudioDesign = {
  approach: "integrated", experience: "Programme and talkback audio reaches each operator position through the production desk's own monitoring, not through room loudspeakers.", zones: [],
  microphones: "Talkback and intercom microphones belong to the production system and are not part of this AV scope.",
  processing: "Use the production switcher's monitoring and talkback controls; apply no room equalisation or delay.",
  connectivity: "The production switcher supplies monitoring audio to each operator position. Loudspeakers stay muted while talkback is in use.",
  dante: false, aec: false, programmeFeeds: 1, routing: "One programme monitor feed serves the gallery operators; talkback follows the production intercom.",
  acousticTreatment: { reason: "Operators listen at low level all day, so a quiet room with controlled reflections keeps speech and programme intelligible.", scope: "Survey background noise from equipment fans and treatment of the gallery surfaces; specify silencing or acoustic treatment where the measured level obscures programme audio." },
};

const industrialChecks = [
  "AV displays are advisory only; retain independent certified process control, alarms and emergency communications.",
  "Place standard AV equipment in a clean, non-hazardous environment. Site engineers must resolve temperature, dust, ingress protection and any hazardous-area approval.",
  "Use authorised workstation and site-system outputs. Do not connect AV routing to operational technology networks.",
];

export const spaceRoomDesigns: RoomDeploymentDesign[] = [
  {
    id: "broadcast-production-gallery-networkhd600",
    name: "Production Gallery — Multiview Wall and Programme Monitoring",
    vertical: "Broadcast / Media",
    space: "An 8m × 6m production gallery with three operator desks facing a four-panel multiview wall.",
    construction,
    occupancy: "3–6 operators",
    activity: "The director and operators watch the camera, playback and graphics feeds on the multiview wall and on their own preview and programme monitors. The gallery watches the production; it does not host the cameras.",
    transport: "matrix8",
    sources: [["Production switcher multiview output", 1, "production rack"], ["Camera feed", 4, "camera control position"], ["Playback and graphics output", 2, "production rack"]],
    outputs: [["Multiview wall panel", 4, "multiview wall"], ["Preview monitor", 1, "director desk"], ["Programme monitor", 1, "director desk"]],
    speakers: 0,
    microphones: 0,
    audio: monitorAudio,
    rationale: "Seven production feeds across six displays in one gallery fit one local matrix. The multiview is composed by the production switcher, so the AV fabric only has to route the pictures it is given.",
    alternative: "Compare a smaller switcher and splitter where the wall always shows one composition. Move to network distribution only when feeds must reach a second gallery, an off-site operator or a building away.",
    constraints: [
      "Confirm the switcher's multiview format, its per-input labels and the number of windows the director needs before fixing the wall layout.",
      "Talkback, intercom and monitoring audio belong to the production system; this scope carries video and does not replace it.",
      "Latency must be agreed with the production team, because a delayed programme view changes how an operator calls a cut.",
    ],
    completion: { controlExperience: { operator: "professional", monitoring: "basic" }, assurance: { acceptanceTest: true, trainingAudience: "Production operators" } },
  },
  {
    id: "broadcast-newsroom-networkhd500",
    name: "Newsroom — Live Feed Display Wall",
    vertical: "Broadcast / Media",
    space: "An open newsroom of about 30 desks, with a live-feed display wall and screens on the sightlines between desk groups.",
    construction,
    occupancy: "Open newsroom of 20–40 staff",
    activity: "The newsroom shows the current programme, rolling feeds and assignments on screens that every desk can read. The newsroom computer system controls what each screen shows.",
    transport: "matrix8",
    sources: [["Newsroom computer system output", 2, "newsroom rack"], ["Live feed receiver", 4, "newsroom rack"], ["Programme playback", 2, "newsroom rack"]],
    outputs: [["Newsroom display", 8, "display wall and desk sightlines"]],
    speakers: 0,
    microphones: 0,
    audio: silent,
    rationale: "Eight displays inside one newsroom, fed by live receivers and the newsroom system and routed from one rack, fit a local matrix with a dedicated run to each screen.",
    alternative: "Use local players per screen when the newsroom only repeats one schedule. Move to network distribution when the screens spread over several floors or a second building.",
    constraints: [
      "Confirm the newsroom computer system's output format and which person controls each screen.",
      "Keep live feed receivers on an approved network and log any content that must not reach the open floor.",
    ],
  },
  {
    id: "corporate-campus-distribution-networkhd500",
    name: "Campus Distribution — Shared Sources Across Floors",
    vertical: "Corporate",
    space: "A three-floor office with shared meeting rooms, collaboration zones and one central equipment room.",
    construction,
    occupancy: "Building-wide",
    activity: "A head-end rack shares all-hands programmes and corporate information with every floor. Each room keeps its own laptop input and local control, while the shared sources stay in one place.",
    transport: "nhd500",
    sources: [["Head-end media player HDMI", 2, "central rack"], ["All-hands programme feed", 1, "central rack"], ["Room PC feed", 1, "central rack"]],
    outputs: [["Floor display", 12, "meeting rooms and collaboration zones"]],
    speakers: 0,
    microphones: 0,
    audio: silent,
    rationale: "Twelve displays across three floors, with sources shared between them, need network distribution that reaches every floor over the existing structured cabling instead of a long dedicated run per screen.",
    alternative: "Keep each meeting room local, with its own switcher, where no source ever needs to reach another floor. Use a single matrix only for one floor with short routes.",
    constraints: [
      "Confirm the AV network, its multicast configuration and who owns each switch before the camera or audio plans depend on it.",
      "Agree who may publish to the shared sources, because a head-end feed reaches every floor at once.",
    ],
  },
  {
    id: "energy-remote-site-monitoring-networkhd500",
    name: "Remote Site Monitoring — Feeds From Two Sites",
    vertical: "Energy / Oil & Gas",
    space: "Two remote sites feeding a central monitoring room with four displays for each site.",
    construction,
    occupancy: "6–10 operators across two sites",
    activity: "Operators watch each site's approved dashboards and camera views from a central room. Each site keeps its own local sound and alarms; only approved display feeds leave the site.",
    transport: "nhd500",
    sources: [["Site dashboard encoder feed", 2, "each remote site"], ["Site camera feed", 2, "each remote site"], ["Central operations dashboard", 2, "monitoring room"]],
    outputs: [["Site monitoring display", 8, "four displays per site"]],
    speakers: 0,
    microphones: 0,
    audio: silent,
    rationale: "Two sites with four displays each need the feeds carried over the site network rather than a dedicated cable run between buildings, and the encoder at each site fixes the approved picture before it leaves.",
    alternative: "Watch one site locally, with its own matrix, where no second site is in scope. Use a dedicated fibre link with extenders only when the network cannot carry the approved feeds.",
    constraints: [...industrialChecks, "Confirm each site's network path, bandwidth and latency, and who approves which feeds may leave the site."],
    completion: { controlExperience: { operator: "professional", monitoring: "24-7-noc" }, assurance: { acceptanceTest: true, warrantyTier: "on-site-nbd" } },
  },
  {
    id: "retail-estate-networkhd500",
    name: "Retail Estate — Central Content Across Three Stores",
    vertical: "Retail",
    space: "Three stores of 15m × 10m, each with eight signage positions, managed from head office.",
    construction,
    occupancy: "Three stores, eight displays each",
    activity: "Head office publishes promotions and store information. Each store keeps a local player for its own opening hours, and staff can only change what the schedule allows.",
    transport: "nhd500",
    sources: [["Central promotions player", 1, "head office"], ["Local store player", 3, "each store rack"]],
    outputs: [["Store signage display", 24, "three stores, eight positions each"]],
    speakers: 0,
    microphones: 0,
    audio: silent,
    signage: true,
    rationale: "The same content reaches three stores, and each store still needs its own local schedule, so the player sits locally and the central system publishes over the existing store network.",
    alternative: "Use one local player per store where content never changes centrally. Re-engineer the central link only when a store cannot reach head office.",
    constraints: [
      "Confirm that each store's network is available for content and who maintains the players.",
      "Agree the content ownership and the fallback when the central system cannot reach a store.",
    ],
  },
  {
    id: "corporate-reception-welcome-matrix",
    name: "Reception — Welcome Screens and Announcements",
    vertical: "Corporate",
    space: "A 10m × 6m visitor lobby with a welcome desk and waiting seats.",
    construction,
    occupancy: "Lobby, not seated",
    activity: "Visitors see a welcome screen behind the desk and announcements above the waiting seats. The building system triggers announcements; staff do not switch sources.",
    transport: "matrix4",
    sources: [["Corporate signage player HDMI", 1, "lobby cupboard"], ["Building announcement HDMI", 1, "lobby cupboard"]],
    outputs: [["Welcome display", 1, "behind the welcome desk"], ["Waiting-area display", 1, "above the seating"]],
    speakers: 0,
    microphones: 0,
    audio: silent,
    signage: true,
    rationale: "Two screens in one lobby, with a playlist and an announcement override, need one local switch rather than a distributed system.",
    alternative: "Use a managed player per screen when only scheduled content is required and no announcement override is needed.",
    constraints: [
      "Confirm who releases the announcement feed and how it overrides the normal schedule.",
      "Check sightlines from the entrance and the waiting seats; the screens are read standing up.",
    ],
  },
];
