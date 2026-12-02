# Discovery

The narrative behind the invariants in `AGENTS.md`: each rule in full, why it
exists, and the probe that proved it. A number quoted here records the run that
decided the rule; `reports/browser-readings.md` is the current measurement.

- An unanswered room scale is absent from the stored room model, even though
  the Finder need draft uses empty strings for dimensions that are present but
  unanswered. The cross-field audit treats both missing and empty scale or
  display values as unanswered; otherwise an empty label is a defined string
  with no scale rule and gets reported as invalid data.

- A rep can begin with a blank custom AV design before choosing a market. That
  path stores a custom room context but writes no market or suggested
  application, so no market template or application inference pre-fills the
  design. Market and environment context are optional references; the user's
  room facts and requirements remain authoritative. The market-selected
  template path remains available as an optional starting pattern.
- When the rep maps a custom room, the shared topology records named sources,
  processing devices, destinations and infrastructure at actual positions.
  Devices can declare input/output interfaces with connector, carried service
  and confirmation state. Each route segment can select a declared source
  output and receiving input and records services, transport, route length,
  basis, status and notes. Missing interfaces, unconnected endpoints, unknown
  services, unknown transport and unconfirmed distances remain visible review
  items. The rep records each intended physical source-to-destination pairing
  and required service; each declared source and destination unit must appear
  in at least one pairing, while no all-to-all routing is assumed. Every
  required service must traverse a directed sequence of route segments using
  the selected physical units. Older saved topology records without unit
  indices remain readable as unit 1, and incomplete rooms with devices but no
  routes remain saved. Divisible rooms can record named operating modes and
  partition states, scope route segments and required source/destination paths
  to those states, and declare unit-specific signal-isolation rules. Review
  checks that required paths exist and prohibited paths do not exist in each
  named mode. It prints each complete source-to-destination chain in addition
  to its individual segments. Compatibility, processor input/output behavior
  and capacity, network design (including multicast/IGMP and Dante clocking),
  and measured installation lengths appear as categorized evidence checks. A
  rep records the supporting datasheet, site measurement or network-owner
  confirmation to close a check; its evidence is bound to the reviewed route or
  processor facts, so changing those facts reopens the check. Topology
  reachability alone never proves those technical limits.
- When selected, the market and environment frame the questions that follow.
  The Education · Lecture theatre path starts with a large-room scale and a
  clearly labelled estimate of 100 seats, while preserving an occupancy the
  rep already entered. It never guesses physical dimensions: L/W/H remain open
  for measurement, and the note asks the rep to confirm capacity and record
  those measurements. Changing market clears only unchanged inferred values;
  a capacity or scale the rep edited remains theirs.

- The essential brief, guided room walk and expert workspace capture room size
  through the same three numeric fields: length, width and height in metres.
  Seating and layout stay in their own note, so they cannot be mistaken for a
  dimension by a later reader. `RoomDimensionsFields.tsx` owns those controls
  and `roomDimensionsSummary` is the single text boundary into the existing
  `roomDimensions` brief field; older saved answers under `room-dimensions`
  remain readable until the rep edits the new fields. The guided interview and
  Expert workspace share one site-survey record. It captures site and AV/IT
  contacts and design-coordination responsibilities, room dimensions/capacity
  and seating, construction/support, floor, ceiling and wall surfaces, overhead access and containment, cable routes,
  power/rack space, electrical capacity/interference, existing AV/audio,
  daylight/lighting, acoustics/noise, sightline obstructions, delivery/access
  logistics and other installation restrictions. The brief carries each answer
  into `roomModel.siteConditions` and names each unanswered condition for
  follow-up rather than treating one general site note as proof of the others.

- The quick room ladder asks video direction on every path, including after
  purpose and scale already identify one room type. This captures a call, a
  one-way live stream out, or neither as a design fact rather than assuming a
  decided room has no capture requirement. Live stream out adds a programme
  feed and encoder requirement; two follow-ups capture what the feed carries
  and whether it goes to a public platform, private network audience or both.
  Site checks cover source, HDMI format, HDCP and wired-network capacity.
  NHD-300-TX remains available as an encoder option; Discovery still qualifies
  the actual source, platform and network before it becomes a system selection.

- Focused has two capture paths over the same room record. Essential is the
  customer-facing section flow: room and site context; video sources, cameras
  and bridge/NDI needs; display outputs and wireless sharing; audio; then room
  control. It filters to the decisions needed for a useful initial design and
  keeps the 19 site condition fields available as an optional room-and-site
  disclosure. Detailed
  is the full governed question set, also usable as a one-question guided
  interview. That interview starts with source count and device types, then
  camera/call purpose, camera types and quantity, the multi-camera bridge/NDI
  choice, displays and sharing features, audio, control, site conditions and
  signal routes. Its dedicated site-survey question embeds the same site fields
  as Expert; entered details mark that step captured, while unknown fields
  remain open for follow-up. Each answer updates the shared brief and generated
  system topology as the room takes shape. For a
  multi-camera path, NDI selects CAM-210-NDI-PTZ sources, NHD-128-NDI-TRX as the
  bridge into virtual NetworkHD sources, and NHD-150-RX as the display decoder;
  non-NDI selects CAM-420-PTZ sources with CAM-0402-BRG. A live-stream-out answer
  adds NHD-300-TX with checks for the HDMI feed, format, HDCP, platform and wired
  upload path. These generated SKU rows are refreshed if the rep changes those
  answers, while user-selected and confirmed equipment stays in the design.

- Source discovery presents source origin and concrete source families in one
  customer-facing choice: installed room equipment, user-provided devices,
  cameras or network/remote feeds. It then asks how selected BYOD devices should
  physically connect: an in-desk connection box, table fly-lead, wall plate,
  floor box, lectern panel or room wireless receiver. Wireless behavior (guest
  access, staff casting, button/dongle, moderation and touchback) is a later
  conditional step. Exact interfaces, cable reach and routes remain survey or
  design confirmations. The flow then captures quantities, ownership, and
  positions; then who selects
  content, where they do it, and whether displays or zones route independently.
  The room position editor includes the central communications rack, local rack,
  cupboard, lectern, table, display wall, network and remote rooms/buildings.
  Source type, location and control needs travel into the saved room model and
  proposal requirements. A control need remains an unresolved functional
  requirement until the interface and product are selected; an answer alone
  cannot create a guessed control SKU.

- The attached `Audiovisual Systems Project Documentation Sample` is a 2009
  InfoComm example, not a current prescriptive AVIXA survey standard. Its
  preface describes the collection as one of many documentation approaches
  and says none of its examples is an absolute, perfect industry standard. The
  onsite checklist is a useful completeness cross-check. The survey crosswalk
  is: customer brief and room-purpose questions cover project goals and program
  intent; room dimensions, occupancy, use, layout and seating cover the room
  description; site contacts, access/security, delivery, construction, support,
  containment, routes, power, lighting, noise, existing AV and obstructions
  cover onsite conditions; and source, display, camera, audio, control and
  network questions capture the system requirements that must be developed
  from those conditions. Wingman records these as confirmed facts, open
  questions or by-others items rather than silently assuming them. The sample's
  project goals memorandum, AV program report, specifications, contract and
  architectural/AV drawings, device inventory, coverage tests, commissioning
  checklist and user manual describe later design, procurement, documentation,
  verification and handover stages. Discovery can inform those deliverables,
  but does not claim to complete them.
- This crosswalk is also checked against AVIXA's current CTS-D role and exam
  outline: needs assessment; coordination with architectural, structural, MEP,
  IT/security, acoustics and other project professionals; conceptual and final
  design/documentation; then implementation support, verification and closeout.
  The survey establishes client functional requirements and room/site facts,
  exposes coordination dependencies and carries budget/timeline in optional
  client details. The room model and route review support conceptual design;
  they do not replace a coordinated drawing/specification package or measured
  commissioning. AVIXA's D401.01:2023 documentation standard provides a
  framework for deciding what project documents are needed, who creates them
  and how delivery is tracked. See the [CTS-D role](https://www.avixa.org/training-certification/certification/cts-d-certification),
  [CTS-D exam outline](https://cdn.avixa.org/production/docs/default-source/default-document-library/cts-d_handbook_2025.pdf),
  and [D401.01:2023 overview](https://www.avixa.org/resources/standards/documentation-requirements-for-audiovisual-systems).

- The room connection editor keeps transport, services, route length status,
  length in metres and the measurement basis on each connection. A rep can leave
  a route unknown or estimated, or mark it measured/confirmed with its value;
  reach checks and the proposal use that same stored route. Without those inputs,
  a generated planning distance could be mistaken for a measured installation
  length and a gate could block a design without giving the rep a way to clear it.

- Display discovery distinguishes the primary screen arrangement (flat panels,
  projector(s), LCD wall or LED wall), the total video feed endpoint count, and
  repeater screen count and purpose. The existing total count remains because a
  wall processor or blended projector canvas may use one feed even when it has
  many physical panels, while repeaters add endpoints. Overflow and room-wide
  visibility choices are part of the display-behaviour question and appear only
  when repeaters are selected or their count is still unconfirmed, so rooms
  without them do not get another question. The room model and proposal facts
  carry these fields separately; `display-behaviour` still records mirrored,
  independent, wall-processor and multiview behaviour.

- Every Discovery step body is one card language: the `.wm-room-wizard` panel,
  `.wm-brief-question` with its count on the title line, `.wm-brief-option`
  tick cards, `#root .wm-room-wizard-option` for a pressed button choice, and
  `.wm-expert-capture-count` for the answered total. The voice interview is a
  conversation rather than a form, so `.wm-guided-*` adds only the capture
  meter, the listen bar, the wording that was heard and the chips that settle
  it, and reuses the same option card for its manual answers. Two page-host
  rules outrank a plain class and have to be answered behind `#root`:
  headings are capped at `clamp(1rem,1.08vw,1.22rem) !important`, and every
  form control takes the host's dark fill and border, so the spoken-language
  `<select>` inside a chip declares its own (also `!important`) or it renders
  as a box inside the pill; a chip in a wrapping row needs `flex:0 0 auto` or
  it squeezes its own label into two lines.
- The programme-audio route is one question (`audio-route`) holding both ends:
  values prefixed `extract-` name where sound leaves the video path, `route-`
  name where it must arrive. `deriveDiscoveryAudioDesign`
  (`discoveryAudioDesign.ts`) splits them by prefix and writes `route` — an
  optional field, because designs saved before the question existed carry only
  a direction and a signal path, and `readDiscoveryAudioDesign` has to keep
  loading them. The route travels as its own line: the brief's `audioRoute`,
  the system design's room-audio evidence, `technicalFacts` in the proposal
  (before the signal path it explains) and the audio summary panel. A USB-audio
  or recording destination adds its own `requiredScope` entry, a Dante
  destination turns on the `network` scope the audio inventory alone would miss,
  and a half-recorded route becomes a `validation` question rather than a
  default. Adding a destination means adding its phrase to
  `DESTINATION_PHRASES` and its scope in that function, not a second question.
  When the rep chooses `audio-by-others`, that same answer instead exposes a
  single-choice video-system handoff: embedded audio, balanced analogue,
  digital, or not confirmed. The room zones, listening experience, acoustics,
  microphone interfaces and audio processing questions disappear because a
  separate designer owns them. `deriveDiscoveryAudioDesign` records that
  boundary and the selected feed, adds no room-audio equipment allowances, and
  leaves only an unresolved handoff as a validation item. The topology builder
  must not invent microphones, a DSP or a speakerphone for that branch. Keep the
  standard in-scope route and this handoff branch on the same `audio-route`
  answer so the rep does not have to repeat room audio ownership in another
  form. The standard route shows extraction and destination choices only; the
  four switcher-feed choices appear only in the by-others handoff. Its prompt is
  selected from that narrowed answer set, never from the mere presence of those
  values in the canonical question catalogue.
  The design also keeps the answer as values (`extraction`, `destinations`),
  because a surface that has to act on the route cannot parse the sentence: the
  room schematic does (`audioRouteSchematic.ts`), so a recorded route draws the
  de-embed point and one node per destination instead of only warning that audio
  needs designing. `wireAudioRoute` anchors each leg on a real device — the
  matrix/switcher, each source's own output or a display — and lands a
  display-speakers destination on the display already on the drawing; a route
  recorded with only one end draws nothing and keeps the warning, which is why
  the function reports whether it drew. `AUDIO_ROUTE_DESTINATIONS` is the
  diagram's own short label for each value, the one table to extend with a new
  destination (a spec fails when a recorded value has no entry), and a node it
  creates carries `metadata.audioRouteDestination` so both visual builders name
  it for what it is rather than drawing two "Audio system — by others" boxes.
- Guided Discovery decides the room (`roomBrief.ts`) before it offers a design,
  and the surface that holds it (`RoomBriefWizard.tsx`) has no ladder of its own
  — it renders whichever question `nextRoomBriefQuestion` returns, so the method
  exists once. The engine keeps the set of room types the answers still allow
  (`survivingArchetypes`) and scores each unasked question by the size of the
  smallest group its answers would leave (`splitScore`), because a question whose
  answers all point at the same room has already been answered by the room; ties
  break on the order a person would ask them in. An answer never empties the set:
  where two answers contradict each other the later one wins, so a rep who says
  "partition" and then "one presenter" gets a divided teaching space instead of an
  error, and `unresolved` names the room types the decision could still have been
  so the rep knows what to ask next. Ten archetypes are reachable by a path a rep
  could walk, and `roomBrief.test.ts` walks each one from its purpose rather than
  by id, because a room resolved by id passes on a field no surface reads.
  The decision is deliberately not a bill of materials: a BOM chosen from four
  answers is a guess wearing a schedule, so the products still come from the
  catalogue or the wall builder afterwards. The library is reached with
  `?market=<vertical>` from both of the brief's links, and `TemplatesPage` reads
  it once to open on that market; an unknown value is ignored, so the rail's
  pressed market is always one it can show. The market is the one setup fact
  that changes no room type — it changes what a rep talks about and which
  designs are worth reading first — which is why it is carried rather than
  branched on.
- The brief, guided walk and expert workspace all pass through
  `compileDiscoveryBrief`, so the decision is stored once on
  `StoredDiscoveryBrief.roomDecision` for the next stage to read. Its room type,
  reasoned requirements, site checks, assumptions and changes-if are proposal
  inputs; the room model still carries the detailed L/W/H, construction,
  structure, floor, ceiling, containment, topology and equipment schedule. If
  the captured facts do not identify the market, purpose or occupancy needed by
  the shared resolver, no decision is fabricated and the proposal retains the
  unresolved Discovery questions.
- Room scale constrains the decision: a medium or larger room cannot resolve to
  the small huddle archetype. A single-screen, video-conferencing room has its
  own meeting-room decision so the proposal does not invent a second display to
  make the room sound more sophisticated.
  A small presentation room that does not join remote calls remains eligible for
  the huddle decision; the no-call answer must not route it to an all-hands room.
- Choosing a market environment that maps to an application already answers
  Discovery's opportunity question. `DiscoveryPage.tsx` keeps that value in the
  room record but removes the duplicate from both Basic and Expert survey lists;
  the selected application also drives `getVisibleDiscoveryQuestions`, which
  hides question groups that cannot apply and tailors the prompts that remain.
  If the rep changes to an environment mapped to another application,
  `changeDiscoveryApplication` clears the old technical answers before the new
  question set appears. An environment without a mapping leaves opportunity
  open for the rep to decide. The market label alone does not rule out technical
  choices, so it must not narrow signal, network, audio or control answers.
- The hand-off is `writeDiscoveryHandoff` plus the address `?interview=1`, and the
  page that composes both (`OpportunitiesPage`) reads that parameter on every
  render. It has to: the decision and the brief are the same route, so following
  it is a parameter change on a page that is already mounted, and the mount-time
  snapshot it used to take left the rep reading the decision with the address
  saying otherwise. Nothing about it writes the interface mode — a guided rep
  lands in the guided interview, and the expert view remains a mode they choose.
- The hand-off's keys are one contract, `ROOM_BRIEF_HANDOFF_KEYS`, read by the
  writer and by both readers. The room the quick method decided travels into the
  compiled brief as carried facts, not as a decision Discovery re-derives from
  the application: `roomBriefDiscoveryAnswers` writes them into the handoff and
  `compileDiscoveryBrief` reads them back through `decisionForCapturedRoom`, so
  the stored `roomDecision` is the room the rep saw. `room-brief-archetype`
  carries the room the rep already decided, which is the preference that keeps a
  custom room from having no decision at all. Each ladder answer travels under
  its own key — `room-brief-occupancy`, `room-brief-far-end`,
  `room-brief-partition` and the rest of `ROOM_BRIEF_HANDOFF_KEYS` — so a stored
  brief shows the band and the direction to whoever reads it and a grep finds
  them, and only a value the ladder's options allow is read back, so a typo
  leaves that question open rather than answering the ladder with something no
  room type was written against.
  Discovery can rebuild none of those facts, because its `opportunity` is a
  coarser bucket than a room — so a decision without them is a different room,
  and a custom room with no application would have no purpose left to decide
  from. The carried room is a preference among the
  rooms the later answers still allow, never a room added back: the application
  the handoff wrote only names the bucket that room travelled under, so it never
  restates the purpose the rep gave — a control room captured in `av-over-ip`
  stays a control room, and a divided room captured to teach in keeps that
  purpose instead of being relabelled a presentation room — while an application
  the rep names
  afterwards is newer than the room and re-decides it — a capture re-scoped to a
  campus system stops being the boardroom it arrived as, and the room that new
  application implies is the one asked for, so a record re-scoped to a wall
  lands on the wall rather than on whatever the answers leave standing. An
  application the market or environment suggested is not the rep speaking
  later: it yields to the room and lends it no operating facts, which is the
  same line the network check draws before treating an inferred av-over-ip as
  a distributed design. The capture screen renders those carried facts, in the
  ladder's own wording, and each can be changed where it is shown: the change
  writes the same `room-brief-*` key and the decision is re-derived, so the
  survey never asks for them again and cannot contradict the room the brief
  decided.

- The guided walk is a room, not a list of questions. Its section is the unit a
  rep captures and reports on, so the walk prints the section it is in, how many
  of that section's questions are answered, and a rail of the other sections to
  jump to — the same `DISCOVERY_SECTIONS` list the expert view draws. That list
  moved out of `DiscoveryExpertBuilder.tsx` into `discoverySections.ts` when the
  walk started reading it: two surfaces grouping one room two ways is how a rep
  learns that "Sources" means one thing in one view and something else in the
  other. A question is filed by what it is about (`discoverySectionFor`), so a
  new question is filed once and neither reading needs a second table.

  The forward action is unconditional. It used to render only when
  `wmDiscoveryHasAnswer` was true for the question on screen, which made the
  end of the walk reachable only by answering — and the questions a customer
  cannot answer at the table are exactly the ones a capture has to be able to
  leave open. Skipping records nothing, the summary already counts what was left
  open, and the "Skip for now" chip in the controls row means the same thing, so
  there is one skip and it is not repeated under the options. The last question
  keeps the wording `Next question` and says where continuing goes, because the
  tests pin that name and a renamed button would be a second way to describe one
  action.
