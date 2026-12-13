# Video wall

The narrative behind the invariants in `AGENTS.md`: each rule in full, why it
exists, and the probe that proved it. A number quoted here records the run that
decided the rule; `reports/browser-readings.md` is the current measurement.

- For LCD and LED, Connection shows the planned route for the selected feed.
  The construction view on Cabling & survey follows the same wall requirements
  and selected equipment. A tiled LCD shows the head feed and panel hops. A physically
  grouped wall shows each group head, while NetworkHD groups use presets
  over the individual receiver feeds. A dedicated LCD processor sends a
  separate crop to each panel. On LED, a single prepared feed and multiple
  inputs have different upstream paths and commissioning steps. The LED
  cabinet data, receiving-card and power maps are confirmed with the supplier.
  The Cabling & survey page uses real example runs from the cable plan and
  keeps the editable schedule below the build, with technical details on
  demand in Guided and the full schedule in Expert. Projection keeps its
  layout and measured runs without a construction build. See the
  [Samsung LCD wall example](https://www.samsung.com/za/business/smart-signage/video-wall/vhr-r-razor-narrow-bezel-video-wall-lh55vhrrbgbxen/),
  [NetworkHD design guide](https://www.wyrestorm.com/networkhd-technical-reference-guide/) and
  [NovaStar signal path example](https://oss.novastar.tech/uploads/2025/06/VX1000-All-in-One-Controller-User-Manual-V1.5.0.pdf#page=12).
- Guided Cabling & survey shows the LCD, LED or projection type and the
  cable runs that can be measured on site. For LCD and LED, the build appears
  before the measured runs; projection starts with the measurements. Compare
  the measured runs with the planning estimates and cable limits. Open Technical details for installation
  fields and the full signal paths, or Survey worksheet tools to print,
  download or import measurements. The wall type identifies the endpoints.
  An LCD design measures runs to its panels or panel groups. An LED design
  identifies the processor and can record one mount for the composed canvas.
  Template handoff requires an explicit LED reference, so words such as
  “tiled” and “controlled” keep their LCD application.
- The technical table shows the hardware and signal path for each run. Local links
  show the video input and output leads. In a NetworkHD design, the source
  lead feeds the encoder, the encoder and decoder have separate switch links,
  and the decoder sends HDMI to the display or compositor. A copper Ethernet
  measurement is for one channel including patch cords (100 m maximum). A
  selected 600 Series optical build shows its SFP+ path and requires matching
  optics. An HDMI run can be planned with a matched HDBaseT pair. The endpoint
  leads, supported timing, USB host/device positions and main category run
  stay distinct. Existing survey IDs measure the main run on that path.

- Both workflows begin by choosing the wall technology — LCD, LED or projection
  — because each has different sizing and signal questions. This is separate
  from the connection model: per-display, grouped and tiled are ways to feed an
  LCD wall, not wall types. Guided then asks one
  question at a time. LED sizing uses canvas pixels and pitch, with an editable
  3820 × 2160 starting canvas. The LED processor supplier determines the cabinet
  array. Older LED designs keep their saved dimensions. The former 3840 × 1080
  size can be reset from the size question. Source count and source timing have
  their own question. In Connection, Simplified shows one list of compatible LCD
  connections. Each choice sets the feeding model and device together. With
  a NetworkHD decoder per LCD, Connection offers independent switching or presets
  for both independent and grouped switching. The answer follows the brief
  into the design and flags group and crop setup for commissioning. Each
  screen keeps its decoder. WyreStorm's product page and the technical reference
  disagree on NHD-120-RX bezel and rotation support. Confirm the installed model,
  firmware and wall mode before relying on either feature.
  [NHD-120-RX product page](https://www.wyrestorm.com/global/product/nhd-120-rx/)
  [NetworkHD Technical Reference Guide, page 12](https://www.audiovision.gr/wp-content/uploads/2025/09/NetworkHD_TechnicalReferenceGuide_v7.1.pdf).
  For LED, Connection captures one to four connected HDMI feeds. The source
  count sizes upstream equipment independently. One feed can carry a prepared
  canvas. With more feeds, use one source per input for direct HDMI, one
  routed output per input from a scaling matrix, or one receiver per input
  on the selected AV network. Layout separates switching a single picture
  from showing simultaneous inputs. Verify the processor supports the chosen
  input count, timing, scaling and layout. Cabling & survey lists every input
  run separately. Technical details carries commissioning checks. The cards
  name which feeds carry a single picture, preset or live windows, or let the
  rep choose between a single picture and fixed multiview on the same page.
  Connection retains a compatible layout and carries the sole supported
  layout straight into the design preview. Where a feed allows several layouts,
  make the choice on Connection. The summary's Layout edit returns there.
  Connection, the guided brief and the design checks warn when one decoder
  feeds a canvas outside 16:9 or 16:10. Standard media player and PC pictures
  need fit, crop or stretch on the full wall. Author full-wall content for
  the combined canvas and verify the supported output timing and tile mapping.
  NHD-150-RX floating windows can preserve individual source proportions.
  This advice leaves compatible designs selectable. If a saved NHD-150-RX
  custom layout uses fixed mode, offer floating mode with the same window count
  when the decoder supports that count.
  For standard sources on LCD, prefer one decoder per display. A 4 × 2 wall
  can switch as eight displays, two 2 × 2 groups, or a central 2 × 2 with two
  screens on each side. Each side can work as separate displays or a 1 × 2
  signage column. Qualify grouping, crop and bezel behaviour for the exact
  decoder and controller. [NHD-150-RX specifications](https://www.wyrestorm.com/global/product/nhd-150-rx/)
  [NetworkHD Touch grouping](https://www.wyrestorm.com/global/product/nhd-touch/)
  NetworkHD 600 fixed layouts offer up to 16 window positions on each decoder's
  HDMI output. A layout can reuse an available source, so choosing 16 windows
  keeps the captured source count and sizes encoders from that count. One decoder
  can compose the feed to a single LED processor input. For a planned
  multi-input LED wall, each receiver supplies a separate routed HDMI feed
  and the selected processor composes the wall. Nine independently fed LCD panels can have a theoretical
  total of 144 window positions across nine decoders. Verify the actual source
  assignments, scaling and preset recall for the installation.
  Size independent NetworkHD feeds from the actual source inputs and display
  endpoints. The independent array can have more feeds than a single decoder
  can compose into one output. Confirm managed switching, cabling, and
  inter-switch uplink bandwidth for the peak concurrent streams.
  The design preview qualifies 500 versus 500-E using endpoint I/O and 600
  copper versus fibre using the AV link medium. The answer follows the brief
  and selects the ordering parts. Confirm later keeps a provisional build and
  adds an ordering check. In Product Finder, AV-over-IP qualification screens
  for the network, endpoint role and installed series before showing matches.
  Network provision is a separate question with five answers: use the existing
  1Gb network, use the existing 10Gb network, supply new 1Gb switches, supply
  new 10Gb switches, or do not use AVoIP. The last choice keeps the design local.
  The saved answer stores both speed and whether the switches are already
  present, so the recommendation reads the speed while the design records
  equipment scope. Older walls that only recorded 1Gb or 10Gb continue to mean
  an existing network. Expert offers saved starting points after that initial
  type choice. The guided wizard does not bypass the Q&A through preset cards.
  `wallEntry`'s shared intro sentence describes that same journey at every
  entry point. The guided start checks wall type first, then the type-specific
  size fields; its progress rail and section order are held by
  `VideowallWizard.test.tsx`. The card keeps the desktop rail on one line and
  balances the five wall choices into three then two; the current measurement
  is [the guided wall start step](../reports/browser-readings.md#guided-wall-start-step).
  In the guided Q&A, completed steps on the progress rail are buttons that return
  to those answers; the current and future steps stay disabled. Continuing from
  an earlier answer follows the questions forward again, while the result's
  separate Change actions still return directly to the design review. The wall
  drawing states the physical panel array and source window count together above
  the elevation, so a 3 × 3 array carrying four windows cannot read as a 2 × 2
  physical wall.
- New LCD designs do not start from a catalogue of near-identical arrays. The
  design captures the panel count, then chooses the connection architecture:
  one NHD decoder per independently driven panel, or one tiled canvas looped
  through the displays. Existing saved and pinned LCD designs remain available.
  For independent panels the recommendation sizes the NHD decoder count to the
  array and matches the RX model to source timing and the customer's quality,
  latency and network expectations; a 1GbE or 10GbE answer is retained in the
  design.
- A tiled LCD wall can use NHD-150-RX for up to six custom floating windows
  or nine preset windows at 1080p (eight at higher resolution), or NHD-0401-MV
  for local HDMI preset multiview with up to four sources. The MX-0812-SCL
  can also feed a shared LCD canvas from one of its mirrored preset multiview
  outputs 1–4. Verify the selected mode and LCD tiling. A single local source
  can connect directly to a compatible projector. These multiview paths
  require a multi-window layout. Guided and Expert share the feed and network
  choices, and a saved design retains its feed path when reopened.
- A compatible NetworkHD 600 receiver can switch one picture full-screen or
  compose up to 16 simultaneous source windows in a recalled layout over
  10GbE. The fixed layout in guided Connection allows up to 16 windows,
  with source reuse when needed. The physical panel count is a separate input. Choose
  NHD-600-TRX for copper, NHD-600-TRXF for fibre, or NHD-610-TX v2 with
  NHD-610-RX for source-side Dante/AES67. Validate timing, stream scaling
  and controller integration for the selected build.
- Picture Layout separates one wall-wide picture, one wall-wide multiview
  canvas and independently fed LCDs. Per-LCD feeds can carry one source or
  several windows. Capture the count per LCD, preset recall or live window
  placement, and output refresh alongside the panel resolution. NetworkHD 600
  provides the per-panel multiview design over 10GbE with fixed recalled layouts.
  NHD-150-RX composes one HDMI feed for an individual display or wall processor
  input. Any tiling of that feed belongs to the downstream device. With one
  source per output, qualify NetworkHD decoders or a local scaling matrix
  against the chosen transport and timing. Capture distinct sources separately
  and confirm their assignments during design. A 4 × 4 wall at
  sixteen windows per LCD has 256 window positions. If it has sixteen distinct
  HDMI sources on NetworkHD 600, it needs at least 32 AV endpoint switch ports.
  New switching appears in the equipment allowance and saved checks. Select a
  dedicated single switch when it has the required port media, capacity and
  power. Include control and management ports and verify any uplinks against
  concurrent stream rates. [MX-0812-SCL specifications](https://www.wyrestorm.com/global/product/mx-0812-scl/)
  [NetworkHD switch design guidance](https://www.wyrestorm.com/networkhd-technical-reference-guide/)
- **Layout controls** stay open with the elevation in both capture depths. Try
  compatible layouts, select a window in the drawing or in the controls, and
  assign any captured source. The available source count sizes the system.
  The count on screen reflects only the sources shown in the current layout.
  For example, a wall with 24 available sources can show sources 12 and 24 in
  two windows. On independent LCDs, change the window count within the selected
  network's capability and assign windows per display. In an NHD-150-RX
  floating layout, drag a window inside its output, drag the selected window's
  lower-right handle to resize it, or use the position and size sliders.
  The example names the selected design. Switching from floating to fixed
  placement starts with the fixed window grid and keeps the source assignments.
  A linked or saved fixed wall carrying floating layers also opens on that
  grid. Fixed positions authored for the current design are saved and can be
  reset from Window position and size.
  Layer 1 is the back layer. Put a window in a higher layer to cover the ones
  behind it. Each separately fed LCD has its own window bounds and layers.
  Sample content shows the actual picture a source could carry, such as a
  football match, a whiteboard diagram or a departures board. Discovery room
  context or the template market selects a starting set. Choose a room or
  market manually when needed, and choose a sample for any assigned source.
  The sample follows that source wherever it appears.
  On a multi-display LCD array, the source span preview uses two opposite
  display corners to place one continuous picture across a rectangular area
  of the wall. Compare fit, crop and stretch at the captured input and display
  aspect ratios, with panel seams still visible. Closing the preview returns
  to the assigned feeds. The comparison stays outside the saved feed plan.
  Apply records the geometry, layers and sample choices in the brief and
  shared link. The exported elevation reads the same geometry and layers.
  Discard changes returns to the applied layout with the controls still open.
  The saved composition is a
  design drawing for review and commissioning.
- Four surfaces name the wall workflow — both readings of Home, the Templates
  page header and the builder page the entry opens onto — so the entry's name and
  the sentence saying how a design begins live once, in `lib/wallEntry.ts`
  (`WALL_ENTRY_NAME`, `WALL_ENTRY_INTRO`). They had drifted: the focused entry
  named a starting preset, the unguided Home card promised "answer four
  questions" — the wizard's narrowing step, not the screen the builder opens on
  — the Templates header named a builder and said nothing about the start, and
  the page a rep arrived on said "Video wall builder" while the card they
  followed said "Video wall designer". The unguided card keeps its
  own second sentence (that Wingman narrows the field to one recommendation),
  because that card is the one with room for the promise; the beginning it opens
  with is the shared one. A header action has no space for a sentence, so the
  Templates link carries it as its `title`, the way another compact surface
  hands over prose it cannot show. Add a surface by printing these two
  strings — not by writing another wording.
  The route's manifest entry is the pair of fields that legitimately differ, and
  the reason each one differs is written beside the name: `label` prints
  `WALL_ENTRY_NAME` in the page chrome (`.wingman-topbar-page-label`, the
  neighbourhood label beside the sidebar), so the name a rep followed is still on
  screen on arrival, while `navLabel` keeps the short form `Video Wall` the way
  every route's nav row shortens its page name (`Families`, `Compare`,
  `Catalogue`) — nothing renders it today, because the wall route is not in
  `consolidatedPrimaryNavKeys`. The guided reading of the builder keeps
  `Guided video wall wizard`, because that kicker names the mode and never
  appears beside the expert one: each reading renders its own header, so a rep
  sees one kicker or the other and never a page naming itself twice. Every
  instruction that sends a rep to this page from inside a project prints the
  entry's name too, in the sentence form `WALL_ENTRY_SENTENCE_NAME` ("the Video
  wall designer") so the article sales copy needs does not become a second
  casing to keep in step: the starting points the Discovery route offers,
  Discovery's wall handoff card, the survey photo review and the transport panel
  in the project record, the install cells the proposal and the template review
  both mount, and the validator's `survey-install-detail` fix line. They said `builder` — the page's working name in code, which no rep
  has ever read — and a rep who follows an instruction has to arrive at the
  thing it named. One link into the page keeps its own words, and that is settled
  rather than left open: Discovery's journey strip says `Open Video Wall`
  (`features/navigation/featureJourney.ts`) because the strip is a list of
  destinations and names the route rather than the way the manifest's `label`
  prints, and the page's chrome still prints that label on arrival. The strip's
  own rule lives in that module, in two classes. Three words name the route —
  `Discovery` for the Virtual Site Survey route, `Product Workspace` for the Products
  route, `Video Wall` for this one — and two name the work, because those entries
  offer what the rep gets rather than a page title: `product detail` is what the
  Product Positioning page's entries say (its `label` is `Product Positioning`,
  its eyebrow `Products / Positioning`), the same phrase `recommendations` offers
  to the Products route; `response` is what the Responses page's own nav row
  already says (`Build response`), singular, because the customer receives a
  response whatever the route is filed under. So
  `features/navigation/featureJourney.test.ts` holds all five against the
  manifest, and holds the two work words to a second fact — neither of the
  manifest's names for the route — which a route word need not satisfy (`Video
  Wall` is the wall route's own `navLabel`). That way the names answer the
  question here instead of living on as an aside in one route's rationale, which
  is where they were read before. `wallEntry`
  points at that rule beside the wall page's own naming rules, and the spec below
  rejects the one change that would undo its entry.
  `src/__tests__/wallEntryInstructions.test.ts` holds the rule to the source:
  the surfaces above print the shared sentence and none of them may write `wall
  builder` (the template review's validation panel is scanned for that without
  being required to print it, since it only decides whether the fix line or the
  cells stand), the manifest `label` a rep reads on arrival is asserted to
  be the same name, because renaming the entry would break every instruction at
  once, and the strip's entry is asserted to print the route's short name and
  never `WALL_ENTRY_NAME`, so aligning it fails instead of being a judgement
  call. Every half bites: reverting one link to the old words fails it, and so
  does naming the strip's entry the page's way.
- The handoff-required survey cells are display housing, run entry and
  termination. `wallSurveyGaps` checks those cells, and `wallDesignEvidence`
  records the result on the saved design. The builder shows the incomplete
  survey alert after a measurement, install detail, mount or survey review
  is recorded. A fresh design offers a pre-survey draft save while the
  transport table is available for entering the first details.
- An install cell holds a spoken note end to end. The surveyor says
  "panel in a 3-inch housing, the run enters through the floor box beside the
  desk, terminated on a keystone jack at the head end" at the display, so the
  cell has to carry a sentence and not a label. `DETAIL_TEXT_LIMIT`
  (`src/wingman2/lib/wallLinkDetail.ts`) is the one length — 240 characters —
  and every path into a cell reads it through `cleanDetailText`: the transport
  table's `maxLength`, `withWallLinkDetail`'s merge, the saved wall's
  `normalizeVideowallSummary`, the survey CSV, the photo read and the display
  mount, which had its own `slice(0, 60)` in two places. The cap was 60, which
  is shorter than the sentence a surveyor says, so a dictated note arrived cut
  in half — and the mount was cut at 60 even after the other three cells were
  widened, which is the shape of a limit copied rather than read. The cells
  still collapse to one line, because they are a column of the survey sheet and
  a box on the printed worksheet; a long value is kept whole, not wrapped into
  the CSV. `VideowallTransport` carries one compact capture per display row
  rather than one per cell, and the note lands in the cell the surveyor was last
  in (`voiceCell`, set on focus), falling back to the housing — the cell the
  display schedule prints first — because three microphones in a table row cost
  more than the row is worth while one control with a remembered cell does not.
  The note is appended, never assigned: `appendTranscriptNote` joins it under
  whatever was typed, so finishing a cell by voice cannot throw away the half
  that was typed. The gap-fix card on the proposal and template review pages
  renders this component too, and there each cell is its own row in a form, so
  the capture sits beside the cell it fills. The printed worksheet's detail box
  became a minimum height with a maximum width, because a recorded note printed
  into a fixed 13pt one-line box spilled out of the sheet that asked for it.
  `wallSurvey.test.ts` holds the round trip — a sentence survives the CSV it is
  printed on and the sheet it comes back as, and an oversized cell is still
  capped — and `VideowallTransport.test.tsx` holds the dictation target, that a
  spoken note joins the termination cell under the typed text and leaves the
  other cells alone.
- The guided view starts by asking which technology the wall uses — LCD, LED or
  projection. That choice precedes the saved-wall picker and the size, source,
  network, feed and layout questions. `wallWizardTechnologyPatch` clears answers
  that no longer apply when the technology changes; `wallWizardAnswers` derives
  the question sequence, and the feed/layout choices enforce the selected
  connection model's requirements, including multiview. Saved walls remain
  available as prefilled starting points after technology is chosen. The expert
  view keeps the same technology and connection rules in its room sections.
  `wallStartPresets` (`videowallDecision.ts`) are whole briefs (wall type, array,
  sources, layout, transport, panel size) named for what the wall does, and
  `wallStartPresetGroups` folds them into LCD/LED/projection for the shared
  `VideowallStartPresets` picker. The picker is a list of rows, not a grid of
  tiles: the wall's own drawing leads (`WallPresetGlyph` in
  `VideowallStartPresetRow.tsx`, drawn from `wallVisualLayout` so a 2 × 2 wall,
  an LED ribbon and a projector pair are told apart before the name is read),
  the name sits over the brief, and `wallStartPresetFacts` (size, windows,
  lead) fills three grid columns of its own, because twenty bordered cards of
  equal size read as twenty decisions while a value that starts at the same x
  on every row can be compared down the list — every wall and every fact is
  still on the page. The facts are chips there, and the glyph repeats what they
  say, so it stays `aria-hidden`. Each family carries its count on its band. The
  families and rows share the same picker. After the technology choice, the
  guided size page offers the relevant family and Expert offers all three.
  Both entry points show curated examples and saved briefs without filters.
  The layout and network steps remain available so the rep can adapt an
  example to the room.
  Each preset's `leadsTo` is read from the decision
  engine at import, so a wall cannot advertise an architecture its answers no
  longer reach, and `videowall-preset-<key>` is the walkthrough id. A test fails
  on a preset that names a market vertical, because the same wall has to be
  quotable for any customer. Adding a preset means adding it to the brief list
  only — the groups, facts and row all derive from it. The two
  custom LED walls are the placement pair: `led-floating-windows` (floating,
  4K30 sources) reaches NHD-150-RX, and `led-fixed-windows` (16 fixed X/Y
  windows) reaches NHD-600-TRX. Each option's own blockers point at the other
  — the 150 rejects a recalled fixed layout and the 600 rejects floating
  windows — so the picker must not offer a preset that answers both ways.
- The shell re-sizes every button in the page host — 28px tall,
  `.2rem`/`.55rem` padding, `.78rem` text — and that page-wide control rule
  outranks a plain class. The wizard's own controls (`vw-wizard-nav`,
  `vw-wizard-answer-list`, `vw-wizard-stages`) and its option and chip cards
  therefore declare their size behind `#root`: without it a step action, a
  Change button and a review-stage tab came back as 28-32px strips inside cards
  carrying 14-16px of padding. The stage rail is shared by both readings, so a
  fix there lands in both. The generic button texture in
  `wingman-route-overrides.css` — the rule that paints the dark 145deg gradient
  under `html[data-wingman-route] .wingman-page-host` — has to keep excluding
  the primary classes on both of its branches. Its `button[type="button"]`
  branch carries four `:not()` terms, which is what gives it enough specificity
  to beat the primary rule below it, so a primary button that still matched
  there lost its cyan fill and kept `color: #031317`: Settings' `Save document
  defaults` and the page's own Save read as greyed-out text on a dark pill,
  while the same class looked right on Templates, whose route rules win
  instead. Add a new primary-shaped class to both branches' exclusion lists, not
  just to the primary rule.
- A rep's own wall joins that picker: `wallStartingPoints.ts` saves the current
  answers to localStorage, one wall per brief keyed by a stable hash of the
  brief with the survey fields (`measuredRuns`, `linkDetails`, `surveyReview`)
  stripped, so another room's measurements never ride along and re-saving a wall
  moves its row to the front instead of duplicating it. The save and load paths
  both run `wallStartingPointBrief` — the one shape rule — or a wall's key would
  change between saving and the next visit; a stored entry that fails the
  builder's own validation is dropped. `wallStartPresetGroupsWithSaved` places
  the saved wall first in its family with `Saved ·` on the facts line; the
  remove action sits outside the row button (a control cannot nest in a button)
  and `wallStartPresetFrom` derives family and `leadsTo` for saved and shipped
  walls alike. The save action and the picker share one snapshot
  (`useWallStartingPoints` in `data/wallStartingPoints.ts` over
  `subscribeWallStartingPoints`), which is why a saved wall is already beside
  the shipped ones when the rep returns to the start; writes publish a new
  cached array so `useSyncExternalStore` sees a stable identity otherwise. The
  guided result's `Save as starting point` and the expert start panel write the
  same store, capped at six walls.
- Both views start with LCD, LED or projection. Size and sources are followed
  by the desired picture layout, the available network and the compatible feed.
  Saved and example walls are optional in both views. The network page explains
  the differences between local HDMI and NetworkHD 100, 500 and 600. A 500-series
  1GbE design can use the separate four-input NHD-0401-MV for preset multiview
  when the source count and composed output fit.
- LCD examples cover one source feeding internal tile mode, a composed
  multiview feed into tile mode, and a separate feed per display. LED examples
  cover a direct source, one prepared multiview feed, and up to four inputs
  on a compatible processor. Multiple input sockets require a model check
  for simultaneous composition. The direct examples carry the feed choice
  through a saved brief and share link. The LED transport schedule lists each
  source-to-processor link once. For a non-standard LED aspect ratio, verify
  the 500-series v2 timing and processor acceptance for native content, or
  confirm how the compositor fits the windows and how the processor maps them.
- A design remembers the card it started on: `wallStartingPointOrigin.ts` holds
  `{ key, label, brief }`, written by the builder's card pick (and only by it —
  a handoff, a shared link and Start again leave the design without one),
  `pickPreset` calling `wallStartingPointOrigin` and `restart` clearing it. The
  origin is page state, not a design answer (the saved wall carries it — see
  below), and a handoff or a shared link arrives without one. The
  card's answers are stored with it as the same brief `wallStartingPointBrief`
  produces, so drift is measured against the card rather than against the
  rep's memory of it, and `normalizeWallStartingPointOrigin` drops a rotted
  entry instead of measuring against a wall that never existed. The picker marks
  that wall on its key: `data-started="true"` on the row, an aqua inset edge on
  its left (see the videowall stylesheet) and a `Design starting point · ` prefix on the
  facts line. It is deliberately not `aria-pressed`: pressed means the answers
  still match the wall exactly, and a rep coming back to the start is asking
  which wall this design came from, which a changed answer does not undo. A
  saved wall is marked the same way, reading `Design starting point · Saved · ` because
  both facts are true. Drift is per
  answer, not per model field (`driftFields`), because a rep changed "the
  layout", not `layout` plus `windows` plus `customMode`; the field table is the
  only place to add an answer, and it quotes the builder's own words. The
  survey fields are not answers — measuring a cable never adds a change.
  `WallStartingPointOriginNote` is the one panel, rendered in the expert start
  panel under the picker (the builder passes `startingPoint` into
  `VideowallExpertReview`, which hands the key on to the picker): the card
  in a lead line, one sentence with the count, and the changed answers behind a
  disclosure with the card's value struck through. The card belongs to the
  design, so the wording also fits work reopened from a draft. Its count is deliberately no
  live region — the save confirmation owns the status role, and two of them made
  `getByRole("status")` ambiguous. No origin, no panel: a wall answered from
  scratch is its own starting point. The saved wall carries it too:
  `wallDesignEvidence` stores `startingPoint` in the summary, so the project
  record and the proposal can say where the design began after the builder is
  gone (a handoff, a shared link and Start again save `null`), and
  `restoreVideowallDraft` returns it so a redesign on a later visit saves the
  card it kept rather than erasing it.
  `wallStartingPointFromSummary` reads it back off the stored summary — pass
  `project.videowall.summary` / `videoWall.summary`, not the wrapper, or the
  record silently disappears — and `wallStartingPointRecordText` is the one
  sentence all three surfaces print (`Started from <card>. N answers changed:
  Sources: 3 → 4.`), with `No answers changed from the card.` when nothing
  moved. `WallTransportReview` prints it at the top of the project's Wall
  transport panel as `data-wall-starting-point="<card key>"`, and both proposal
  exports print it in the Display Schedule beside the elevation, so an adjusted
  wall cannot be presented as the card the customer was shown. It is a record,
  not a warning: nothing blocks on drift, and a wall with no card prints no line.
- The brief list has to reach the whole option catalogue, not just the popular
  walls: `assessVideowallOptions(defaultWallRequirements)` is the product list,
  and a test fails when a catalogued option is the recommendation for no shipped
  preset. Each LCD card is a distinct architecture (local matrix, dedicated wall
  processor, 500-series encoders, 150 multiview, 500 + multiview stage, 600
  SDVoE), which is why there is a card per option rather than one per wall shape.
  An array used on a card belongs in `videowallPanelPresets` too, or the guided
  size step shows no selected chip for the wall the rep just picked.
- The Simplified recommendation starts with the selected equipment. Signal
  path, design rationale, ordering checks and endpoint requirements open on
  demand. A viable alternative appears once, in its own disclosure. The Expert
  options band uses `VideowallOptionsList` to show the tested field and explain
  why designs were ruled out. A rep is choosing between WyreStorm ranges before
  part numbers — `wallProductRanges` (`wallRanges.ts`) says what the 100, 500
  and 600 series and a local HDMI rack each answer, every row repeats its own
  range's sentence, and `wallRangesInPlay` keys only the ranges the catalogue
  covers. `wallOptionRangeKey` files an id by what it transports: the 500 +
  multiview stage stays 500, while `NHD-0401-MV` is a local HDMI multiviewer, so
  an NHD- SKU is not the test for a networked design. Expert offers build chips
  for the selected design (`wallVariants.ts`). Both NetworkHD 500 designs default
  to the Lite pair, NHD-500-E-TX and NHD-500-E-RX. Choose the full pair for
  USB/KVM, encoder analogue audio input, decoder analogue audio output, HDMI
  loop-out or SFP. Lite already provides balanced audio de-embedding at the
  encoder and RS-232 at the decoder. The 600 designs offer copper or fibre.
  `wallOptionWithVariant` swaps the schedule SKUs and adds the build's check
  while retaining the architecture id. The builder owns `variantId` (state, not the brief),
  passes the built option downstream so the verdict's equipment and checks
  follow it, names the build on the verdict, and clears it when the design or an
  answer changes — a build belongs to the answers it was chosen for. It rides in
  the draft and the saved summary as `selectedVariantId`. Older 500 records
  used an empty id for the full pair, so restoring one resolves it to `full`.
  A shared link's `?pick=` names the architecture.
- A projection screen can be several projectors: `WallRequirements.projectors`
  (bounded by `MAX_WALL_PROJECTORS`) is read through `wallProjectorCount`, and
  the units sit side by side carrying one canvas, a slice each. The canvas is as
  wide as the images together, `wallPhysicalSize` sizes the screen from the same
  images, and each projector gets its own transport link (`Projector 1`,
  `Projector 2`) and its own display-schedule row with the slice it carries — a
  composed design with one output is blocked rather than advertised, because it
  cannot give a pair their own halves. The `projector-pair` preset is that
  wall: two 86 in projectors, one 32:9 canvas, two sources switched into a local
  matrix that splits the selected picture across two outputs, so the card reads
  `Local matrix`. Its copy says the blend overlap is confirmed at survey; the
  model records a measured one and never assumes a blend region. One screen
  carrying several images has to draw as several images:
  `wallVisualLayout.projectorSlices` splits the wall at
  `WallRequirements.projectorSplits` (equal fractions until a rep moves one) with
  a `P1`/`P2` label, and both renderers — `wallElevationSvg`
  for the proposal, the worksheet and the DOCX raster, and `VideowallVisual` for
  the builder — draw the same amber dashed seam on every interior boundary with
  each image's chip in its own top corner. The seam is drawn after the windows,
  so a composed window crossing the split still shows where one image ends. A
  slice list is empty for a single projector, an LED canvas and an LCD array, so
  the drawing never invents a surface boundary; add the print parts to the
  `print-color-adjust` list in `proposalExport.ts` when you name a new one.
- A measured overlap replaces that seam with the band the images share.
  `WallRequirements.blendOverlapMm` is read through `wallBlendOverlapMm` (bounded
  by `MAX_BLEND_OVERLAP_MM`, and 0 unless `wallProjectorCount` says the screen is
  divided), and becomes `wallVisualLayout.projectorBlends` — one entry per
  interior boundary, centred on it because each image runs half the overlap past
  the point where they meet, capped at a fifth of the narrower of the two images
  so a mistyped figure cannot swallow the slice it is drawn in. Both renderers draw the same band and
  label it (`60 mm blend`) in place of the seam, and `normalizeWallDesignMetadata`
  drops a stored overlap once the wall is one image, like the rest of the design
  metadata. Nothing derives an overlap: an unmeasured screen keeps the seam and
  says so, and `VideowallSizeFields` is where the rep records one. The figure is a
  site measurement, so  `wallStartingPointBrief` and the link's `SURVEY_KEYS`
  leave it out — neither a starting point nor a shared address carries another
  room's blend.
- The seam is the control for an unequal pair. `WallRequirements.projectorSplits`
  holds one boundary per interior edge as a fraction of the screen width, read
  through `wallProjectorSplits`: it falls back to the equal split, keeps every
  image at `MIN_PROJECTOR_IMAGE_SHARE`, and rounds to four decimals because the
  wall, a saved card and a link token all compare these fractions for equality.
  A value that is not a fraction at all (a hand-edited link) falls back to the
  equal split rather than being pinned to an edge. `VideowallVisual` draws the
  handle on each boundary — a `slider` named for the two projectors it separates,
  dragged with the pointer and nudged with the arrow keys (5% with shift) — and
  writes the whole array through `onRequirementsChange`, so the print path and
  the builder read one boundary. It is a design answer, not a survey figure: it
  rides in the brief, a saved starting point and a link, unlike the survey
  fields. An equal split is stored as nothing (`normalizeWallDesignMetadata`
  drops it), so a symmetric wall's link stays as short as it was. The drawing
  says the shares it is drawing (`imageSharesLabel`, `42% / 58%`) in the meta
  line and in the printed caption, because a seam a rep moved has to be legible
  to the person reading the proposal; `VideowallSizeFields` points at the
  control from the projector step.
- The guided result is read one pass at a time, not as one long page:
  `wallReviewStages` in `videowallWizard.ts` is the order (design, wall,
  transport), `wallReviewStageStatuses` is the one-line status under each
  name, and `VideowallWizard` renders only the selected pass. The save actions
  sit in the command bar above the pass so they never need scrolling, the
  transport table belongs to its own pass rather than the size step, and the
  survey alert's button jumps to it. Adding a pass means adding it to the lib
  list (with its status) so the wizard and its tests see the same order. The
  expert builder reads the same passes: `VideowallExpertReview` renders the
  shared `VideowallReviewStages` rail and one pass at a time, so its questions,
  elevation and transport table no longer stack into one page, and both views
  show the same per-stage status lines. Move the shared review chrome there,
  not into either view, or the two readings drift apart; the expert component
  also keeps the page entry under the 400-line architecture budget.
- In Expert, `wallDesignBands` owns the order and the forward and back actions.
  Select the wall type, then work through size and sources, picture layout,
  network and connection. Recommendation and comparison have their own
  pages. The drawing and transport remain separate review passes with their
  existing shared addresses.
- The guided questions run wall type, size, sources, picture layout, network provision, feeding,
  layout, design and must-haves, one question a screen. The wall's type is asked
  first because it decides which sizing, feed and layout choices exist — a
  projection screen has projectors and a blend, an LED canvas has a resolution
  and pixel pitch, and only an LCD wall can be fed a panel at a time. Network provision
  comes before the feed path, because selecting an existing network or adding
  switches determines how the picture can travel. The feed choices then reflect
  the wall and its network. The connection model controls how the wall receives
  its picture. A single-picture feed gives a tiled wall one picture to spread
  across its panels. A separately selected multiview feed can compose multiple
  sources into that picture. Both builders read the recorded feed, source count
  and timing to offer supported layouts, and the recommendation uses that same
  feed. If an earlier layout has become incompatible, it stays visible as an
  open decision until revised. With **Do not use AVoIP**, the feed choices offer local
  switching, per-panel matrix outputs and the local HDMI multiviewer as
  applicable. Picking a feed preserves that answer. Network-dependent designs
  remain ruled out in the catalogue comparison, and the result's suggested
  changes keep the exclusion. When the captured sources or panel feeds exceed
  the fixed local matrices' eight-input / twelve-output ceiling, the network
  step says so and, where a 1GbE design survives, offers that AVoIP recovery;
  the blocked result repeats the ceiling. A custom chassis is a card-level
  design outside the fixed-matrix sizing. The drawing is a reading of those answers rather than a
  question of its own, so it has a screen instead of stacking under the size
  controls that produced it, and the transport table belongs to the result's
  survey pass rather than to a question screen.
  `wallFeeding.ts` owns that question, and its models are the
  application the decision engine already reads rather than a field beside it:
  one canvas with the panels tiling it is `lcd-loop`, a feed per panel is
  `lcd-direct` with the independent layout, a feed per group is `lcd-grouped`,
  and a blend is a projection wall with more than one projector. The screen
  therefore confirms a build as often as it chooses one, and it cannot disagree
  with the recommendation. A model the design has no room for is left out
  rather than offered as a control that writes nothing: an LED canvas here is
  one processor input, and `wallFeedingPanelNote` says what a cabinet-by-
  cabinet feed actually is. Choosing a composed model drops an independent
  layout with it, the rule the wall-type question already keeps, and a wall
  already built that way writes nothing. The feed path — scaling matrix switch,
  AVoIP decoder, NHD-150-RX, NHD-600-TRX, NHD-500 for a custom canvas, or a feed
  per panel — writes the transport the location question already reads, so each
  path changes the recommendation instead of only advising; `wallFeedPathKeyFor`
  reads it back from the design (1GbE with one window is a plain decoder, with
  more it is the 150 series) and `wallFeedingChecks` falls back to a path the
  chosen model offers, since a per-panel wall cannot be fed by the 600 series.
  Each choice prints what it commits the rep to, and the blend's line puts the
  work on the content — authored at the blended resolution with its overlap,
  like any single source across a non-standard aspect ratio — not only on the
  projectors. Steps are addressed by name inside the wizard (`STEP`, built from
  `wallWizardSteps`), so inserting a question renumbers no literal, and the
  answer joins `wallWizardAnswers` between the size and the layout, which is
  what both readings print for it.
- The verdict answers before it argues: `VideowallVerdict` puts the signal-path
  sentence under the summary of the design it recommends, keeps `Why this meets
  the need` as one column, and closes `Confirm before ordering` behind
  `vw-builder-checks-details` with its count on the line. Those checks are
  worked through at ordering time, so six of them open beside the reasons made
  the decision a reading exercise; the folded line still says how many there
  are, and the manufacturer references and their research date travel with
  them.
- Which pass was on screen is view state, not design evidence: `wallReviewPass.ts`
  keeps it in localStorage beside the wall draft, and `VideoWallPage` owns it so
  both readings render the same pass and a click writes it once. Saving,
  reloading or coming back from the proposal therefore reopens the same pass,
  while a handoff, a preset pick or Start again returns to the design. Reloading
  the guided view only lands on the pass because
  `restoreVideowallDraft(...).restored` reopens the result for a saved wall; an
  empty builder still starts at the presets.
- The same pass also rides in the URL as `?pass=<stage>`: the page keeps the
  address bar on the pass being read with a `replace` navigation, so a reload
  restores it without storage and copying the address shares the reading. A
  link's pass outranks the stored one (and a handoff still opens the design);
  the opening pass is dropped from the address rather than written, and a value
  that names no stage is ignored and cleaned away. Because the rail belongs to
  the expert reading, a link naming a pass opens that view once even where the
  device last chose the focused one — the switch is one-shot, so the rep can go
  back to Focused view without the link pulling them out again.
- The address also names the wall: `?wall=<token>` (`wallLink.ts`) is written on
  every answer change with the same `replace` navigation as the pass, so a
  copied builder link opens the sender's design instead of whatever the
  recipient was last editing. The token is the starting-point brief
  (`wallStartingPointBrief`: answers only, survey stripped) diffed against
  the link defaults, JSON'd, base64url'd under a `1.` version. An omitted
  LED canvas width or height still means 3840 or 1080 respectively in a version 1
  link. The encoder writes both dimensions for the new starting canvas. The token keeps its keys sorted so the same wall always encodes the same way. The default wall is
  written too — a link that dropped it is exactly how a shared pass came to open
  someone else's draft. `wallLinkBrief` reads a token back through
  `startingPointRequirements`, so a hand-edited or later-version token is
  ignored rather than half-applied; `restoreVideowallDraft(handoff, shared)`
  ranks a handoff above a link (a fresh handoff arrives in the visit that
  replaced the address) and a link above the project and local draft. A link
  makes `restored` true, so the focused view opens the result rather than the
  preset picker, and both readings print `videowall-shared-wall` saying the wall
  arrived with the link. That banner is `wallSharedLinkNote(requirements)`, and
  it names the wall it describes — the array and `wallPhysicalSize(...).basis` —
  because a rep opening someone else's answers needs to know what they are in
  front of, and the phrase has to be the one the copy confirmation and the
  pasted line quote or the same wall reads two ways. The handoff banners are
  held to the same rule: `wallHandoffDisplay(requirements)` is that same array
  and `basis` phrase inside `wallHandoffNote(handoff, requirements)`, the one
  sentence both readings print, so a wall that arrived from another room's
  Discovery answers or from a template reads like one that arrived in a link
  instead of only saying where it came from. A Discovery handoff also names the
  room the answers were captured for: `discoveryVideoWallHandoff(answers,
  projectName)` carries it on `VideoWallHandoff.projectName` (from the saved
  project, else the draft — a capture nobody named carries none rather than
  "Unnamed discovery"), and `wallHandoffOrigin(handoff)` composes the recorded
  phrase, `Discovery: LCD wall, single canvas (Boardroom wall)`. The banner and
  the saved wall's evidence `origin` both read that one function, and the label
  keeps naming only the wall behaviour. The focused reading shows that note
  in its `videowall-wizard-result`, not on a capture step: a handoff opens the
  wizard at its result, so a note under step one is a note nobody reads.
  Measured runs, install cells
  and the photo review are never in a link: they belong to one room.
- The builder says which copy of the wall is current without being asked. The
  autosave hook returns the stamp it wrote (`rememberVideowallDraft` returns it,
  `storedVideowallDraftUpdatedAt` reads it back for the first paint) and
  `wallDraftStatus({ draftSavedAt, projectSavedAt })` compares it with the active
  project's `videowall.savedAt`: a newer draft prints one line naming both facts
  (a reload is safe, the project copy is behind), an absent project wall says so
  instead, and a draft at or behind the save prints nothing. Equal is not behind
  because saving writes the draft and the project together. It is a note rather
  than a live region — the save confirmation owns `role="status"` — and
  `WallDraftStatusNote` reads the project time itself so the page entry stays
  under its 400-line allowance. Both readings mount it beside the shared-link
  note, which answers the same question.
  The project's Wall transport panel prints the same sentence above the saved
  wall's links, so a rep reading the record knows the builder holds newer work
  without opening it, and the sentence ends in a `Continue in the video wall
  designer` link (`WALL_ENTRY_SENTENCE_NAME`, so the record and the page it
  opens name one thing): the rep reading it is the one who can save that work, so it resumes the
  design instead of starting one. That link names its project
  (`wallResumeUrl` writes `?project=<id>`) rather than pointing at the bare
  builder, because a bare link reopens whichever draft in this browser was
  edited last: `restoreVideowallDraft(handoff, shared, scopedProjectId)` honours
  the scope — a draft whose `projectId` names another project is that project's
  work however new it is — and only when the scope names the project the builder
  is reading anyway, so a stale or hand-edited id borrows nobody's copy. The
  saved survey's photo review offers the same scoped link from the project
  record, so finishing a survey cannot reopen another room's draft. The
  remaining bare builder addresses (`Copy link`, the dashboard card) still open
  whatever this browser holds, which is what "the wall I was editing" means.
  That panel
  asks about one named project, so it passes
  `projectId` and `draftProjectId` and the rule stays silent unless the draft
  names that same project — another project's wall in progress is not this one
  falling behind, and a draft that names nobody cannot be claimed. The owner is
  written by `rememberVideowallDraft` (the active project at the time of the
  edit) and read through `storedVideowallDraft`, so the builder's own note, which
  passes no project id, keeps comparing the draft with whatever project is
  active.
- `Copy link` in the builder's action bar copies that address instead of asking a
  rep to think of the address bar: `wallShareSearch` composes the three rules
  that own a half — `wallLinkSearch`, `wallReviewPassSearch`, `wallPickSearch`
  — so the link carries the wall, the pass and the rep's chosen design and
  keeps every unrelated parameter. The clipboard gets `wallShareClipboard`: one
  line naming the project the wall belongs to (or "New video wall" before it has
  one), the display the design is built on, the review panel the link opens and
  the absolute address, so a paste into chat explains itself instead of arriving
  as a bare URL. The display phrase is `wallPhysicalSize(...).basis` — the same
  one the proposal's mounting line quotes — so an LCD array says "55 in panels",
  an LED canvas its pixel pitch and a projector pair the image each one throws;
  the helper reads the wall's own `panelDiagonalInches`, so the sentence names
  the size the design carries rather than a house default. The confirmation
  in the builder is `wallShareNote` — the array, the source count, the same
  `basis` display phrase the pasted line quotes (so the confirmation and the
  clipboard cannot name the wall differently) and the pass
  named in prose (`wallSharePassName`, which strips the rail's article), the
  chosen design when there is one, plus the fact that the survey stays with the
  room. A browser that refuses the clipboard says so (`WALL_SHARE_COPY_FAILED`)
  rather than looking as though the link copied. Both readings mount the action,
  so a rep in the focused result can share without switching views. Each review
  pass carries it too: `VideowallReviewNav` takes `onCopy`/`copyLabel`, and the
  expert review names the action for the pass on screen (`Copy link to the
  transport and survey pass`) because three buttons all reading "Copy link" are
  interchangeable to a screen reader. The builder owns the pass as state,
  remembers it (`rememberWallReviewPass`) and writes the wall, the pass and the
  pick into the address with one `wallShareSearch` replace navigation, so the
  pass action, a reload and a pasted address all open the same reading. A link
  naming a pass opens the rail once even where the device last chose the focused
  view, and `restoreVideowallDraft(handoff, shared)` ranks a handoff above a
  link and a link above the project and local draft — opening the recipient's
  own draft instead is what the link exists to prevent.
- A rep who reads the field and picks another architecture is sending that
  wall, so the choice rides in the link as `?pick=<option id>`
  (`wallPick.ts`) — beside the answers, never inside them. The token stays the
  brief (what the wall has to do) while the pick says which catalogue design
  answers it, so a recipient's own catalogue decides whether the id still
  names a design: `wallPickedOption` is the one rule for honouring a pick, and
  it drops one these answers do not reach (unknown id, or a design with
  blockers) rather than opening a wall the picker would refuse. The
  recommendation is the absence of a pick, not an id, so choosing Wingman's own
  design again clears the param and the link keeps following the catalogue.
  A link's pick outranks the draft's stored selection, because the sender chose
  it; changing any answer clears both, since the choice belongs to the answers
  that were on screen when it was made.
- A saved wall records its owner: `StoredVideowallSummary.projectId` (rewritten
  when a project is copied) and `templateId` when the design started from a
  room template. `saveVideowallToProject` writes both — taking the template from
  the builder's handoff (`VideoWallHandoff.templateId`), else the wall's
  previous save, else the project's room model — and the codec preserves them.
  The project codec backfills both on load from the record's own facts (project
  id, and the room model's `sourceTemplateId`) when a wall predates the fields,
  and never overwrites a recorded value. `savedTemplateWall` therefore reads
  the recorded `templateId` only — there is no room-model fallback left to
  guess with — and orders by the wall's own `savedAt`; that is the wall a
  template's proposal export quotes.
- The elevation stands the wall on its mounting height. `mountingHeightMm` on
  `WallRequirements` (default `DEFAULT_MOUNTING_HEIGHT_MM`, 900 mm) lifts the
  wall's bottom edge off the floor and `wallElevationGeometry` dimensions the
  gap as `mounting-height`; 0 is a floor-standing wall and draws no gap. The
  floor level is measured from the wall's bottom edge, not the frame bottom —
  a filled source's crop overhang reaches below the wall — so the width
  dimensions and the scale figure both sit below the floor, and the
  wall-height dimension's lane carries the mounting span because the two
  never overlap.
- A composed window plan can be mistaken for the wall's own tiling: four
  windows on a 3 × 3 array cover 1.5 panels each, and filled window blocks read
  as a 2 × 2 wall. So the array stays the drawing's subject — the window tint is
  light and dashed (content, not a screen), the panel seam is drawn over the
  windows at the gutter width (`bezel`), and panel numbers are bright with a
  dark halo. `wallVisualLayout` says the array in words too: `arrayLabel`
  carries the panel count and `canvasCaption` names the panels the windows are
  composed across. The builder, its previews and the printed elevation all read
  the same layout, so `wallElevationSvg` makes the same three choices.  The drawing's two type sizes are explained by one list, `wallElevationKey`
  (small numbers are panels, large numbers the source each window carries): the
  builder renders it as the `vw-wall-key` chips under the elevation, the printed
  proposal HTML as `data-wall-key-list` chips between the drawing and its
  caption, the survey worksheet (`wallSurveyWorksheet.ts`) as the same
  `data-wall-key-list` row in the sheet's own styles inside its figure, and Word
  as a `Drawing key:` line after the image. The sheet is the copy a surveyor
  reads away from the screen, so it cannot be the one printout that leaves its
  two type sizes unexplained. The list drops the
  panel entry whenever the drawing draws no panel numbers (a canvas, a screen or
  an array over twelve), so no output promises a number it does not draw; change
  the wording or the condition there, never in one consumer.
- `application: "lcd-grouped"` drives the displays on `displayFeeds` outputs,
  each driving one display or a looped group of them: the third LCD answer
  between `lcd-direct` (a feed per panel) and `lcd-loop` (one canvas).
  `wallDisplayFeeds` starts from whole rows (a loop follows the physical rows),
  merges neighbouring rows for fewer feeds and splits a row down its columns
  for more, so every group stays rectangular and its slice of the canvas is a
  real crop; unset falls back to one feed per row. Transport quotes one
  `feed-<n>` head-end link per feed plus `display-<panel>` loop hops inside it,
  which is why the display schedule prints one row per feed and looks its cable
  up by link id instead of row position. `wallCanvasPlan` sizes the canvas on
  the largest feed, not the array, because one feed has to fit one output.
- The transport table displays the uncompressed 24-bit active picture rate.
  Ethernet traffic depends on the selected endpoints and their stream modes.
  NetworkHD 600 uses SDVoE over 10GbE. Standard 1080p and 4K timings within its
  documented modes clear the endpoint timing check. BlueRiver sends supported
  video uncompressed when it fits and engages light inline compression when
  required. Verify custom timings, optics, cable lengths and shared uplink
  traffic separately. The Glossary and Guru read the codec references from
  [the AV standards data](../data/av-standards.json).
  [SDVoE specifications](https://sdvoe.org/technology/specifications/)
  [Semtech BlueRiver compression Q&A](https://blog.semtech.com/discovering-the-blueriver-asic-webinar)
  [NHD-600-TRX specifications](https://www.wyrestorm.com/product/nhd-600-trx/)
  When the design
  recommends NetworkHD 500, its standard 1080p and 4K timings use the published
  JPEG 2000 encoding ceiling of 850 Mbps per stream for both 500-E and full
  500 v2 on the 1GbE links. The
  multiview option decodes those streams before its local HDMI composition
  stage. Check custom timings, total uplink traffic and the measured cable
  run separately. WyreStorm specifies 4K60 8-bit 4:4:4 and 4K60 HDR in 4:2:2,
  with 4 ms passthrough and one to two frames in scaler or video-wall mode.
  [500-E specifications](https://www.wyrestorm.com/global/product/nhd-500-e/)
  [500 v2 specifications](https://www.wyrestorm.com/global/product/nhd-500-tx-rx-v2/)
- A run over its limit is marked on the elevation where the cable lands: the
  panel that link feeds, or the whole surface when the wall is one canvas, drawn
  with its measured run and limit. `VideowallVisual` reads them from
  `wallTransportPlan(requirements).allLinks`, so the drawing and the transport
  table cannot disagree, and only `limit` links are marked — a link exactly on
  its limit is a warning, not a breach. A source run is off the wall, so it is
  named in the meta line only. The tag stays inside the cell it marks (its type
  shrinks on a dense array) and sits below the panel number's corner.
- The transport table fixes an over-limit run where it reports it. The status
  cell of every `limit` row carries a one-tap cable change —
  `applyWallTransportFix(requirements, link.id)` behind
  `onRequirementsChange` — so a rep does not leave the table to make the design
  fit. Every fix the design can cost is fibre: an HDMI-to-fibre extender for a
  passive run, a 10GbE optical link where the cable was already Ethernet, and
  extra regenerated segments past one fibre span. `wallTransportFixLabel` is the
  one wording, read by that button and by `ProposalWallGate`, so the surface that
  blocks the export and the one that clears it name the same action. The fix
  changes the cable only: the measured run stays exactly the length the rep
  surveyed, which is why the requirement must reach the table (`requirements`)
  and a design whose caller cannot keep the change gets no button.
- The proposal's mapping pair carries `wallMappingRecommendation`: the captured
  window count decides fit (several windows must keep every feed whole) or
  fill (one window runs to the wall's edge). Its printed costs come from
  `wallMappingCosts`, so the recommendation, the two drawings and the warning
  cannot disagree about the pixels, and both exports compute it from the wall
  requirements rather than from the preview asset.
- The mapping warning's one-tap fixes live in `wallMappingFixes`
  (`wallElevation.ts`) and only an LED canvas qualifies: its shape is
  programmed pixels, while an LCD array's shape is its panels and a projector's
  is its screen. The canvas snap trims the edge the fitted source never
  reaches (never adds cabinets); the source snap sets `sourceCustom` to the
  canvas size and leaves the wall untouched. A fix is offered only if it leaves
  `wallElevationOverlay` null, so a rounding step cannot return a "fixed"
  design that still mismatches.
- The worksheet photo reader takes a batch. `readWallSurveyPhotos` runs each
  photo through the same single-photo check, merges rows with the later photo
  winning a duplicate link, and unions the unread ids into one list to type; a
  failed photo is named without discarding the rest, and only a batch where
  every photo fails rejects.

- The guided result's finish actions state their blocker instead of sitting
  disabled. Saving needs a selected design, `VideowallOptionsList` refuses a row
  whose `blockers` are non-empty, and a wall whose every design needs a change
  therefore ended the walk with three unclickable buttons and no sentence — the
  dead end was not a missing step but an unexplained one. The footer now names
  which condition is missing (nothing selected, or a design needing N changes)
  and carries the one action that clears it: `onSelect` on the recommended
  design, or `onApply` on the selected one, which is the same call the verdict's
  own action makes. The layout step stops being choice-only for the same reason:
  every card advanced, so a rep who was happy with the layout on screen had no
  action that kept it, and "Keep this layout and continue" is that action.
