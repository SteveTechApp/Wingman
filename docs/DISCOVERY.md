# Discovery

A routed room records physical connections between hardware. The connection
editor can capture video timing and copper cable category for HDMI, HDBaseT
and network checks. An HDBaseT run connects its transmitter directly to its
receiver. An AV-over-IP draft separates source and display leads from network
channels through the switch. The 100 m ceiling applies to each confirmed
copper Ethernet channel including patch cords. Unknown physical media, USB
capabilities and endpoint-specific limits remain checks for the installer.


Fresh Simplified Discovery starts with two clear choices. **Start from a
template** opens the room picker: preview a room template, open its equipment
schedule, or start the guided room questions from it. **Start with the guided
wizard** opens a blank room Q&A. Each question shows its choices and any useful
explanation on one screen. A rep can skip an unknown answer, see
recommendations early, add room context, or open the full interview. Product
jobs go to Product Finder. Expert opens the full room record and reads the same
answers, including those captured in Simplified.

The narrative behind the invariants in `AGENTS.md`: each rule in full, why it
exists, and the probe that proved it. A number quoted here records the run that
decided the rule; `reports/browser-readings.md` is the current measurement.

- The AV cable builder edits the same room topology as the route fields.
  Each illustrated block represents a device record. A cable links an output
  to an input, with unit, port, service, transport and length stored on that
  route. Layouts for HDMI, HDBaseT and AVoIP can seed an empty room. Preset
  positions and lengths stay open for the survey. Changing a route in the
  diagram retains it when Discovery refreshes its suggestions.

- Expert Discovery adapts the programming, design coordination and verification
  sequence from [AVIXA's AV project guidance](https://www.avixa.org/explore/articles/guidelines-for-managing-and-coordinating-audio-visual-system-design-and-installation-following-avixa-standards-for-successful-projects)
  and its [performance verification framework](https://www.avixa.org/resources/standards/av-systems-performance-verification).
  Expert opens Site conditions. Room context carries the market, room type,
  description and intended use, paired in two columns above the survey. The
  numbered survey sections each state their step, scope and answer progress.
  Site conditions capture the count of spaces, occupancy and layout, then room
  dimensions and seating, building and site conditions, and survey status and
  notes in that order. Simplified and Expert render the same survey blocks and
  status controls, and both use the same rules for recorded details and visit
  choices. Retained equipment, structure, lighting, access and services stay in
  the building and site conditions groups. A rep can go straight to any section
  and complete its applicable fields together. Fields that do not apply to a
  named room type are shown with the reason; a recorded value stays editable.
  Display selections and the AV network path open the relevant design fields.
  Open items stay visible for the site visit or responsible party.
- The survey lists prerequisites ahead of their dependent fields within a
  section. Exact quantities also update their governed ranges. Shared answer
  reconciliation previews any removed dependent answers before applying an
  edit. Save and export are available from every section.
- Verification and handover captures the agreed tests, responsibility,
  training and as-built records. The shared brief supplies those requirements
  and the rep's acceptance notes to the proposal draft. Review shows the
  room decision and its open checks and takes the rep directly to an owning
  question where one is visible.
- Simplified, Guided and Expert show one shared review and validation reading
  from `discoveryReviewModel.ts`. It groups missing answers, contradictions,
  site checks and next questions from the full resolved question set, using
  the same integrity, room-decision and site-survey rules. Expert edits room
  purpose and room size in its own controls (the Room context room-purpose
  choice and People and spaces), and both answers stay in the shared set so
  their missing or contradictory items still appear in Expert and its saved
  brief. Contradictions include answers that no longer fit, quick-start profile
  drift and room-decision misfits. Site checks include the room decision's site
  checks, open applicable site-survey fields and answer-dependent checks such as
  desk-box, charging, integration and remote-support ownership. Each item names
  its owning question; opening it returns to that question in Simplified, the
  Guided walk or the Expert section, and the Expert purpose link opens the Room
  context room-purpose choice. The page uses the same integrity result for
  gating and the saved brief, and `discoverySiteChecks.ts` owns the
  answer-driven site check rules for both the model and the brief. Supplied
  review issues take precedence over generated issues for the same question and
  kind while distinct issues stay listed. A next question keeps one link per
  owning question. The Next questions group shows those links as compact
  owner buttons and does not repeat the question and detail rows from the
  groups above. Guided review mode also shows the shared panel, and Guided
  focused review expands its walk when an owner is already confirmed.
  `discoveryReviewViews.test.tsx` pins the shared groups and owner links across
  the three views, and `discoveryReviewParityRendered.test.tsx` pins the
  page-built panel across the three modes.

- Simplified and Expert read one applicable-question set from the shared
  resolver (`discoveryQuestionResolver.ts`). It builds a room profile from
  market and environment context, site facts, starting coverage and recorded
  needs. That profile decides which questions apply, which options fit the
  room and which options are typical. The resolver omits legacy hidden
  questions such as `source-connection` from the applicable set; saved answers
  to them stay readable in the record. Both views read room-summary labels and
  option choices from the resolved set. The purpose-first room path filters its
  calls, screens and routing choices through the same resolved question
  options. Simplified only hides rows it shows
  inline or handles with shared controls: room purpose, inferred starting
  coverage, source inventory, display layout and feed total for distribution
  rooms, and the AV-over-IP profile until network evidence is recorded. Guided
  capture and the full room builder use the same shared presentation helper
  (`resolveCapturePresentationQuestions`) as Simplified: an inferred starting
  coverage row stays hidden during capture. Simplified shows it again while the
  rep edits room size.   Guided and the full room builder show it in review, and
  the full room builder offers **Change room size** there to open the scale row
  for editing. Expert seeds the same starting coverage for a mapped room type
  (occupancy stays a direct site fact) and shows the inferred coverage in
  People and spaces beside **Change room size**, which opens the resolved
  room-size choices in place; selecting one records an explicit scale. While
  coverage is inferred, the shared notice replaces the inherited starting note,
  and the page clears a leftover starting room-scale assumption note once
  coverage stops being inferred in any view. The full room builder keeps its
  open view, stage, current row and open **Change room size** row in the
  Discovery draft. A page reload reopens the builder at that stage and row, so
  the scale choices stay in place. A reload of an open new room also keeps that
  builder draft and row when an older project with its own saved brief is still
  in the project store. A project, edit or resume link that switches the page
  to Expert also reopens a saved open builder at its stage and row, and a reload
  restores it even when the stored UI mode was Guided. The same fields live in
  the template builder's session
  draft. The template route-review room builder keeps its template handoff,
  stage, current row and open **Change room size** row in session storage,
  without writing the shared Discovery snapshot. A route-review link opens at
  equipment. A page reload reopens the template route-review builder at its
  saved stage and row with the template handoff. A project route-review link
  also opens at equipment, and its reload reopens the saved stage and open
  **Change room size** row for that project. A page reload of a saved open
  builder counts as resuming the draft, so the existing-Discovery warning does
  not appear; another entry to Discovery still shows that warning and its Start
  new project choice.
  Guided's compact capture line leaves out missing facts; the
  carried room panel on review prints them as "Not in this brief". A fully
  answered Guided walk opens in review with the current question heading
  focused and in view. Guided's review-mode check and open-question counts use
  only the questions its walk shows, so a hidden inferred scale row does not
  count as open or keep a completed room in capture mode, including when
  inference arrives after the walk mounts. Its review question carries a compact bar with the
  carried room, the open review-check count, and buttons that scroll to and
  focus the carried room facts or review checks panel. A **Back to current
  question** button below the review panels returns to the question. Returning from Guided to room questions opens Simplified
  room questions, so the coverage note and **Change room size** stay
  available. Venue-specific scale
  wording such as "Several viewing areas" stays on the Simplified scale
  options and the Expert room-size choices. The venue scale question marks its
  options as already plain in the question data, so the plain-language helper
  keeps "Several viewing areas" and Simplified keeps "Coverage to confirm" for
  the venue unknown option. When an answer or site edit removes
  the active Simplified row, the walk moves to the nearest remaining row in
  survey order. Expert files the same questions into sections and moves room
  purpose and scale to their dedicated controls, with room size in People and
  spaces. Both views keep every recorded option selectable.
  The Simplified room survey, Guided, Expert and the full room builder use one
  shared option presentation (`discoveryOptionPresentation.ts`) and option list
  (`DiscoveryOptionList.tsx`). Typical choices appear first and carry a
  "Typical for this room" marker, also exposed as the button description; the
  other compatible choices stay in a disclosure that opens when it contains a
  recorded answer. Room-guide choices lead where the guide defines them. For
  remote support, control actions, audio zones, room acoustics, picture formats,
  primary and repeater displays, display behaviour and the AV network path, the
  room profile supplies the typical choices when the guide has none. Sources,
  laptop connections and room control keep everyday choices first with the same
  source, incoming, outgoing, laptop and control disclosures in every view.
  Expert and Guided also show the room-guide guidance text and names typical
  sources when quick source choices show. Simplified and Expert have the quick
  source choices and the shared physical source editor behind "List each device
  and where it sits". Guided shows the same quick source choices while no source
  rows are recorded; a quick choice counts as answered, and "List each device
  and where it sits" converts the choices into source rows like Simplified and
  Expert. The USB groups keep their typical marker and "Other USB devices"
  disclosure in every view.
  Expert room context records a
  mapped environment's suggested application, the same as Simplified. The AV
  network path is profile-driven in both views: a local room with no network
  need does not show it until a recorded answer or network requirement calls for
  it. `discoveryQuestionResolver.test.ts` covers representative rooms and
  option rules.

- The Simplified survey starts from the room purpose and follows the customer's
  decisions through what connects, what people see, sound and remote viewing,
  how people operate the room, and what the installation needs. Selecting a
  live stream opens questions about what it carries and who watches it.
  Installation captures plug-in points and fixed equipment positions, with
  optional route notes and the same room layout editor used in the full
  interview. Site conditions capture existing AV to retain, capacity,
  measurements and who will confirm the outstanding site details. The review
  labels unanswered and explicitly unknown questions for confirmation and
  opens the owning question for edits before the recommendation handoff.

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

- Fresh Simplified room capture starts with two clear paths:
  **Choose a room template** opens the template picker, and **Answer room
  questions** goes straight to a blank room interview without a second start
  screen. The short questions and the guided interview read the same plain
  question titles, short prompts and everyday option labels from
  `discoveryPlainLanguage.ts`; custom question text stays unchanged.
  The template picker searches by purpose or browses by market; previewing a
  design shows the room outcomes, decisions to confirm and an example setup of
  connected devices and outputs. **Open equipment list** opens the equipment
  schedule in the template workspace; **Answer room questions** starts guided
  capture from the design. Small-meeting and sports-bar rooms reached from a
  template keep their short purpose-first walks and use the same Discovery
  record. Review uses the same answers as full Discovery, and the recommended
  products action leads to a Proposal
  Builder draft with open checks. Home opens the saved proposal for its owning
  project or the room review. Resumed briefs and targeted question links
  keep their entry points. Browsing or previewing a template leaves the
  current brief intact until the rep confirms the choice. The reference
  includes an example schedule, equipment and site checks.
  Relevant choices appear first in Simplified and Expert. A disclosure keeps
  other compatible choices accessible and opens when it contains a recorded
  answer. The same rule covers remote support, control actions, audio zones,
  room acoustics, picture formats, displays, sources and the network path.
  Unknown and out-of-scope answers are available wherever the question supports
  them.
  Environment-specific follow-ups join the short walk when captured answers
  meet their prerequisites. For example, a menu-board job starts with content
  players and incoming feeds, and a podcast studio asks where the programme
  will go before asking for a camera when its feed needs one.
  For example, selecting recording in a lecture theatre brings forward camera
  coverage and microphone capture. Choosing multiview in an operations room
  opens questions about where the composed picture goes and how operators
  change it. A divisible room
  asks the rep to describe combined and separate routes and test them at handover.
  The reference schedule stays a comparison throughout. Only captured answers
  and checked site evidence size the customer's system.
  The preview and room guide show where reference sources and destinations sit.
  A school hall suggests the school PC and the presenter’s stage connection.
  A stadium suggests event feeds and signage from the central equipment area.
  The saved brief carries that example layout separately from captured devices.
  Other local sources and incoming feeds remain available, while previously
  recorded outgoing feeds have their own disclosure. The physical device
  editor and full interview support new outgoing routes.
  **List each device and where it sits** opens the shared physical source editor.
  The rep can name the actual lectern, technical desk, equipment rack or
  remote location and record its connector. When quick source choices exist,
  the editor starts from those selections and quantities and leaves positions
  and connectors open. Each location name carries through the design topology.

- Hospitality · Bar or sports venue starts with one viewing area as an editable
  assumption in Simplified Discovery. Campus distribution starts building-wide
  and whole-home distribution starts with several rooms. A selected classroom
  starts with one teaching space, with room dimensions and capacity open for
  survey. A recorded count of several spaces informs classroom coverage.
  The school assembly hall starts as one large room and a huddle room starts
  as one small room. Named environments carry a coverage default wherever
  the room type establishes a sensible starting scope. The short walk skips
  that prompt and shows the assumption beside **Change room size**. Expert
  starts from the same coverage default, including an older draft that names a
  mapped room type before coverage, and shows it in People and spaces beside
  **Change room size**. It also
  moves past an already known purpose, which stays editable in Room purpose.
  Broad environments with variable coverage ask for it. Actual site details
  take precedence. The template's dimensions, seat counts and equipment
  quantities stay as examples.
  A sports bar captures the viewing mix before programme routing. The rep can
  select zoned TVs, menu or signage displays, a main projector and LED or LCD
  walls together, then enter quantities and note locations or content. An
  operations room asks about operator displays, shared status screens and
  walls. Other distribution-focused rooms such as campuses can capture the
  total directly and add a main display or repeaters. A previously recorded
  layout stays editable. The sports-bar path asks about TV and signage sources,
  programme routing and staff control.
  An inbound broadcast belongs with the sources. Outbound capture, announcements
  and calls are separate venue requirements. Venue coverage is independent of room dimensions
  and the choice of AV transport. Lecture-theatre, auditorium and residential
  prompts use examples that match those settings. Each market suggestion
  tracks its origin until confirmed or edited, so changing environments only
  replaces the untouched suggestions.

- Main displays and repeaters establish the minimum before the total display
  count is asked. Call platform choices require a calling workflow. Audio
  playback and a call or recording feed establish separate requirements.
  A local-video answer excludes network video distribution from the routes
  and products Wingman proposes. A separately requested stream can still
  require its own uplink.

- Before a question change is committed, Discovery compares the resulting
  answers with the current record. It names each captured answer that will
  need review and explains any new conflicting requirements. Keeping the
  current answers cancels the change. Applying it reopens affected answers
  and leaves compatible answers in place.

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

- Simplified, the guided room walk and Expert capture room size through the same
  three numeric fields: length, width and height in metres. Seating and layout
  stay in their own note, so they cannot be mistaken for a dimension by a later
  reader. `RoomDimensionsFields.tsx` owns those controls and
  `roomDimensionsSummary` is the single text boundary into the existing
  `roomDimensions` brief field; older saved answers under `room-dimensions`
  remain readable until the rep edits the new fields. `DiscoverySiteSurvey.tsx`
  composes the shared spaces, dimensions, conditions and status blocks for
  Simplified and Expert. It captures site and AV/IT contacts and
  design-coordination responsibilities, room dimensions/capacity and seating,
  construction/support, floor, ceiling and wall surfaces, overhead access and
  containment, cable routes, power/rack space, electrical capacity/interference,
  existing AV/audio, daylight/lighting, acoustics/noise, sightline obstructions,
  delivery/access logistics and other installation restrictions. The brief
  carries each answer into `roomModel.siteConditions` and names each unanswered
  applicable condition for follow-up rather than treating one general site note
  as proof of the others. Non-applicable fields are not listed as open, but a
  value recorded before the room type changed stays in the brief.

- `discoverySiteSurveyRules.ts` owns the site-survey rules. A named room type
  marks fields that do not apply and states why. A simple single room leaves out
  design coordination, whole-building construction and electrical capacity; a
  small single room also leaves out overhead access and floor-box work. Complex
  and multi-zone room types keep those fields from the start, without waiting for
  other answers. Each environment in `discoveryMarketContext.ts` declares whether
  it is a complex room type, and the room profile carries that fact into these
  rules. Fresh rooms keep audio, lighting and sightline checks. Audio by
  others leaves out the acoustic scope, and an explicit no-room-audio choice does
  the same when no microphone or capture workflow exists. Blank and custom rooms
  keep the full survey. Editing any space, dimension or condition sets
  `site-details-recorded` when a real detail exists in an applicable field and
  clears it when no applicable detail remains. An explicit `site-visit-needed`
  or `site-visit-by-others` choice is never overwritten by a later field edit.
  Unknown and by-others marks are not details, an inferred starting occupancy is
  not a detail, and changing the room type, coverage or audio scope reconciles
  the status so a removed non-applicable detail cannot leave `site-details-recorded`
  behind. Simplified, Expert and Guided use these same rules and status values.

- Site facts drive the shared Discovery flow. A divisible room, an outdoor area,
  an overflow space or multiple spaces opens the questions they affect:
  control actions (room modes, lighting), listening zones, listening experience
  and room acoustics; a divisible or multiple-space room also opens the network
  path. Recorded existing AV opens control actions and the network path;
  recorded existing audio also opens listening zones, listening experience and
  room acoustics. Unknown and by-others marks neither add existing equipment
  options nor remove the baseline existing source and microphone choices. The
  same facts filter options.
  Combinable audio zones and room modes need a divisible or multiple-space room.
  Outdoor areas make the outdoor acoustic and lighting choices available.
  Existing AV adds the existing-equipment control choice, while an explicit
  `No existing AV to keep` removes the existing-equipment source, microphone
  and control choices. Every site or space edit, including a room-size choice,
  passes through the shared site answer reconciliation, then through the answer
  review path. Reconciliation prunes answers whose options no longer fit
  (including when a site feature is removed), keeps the site status in step and
  names removed answers for review before the change applies in Simplified,
  Expert and Guided. An explicit no-user-control answer keeps control actions
  closed. Any explicit `No existing ...` wording counts as known none. Room
  context, market and environment changes use the same reconciliation and
  review path.

- The quick room ladder asks video direction on every path, including after
  purpose and scale already identify one room type. This captures a call, a
  one-way live stream out, or neither as a design fact rather than assuming a
  decided room has no capture requirement. Live stream out adds a programme
  feed and encoder requirement; two follow-ups capture what the feed carries
  and whether it goes to a public platform, private network audience or both.
  Site checks cover source, format, HDCP and wired-network capacity.
  Discovery still qualifies the actual encoder, source, platform and network
  before it becomes a system selection.

- Simplified starts with the basic room questions on purpose, size, sources,
  picture, calls, sound and operation. Branches appear when an answer calls for
  them. Room measurements and site conditions are optional. The full site form
  groups fields by contacts, room conditions, construction, infrastructure and
  installation access. A collapsed section shows how many fields have notes or
  a survey status. See all room questions
  opens the full governed interview. That interview starts with source count and device types, then
  camera/call purpose, camera types and quantity, the multi-camera bridge/NDI
  choice, displays and sharing features, audio, control, site conditions and
    signal routes. Its dedicated site-survey question renders the same spaces,
  dimensions, conditions and status blocks as Expert; entered details mark that
  step captured, while unknown fields remain open for follow-up. Fields that do
  not apply to the room type are shown separately with the reason. Each answer
  updates the shared brief and generated system topology as the room takes shape. Multi-camera Discovery offers
  three bridge paths and leaves the equipment selection open when the input
  allocation or count is outside the known limits.

  Count physical cameras once, including those that support several outputs.
  For mixed interfaces record quantities by camera type. Two types and two
  cameras imply one of each. Larger splits require explicit counts unless
  there is exactly one camera per selected type. A range alone leaves the
  bridge open. Fixed and PTZ USB cameras share the same two bridge inputs.
  Discovery assigns one port per feed and checks model lifecycle and admin
  exclusions. Verify framing, distance, host format and control before
  accepting a camera candidate. Consider the
  [FOCUS-200-PRO](https://www.wyrestorm.com/global/product/focus-200-pro/)
  for a fixed USB webcam and the
  [CAM-210-PTZ](https://www.wyrestorm.com/product/cam-210-ptz/)
  for a large room using HD video.

  If the workflow already makes the camera destination clear, Discovery
  carries it into the brief and schematic. A conferencing-only camera feeds
  the call, and a camera selected as the only workflow’s live-stream feed
  feeds that stream. Ask about routing when another destination may need its
  own feed, including production, recording and NetworkHD distribution.

  - **USB and HDMI cameras.** CAM-0402-BRG supports two HDMI and two USB
    inputs. It sends the selected or composed view over USB and HDMI. A
    CAM-420-PTZ is a candidate when its wired output and room coverage fit.
    [WyreStorm bridge specification](https://www.wyrestorm.com/global/product/cam-0402-brg/)
    [WyreStorm CAM-420-PTZ](https://www.wyrestorm.com/product/cam-420-ptz/)
  - **NDI and mixed-input UC.** CAM-0402-NDI-BRG adds four NDI inputs and NDI
    output to the two HDMI and two USB inputs. Both UC bridges support up
    to four on-screen sources in one view. Discovery captures individual
    switching, multiview and Teams meeting control separately. The
    Microsoft Marketplace listing specifies a supported bridge and a running
    local control service. Confirm which actions the app exposes on the
    target Teams client, including any required multiview controls.
    [WyreStorm bridge launch](https://www.wyrestorm.com/blog/4k-multi-camera-video-bridges-launch/)
    [Microsoft Marketplace listing](https://marketplace.microsoft.com/en-us/product/wa200010288?tab=overview)
  - **NDI distributed through NetworkHD.** NHD-128-NDI-TRX ingests up to eight
    NDI HX streams as virtual transmitters and can output one NetworkHD
    channel as NDI. NHD-150-RX handles display decoding and multiview.
    Check the CAM-210-NDI-PTZ's HX2 format against the gateway firmware,
    confirm the managed AV network and specify how the call host will ingest
    the programme.
    [WyreStorm gateway specification](https://www.wyrestorm.com/global/product/nhd-128-ndi-trx/)
    [WyreStorm NHD-150-RX](https://www.wyrestorm.com/product/nhd-150-rx/)
    [WyreStorm CAM-210-NDI-PTZ](https://www.wyrestorm.com/global/product/cam-210-ndi-ptz/)

  A live-stream-out answer
  adds an encoder requirement TBC with checks for the HDMI feed, format, HDCP,
  platform and wired upload path. This generated device is refreshed if the rep
  changes those answers, while user-selected and confirmed equipment stays in
  the design.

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

- A local laptop input at a meeting table can use an in-desk connection box.
  One source row captures the laptop-facing video connections, room USB access,
  USB-C charging, mains supply and cable management. A UK or Schuko floor-box
  outlet is a site requirement. The brief and proposal carry these details.
  When the box has HDMI video, with or without USB-C video, and room USB
  access, the design models an assumed HDMI video path plus a separate USB
  host path. Other box configurations leave the upstream video transport
  open. Confirm the box configuration, fitted leads and route before
  specifying a SKU or a cable.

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

- The 3D room planner opens beside Cable connections. Dimensions and
  per-unit positions live in the shared topology with ordered cable waypoints
  and slack. The floor plan and isometric view use the same coordinates.
  The length follows room axes and includes each rise and drop. Applying it
  writes an estimate on the physical connection for the proposal cable
  schedule. An applied estimate follows a repositioned endpoint and clears
  if its route becomes incomplete. Measured lengths and manual overrides
  take precedence. Use the site survey for actual containment and reach.
- Discovery drawings use the same physical unit IDs, named locations and port
  names as Discovery. The plan takes its axes from the room planner. When no
  room plan exists, a complete set of measured Length, Width and Height fields
  supplies the primary room dimensions and opens the room planner at that scale.
  A different saved planner size produces a review check and can be replaced
  from the site survey in one action. Unplaced equipment and incomplete
  physical paths remain open on the drawing. Cable length, measurement status,
  route basis and service slack remain separate from the schematic linework.
- **Rack survey** in Cable planning records capacity for a local or central
  rack. Starting U, height and half-width placement are recorded per physical
  unit at that rack. The captured rack information stays with the site survey.
  Site notes about containment, mounting, access and power accompany drawing
  exports for review.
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
- Guided Discovery decides the room before it offers a design, using the same
  engine (`roomBrief.ts`) the ladder is defined in, and it does that from
  the answers its own walk captured:
  `compileDiscoveryBrief` derives `roomDecision` with `decisionForCapturedRoom`
  on the same engine. The compact ladder surface (`RoomBriefWizard.tsx`), its
  market-application table and its handoff writer were deleted on 2 December rather than routed: a
  second way into one room would make its question count depend on which door the
  rep came in, and the count is what says whether the method is short. What
  survives is the engine — `nextRoomBriefQuestion` still returns the question
  that splits the remaining rooms and `resolveRoomBrief` still decides them —
  reached through the walk's own capture. The keys that surface wrote are
  retired with it: a stored brief carrying `room-brief-*` has them ignored and
  is decided from its own answers. The
  engine keeps the set of room types the answers
  still allow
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
  inputs; each requirement also carries `askedBy`, the question the rep
  answered and the answer they gave, built by the archetype template from the
  capture. The purpose leads every trace because it is the setup question every
  room type answers, and a conditional line adds the question that made it
  conditional — the call direction for a camera and room audio, the partition
  for the second half's screen — only when the capture stated it. The decision
  reading prints it under the reason, so a rep explaining a requirement can
  name the answer that asked for it instead of defending a sentence the
  template wrote. The room model still carries the detailed L/W/H, construction,
  structure, floor, ceiling, containment, topology and equipment schedule. If
  the captured facts do not identify the market, purpose or occupancy needed by
  the shared resolver, no decision is fabricated and the proposal retains the
  unresolved Discovery questions.
- Room scale constrains the decision: a medium or larger room cannot resolve to
  the small huddle archetype. A single-screen, video-conferencing room has its
  own meeting-room decision so the proposal does not invent a second display to
  make the room sound more sophisticated.
  A divisible boardroom is two working halves, and its display count follows
  the band instead of being fixed at four: on the small band the halves are
  5-seat rooms, so the split is one display per side, and only where each half
  is a meeting room of its own (eleven seats and up) is it two per side. The
  four-seat band does not qualify, because two 2-seat halves are not rooms. A
  new walk capture never states a partition at all, because the walk asks no
  partition question; a stored capture may still carry one, and the split is
  reachable only through the ladder's own partition answer on a band that can
  hold two halves, so a capture whose own answer is a single small room stays
  the one-screen room it was captured as. The qualifying bands are named rather
  than the small ones withheld, so a band
  stated as a raw count, left blank or written outside the ladder's own options
  does not qualify either. Scale is applied before purpose, because the purpose
  is the first question: a capture that has given its size and not yet said why
  the room exists is still held to the band it stated rather than falling
  through to every room type. An answer that fits none of the rooms that survive — the partition on a four-seat
  room — does not empty the ladder and does not get dropped in silence: it is
  named on the decision's `contradictions` and printed under "Does not fit" in
  the reading, since `changesIf` prints for every room of a type whether the rep
  answered the question or not. The line names the answer that did not fit and
  points at the answer that would resolve it: the options of that same question
  the decided rooms still support, or a larger room scale or a stated seat count
  for a carried partition on a single small room. That turns the line from a
  verdict into an edit
  the rep can make before the design is finalised. The full decision reading on
  the capture and expert screens was the only place it printed, so a guided rep
  reviewing in the walk never met the answer their capture had kept but not
  used; the walk's review panel and its summary print the same lines from the
  same decision, and say that changing the answer decides the room again.

  A partition with no seat band is an unanswered question rather than a refusal:
  the four-display room is still not costed, but it stays on the decision's
  `unresolved` list, the partition is not reported as an answer that fitted
  nothing, and the assumptions name the band as the fact that would settle it.
  A small presentation room that does not join remote calls remains eligible for
  the huddle decision; the no-call answer must not route it to an all-hands room.
- Choosing a market environment that maps to an application already answers
  Discovery's opportunity question. `DiscoveryPage.tsx` keeps that value in the
  room record while the shared resolver removes the duplicate from both
  Simplified and Expert lists, hides question groups that cannot apply and
  tailors the prompts and options that remain.
  If the rep changes to an environment mapped to another application,
  `changeDiscoveryApplication` clears the old technical answers before the new
  question set appears. An environment without a mapping leaves opportunity
  open for the rep to decide. The market label alone does not rule out technical
  choices, so it must not narrow signal, network, audio or control answers.
- A resumable Discovery link is the address `?resume=project&interview=1`, and
  `DiscoveryPage` reads that parameter whenever it changes rather than once at
  mount. It has to: following the link is a parameter change on a page that is
  already mounted, and the mount-time snapshot it used to take left the rep on
  the view they had with the address saying otherwise. Nothing about it writes
  the interface mode — a guided rep lands in the guided interview, and the expert
  view remains a mode they choose.
- Discovery opened without a project in the address still opens the active
  project's own capture. `discoveryEntryDraft` picks the stored snapshot only
  when it is that project's own autosave; otherwise the project's saved brief is
  read into the draft. A snapshot that names no project is a room the rep has not
  attached, so it is the draft while no project is active — not the newest thing
  in storage — which is what keeps a live check's room from shadowing the capture
  the rep returns to. The draft itself is not deleted by being passed over; it
  stays in storage for the next entry with no project open.
- The quick method's handoff layer was retired on 2 December. Its wizard was
  unrouted, so `ROOM_BRIEF_HANDOFF_KEYS`, the `roomBriefDiscoveryAnswers` writer,
  the carried-answer reader, and the preference that compared a carried room
  with a later application (`applicationOutranksRoom`, its `describes` gate and
  inferred-application branch) are deleted; the `room-brief-*` keys no build
  writes are not read either. The ladder and the Discovery mapping stay:
  `roomBriefAnswersFromDiscovery` reads the capture's own answers — the
  application names the purpose bucket, the seats or scale name the band, and
  `uc-purpose`, `display-behaviour`, the platform and network answers fill the
  rest — and `decisionForCapturedRoom` decides from those alone. Nothing is
  preferred into the ladder from another surface, so a custom capture with
  neither an application nor a purpose has no room to decide rather than one
  inherited from elsewhere, and a room decided on the deleted surface is not
  recovered here.
  The guided walk names the room it is capturing as it goes, and its review, its
  summary, the capture screen, the room builder's own design review and the
  recommendations page read that room back as its type, band, direction and
  partition, in the ladder's own wording.
  The recommendations page re-reads the room from the brief's answers when a
  stored brief predates the written decision, so a recommendation never appears
  without the room it was matched on. That reading is read-only: the band is not
  a stored fact but the capture's own seats or scale, resolved by the same
  `roomBriefAnswersFromDiscovery` the decision was made with, so the reading
  cannot describe a different room; and because the band and the direction are
  the survey's answers, a control in the review panel would be a second place to
  state one fact, which is a second answer that can disagree with the first. The
  review is therefore read-only, and the rep corrects the room from the survey:
  the purpose question carries a block with the band and the call direction,
  plus the room type re-read as either changes, and those controls write
  `room-occupancy` and `uc-purpose` rather than a copy of them. The decision and
  the review panel therefore derive from the same two answers and cannot
  disagree with the block. The direction offers the survey's three answers —
  joins calls, sends a live stream out, stays in the room — and a value the
  survey no longer offers is shown as the current one without being offered
  again.
  answers and cannot disagree with the block. The direction offers the survey's
  three answers — joins calls, sends a live stream out, stays in the room — and
  a carried "sometimes, from a visiting laptop" is shown as the current value
  without being offered again, because no survey option states it.

- The full interview names the section of the current question, records how
  many questions in that section are answered, and provides direct section
  jumps. It uses `discoverySections.ts` for the conversational question
  grouping. The Expert outline uses `expertDiscoverySurvey.ts` to put
  technical prerequisites ahead of follow-ups. Both orderings refer to
  the governed question IDs and edit the same saved answers.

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

## Laptop connections and equipment selection

Discovery captures HDMI, HDMI with a separate USB host cable, USB-C, USB-C MST
and wireless as distinct methods. Recommendations checks product evidence for
each selected method at the laptop input. A verified MST switcher can supply a
downstream matrix or AV-over-IP encoder from its HDMI output. Confirm how each
independent desktop reaches its screen before sizing the downstream equipment.

## Bespoke rooms in the full interview

Simplified, the full interview and Expert use the same answer rules. The interview keeps the active
question by its governed ID as answers reveal follow-ups. Reps can type notes
and exact quantities, record site details, and open the room layout to name
equipment, interfaces and required routes within the current question.

USB is qualified independently of calling. A remote keyboard and mouse, touch
return and shared call peripherals each ask where they connect and how they
switch. The generated diagram carries separate paths and calls for endpoint
compatibility and reach verification. Camera quantity is asked for production
and distribution as well as conferencing. Screen-only playback keeps the
display feed and leaves out separate speaker and amp scope.

Control starts with interface and actions. Where a platform needs integration,
the brief calls for the named platform, interfaces and programming owner before
selecting equipment. Remote support asks what the support team needs to do, and
records the team, devices and IT access in the shared brief and proposal.

Refreshing a generated design keeps authored route segments and their evidence,
the devices those paths refer to, and the room operating modes, required paths
and isolation rules.

### Device placement and cable estimates

Place each physical device or room input at a named position. Multiple units of
one model can be assigned to different positions. Discovery lists the installed
segments by their two endpoints. Record each length with its survey status and
basis, then use the provisional transport option where the services and reach
fit. Combined video and USB need an explicit compatibility check. Confirming
a planning location asks for a route-based length in place of a generic
allowance. Moving an endpoint reopens the lengths of its own routes and keeps
unaffected measurements. The route schedule carries the unit positions, lengths,
basis and selected transport into the design review.

In the full interview source step, each row describes a physical input and contributes
one to the input count. Keep separate HDMI wall and USB-C table inputs even
when both serve guest laptops. The display and cable plan reads those same
named endpoints. KVM asks where the keyboard and mouse are used and presents
the recorded computer names. Choosing multiple computers exposes the picture
switching question. Legacy briefs retain their source families, and the
interview can reopen the source step to capture the physical inputs.

The device chooser uses familiar device names and groups feeds by direction
relative to the room AV system. A Teams Room output feeds room AV, and a Teams
Room input receives a feed from room AV. Streaming and AV-over-IP feeds can
also flow either way. Outbound feeds are destinations and do not contribute to
the source input count. Cameras are selected in the camera question.


## AV over IP deployment size

More than 12 displays is a reason to evaluate AV over IP. Distributed routing
can justify it at smaller counts, and an explicit local-only answer keeps the
design local. Field experience puts typical deployments at 8–50 source inputs
and 12–500 decoders. Size the design from the captured endpoints and routing.
Many more source inputs than displays is a normal design. For example, a system
can switch 24 sources to four displays. Size matrix inputs and routed outputs
independently, and size NetworkHD encoders and decoders from the actual source
inputs and display feeds. Simultaneous window count is a separate layout choice.
For a shared picture, size a source switch when several inputs are available
and a distribution amplifier for the mirrored feeds. Independently routed
displays need individually addressable outputs. An LED wall that switches one
full-wall source at a time needs switching. Simultaneous sources on one output
need composition. Keep the captured source count and a local-only restriction
when handing the room to the wall designer.

A managed network can carry hundreds of endpoints with suitable switches,
multicast and AV VLAN configuration, certified cabling and sufficient uplinks.
Calculate peak concurrent stream traffic on each shared link. As a deployment
approaches 900–1,000 combined endpoints, confirm capacity for the exact NetworkHD
controller and firmware with WyreStorm, including whether PC-hosted control
is required. The range is a planning cue. [NetworkHD Technical Reference Guide](https://www.wyrestorm.com/networkhd-technical-reference-guide/)

## Protocol evidence in product selection

Product Finder checks the cable run, picture format and USB data requirements
against one operating mode per extender. Additional audio, Ethernet or control
signals have to work in that same mode. A 100 m USB data mode and a 150 m
keyboard-and-mouse mode are separate. An extender over a managed Ethernet switch
is a different requirement from a device that passes an independent LAN
connection. The Discovery display-extension slot uses the same operating modes
with the room's measured run or the upper end of its chosen range.

The manufacturer's exact-model I/O and transmission tables take precedence over
page metadata, family descriptions and accessory lists. The EX-100-USB3 is a
USB-only kit. The EXF-300-H2 carries HDMI over OM3 with either IR or RS-232;
its Phoenix connectors belong to the control path. The NetworkHD 500 series
uses JPEG 2000. NetworkHD 600 SDVoE compression and latency vary with signal
format and operating mode. Product descriptions and network port specifications
cannot establish the bandwidth of the customer's installed switch path.

The catalogue-wide checks run with
`npm run audit:product-database-quality`,
`npm run check:product-semantic-integrity`,
`npm run check:technical-data` and
`npm run check:evidence-liveness`. They expose conflicts and evidence gaps
for per-SKU review. Raw source counts can differ from the governed routed
counts when mirrored outputs or receiver I/O are included in the source
record. A review of the live manufacturer table is still needed for
conflicting claims such as MX-0402-MST-V2 USB-C charging wattage.

## Presentation switcher qualification

The Request Decoder uses the reviewed customer wording, including a voice
transcript, to identify presentation requests. Unknowns guide the follow-up.
The Product Finder handoff opens the presentation questions and carries the
wireless requirement when stated. The rep confirms any wired connections.

Product Finder asks how presenters share, whether their laptops need the room's
camera and microphones, and what should appear on each screen. It checks HDMI
and USB-C ports separately when both are needed. Two independent sources on two
screens, two sources composed on one screen, and one laptop extending across
two screens use different capability checks. Native casting is a video path.
Wireless use of room USB equipment requires a confirmed compatible dongle.

The SKU profiles use model-specific WyreStorm specifications. SW-620-TX-W
supports dual-view and 100 W USB-C charging. SW-640L-TX-W and SW-660-TX-W
provide four-window layouts. The SW-660-TX-W listing gives conflicting input
and charging limits, so the finder qualifies that model at 4K30 and 60 W.
The MX-0402-MST v2 listing gives both 60 W and 100 W, so 60 W is the qualifying
limit until the revision is confirmed. The general 4K60 rating on those wired
matrix products does not prove simultaneous 4K60 over USB-C MST.

An HDBaseT answer checks for a built-in output and reports the receiver and
cable checks. The simplified search qualifies a single remote display.
Mixed local and remote display layouts and higher unconfirmed limits require
technical review.

When no single product fits, Finder can qualify a supplementary HDMI switch
for inputs that can take turns, a splitter for identical local pictures, or an
extender kit for a single remote HDMI display. Verify the resulting signal path
and rerun the core product requirements after the substitutions. An HDMI switch
does not increase simultaneous source count or extend USB host switching.
Prefer fewer add-ons, then fewer sources sharing a switcher input.

[HDMI switch](https://www.wyrestorm.com/product/exp-sw-0401-h2/) · [HDMI splitter](https://www.wyrestorm.com/product/exp-sp-0102-h2/) · [HDBaseT extender](https://www.wyrestorm.com/product/ex3-100-earc/)

[SW-620-TX-W](https://www.wyrestorm.com/global/product/sw-620-tx-w/) · [SW-640L-TX-W](https://www.wyrestorm.com/product/sw-640l-tx-w/) · [SW-660-TX-W](https://www.wyrestorm.com/product/sw-660-tx-w/) · [MX-0402-MST v2](https://www.wyrestorm.com/product/mx-0402-mst-v2/) · [MX-0403-H3-MST](https://www.wyrestorm.com/blog/mx-0403-h3-mst-conference-switcher/)

## Space expectations

The one-screen-per-half boardroom reference has four HDMI inputs per half.
Its 8×8 matrix serves eight inputs and two display routes. Each half has its
own conferencing host, USB path and audio zone. Verify that the closed
partition isolates both halves and that opening it enables shared presentation
and one active conferencing host.

A room type is the first thing a rep knows, so the reference design offered for
it has to be the right room. `ROOM_FACTS` in
`src/wingman2/lib/spaceExpectations.ts` declares only the facts that can be
compared with a design: how many displays a typical space of that type needs,
which network family it uses, what its displays are for, what feeds them, and —
only where the space's own label or cue settles it — which of the four
capabilities the room owes: signage, recording, uc (a call system) and
microphones. The map is keyed by space (`market/environment`) for the design a
space starts from, and by design id for a second design of the same space, so
one room is described once and each design is checked against its own facts. The size, audio, control and layout are already written in the
design, so they are not restated — a second copy of a fact is a copy that can
drift.

The purpose hint under the space name is checked against the same design.
`hintNetworkConflict` fails a hint that names a reach across a building when
the design is a local switcher, and a hint that names one small room when the
design is distributed. A hint that promises more than the design delivers is a
hint a rep cannot trust. It reads two directions and cannot judge a hint that
names neither, so a single room on a distributed design can pass on its
wording alone. The six single-room spaces where that happens — the operations
room, the lecture theatre, the esports lab, the control room, the observation
room and the auditorium — are named in `spaceHintNetwork.test.ts`, which fails
when a seventh appears and when one of the six gains a direction the check can
read. A venue area or a wider site is not listed, because its hint does not
have to name a reach.

`spaceExpectationFit` compares the declared count and family with the design the
Simplified flow starts from. `spaceExpectations.test.ts` holds both sides: every
environment with a reference design needs an entry, and the design must meet both
facts. There are no exceptions. A mismatch fails the spec, and the design is
fixed rather than explained away in prose. Where the nearest authored design
stood for another room, the space got its own design in `roomTemplatesSpaces.ts`:
the production gallery, the newsroom, the corporate campus, remote-site
monitoring, the retail estate and the reception lobby.

Some reference designs are reached from the template library before Discovery
has an environment for them. `DESIGNS_WITHOUT_SPACE` names those designs, so a
new one cannot arrive unnoticed: the spec fails when a design is neither
reachable from a space nor listed, and when a listed design gains a space. They
carry no fact, because a fact is written for the room and these answer no room
yet.

The same rule fixed five designs that started beside the wrong room: the town hall
now has one audience screen sized for the room, the divisible boardroom one screen
per half, the interview studio and podcast room a preview display beside the
programme monitor, and the library commons now runs over the network across two
floors.

The town hall count follows the room, not the design. A 20m × 15m room seating
60–100 staff puts the furthest seat about 18m from the screen, so one display
about 5m wide keeps text legible and the side seats stay inside the viewing cone.
A repeat in the lobby is a different space; when the customer asks for one, the
rep captures it as its own destination with its own display count. That is why
the expectation is one display and the design schedules one.

A count and a network family cannot tell a room from a room that looks like it.
Every space therefore also states what its displays are for and what kinds of
source feed them, using the small shared vocabularies in
`roomRoleVocabulary.ts` — audience and overflow screens, for example, fed by a
computer, a media player and signage. The design declares the same two lists, and
`spaceExpectationFit` compares them both ways: a design that fits the count and
the network but puts the wrong screens in the room fails the spec, and so does
one that adds a role or a source family the space never named.

The capability comparison is one way, because the cue is the rep's question and
not a specification. A space that says "signage", "recording", "hybrid" or
"microphones" owes that capability in its design; a space that says none of
them is not compared on it, and a design may carry a capability the cue never
named — a divisible boardroom has microphones whether its one-line cue mentions
them or not. Reading the other direction would strip real rooms to the size of a
prompt.

Five facts are the whole check, and they are the ones a wrong room changes. Size,
audio balance, control and layout stay in the design, because a copy of those is
another thing to drift. Filling the two lists for every space is what moved the
check from the scale of a room to the room itself: before it, a design that met
the count and the network passed with no screens or sources of its own, and
nothing said so. The capability comparison is narrower still: twenty of the
sixty spaces have a cue that settles one, and the auditorium failed it, because
its activity passed the programme to "the venue recording system" while its
schedule held no capture path at all.

## Source quantities

In Simplified Discovery the source-device question comes before the estimated
source count. Each selected device or incoming feed starts at one. The rep can
adjust the quantity directly on each selected device or incoming feed card. The room brief and generated topology use
the captured quantities, so the next question does not ask for the total again.
Where a physical input list is available it supplies the total, excluding
outbound feeds. If the device list is skipped or marked unknown, the rep can
choose a range and complete the device list later.

## Display feed counts

When the rep records viewing roles, Discovery adds up the confirmed display and
upstream wall feed quantities. A main projector contributes one video feed.
The wall's LCD tiles or LED cabinets are recorded in the wall design. A role
with an open quantity stays visible in the review and brief. Each confirmed
role is carried into the topology, recommendations and proposal. A mixed
room can continue to recommendations and open the wall designer from its
display section when the wall is ready to size.

For other layouts, Simplified Discovery combines a known primary display arrangement with the
repeater answer. It carries the exact count or range into the room brief and
uses the lower bound of a range for provisional equipment quantities. The
actual number of repeaters stays open for confirmation when a range is used.
The separate total is available when screen details are missing or the setup
may need a different number of feeds, such as a blended projection system or
a video wall.
