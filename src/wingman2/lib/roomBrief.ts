/**
 * The room, decided before any design is chosen.
 *
 * The template library asks a room to be recognised from a picture of a room
 * somebody else built: a market rail, a grid of names, and an expectation that
 * the reader already knows a "divisible boardroom" is what they have. That works
 * for the specifier who has done it a hundred times and fails for the two people
 * this module is for — a junior who has the customer's words and no vocabulary,
 * and a designer who has the vocabulary and no spare hour. Both of them are
 * holding facts, not designs.
 *
 * So this reads the facts and answers the decision. Two things make it a
 * different method rather than a shorter form:
 *
 * 1. **Setup is three facts, not a form.** Market, what the room has to do, and
 *    how many people are in it. Each is a question the customer can answer
 *    without knowing anything about AV, and between them they rule most of the
 *    library out. The room's physical facts — a partition that moves, whether
 *    people stay or pass through, content that crosses a room boundary — are
 *    asked later, and only when they would change the answer.
 *
 * 2. **Room questions split what is left; design questions capture what changes
 *    the system.** The engine keeps the set of room types still possible and
 *    asks the unanswered question that divides that set most evenly. It also
 *    asks video direction once on every path, because a room can be clearly a
 *    huddle and still need to call, stream out or do neither.
 *
 * What comes out is a decision, and it is deliberately not a bill of materials:
 * the room type, what the room needs to do its job, what a person still has to
 * check on site, what was assumed, and what would change the answer. Products
 * come after that, from the catalogue or the wall builder, because a BOM chosen
 * from four answers is a guess wearing a schedule.
 *
 * The requirements carry their own reason. A rep can explain *why* a room needs
 * two screens because each requirement stays tied to the answer that asked for it.
 */
import type { TemplateMarket } from "./templateMarkets";

/** A room type this method can decide. One per shape of job, not per product. */
export type RoomArchetypeId =
  | "huddle-byod"
  | "meeting-single"
  | "meeting-dual"
  | "divisible-boardroom"
  | "classroom"
  | "lecture-capture"
  | "all-hands"
  | "control-room"
  | "venue"
  | "signage-wall"
  | "campus-distribution";

export type RoomBriefAnswers = Record<string, string>;

/** One thing the room has to be able to do, and the answer that asked for it. */
export type RoomRequirement = {
  key: string;
  label: string;
  /** How much of it, in the room's own terms. */
  quantity: string;
  /** Why this room needs it, written so a rep can defend it. */
  because: string;
};

export type RoomDecision = {
  archetype: RoomArchetypeId;
  /** What this room type is, in a sentence a customer would recognise. */
  roomType: string;
  /** The job it is built for. */
  summary: string;
  requirements: RoomRequirement[];
  /** What a person still has to look at before this is priced. */
  verifyOnSite: string[];
  /** What the decision had to take for granted. */
  assumptions: string[];
  /** The answer that would move this to a different room type. */
  changesIf: string[];
  /** The market the catalogue should be browsed under, once decided. */
  market: TemplateMarket | "";
  /** How much of the ladder was actually needed, for the reading on screen. */
  questionsAsked: number;
  /** True when the answers still fit more than one room type. */
  unresolved: RoomArchetypeId[];
  /**
   * Answers that fit none of the rooms the capture allows, and so changed
   * nothing. The room still stands — the ladder never empties itself — but the
   * line says which answer was not used, because a rep cannot audit a decision
   * whose own answer was silently dropped.
   */
  contradictions?: string[];
  /**
   * How many displays the room type states.
   *
   * Set for every room type, because the handoff reads this and not the
   * requirement's prose: a room whose sentence reads "one per viewing zone" now
   * hands over a count instead of nothing. Where the sentence is a range, the
   * number is the room's starting figure and its assumptions say so, so the
   * capture's own answer can replace it.
   */
  displayCount: number;
  /** The room needs a one-way live stream to an external platform or audience. */
  liveStreamOut?: boolean;
  liveStreamSource?: string;
  liveStreamDestination?: string;
};

/** The four facts a customer can answer without being taught anything. */
export type RoomBriefSetup = {
  market: TemplateMarket | "";
  purpose: string;
  occupancy: string;
};

const OCCUPANCY = [
  { value: "squad", label: "1–4 people", seats: "two to four", upTo: 4 },
  { value: "small", label: "5–10 people", seats: "five to ten", upTo: 10 },
  { value: "medium", label: "11–20 people", seats: "eleven to twenty", upTo: 20 },
  { value: "large", label: "21–50 people", seats: "twenty-one to fifty", upTo: 50 },
  { value: "crowd", label: "More than 50", seats: "more than fifty", upTo: Number.POSITIVE_INFINITY },
] as const;

/** What the room has to do — the customer's own words, not a product category. */
const PURPOSES = [
  { value: "present", label: "Share a laptop and present to the others in the room" },
  { value: "meet", label: "Meet people elsewhere on video, as a room" },
  {
    value: "present-and-meet",
    label: "Present locally and join video calls",
    description: "Share content in the room while its camera and microphones serve people joining remotely.",
  },
  { value: "teach", label: "Teach or train a group, with the teacher at the front" },
  { value: "show-many", label: "Show several sources at once" },
  { value: "address-crowd", label: "Address a large group or an audience" },
  { value: "signage", label: "Show content to people passing through" },
  { value: "campus", label: "Move video between rooms or around a building" },
] as const;

export const ROOM_BRIEF_OCCUPANCIES = OCCUPANCY;
export const ROOM_BRIEF_PURPOSES = PURPOSES;

/** A stored answer as a list, whether it was written as one value or many. */
function answerList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  const text = String(value ?? "").trim();
  return text ? [text] : [];
}

/** The display-feed band a stated count falls in, in the capture's own options. */
function displayBandFor(count: number): string {
  if (count <= 1) return "one-display";
  if (count === 2) return "two-displays";
  return count <= 8 ? "three-eight-displays" : "nine-plus-displays";
}

/** The band a stated headcount falls in, read from the bounds the bands print. */
function occupancyBandFor(seated: number): string {
  return (OCCUPANCY.find((band) => seated <= band.upTo) ?? OCCUPANCY[OCCUPANCY.length - 1]).value;
}

type Archetype = {
  id: RoomArchetypeId;
  roomType: string;
  summary: string;
  /**
   * The displays this room type states.
   *
   * The number is a fact of the decision, not a word read back out of the
   * requirement's sentence, and every room type states one: a type that stated
   * none left Discovery's display step unanswered rather than answered. Where
   * the requirement's own wording is a range — "one per zone", "one or two
   * per desk" — the count is a starting figure, and the room's assumptions
   * name it so the rep reads the guess and the capture can replace it.
   */
  displays: number | ((answers: RoomBriefAnswers) => number);
  /** Purposes this room type is built for. */
  purposes: string[];
  requirements: (answers: RoomBriefAnswers) => RoomRequirement[];
  verifyOnSite: string[];
  changesIf: string[];
  assumptions: string[];
};

const seatsFor = (answers: RoomBriefAnswers): string =>
  OCCUPANCY.find((band) => band.value === answers.occupancy)?.seats ?? "the stated number of";

const is = (answers: RoomBriefAnswers, id: string, ...values: string[]): boolean =>
  values.includes(String(answers[id] ?? ""));

/** Two screens per side, because a divisible room is two rooms when it splits. */
const divisibleDisplays = (answers: RoomBriefAnswers) =>
  answers.occupancy === "small" ? "two displays, one per side" : "four displays, two per side";

const ARCHETYPES: Archetype[] = [
  {
    id: "huddle-byod",
    roomType: "Huddle room, bring your own laptop",
    summary: "One small table, one screen, a visiting laptop on a cable, and a bar that carries the call.",
    displays: 1,
    purposes: ["present", "meet"],
    requirements: (answers) => [
      { key: "display", label: "One commercial display", quantity: "one 55–65 inch screen on the front wall", because: "one screen is the whole presentation surface, so nothing in the room competes with it." },
      { key: "source", label: "Laptop input at the table", quantity: "one USB-C connection with HDMI fallback", because: "the only source is the visitor's own machine, so the input has to be at the table rather than at the display." },
      ...(is(answers, "far-end", "yes")
        ? [{ key: "uc", label: "Conferencing bar as one device", quantity: "camera, microphone array and loudspeaker in one unit", because: `the far end joins this room for ${seatsFor(answers)} people, and a bar keeps the room one device to switch on.` }]
        : []),
      { key: "control", label: "Nothing to learn", quantity: "input select on the source, no control panel", because: "a room this size is used by whoever walks in, so any control surface is a support call waiting to happen." },
    ],
    verifyOnSite: [
      "Camera framing and microphone pickup at the furthest seat.",
      "Whether the visitor's laptop actually drives USB-C video and the room's USB devices.",
      "Wall construction for the display and a reachable ceiling or skirting path for the cable.",
    ],
    changesIf: [
      "Two independent screens or two cameras: this becomes a meeting room with a switcher.",
      "The room must also serve a fixed PC: add a second source position.",
    ],
    assumptions: ["A single enclosed room with a door, not an open-plan pocket."],
  },
  {
    id: "meeting-single",
    roomType: "Meeting room, single screen",
    summary: "A larger meeting room with one shared display, a joined call, room audio and managed source selection.",
    displays: 1,
    purposes: ["present", "meet"],
    requirements: (answers) => [
      { key: "display", label: "One commercial display", quantity: "one large screen sized for the furthest seat", because: `one shared screen serves the full ${seatsFor(answers)} room without adding an unrequested second display.` },
      { key: "source", label: "Fixed and visiting sources", quantity: "two to four inputs, including a user laptop and the room's fixed source", because: "the room needs both day-to-day presentation and a fixed source without asking users to move cables behind the display." },
      { key: "switch", label: "Local source switching", quantity: "a room switcher with table input and wireless presentation", because: "the room uses both fixed and visiting sources, and the selected source needs to reach its one shared display." },
      ...(is(answers, "far-end", "yes")
        ? [{ key: "uc", label: "Room video conferencing", quantity: "camera, microphones and room speakers for the table", because: "the room joins calls as a room, so its camera and audio must connect to the conferencing host." }]
        : []),
      { key: "control", label: "One-touch room control", quantity: "a simple control interface for source and call workflows", because: "a larger shared room needs an understandable start and source-selection path for everyday users." },
    ],
    verifyOnSite: [
      "Viewing distance and screen size from the furthest seat.",
      "Camera framing, microphone coverage and echo cancellation across the table.",
      "Table, ceiling and display cable routes, including the USB distance to the conferencing host.",
    ],
    changesIf: [
      "Two screens must show different content: add independent display switching.",
      "The room must split into two usable spaces: design the partition and room-combine behavior.",
    ],
    assumptions: ["One enclosed room with a single shared screen and no operable partition."],
  },
  {
    id: "meeting-dual",
    roomType: "Meeting room, two screens",
    summary: "A fixed table, two screens showing different things, local presenters and a joined call.",
    displays: 2,
    purposes: ["present", "meet", "show-many"],
    requirements: () => [
      { key: "display", label: "Two displays", quantity: "two same-size screens, side by side or one per end", because: "the room shows people and content at once, and one screen forces the room to choose." },
      { key: "source", label: "Fixed and visiting sources", quantity: "two to three inputs, including one at the table", because: "the room has its own machine and still takes a visitor's laptop." },
      { key: "switch", label: "Local presentation switching", quantity: "one switcher driving both screens", because: "two screens with two sources is a matrix, and a bare splitter makes the far end the only answer." },
      { key: "uc", label: "Room video conferencing", quantity: "camera, microphones and speakers for the table", because: "the room joins as a room, so its audio and camera are fixed rather than carried by a laptop." },
    ],
    verifyOnSite: [
      "Seat positions and sight lines to both screens.",
      "Acoustic treatment over glazing and hard table surfaces.",
      "Cable route between the screens and the equipment position.",
    ],
    changesIf: [
      "The room must split in two while both halves work: that is a divisible boardroom.",
      "More than two sources displayed at once: the answer is a wall or a multiview processor.",
    ],
    assumptions: ["Both screens are watched by the same people, not by two separate groups."],
  },
  {
    id: "divisible-boardroom",
    roomType: "Divisible boardroom",
    summary: "One large room that becomes two, each half a working room on its own.",
    displays: (answers) => (answers.occupancy === "small" ? 2 : 4),
    purposes: ["present", "meet", "show-many", "teach"],
    requirements: (answers) => [
      { key: "display", label: "A display per side, per output", quantity: divisibleDisplays(answers), because: "each half is a room, so each half needs its own surface whether the partition is open or shut." },
      { key: "source", label: "Inputs in both halves", quantity: "a table input in each side, plus a shared one", because: "an input only on one side makes the other half unusable when the room splits." },
      { key: "switch", label: "Combined and split operation", quantity: "one control that sets the room to combined or split", because: "the room's most common fault is a partition state the equipment does not match." },
      { key: "uc", label: "Two conferencing systems or one that follows the partition", quantity: "one per side, able to join as one room when combined", because: "a single system in one half leaves the other half without a call when the partition closes." },
      { key: "audio", label: "Audio that follows the partition", quantity: "speakers and microphones per side, with a combined mode", because: "sound crossing a closed partition is how the two halves disturb each other." },
    ],
    verifyOnSite: [
      "The partition's own controls and whether they expose a combined/split signal.",
      "Ceiling height and structure above both halves for displays and speakers.",
      "Where each half's table sits relative to its screen.",
    ],
    changesIf: [
      "The halves never run at the same time: a single system with a switch is enough.",
      "One half is a training space with fixed rows: treat that half as a classroom.",
    ],
    assumptions: ["The partition is operable and each half has its own door and lighting control."],
  },
  {
    id: "classroom",
    roomType: "Teaching room",
    displays: 1,
    summary: "A teacher at the front, a group facing them, and one place where sources change.",
    purposes: ["teach"],
    requirements: (answers) => [
      { key: "display", label: "One large display or projector", quantity: `sized so the back row of ${seatsFor(answers)} can read it`, because: "legibility at the last row decides the size, not the wall it fits." },
      { key: "source", label: "Teacher sources at the front", quantity: "lectern input, a fixed machine and a visitor's laptop", because: "the teacher is the source of the session, so their position is the one that must be wired." },
      { key: "control", label: "One-button source choice", quantity: "a wall plate or simple control at the lectern", because: "a teacher has minutes between sessions and cannot be the room's technician." },
      { key: "audio", label: "Speech reinforcement", quantity: "ceiling speakers with a lectern microphone where the room needs it", because: "the back row hears the screen but not the teacher, which is the usual complaint in this room." },
    ],
    verifyOnSite: [
      "Row spacing and the furthest viewer's distance to the screen.",
      "Ambient light on the screen during the day.",
      "Whether the teacher walks while talking, which changes the microphone.",
    ],
    changesIf: [
      "Sessions must be recorded or streamed: that adds capture and a second camera.",
      "The room needs several sources visible at once: it becomes a wall or a multiview.",
    ],
    assumptions: ["One teacher at a fixed position, with the group facing them."],
  },
  {
    id: "lecture-capture",
    roomType: "Lecture theatre with capture",
    displays: 1,
    summary: "A tiered audience, one presenter, and every session recorded or streamed as it happens.",
    purposes: ["teach", "address-crowd"],
    requirements: () => [
      { key: "display", label: "Large-format display or projection", quantity: "sized for the furthest tier", because: "a tiered room's last row is further away than its floor plan suggests." },
      { key: "camera", label: "Presenter and audience cameras", quantity: "at least two, with automatic framing", because: "capture that shows only slides is a recording nobody watches twice." },
      { key: "audio", label: "Presenter and room audio mixed for the recording", quantity: "radio or gooseneck microphone plus a room feed", because: "the recording must hear the presenter and the questions, or the stream is half a session." },
      { key: "control", label: "Start and stop that a lecturer can run", quantity: "one control that starts recording and the stream together", because: "capture that needs a technician does not run every session." },
      { key: "network", label: "Uplink sized for streaming", quantity: "a wired connection for the capture host", because: "the stream is the session's only output when the room is full." },
    ],
    verifyOnSite: [
      "Tier heights and camera positions that see the front row and the last.",
      "The network drop and its sustained upload rate.",
      "Lighting on the presenter against the screen's brightness.",
    ],
    changesIf: [
      "Sessions are recorded but never streamed live: the uplink and its sizing drop away.",
    ],
    assumptions: ["Sessions run to a timetable, so the capture is started by the lecturer."],
  },
  {
    id: "all-hands",
    roomType: "All-hands space",
    summary: "One speaker, a large audience, and the same picture repeated so the back can see it.",
    displays: 4,
    purposes: ["address-crowd", "present"],
    requirements: (answers) => [
      { key: "display", label: "A main screen and repeat screens", quantity: `one primary display sized for the room, plus repeats for ${seatsFor(answers)}`, because: "one screen in a large room asks the back half to watch a phone." },
      { key: "distribution", label: "The same picture to every screen", quantity: "one source distributed to all displays", because: "this room shows one thing to everyone; independent screens are a different room." },
      { key: "audio", label: "Speech that carries without feedback", quantity: "distributed speakers with delay where the room is deep", because: "a single speaker pair in a deep room makes the back listen to the front's echo." },
      { key: "control", label: "A confident start", quantity: "one preset that brings up screens, audio and source", because: "the room is used in front of an audience, so nothing can be debugged live." },
    ],
    verifyOnSite: [
      "Sight lines from every position, including standing at the back.",
      "Reverberation and where the speakers can be hung.",
      "Whether the space is used for anything else, which decides the presets.",
    ],
    changesIf: [
      "The audience must see different content by area: that is signage, not one picture.",
    ],
    assumptions: ["One presenter, one picture, an audience sitting or standing in the same space.", "Four displays as a starting count: one primary plus three repeats, sized on site."],
  },
  {
    id: "control-room",
    roomType: "Control room",
    summary: "Operators at fixed desks watching many sources, all day, with no room for a wrong switch.",
    displays: 6,
    purposes: ["show-many"],
    requirements: () => [
      { key: "display", label: "Operator displays and a shared wall", quantity: "one or two per desk plus a large shared surface", because: "the desk watches one thing and the room watches another, and both are in use at once." },
      { key: "switch", label: "Routing that an operator can trust", quantity: "a router with named sources and layouts, recalled by preset", because: "an incident is not the moment to remember which input feeds which screen." },
      { key: "control", label: "Presets rather than menus", quantity: "one control per desk and one for the room", because: "the room is staffed continuously, so the common layouts must be one press." },
      { key: "resilience", label: "Nothing single-pointed on the critical path", quantity: "redundant power and a path that survives one failure", because: "a control room that goes dark during an incident is worse than no control room." },
    ],
    verifyOnSite: [
      "Desk positions, operator sight lines and where the shared wall can hang.",
      "Heat load and whether the room has dedicated cooling.",
      "The source list and which of them must never be interrupted.",
    ],
    changesIf: [
      "The room is used for presentations as well as operations: add a present mode with its own preset.",
    ],
    assumptions: ["The room is staffed by trained operators on shifts.", "Six displays as a starting count: two per desk at three desks plus the shared wall."],
  },
  {
    id: "venue",
    roomType: "Hospitality venue",
    summary: "Several screens, several sources, staff who are not AV people, and a crowd that moves.",
    displays: 4,
    purposes: ["signage", "address-crowd", "show-many"],
    requirements: () => [
      { key: "display", label: "Multiple displays in zones", quantity: "one per viewing zone, sized for standing distance", because: "guests watch from where they stand, so each zone needs its own screen rather than one big one." },
      { key: "distribution", label: "Zones that can show different things", quantity: "a matrix or network distribution with per-zone sources", because: "the bar, the screen wall and the function room are rarely showing the same thing." },
      { key: "control", label: "Staff control that cannot break it", quantity: "a locked-down panel or remote with preset scenes", because: "the people operating it are hospitality staff, and a wrong setting runs until someone notices." },
      { key: "audio", label: "Programme audio by zone", quantity: "zone amplification with independent level per zone", because: "sound is the half of a venue that guests complain about first." },
    ],
    verifyOnSite: [
      "Viewing distances and sight lines from where guests actually sit and stand.",
      "Where cable can run between zones, and whether they share a ceiling.",
      "Licensing or content control for what plays on each screen.",
    ],
    changesIf: [
      "The venue hosts presentations as well: add a presentation input that takes over the zones.",
    ],
    assumptions: ["The screens are content surfaces first and presentation surfaces second.", "Four screens as a starting count, one per viewing zone; confirm the zone count on site."],
  },
  {
    id: "signage-wall",
    roomType: "Video wall or LED feature",
    summary: "One canvas made of several panels, showing one picture across the seam.",
    displays: 1,
    purposes: ["signage", "show-many", "address-crowd"],
    requirements: () => [
      { key: "canvas", label: "A wall treated as one canvas", quantity: "panels plus the processor that feeds them as one output", because: "a wall without a processor is a row of televisions showing the same thing nine times." },
      { key: "source", label: "Content sources for the canvas", quantity: "one player plus a live input", because: "the wall is usually signage with a presentation override." },
      { key: "control", label: "Layouts, not cabling changes", quantity: "presets for full-canvas, split and picture-in-picture", because: "the wall's value is the layout it can change to without touching a cable." },
      { key: "structure", label: "A mounting that is engineered", quantity: "a surveyed mount with service access", because: "a wall's weight and service access are building decisions, not AV ones." },
    ],
    verifyOnSite: [
      "Wall structure and the load it can take, with service access planned.",
      "Ambient light across the wall's face, which decides brightness.",
      "The viewing distance that sets the panel pitch or the screen size.",
    ],
    changesIf: [
      "The wall is only ever a single picture: a large-format display is cheaper and simpler.",
    ],
    assumptions: ["The wall has a dedicated processor and a feed that matches its canvas.", "One canvas feed: the wall's processor takes a single output."],
  },
  {
    id: "campus-distribution",
    roomType: "Building-wide video distribution",
    summary: "Sources in one place, screens everywhere, and any source able to reach any screen.",
    displays: 12,
    purposes: ["campus", "signage", "show-many"],
    requirements: () => [
      { key: "transport", label: "A network-based video path", quantity: "encoders at the sources, decoders at the screens, on their own VLAN", because: "many-to-many is a network question; point-to-point cabling solves it once per pair." },
      { key: "network", label: "A network that carries it", quantity: "switching with multicast and QoS configured", because: "video over IP inherits whatever the network does with multicast, and that is not a default." },
      { key: "control", label: "Routing a person can change", quantity: "a control layer with named sources and screens", because: "the point of the system is that a screen can be given a different source on purpose." },
      { key: "power", label: "Remote power for endpoints", quantity: "PoE or switched power at each endpoint", because: "a decoder that needs a site visit to reboot is a recurring call-out." },
    ],
    verifyOnSite: [
      "The network: existing switches, VLANs, multicast behaviour and who owns it.",
      "Cable routes between the equipment room and each screen position.",
      "Which screens must keep working if the network has a bad day.",
    ],
    changesIf: [
      "Only two rooms share content: a pair of extenders is the honest answer, not a system.",
    ],
    assumptions: ["An IT owner exists who will carry the video VLAN as part of the network.", "Twelve screens as a starting count, one per decoder position; confirm the screen list on the network survey."],
  },
];

/**
 * The display count each room type states, for a record stored before the
 * count travelled on the decision.
 */
export const ARCHETYPE_DISPLAY_COUNTS = Object.fromEntries(
  ARCHETYPES.map((archetype) => [
    archetype.id,
    typeof archetype.displays === "function" ? archetype.displays({}) : archetype.displays,
  ]),
) as Record<RoomArchetypeId, number>;

/** The displays a room type states for this capture, where the count follows the band. */
function statedDisplays(archetype: Archetype, answers: RoomBriefAnswers): number {
  return typeof archetype.displays === "function" ? archetype.displays(answers) : archetype.displays;
}

/**
 * The questions after setup, each with the room types its answers support.
 *
 * A question earns its place by splitting what is still possible: if every
 * option supports the same rooms, the room already answered it and asking would
 * only cost the rep a question.
 */
export type RoomBriefQuestion = {
  id: string;
  question: string;
  why: string;
  options: Array<{ value: string; label: string; supports: RoomArchetypeId[] }>;
};

export const ROOM_BRIEF_QUESTIONS: RoomBriefQuestion[] = [
  {
    id: "far-end",
    question: "Does video need to travel into or out of this room?",
    why: "A call needs a camera and room audio; sending a live stream out needs a programme feed, an encoder and a network path.",
    options: [
      { value: "yes", label: "Yes, the room joins calls as a room", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room"] },
      { value: "sometimes", label: "Sometimes, from a visiting laptop", supports: ["huddle-byod", "meeting-single", "meeting-dual", "classroom"] },
      { value: "stream-out", label: "The room needs to send a live stream out", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "no", label: "No, everything stays in the room", supports: ["huddle-byod", "classroom", "all-hands", "venue", "signage-wall", "control-room"] },
    ],
  },
  {
    id: "stream-source",
    question: "What needs to go out in the live stream?",
    why: "The encoder needs a usable HDMI programme feed; a camera view, presentation and a mixed programme are different source paths.",
    options: [
      { value: "camera-and-audio", label: "Camera and room audio", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "presentation", label: "The presentation or display feed", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "mixed-programme", label: "A mixed programme feed: camera, content and audio", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "not-confirmed", label: "Not confirmed yet", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
  {
    id: "stream-destination",
    question: "Where should people watch the live stream?",
    why: "A public platform and a private network audience need different destinations, access and network checks.",
    options: [
      { value: "public-platform", label: "A public streaming platform", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "private-network", label: "A private network or internal audience", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "both", label: "Both public and private viewers", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
      { value: "not-confirmed", label: "Not confirmed yet", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
  {
    id: "partition",
    question: "Can this room be split into two, with both halves still in use?",
    why: "A partition turns one room into two, and every screen and microphone has to follow it.",
    options: [
      { value: "yes", label: "Yes, there is a movable partition", supports: ["divisible-boardroom", "classroom"] },
      { value: "no", label: "No, it is one room", supports: ["huddle-byod", "meeting-single", "meeting-dual", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
  {
    id: "screens",
    question: "Does the room need more than one screen showing different things?",
    why: "Two screens with two sources is a switcher; one screen is a cable.",
    options: [
      { value: "different", label: "Yes, different things on different screens", supports: ["meeting-dual", "divisible-boardroom", "control-room", "venue", "signage-wall", "all-hands"] },
      { value: "same", label: "No, the same thing everywhere is fine", supports: ["huddle-byod", "meeting-single", "classroom", "lecture-capture", "all-hands", "campus-distribution"] },
    ],
  },
  {
    id: "audience",
    question: "Is this one audience watching one presenter?",
    why: "One presenter and one picture is a different room from one where groups watch different things.",
    options: [
      { value: "yes", label: "Yes, one presenter addressing everyone", supports: ["lecture-capture", "all-hands", "classroom"] },
      { value: "no", label: "No, people work at their own desks or in zones", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "control-room", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
  {
    id: "record",
    question: "Does a session have to be recorded or streamed as it happens?",
    why: "Capture adds a camera, a mixed audio feed and an uplink, and it must be startable by the presenter.",
    options: [
      { value: "yes", label: "Yes, every session is captured", supports: ["lecture-capture"] },
      { value: "no", label: "No, or only occasionally by hand", supports: ["classroom", "all-hands", "huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "control-room", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
  {
    id: "reach",
    question: "Does this screen need to show something from another room, or another screen this room's content?",
    why: "Content that crosses a room boundary is a network or transport question, not a cable.",
    options: [
      { value: "yes", label: "Yes, content crosses between rooms", supports: ["campus-distribution", "control-room", "venue"] },
      { value: "no", label: "No, the room is self-contained", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "signage-wall"] },
    ],
  },
  {
    id: "dwell",
    question: "Do people stay in this space, or pass through it?",
    why: "A screen people stop and watch is a room; a screen they walk past is a surface with no chairs to plan around.",
    options: [
      { value: "stay", label: "They stay: seats, a table, a reason to be there", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "classroom", "lecture-capture", "all-hands", "control-room", "venue", "campus-distribution"] },
      { value: "pass", label: "They pass through: a foyer, a corridor, a shopfront", supports: ["signage-wall"] },
    ],
  },
  {
    id: "operated",
    question: "Who works the room — someone employed to run it, a presenter, or whoever turns up?",
    why: "This decides how much of the system has to be a preset rather than a menu, and whether a fault is noticed at all.",
    options: [
      { value: "staffed", label: "Staffed: an operator or a control desk runs it", supports: ["control-room"] },
      { value: "presenter", label: "A presenter or teacher runs it during a session", supports: ["classroom", "lecture-capture", "all-hands"] },
      { value: "anyone", label: "Whoever is in the room, with no training", supports: ["huddle-byod", "meeting-single", "meeting-dual", "divisible-boardroom", "venue", "signage-wall", "campus-distribution"] },
    ],
  },
];

/**
 * The ladder's own facts, in the order it asks them.
 *
 * One list behind the keys, the values and both loops: a handoff key can then
 * only name a fact the ladder actually asks, which is the only kind the
 * decision reads.
 */
const ROOM_BRIEF_FACTS: readonly string[] = ROOM_BRIEF_QUESTIONS.map((question) => question.id);

/**
 * The keys a room decision travels to Discovery under, one per carried fact.
 *
 * One export for the writer and every reader: a literal in each place is how a
 * key gets spelled one way where it is written and another where it is read,
 * and the reader that keeps the old spelling finds nothing and says so nowhere.
 * Each ladder answer travels under its own key rather than as one JSON blob, so
 * a stored brief shows the direction and the partition to anyone reading it and
 * a grep finds them. `archetype` carries the room the rep already decided, and
 * is the one key that is not a ladder fact: a custom room has no application to
 * read one from. The band is not among them: a brief's band is its own seats or
 * scale, and a key for it would be a second answer to a question the capture
 * already answers.
 */
export const ROOM_BRIEF_HANDOFF_KEYS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(ROOM_BRIEF_FACTS.map((fact) => [fact, `room-brief-${fact}`])),
  archetype: "room-brief-archetype",
};

/**
 * The values a carried fact may hold: the ladder's own answers, nothing else.
 *
 * A stored brief is data from another build, so a value outside these is a typo
 * rather than an answer: keeping it would decide the room on something no
 * archetype was written against, and the reading would look like a capture that
 * never answered the question.
 */
const LADDER_VALUES: Record<string, readonly string[]> = Object.fromEntries(
  ROOM_BRIEF_QUESTIONS.map((question) => [
    question.id,
    question.options.map((option) => option.value),
  ]),
);

/**
 * A carried fact read back as one of the ladder's own options, or nothing.
 * One rule for the writer and the reader, so a value that travelled by accident
 * cannot decide a room on one side and be rejected on the other.
 */
function ladderValue(fact: string, value: unknown): string | undefined {
  return typeof value === "string" && LADDER_VALUES[fact]?.includes(value) ? value : undefined;
}

/** The room types the setup facts allow, before any later question is asked. */
export function setupArchetypes(answers: RoomBriefAnswers): RoomArchetypeId[] {
  const purpose = String(answers.purpose ?? "");
  const occupancy = String(answers.occupancy ?? "");
  const largeRoom = ["medium", "large", "crowd"].includes(occupancy);
  const dedicatedRoomHost = answers["dedicated-uc"] === "yes";
  // Scale is read before purpose is: the purpose is the first question, so a
  // capture can have given its size and a partition before it has said why the
  // room exists. A blank purpose used to match no archetype, fall through to the
  // whole list and skip these rules entirely, which is how a four-seat room with
  // a partition collected a boardroom's four displays.
  const fitsScale = (archetype: Archetype) =>
    !((largeRoom || dedicatedRoomHost) && archetype.id === "huddle-byod") &&
    !(occupancy === "squad" && !dedicatedRoomHost && archetype.id === "meeting-single") &&
    // A divisible room is two working halves at once. From the small band the
    // halves are still rooms — two 5-seat rooms — so the split is real there and
    // its display count follows the band: one per side at small, two per side
    // once each half is a meeting room of its own. Only the four-seat band is
    // out, because two 2-seat halves are not rooms, and a blank, a raw count or
    // a value outside the ladder's own options is not a band either, so it
    // cannot buy the split. Dedication does not buy it: a Teams room is still
    // one room.
    !(archetype.id === "divisible-boardroom" && !["small", "medium", "large", "crowd"].includes(occupancy)) &&
    !(new Set(["squad", "small"]).has(occupancy) && archetype.id === "all-hands");
  const allowed = ARCHETYPES.filter(fitsScale);
  const matching = purpose === "present-and-meet"
    ? allowed.filter((archetype) => ["huddle-byod", "meeting-dual", "divisible-boardroom"].includes(archetype.id))
    : allowed.filter((archetype) => archetype.purposes.includes(purpose));
  return (matching.length ? matching : allowed.length ? allowed : ARCHETYPES).map((archetype) => archetype.id);
}

/** A combined presentation and conferencing purpose already answers this. */
function withImpliedAnswers(answers: RoomBriefAnswers): RoomBriefAnswers {
  return answers.purpose === "present-and-meet" && !answers["far-end"]
    ? { ...answers, "far-end": "yes" }
    : answers;
}

/**
 * The room types still possible: setup first, then every answered question.
 *
 * An answer never narrows to nothing. Where the answers contradict each other —
 * a partition and a lecture theatre, say — the later answer wins and the earlier
 * one is kept only where it still fits, because a rep who answered "partition"
 * and then "one presenter" has a divided teaching space and not an error.
 */
export function survivingArchetypes(answers: RoomBriefAnswers): RoomArchetypeId[] {
  const effectiveAnswers = withImpliedAnswers(answers);
  let surviving = setupArchetypes(effectiveAnswers);
  for (const question of ROOM_BRIEF_QUESTIONS) {
    const value = String(effectiveAnswers[question.id] ?? "");
    if (!value) continue;
    const option = question.options.find((candidate) => candidate.value === value);
    if (!option) continue;
    const narrowed = surviving.filter((id) => option.supports.includes(id));
    if (narrowed.length) surviving = narrowed;
  }
  return surviving;
}

/**
 * How evenly a question divides the rooms still possible.
 *
 * The count of rooms in the smallest group is the score, so a question whose
 * worst answer still leaves three rooms open tells the engine less than one that
 * can halve the set. Ties are broken by the question's own order, which is the
 * order a person would ask them in.
 */
export function splitScore(question: RoomBriefQuestion, surviving: RoomArchetypeId[]): number {
  // Options that leave the same rooms alive are one branch, even if their
  // labels differ. Stream source/destination questions intentionally have the
  // same room support for every answer and must not masquerade as room splits.
  const groups = new Set<string>();
  const counts = question.options.flatMap((option) => {
    const supported = surviving.filter((id) => option.supports.includes(id));
    if (!supported.length) return [];
    groups.add(supported.join("|"));
    return [supported.length];
  });
  if (groups.size < 2) return 0;
  return Math.min(...counts);
}

/**
 * The next question, or null when the room is decided.
 *
 * Null is also the answer when no remaining question can narrow anything: two
 * rooms that no answer separates are reported as unresolved rather than guessed
 * between, because the rep can see which two and ask one question of their own.
 */
export function nextRoomBriefQuestion(answers: RoomBriefAnswers): RoomBriefQuestion | null {
  const effectiveAnswers = withImpliedAnswers(answers);
  const surviving = survivingArchetypes(effectiveAnswers);
  // Call direction changes the design even after the room type is clear. Ask it
  // once on every path so a one-way stream or hybrid call cannot disappear just
  // because the archetype was obvious from purpose and size.
  const videoDirection = ROOM_BRIEF_QUESTIONS.find((question) => question.id === "far-end");
  if (videoDirection && !effectiveAnswers[videoDirection.id]) return videoDirection;
  if (effectiveAnswers["far-end"] === "stream-out") {
    const streamDetail = ROOM_BRIEF_QUESTIONS.find((question) =>
      ["stream-source", "stream-destination"].includes(question.id) && !effectiveAnswers[question.id]);
    if (streamDetail) return streamDetail;
  }
  if (surviving.length <= 1) return null;
  const asked = ROOM_BRIEF_QUESTIONS.filter((question) => effectiveAnswers[question.id]);
  let best: { question: RoomBriefQuestion; score: number } | null = null;
  for (const question of ROOM_BRIEF_QUESTIONS) {
    // A live stream is already a capture requirement; asking whether to record
    // or stream again would not change the room decision.
    if (question.id === "record" && effectiveAnswers["far-end"] === "stream-out") continue;
    if (asked.includes(question)) continue;
    const score = splitScore(question, surviving);
    if (score > 0 && (!best || score > best.score)) best = { question, score };
  }
  return best?.question ?? null;
}

/**
 * Answers that fit none of the rooms the rest of the capture allows.
 *
 * `survivingArchetypes` never narrows to nothing: an answer that fits no
 * surviving room is dropped so a contradiction cannot erase the room. That trade
 * has to be visible. `changesIf` is written once per room type and prints the
 * same line whether the rep answered the question or not, so it cannot say "your
 * partition answer changed nothing" — and a rep who cannot see an answer was
 * ignored learns the wrong lesson about what the capture records.
 */
export function roomBriefContradictions(answers: RoomBriefAnswers): string[] {
  const effective = withImpliedAnswers(answers);
  const surviving = survivingArchetypes(effective);
  const rooms = surviving
    .map((id) => ARCHETYPES.find((archetype) => archetype.id === id)?.roomType)
    .filter((roomType): roomType is string => Boolean(roomType));
  return ROOM_BRIEF_QUESTIONS.flatMap((question) => {
    const value = effective[question.id];
    if (!value) return [];
    // A partition with no seat band is not a misfit: the band is missing, and the
    // decision names the divisible room as still possible instead. Saying the
    // answer fitted none of the room types would contradict that list.
    if (question.id === "partition" && value === "yes" && !effective.occupancy) return [];
    const option = question.options.find((candidate) => candidate.value === value);
    if (!option || option.supports.some((id) => surviving.includes(id))) return [];
    return [
      `“${option.label}” fits none of the room types the rest of this capture allows (${rooms.join(" or ")}), so it did not change the room.`,
    ];
  });
}

/** How many questions the ladder actually needed, for the reading on screen. */
export function questionsAsked(answers: RoomBriefAnswers): number {
  return ROOM_BRIEF_QUESTIONS.filter((question) => answers[question.id] && !(question.id === "record" && answers["far-end"] === "stream-out")).length;
}

/**
 * The decision.
 *
 * With more than one room type still standing, the first survives: it is the
 * narrower room, and the unresolved list on the result names what a person would
 * have to ask to tell them apart.
 */
export function resolveRoomBrief(
  answers: RoomBriefAnswers,
  market: TemplateMarket | "" = "",
  preferred?: RoomArchetypeId,
): RoomDecision {
  const effectiveAnswers = withImpliedAnswers(answers);
  const surviving = survivingArchetypes(effectiveAnswers);
  const contradictions = roomBriefContradictions(effectiveAnswers);
  // A partition with no seat band is a question the capture left unanswered, not
  // one it answered against the split. The floor still refuses to cost four
  // displays on a room nobody measured, but the divisible room stays named as
  // possible, with the fact that would settle it, rather than dropping out of the
  // list of rooms the answers still fit.
  const bandMissing = effectiveAnswers.partition === "yes"
    && !effectiveAnswers.occupancy
    && !surviving.includes("divisible-boardroom");
  const selected = preferred && surviving.includes(preferred) ? preferred : surviving[0];
  const chosen = ARCHETYPES.find((archetype) => archetype.id === selected) ?? ARCHETYPES[0];
  return {
    archetype: chosen.id,
    roomType: chosen.roomType,
    summary: chosen.summary,
    requirements: [
      ...chosen.requirements(effectiveAnswers),
      ...(answers["far-end"] === "stream-out" ? [{
        key: "live-stream",
        label: "Live stream output",
        quantity: `one ${({
          "camera-and-audio": "camera and room-audio feed",
          presentation: "presentation feed",
          "mixed-programme": "mixed camera, content and audio programme feed",
        } as Record<string, string>)[answers["stream-source"] ?? ""] ?? "programme feed to be confirmed"} to ${({
          "public-platform": "a public streaming platform",
          "private-network": "a private network audience",
          both: "public and private audiences",
        } as Record<string, string>)[answers["stream-destination"] ?? ""] ?? "a destination to be confirmed"}; NHD-300-TX is an available WyreStorm option`,
        because: "the customer needs people outside the room to watch the session as it happens, and the source and destination decide what the encoder must receive and where it must send the stream.",
      }] : []),
    ],
    verifyOnSite: [
      ...chosen.verifyOnSite,
      ...(answers["far-end"] === "stream-out" ? [
        ...(answers["stream-source"] === "not-confirmed" || !answers["stream-source"] ? ["Confirm whether the stream needs camera only, presentation, or a mixed programme feed."] : []),
        ...(answers["stream-destination"] === "not-confirmed" || !answers["stream-destination"] ? ["Identify the public platform, private network audience or both, and confirm the receiving service."] : []),
        "Confirm the encoder's HDMI source and audio mix, 1080p60 format and HDCP requirements, plus a wired network and sufficient upload capacity.",
      ] : []),
    ],
    assumptions: bandMissing
      ? [...chosen.assumptions, "A movable partition is recorded but the seat count is not: a divisible boardroom is still possible, and its split is not costed until the band is stated."]
      : chosen.assumptions,
    changesIf: chosen.changesIf,
    market,
    questionsAsked: questionsAsked(answers),
    displayCount: statedDisplays(chosen, answers),
    unresolved: bandMissing
      ? [...surviving.filter((id) => id !== chosen.id), "divisible-boardroom"]
      : surviving.filter((id) => id !== chosen.id),
    ...(contradictions.length ? { contradictions } : {}),
    ...(answers["far-end"] === "stream-out" ? { liveStreamOut: true } : {}),
    ...(answers["far-end"] === "stream-out" && answers["stream-source"] ? { liveStreamSource: answers["stream-source"] } : {}),
    ...(answers["far-end"] === "stream-out" && answers["stream-destination"] ? { liveStreamDestination: answers["stream-destination"] } : {}),
  };
}

/**
 * The ladder answers a handoff carried, as themselves.
 *
 * Read defensively: a stored brief is data, and a key written by another build
 * is not a reason to throw away the capture it belongs to.
 */
function carriedRoomAnswers(answers: Record<string, unknown>): RoomBriefAnswers {
  const out: RoomBriefAnswers = {};
  for (const fact of ROOM_BRIEF_FACTS) {
    const carried = ladderValue(fact, answers[ROOM_BRIEF_HANDOFF_KEYS[fact]]);
    if (carried) out[fact] = carried;
  }
  return out;
}

/** The room an application implies when no room travelled with the capture. */
const DEFAULT_ARCHETYPE_BY_APPLICATION: Partial<Record<string, RoomArchetypeId>> = {
  "video-wall": "signage-wall",
  "av-over-ip": "campus-distribution",
  classroom: "classroom",
  hospitality: "venue",
};

/** The purpose each application decides a room on, for the applications that name one. */
const PURPOSE_BY_APPLICATION: Record<string, string> = {
  "meeting-room": "present",
  classroom: "teach",
  hospitality: "show-many",
  // A wall driven by a processor feed is showing several sources, not signage,
  // and that is a fact of the capture rather than of the application.
  "video-wall": "signage",
  "av-over-ip": "campus",
};

/** The purpose an application asks the ladder for, or nothing when it names none. */
function purposeOfApplication(application: string, displayBehaviour: readonly string[]): string | undefined {
  return application === "video-wall" && displayBehaviour.includes("video-wall-or-processor-feed")
    ? "show-many"
    : PURPOSE_BY_APPLICATION[application];
}

/** The application the handoff writes for each room type, and so the one that
 * describes the room when nothing has changed since. */
const APPLICATION_BY_ARCHETYPE: Record<RoomArchetypeId, string> = {
  "huddle-byod": "meeting-room",
  "meeting-single": "meeting-room",
  "meeting-dual": "meeting-room",
  "divisible-boardroom": "meeting-room",
  classroom: "classroom",
  "lecture-capture": "classroom",
  "all-hands": "meeting-room",
  "control-room": "av-over-ip",
  venue: "hospitality",
  "signage-wall": "video-wall",
  "campus-distribution": "av-over-ip",
};

/**
 * True when the rep named an application the room was not decided under.
 *
 * A room travels with the application it was written for, so naming that one
 * again — or naming nothing — has not moved anything. An application the market
 * or environment suggested is not the rep speaking later either: it is a
 * starting assumption, and the room already decided outranks it. That is the
 * same line `requiresDiscoveryVideoNetwork` draws before treating an inferred
 * av-over-ip as a distributed design rather than the rep's choice.
 *
 * Discovery's opportunity is a bucket, not a room: a change inside one bucket —
 * a huddle re-scoped to a two-screen room — is invisible here, so the carried
 * room stands and only the capture's own answers can move it.
 */
function applicationOutranksRoom(answers: Record<string, unknown>, carriedRoom: Archetype | undefined): boolean {
  const application = String(answers.opportunity ?? "").trim();
  if (!application || !carriedRoom) return false;
  if (String(answers["environment-inferred-opportunity"] ?? "").trim() === application) return false;
  return APPLICATION_BY_ARCHETYPE[carriedRoom.id] !== application;
}

/**
 * Which purpose the ladder is asked to decide on.
 *
 * The room the rep already decided is described by the purpose its application
 * names, where that room can be that purpose: the bucket the handoff wrote is
 * the room's own, so it restates nothing the rep did not say. Where it cannot —
 * a control room captured in `av-over-ip` is not a campus system — the room's
 * own first purpose is the reading. An application the rep names afterwards is
 * newer than the room and decides it outright, which is why that one wins, and
 * a custom room with no application keeps the purpose its own type is built for
 * rather than losing the decision.
 *
 * No purpose key travels and none is written: the room is the record of its
 * purpose, so a capture that arrived with one is decided from that room and a
 * capture that arrived without one is decided from its application's bucket.
 */
function purposeFor(
  carriedRoom: Archetype | undefined,
  applicationPurpose: string | undefined,
  applicationDisplaces: boolean,
): string {
  // A newer application, or no room to describe, leaves the application's word
  // as the reading; otherwise the room only keeps a purpose it can be.
  if (!carriedRoom || applicationDisplaces) {
    return applicationPurpose ?? carriedRoom?.purposes[0] ?? "";
  }
  return applicationPurpose && carriedRoom.purposes.includes(applicationPurpose)
    ? applicationPurpose
    : carriedRoom.purposes[0];
}

/** Translate the Discovery record into the room facts used by the decision ladder. */
export function roomBriefAnswersFromDiscovery(answers: Record<string, unknown>): RoomBriefAnswers {
  const value = (key: string) => String(answers[key] ?? "").trim();
  const list = (key: string) => answerList(answers[key]);
  const carried = carriedRoomAnswers(answers);
  const application = value("opportunity");
  const ucPurpose = list("uc-purpose");
  const displayBehaviour = list("display-behaviour");
  const seated = Number.parseInt(value("room-occupancy"), 10);
  const statedSeats = Number.isFinite(seated) && seated > 0;
  const scale = value("scale");
  const occupancy = statedSeats
    ? occupancyBandFor(seated)
    : ({ "single-small-room": "small", "single-large-room": "large" } as Record<string, string>)[scale] ?? "";
  const result: RoomBriefAnswers = { ...carried };
  const carriedRoom = ARCHETYPES.find((archetype) => archetype.id === value(ROOM_BRIEF_HANDOFF_KEYS.archetype));
  const displaces = applicationOutranksRoom(answers, carriedRoom);
  // The application may describe the room's other facts only when it is the
  // rep's own word: the bucket they moved the room to, or the bucket the handoff
  // wrote for the room it carried. An environment's suggestion describes neither
  // the room nor how it is run, so it contributes no purpose, no dedicated codec
  // and no presenter control.
  const describes = !carriedRoom || displaces
    || APPLICATION_BY_ARCHETYPE[carriedRoom.id] === application;
  const applicationPurpose = describes ? purposeOfApplication(application, displayBehaviour) : undefined;
  const purpose = purposeFor(carriedRoom, applicationPurpose, displaces);
  if (purpose) result.purpose = purpose;
  if (occupancy) result.occupancy = occupancy;
  // A capture whose own answer is "single small room" has said the room is one
  // contained room. A partition fact carried from an earlier ladder pass does
  // not overrule that, so the capture's shape answers the ladder's partition
  // question as No. A capture that states the seat count keeps the carried
  // partition: the count is the rep's own measure of the size, and the band it
  // names is where a genuinely divisible five-to-ten seat room stays reachable.
  if (!statedSeats && scale === "single-small-room") result.partition = "no";
  if (displayBehaviour.includes("independent-routing-per-display")) result.screens = "different";
  else if (displayBehaviour.includes("same-content-all-displays")) result.screens = "same";
  if (ucPurpose.includes("video-conferencing") || ucPurpose.includes("conferencing-recording")) result["far-end"] = "yes";
  else if (ucPurpose.includes("live-stream-out")) result["far-end"] = "stream-out";
  const platforms = list("uc-platform");
  if (describes && application === "meeting-room" && platforms.some(platform =>
    ["microsoft-teams-room", "zoom-room", "room-pc-conferencing", "hardware-codec"].includes(platform))) {
    result["dedicated-uc"] = "yes";
  }
  if (result["far-end"] === "stream-out") {
    const streamFeeds: Record<string, string> = { "stream-mixed": "mixed-programme", "stream-presentation": "presentation", "stream-camera": "camera-and-audio" };
    const streamAudiences: Record<string, string> = { "stream-private": "private-network", "stream-public": "public-platform", "stream-both": "both" };
    // A carried source or destination is already in `result`; only a Discovery
    // answer overrides it, because that is the rep speaking later.
    const feed = streamFeeds[value("stream-feed")];
    const audience = streamAudiences[value("stream-audience")];
    if (feed) result["stream-source"] = feed;
    if (audience) result["stream-destination"] = audience;
  }
  else if (ucPurpose.includes("no-uc")) result["far-end"] = "no";
  if (ucPurpose.includes("recording-streaming") || ucPurpose.includes("live-stream-out") || ucPurpose.includes("conferencing-recording")) result.record = "yes";
  else if (ucPurpose.length && !ucPurpose.includes("unknown-uc")) result.record = "no";
  if (value("network-path") === "no-network-distribution") result.reach = "no";
  else if (["corporate-av-vlan", "dedicated-av-lan"].includes(value("network-path")) ||
    (application === "av-over-ip" && value("environment-inferred-opportunity") !== "av-over-ip")) result.reach = "yes";
  const control = value("control").toLowerCase();
  if (control.includes("operator") || control.includes("staff")) result.operated = "staffed";
  else if (control.includes("presenter") || (describes && application === "classroom")) result.operated = "presenter";
  else if (control) result.operated = "anyone";
  return result;
}


/**
 * The partition answer a single-small-room capture had to drop.
 *
 * The capture's own shape says one contained room, so the ladder answers its
 * partition question No. That trade is invisible in `changesIf`, which is
 * written per room type, so the dropped answer is named here and printed by
 * every reading of the decision.
 */
function droppedPartitionContradiction(answers: Record<string, unknown>): string | undefined {
  const scale = String(answers.scale ?? "").trim();
  const partition = String(answers.partition ?? "").trim();
  const seated = Number.parseInt(String(answers["room-occupancy"] ?? ""), 10);
  if (scale !== "single-small-room" || partition !== "yes" || (Number.isFinite(seated) && seated > 0)) {
    return undefined;
  }
  const label = ROOM_BRIEF_QUESTIONS
    .find((question) => question.id === "partition")
    ?.options.find((option) => option.value === "yes")?.label ?? "Yes, there is a movable partition";
  return `“${label}” fits none of the room types the rest of this capture allows: the capture's own “Single small room” says one contained room, so the carried partition did not change the room. Change “What is the approximate room or system scale?” to a larger room, or state the seat count, and the room is decided again.`;
}

/** Resolve a captured room when Discovery has named a supported application. */
export function decisionForCapturedRoom(answers: Record<string, unknown>, market: TemplateMarket | "" = ""): RoomDecision | null {
  const brief = roomBriefAnswersFromDiscovery(answers);
  const application = String(answers.opportunity ?? "").trim();
  const carriedId = String(answers[ROOM_BRIEF_HANDOFF_KEYS.archetype] ?? "");
  const carriedRoom = ARCHETYPES.find((archetype) => archetype.id === carriedId);
  // A presentation room the rep also says joins video is the room that does
  // both: the ladder names one purpose for that room, not two. That is true of a
  // capture with no room of its own, where the application is all it has said.
  // A capture carrying a handed-off room is not promoted: the handoff already
  // stated the room and now states the call as `uc-purpose` too, so promoting
  // it here would patch a purpose nothing lost — and re-decide the room, since
  // the present-and-meet list holds no single-screen room.
  const uc = answerList(answers["uc-purpose"]);
  if (!carriedRoom && brief.purpose === "present" && (uc.includes("video-conferencing") || uc.includes("conferencing-recording"))) {
    brief.purpose = "present-and-meet";
  }
  // The rep's own decision outranks the application's implication: a custom
  // room has no application, and still has a room it decided. An application the
  // rep named after the room is newer than it and displaces that preference, so
  // the room the new application implies is the one asked for. It is only ever a
  // preference — an answer that rules a room out still overrides it.
  const displaces = applicationOutranksRoom(answers, carriedRoom);
  const preferred = displaces
    ? DEFAULT_ARCHETYPE_BY_APPLICATION[application]
    : carriedRoom?.id ?? DEFAULT_ARCHETYPE_BY_APPLICATION[application];
  const decision = brief.purpose ? resolveRoomBrief(brief, market, preferred) : null;
  // A room the capture arrived with is a fact, so losing it needs saying. The
  // size floor is the usual reason — a divisible boardroom with no seat band is
  // one the capture never measured, so its split cannot decide the room — but
  // the rep already chose it, and swapping in the nearest label without a word
  // is the same fault as an answer dropped in silence.
  if (decision && carriedRoom && !displaces) {
    const surviving = survivingArchetypes(brief);
    if (!surviving.includes(carriedRoom.id) && !decision.unresolved.includes(carriedRoom.id)) {
      const allowed = surviving
        .map((id) => ARCHETYPES.find((archetype) => archetype.id === id)?.roomType)
        .filter(Boolean);
      decision.contradictions = [
        ...(decision.contradictions ?? []),
        `“${carriedRoom.roomType}” came with the capture but fits none of the room types the rest of this capture allows (${allowed.join(" or ")}), so it did not decide the room.`,
      ];
    }
  }
  const droppedPartition = droppedPartitionContradiction(answers);
  if (decision && droppedPartition) {
    decision.contradictions = [...(decision.contradictions ?? []), droppedPartition];
  }
  return decision;
}

/**
 * The answers the discovery flow already understands, so a decision is a
 * starting point rather than a dead end.
 *
 * Only keys whose values this module can guarantee are written. `opportunity`
 * carries the room shape, `displays` the feed band its question offers and
 * `display-count-exact` the count the decision stated, because a bare number is
 * not one of that question's options and reads as unanswered. The ladder facts
 * Discovery cannot rebuild from the application travel as `room-brief-*` keys
 * beside the decided archetype, so the compiled brief lands on the room the
 * wizard showed rather than on whatever the application alone implies. The band
 * is not one of them: the brief's band is its own seats or scale. The direction
 * and the record are also written as `uc-purpose`, because Discovery already
 * asks that question: the review then shows the call as a captured answer, and
 * the ladder reads `far-end` back from it rather than from a fact only the
 * handoff holds.
 */
export function roomBriefDiscoveryAnswers(
  decision: RoomDecision,
  answers: RoomBriefAnswers = {},
): Record<string, string | string[]> {

  // The count is the decision's own number. Reading it out of the requirement's
  // sentence only ever found "one" to "four", so a room that stated six or
  // twelve handed off nothing and its display answer read as never captured.
  const count = decision.displayCount ? String(decision.displayCount) : "";
  // The display step answers in bands, so a count written as itself is a value
  // no option matches: the survey shows no label for it and the capture reads
  // as unanswered. Write the band, and keep the exact count beside it.
  // A wall answers with the processor's option rather than a feed count's band:
  // its panels are one canvas, so "one-display" would describe a television.
  const displayAnswer = decision.archetype === "signage-wall"
    ? "video-wall-output"
    : count ? displayBandFor(Number(count)) : "";
  // Each ladder answer travels under its own key. The video direction and the
  // partition travel because Discovery cannot rebuild them from the
  // application: a decision missing them is a different room. The band does not
  // travel — the capture states its own seats or scale, so a decision that
  // arrived without one is re-decided rather than sized from a second answer.
  // Purpose does not travel either, and has no key: the room the decision
  // decided is what states it, and `purposeFor` reads it back from that room.
  // N3 applies to the handoff as much as to the proposal.
  //
  // One value per fact, then one write per key. The direction and the stream's
  // two ends are stated by the decision when it has them and by the capture
  // otherwise — the decision restates what the caller already answered, so
  // reading both through one map is what keeps a key from having two writers.
  const values: Record<string, string | undefined> = {};
  for (const fact of ROOM_BRIEF_FACTS) values[fact] = ladderValue(fact, answers[fact]);
  if (!values["far-end"] && decision.liveStreamOut) values["far-end"] = "stream-out";
  values["stream-source"] =
    ladderValue("stream-source", decision.liveStreamSource) ?? values["stream-source"];
  values["stream-destination"] =
    ladderValue("stream-destination", decision.liveStreamDestination) ?? values["stream-destination"];

  const carried: Record<string, string> = {};
  for (const fact of ROOM_BRIEF_FACTS) {
    const value = values[fact];
    if (value) carried[ROOM_BRIEF_HANDOFF_KEYS[fact]] = value;
  }
  // The call is a question Discovery already asks, so the direction is written
  // as its own answer rather than only under a handoff key: the review shows
  // what the room was decided on, and the ladder reading rebuilds `far-end`
  // from the answer instead of from a fact only the handoff holds. A record
  // travels the same way, because a call answer alone reads back as "does not
  // record" and would silently drop the wizard's own record.
  const direction = values["far-end"];
  const recorded = values.record === "yes";
  const ucPurpose = [
    ...(decision.liveStreamOut ? ["live-stream-out"] : []),
    ...(!decision.liveStreamOut && direction === "yes" ? ["video-conferencing"] : []),
    ...(!decision.liveStreamOut && recorded ? ["recording-streaming"] : []),
  ];
  return {
    opportunity: APPLICATION_BY_ARCHETYPE[decision.archetype],
    ...(decision.market ? { market: decision.market.toLowerCase() } : {}),
    ...(displayAnswer ? { displays: displayAnswer } : {}),
    ...(count ? { "display-count-exact": count } : {}),
    ...carried,
    // The room the rep already decided, so a capture with no mapped
    // application still has a decision instead of none at all.
    [ROOM_BRIEF_HANDOFF_KEYS.archetype]: decision.archetype,
    ...(ucPurpose.length ? { "uc-purpose": ucPurpose } : {}),
  };
}

/** Every room type, so a surface can explain what the method can decide. */
export function roomArchetypes(): Array<{ id: RoomArchetypeId; roomType: string; summary: string }> {
  return ARCHETYPES.map(({ id, roomType, summary }) => ({ id, roomType, summary }));
}
