import type { TemplateMarketStory } from "./templateMarketStories";

function story(requirement: string, situation: string, roomInUse: string[], successLooksLike: string[], customerDecisions: string[]): TemplateMarketStory {
  return { requirement, situation, roomInUse, successLooksLike, customerDecisions };
}

export const COVERAGE_MARKET_STORIES: Record<string, TemplateMarketStory> = {
  "energy-operations-dashboard-matrix": story(
    "We need operators to compare production, maintenance and weather dashboards on four screens without putting our process controls on the AV system.",
    "The current shift review relies on one desktop and printed summaries. The clean review room needs shared visibility of authorised workstation outputs while control and alarms stay independent.",
    ["At handover, the operator selects the approved production dashboard.", "Maintenance and weather feeds are placed beside the production picture.", "The team records decisions in its approved operational systems before ending the review."],
    ["All four screens show the nominated advisory content.", "Small dashboard text remains readable from every review seat.", "Changing an AV route has no effect on process control or alarms."],
    ["Which workstation outputs may be displayed and who can select routes?", "What operating hours, recovery procedure and dashboard viewing distances apply?"]),
  "engineering-collaboration-hdbaset": story(
    "We need engineers to share a drawing or model from a workstation or a guest laptop on one large display, and to join remote design reviews from the same room.",
    "Design reviews today happen around one laptop screen, so nobody past the front row can read the detail and remote engineers see nothing. Drawings need to be read at full size in a room outside the process area, with a clear line between review and permit approval.",
    ["An engineer opens the current drawing on the workstation and shows it at full size.", "A visiting engineer connects a laptop by USB-C and shares a model view.", "Remote reviewers join through the room bar and hear the discussion.", "The lead closes the review and the display returns to its standby source."],
    ["Drawing detail is readable from the furthest seat.", "Guest laptops share without unplugging the room system.", "Remote reviewers see and hear the room.", "Process control, permit and drawing-control systems stay separate."],
    ["Which drawing and model systems may be shown, and how is confidential material handled?", "What display size and resolution does the room need for the work it reviews?", "Which conferencing platform and licence does the site use?"]),
  "energy-training-review-matrix": story(
    "We need trainers to compare simulated plant behaviour and teaching content across three displays while keeping training equipment isolated from live operational controls.",
    "Trainees currently alternate between one projected picture and their own notes. The planned training room needs simultaneous instructor and simulation views without any route to live plant control.",
    ["The instructor loads a supervised exercise on the simulation workstation.", "Teaching material and the simulated result are shown side by side.", "The instructor uses the confidence display to review the next exercise before group discussion."],
    ["Each display can show its nominated training source independently.", "Simulation labels are readable at the furthest trainee position.", "AV switching never creates a connection to live operational controls."],
    ["Which simulation and instructor outputs must be viewed simultaneously?", "How will training isolation, content access and instructor controls be verified?"]),
  "energy-visitor-information-matrix": story(
    "We need four visitor screens to show approved site information and silent safety-induction media while formal induction and emergency communication remain on their existing systems.",
    "Visitors currently gather around reception notices and ask staff for directions. The reception upgrade should repeat clear approved content without exposing operational dashboards or implying induction completion.",
    ["Reception starts the authorised information and induction players.", "Staff select the appropriate feed for the entrance and waiting positions.", "Visitors complete their required induction through the established supervised process."],
    ["All four positions show legible and approved visitor content.", "Staff can update content without accessing the operational network.", "Screens do not obscure emergency notices or replace mandatory induction."],
    ["Who approves content and how are expired notices removed?", "What languages, accessibility formats and opening-hour controls are required?"]),
  "manufacturing-production-status-matrix": story(
    "We need four work-area screens showing approved production and quality information, with AV equipment kept separate from machinery, safety circuits and the plant control network.",
    "Supervisors currently circulate printed targets and call teams to a single workstation. The production floor needs shared read-only information at protected positions with suitable environmental controls.",
    ["A supervisor opens the authorised throughput and quality dashboards.", "Each work-area display is assigned the relevant approved feed.", "The team reviews exceptions through its existing production management system."],
    ["Targets and quality notices are readable from the nominated positions.", "Display enclosures withstand the measured site environment.", "AV routing has no influence on machine operation or safety."],
    ["Where can screens be mounted without obstructing work or vehicle routes?", "Who authorises dashboard outputs and what environmental protection is needed?"]),
  "manufacturing-shift-training-hdbaset": story(
    "We need supervisors to deliver shift handover and safety training from a PC or visiting laptop on one clear screen in an enclosed factory briefing room.",
    "Training currently takes place beside noisy production areas with inconsistent laptop connections. The enclosed room should make instructions readable and speech understandable without replacing approved training records.",
    ["The supervisor starts the approved shift or training material on the room PC.", "A visiting trainer selects the laptop connection for a demonstration.", "The supervisor completes attendance and competency records in the approved system."],
    ["Every trainee can read the displayed instructions.", "Speech and programme audio remain clear despite nearby factory noise.", "Source selection is simple enough for shift supervisors to operate."],
    ["How many staff attend and what accessible formats are needed?", "What background-noise isolation and approved guest-device policy apply?"]),
  "manufacturing-quality-review-matrix": story(
    "We need engineering and quality staff to compare inspection images, drawings and guest reference material on three review screens while measurements remain on validated instruments.",
    "Reviewers currently crowd around an inspection workstation and pass printed drawings between seats. A dedicated clean room should make comparison easier without treating an AV screen as a calibrated metrology device.",
    ["The quality lead opens the authorised inspection output.", "Engineering drawings and client reference material are routed alongside it.", "Decisions are documented against the original validated measurement records."],
    ["All three nominated views can be compared independently.", "Drawing labels and inspection detail are readable at the agreed distance.", "The measurement authority remains with the validated inspection system."],
    ["Which resolution, text size and viewing distances must the review chain support?", "Are any colour-critical or metrology outputs required to bypass AV routing?"]),
  "logistics-dispatch-information-matrix": story(
    "We need six screens to repeat approved dock allocation, queue and shift information for warehouse teams and drivers without connecting AV hardware to safety or vehicle controls.",
    "Dispatch staff currently repeat status updates by telephone and handwritten boards. The office and protected waiting positions need consistent information from authorised outputs with clear content ownership.",
    ["Dispatch opens the approved dock and queue information feeds.", "The operator selects relevant content for each office or waiting display.", "Staff update queue and allocation records through the existing logistics system."],
    ["Drivers and warehouse teams see legible current information.", "Displays stay clear of vehicle paths and access routes.", "A display fault does not affect dock operation or emergency communication."],
    ["Which information may be displayed publicly and who owns updates?", "Which positions are within the cable allowance and need protective enclosures?"]),
  "sports-coaching-analysis-matrix": story(
    "We need coaches to compare match footage and performance analysis on two screens so the whole team can discuss the same moments without crowding around a laptop.",
    "Coaching reviews currently alternate between clips and analysis on one small display. The proposed room should present both together while retaining control over participant information and footage permissions.",
    ["The coach selects an approved match clip for the first screen.", "The analysis workstation supplies the comparison view on the second screen.", "A guest coach switches to a presentation before the team agrees its follow-up actions."],
    ["Both nominated pictures can be viewed independently.", "Analysis annotations remain readable from all team seats.", "Playback audio is clear and participant information stays protected."],
    ["Which footage formats and analysis tools are used?", "Who may access participant records and which simultaneous views are essential?"]),
  "sports-esports-review-matrix": story(
    "We need an operator to route observer, replay and event information to four spectator screens without placing the competitive players' monitors through the AV distribution chain.",
    "The club currently uses improvised spectator displays with inconsistent content and delay. A dedicated audience system should give the operator control of the spectator experience while preserving direct player connections.",
    ["The operator checks the observer and replay computer outputs.", "Spectator displays are assigned live observation, replay or event information.", "Between matches, the operator switches the audience to approved notices."],
    ["Each spectator screen shows the intended feed.", "Players retain their direct local monitors throughout the event.", "Audience playback and programme audio are consistent across the club room."],
    ["Which spectator frame formats, capture permissions and event sources apply?", "Is commentary or streaming required beyond this spectator display scope?"]),
  "worship-small-sanctuary-hdbaset": story(
    "We need volunteers to display lyrics, notices and visiting presentations on one readable screen, with clear speech and an agreed interface to the hall's audio system.",
    "Services currently depend on a portable projector and manually exchanged cables. The small hall needs dependable volunteer operation and readable content without the cost or complexity of a large production network.",
    ["A volunteer starts the approved lyrics and notice presentation.", "The presenter microphone and selected programme are checked before attendees arrive.", "The volunteer switches to a guest laptop when required and returns to the service content."],
    ["Lyrics remain legible from the furthest occupied seat.", "Speech is clear and microphones operate without feedback.", "Volunteers can start and finish the system with a short checklist."],
    ["What projection brightness, viewing distance and existing PA interface are required?", "What assistive-listening provision and live-music scope must the venue agree?"]),
  "transport-passenger-information-matrix": story(
    "We need six indoor passenger screens showing approved departure, service-update and wayfinding information while signalling, station PA and evacuation systems remain completely separate.",
    "Passengers currently rely on scattered notices and staff explanations during service changes. The waiting area needs consistent approved visual information, readable placement and a defined response when content becomes stale.",
    ["Staff check the authorised departure and service-update players.", "Each passenger information position receives the nominated feed.", "The operator checks content freshness and follows the agreed fallback procedure during a fault."],
    ["Passengers can read current information from the agreed waiting positions.", "Public screens do not expose operational or restricted information.", "AV faults do not affect signalling, PA or evacuation systems."],
    ["Who owns information freshness and what fallback is required?", "Which languages, accessibility provisions and protected display positions are needed?"]),
  "broadcast-interview-production-studio": story(
    "We need an operator to capture a two-person interview using presenter and guest cameras, a programme monitor, a preview display and a separately mixed microphone feed.",
    "Interviews currently use one camera and inconsistent computer audio. A controlled room should provide repeatable camera selection, close microphone capture and synchronised recording without implying a complete broadcast studio.",
    ["The operator checks camera framing, exposure and both microphone inputs.", "Presenter or guest camera is selected for the recorded programme.", "The operator reviews synchronisation and saves the recording under the agreed retention policy."],
    ["The recording contains the intended selected camera picture.", "Both voices are clean and synchronised with the video.", "Programme monitoring and headphone listening do not create recording feedback."],
    ["Are tally, intercom or live streaming required beyond this capture scope?", "Which recording formats, consent rules and storage policies apply?"]),
  "broadcast-edit-review-matrix": story(
    "We need editors and clients to compare workstation playback and reference material on two room screens while colour-critical mastering stays on a validated direct reference chain.",
    "Client reviews currently take place around an editing desk and interrupt the editor's reference monitoring. The room needs a separate shared review experience with clear limits on grading and broadcast-compliance claims.",
    ["The editor selects the approved workstation or playback output.", "Client reference content is displayed beside the programme under review.", "The team records feedback and confirms final mastering on the separate validated reference chain."],
    ["Both nominated review views are available independently.", "Programme sound and picture are synchronised for client playback.", "Review routing does not replace calibrated mastering or compliance monitoring."],
    ["Which playback frame rate, colour and audio formats must be supported?", "Which mastering outputs must remain direct and outside this review system?"]),
  "residential-multiroom-entertainment-matrix": story(
    "We need household members to select a television receiver, media player or shared source independently in four rooms, using each display's own speakers and local volume control.",
    "The home currently uses separate loosely connected sources and inconsistent remote controls. A central cabinet can simplify shared-source access if cabling, content rights and source-control arrangements are agreed for every room.",
    ["A resident chooses an authorised source for the living-room display.", "Another room selects a different source and adjusts its own display volume.", "The household shuts down unused zones while keeping the nominated shared sources available."],
    ["Each room can select one of the scheduled central sources.", "Local display speakers reproduce the agreed supported audio format.", "Source-control commands and content permissions work for simultaneous viewing."],
    ["Which subscriptions permit the planned shared and simultaneous viewing?", "Are AVR, eARC, HDR or gaming requirements outside the stated baseline needed?"]),
  "residential-home-office-byod": story(
    "We need a simple home-office video meeting setup that uses the work laptop, one room screen and an integrated camera, microphone and loudspeaker device.",
    "The resident currently changes between a laptop camera, headset and television with inconsistent call settings. An enclosed office should provide predictable meetings while respecting employer software rules and household privacy.",
    ["The resident connects the approved work laptop to the room bar.", "The meeting platform selects the bar as its camera and USB audio device.", "The resident shares documents and disconnects the laptop when the call finishes."],
    ["The far-end participants see the intended framing and hear clear speech.", "One active USB audio device avoids competing microphones and speakers.", "Work content remains within the employer-approved laptop and meeting platform."],
    ["Does the work laptop support the required USB-C video and host functions?", "What camera privacy, acoustic separation and approved meeting-platform rules apply?"]),
  "broadcast-production-gallery-networkhd600": story(
    "We need the gallery to see every camera, playback and graphics feed at once, and each operator to keep their own preview and programme picture while the programme runs.",
    "The gallery currently watches one programme monitor and calls camera changes by voice alone. A three-desk gallery needs a multiview wall and per-desk monitoring fed from the same sources the director sees, without a second routing system.",
    ["The director opens the multiview wall before the bulletin and places each camera in its own window.", "An operator sends playback and graphics to the desk monitors while the programme runs.", "After the recording, the team replays the finished programme on the wall to agree the next show's changes."],
    ["Every camera, playback and graphics source is visible on the wall at the same time.", "Each desk keeps its own preview and programme picture through a live cut.", "A recorded programme can be reviewed in the gallery without touching the production routing."],
    ["Which feeds must the multiview wall carry, and how many windows does the director need?", "Who operates each desk, and may any feed be withheld from a desk?"]),
  "broadcast-newsroom-networkhd500": story(
    "We need the whole newsroom floor to see the live programme, the rolling feeds and the assignment board from any desk, without asking an engineer to change a screen.",
    "The newsroom shares one television on the far wall and staff walk over to read the assignment board. The refurbishment adds screens around the floor, and the newsroom computer system should choose what each one shows.",
    ["The news editor opens the assignment board on the screens facing the desk groups.", "A live feed is sent to the screens beside the duty desk when a story breaks.", "The programme plays on the wall screens so anyone on the floor can follow the broadcast."],
    ["Every desk can read at least one screen without leaving its seat.", "The newsroom system can change any screen without a site visit.", "A single screen failure does not take the rest of the newsroom display set down."],
    ["Which screens follow the newsroom system, and which stay on one fixed feed?", "Who may push a live feed to the open floor, and what must never appear there?"]),
  "corporate-campus-distribution-networkhd500": story(
    "We need the all-hands programme and the corporate information channel on screens across three floors, while each meeting room keeps its own laptop input and local control.",
    "Each floor currently runs its own players and a meeting cannot be shown upstairs without moving a laptop. The estate needs one head-end source set that every floor can follow, over the building's existing cabling.",
    ["The communications team starts an all-hands programme from the central rack.", "A floor manager chooses the all-hands feed for the collaboration zones on that floor.", "A meeting room uses its own laptop input without touching the shared sources."],
    ["The same programme reaches every floor at the same moment.", "A room keeps its local input and control while the shared sources are available.", "A floor can be isolated for maintenance without stopping the other floors."],
    ["Who may publish to the shared sources, and which rooms must follow them?", "Which network owns the AV traffic, and what multicast configuration is agreed?"]),
  "energy-remote-site-monitoring-networkhd500": story(
    "We need the approved dashboards and camera views from two remote sites on eight displays in our central room, with each site's alarms and local sound left on its own systems.",
    "Each site is watched locally today, and a second site would need a second person. The central room can watch both sites if approved display feeds cross the site network and nothing else does.",
    ["The morning shift brings up the dashboards for both sites on the monitoring displays.", "An operator sends one site's camera view to a larger display during an incident.", "The operator returns every display to its normal site layout before handover."],
    ["Four displays per site show the approved dashboards and camera views.", "Site alarms and local sound continue to work if the AV link is lost.", "A route change in the monitoring room never reaches a site's control system."],
    ["Which feeds may leave each site, and who approves them?", "What network path, bandwidth and recovery time does each site accept?"]),
  "retail-estate-networkhd500": story(
    "We need the same promotions on eight screens in each of three stores, with a local schedule for opening hours and no store staff able to change the approved content.",
    "Each store currently loads its own players by hand and campaigns start on different days. Head office needs to publish once and still let a store keep its own opening hours.",
    ["Head office publishes the seasonal promotion to all three stores.", "A store player keeps the local opening-hours content running before trading starts.", "A store manager checks the screens at opening and reports a blank screen through the usual process."],
    ["All three stores show the new promotion on the same day.", "Each store keeps its own schedule without a visit from head office.", "A store that loses its network link keeps showing its last approved content."],
    ["Who approves content, and may a store change anything locally?", "What should each store show when the central system cannot reach it?"]),
  "corporate-reception-welcome-matrix": story(
    "We need visitors to see a welcome screen behind the reception desk and the day's announcements above the waiting seats, with staff doing nothing but answering the desk.",
    "The lobby currently has one screen showing a generic loop and a printed notice stand. The new reception should greet visitors with approved content and repeat building announcements without a separate audio system.",
    ["The signage player shows the morning welcome to arrivals at the desk.", "A building announcement takes over both screens for the duration of the message.", "The screens return to the normal welcome and information loop after the announcement."],
    ["A visitor arriving at the desk sees a current welcome message.", "Announcements override the loop on both screens without a staff action.", "The lobby stays quiet because the screens carry no sound."],
    ["Who releases the announcement feed, and how does it override the schedule?", "What content is approved for the lobby and who updates it?"]),
  "education-campus-distribution-networkhd500": story(
    "We need a lecture programme from either hall to reach five seminar rooms in two campus buildings, with the campus announcement and room-status feed on two common-area screens, and IT owning the network.",
    "A room change or an event is updated twice today, and a lecture that fills its hall cannot be seen anywhere else. The institution wants one shared source on a network its IT team already runs and can trace.",
    ["A lecture in hall one is shown live in the seminar rooms of both buildings.", "A lecture in hall two takes over the same seminar-room screens.", "The common-area screens carry the campus announcement and current room status.", "After the session the seminar rooms return to their standby source."],
    ["A lecture reaches every seminar room without a second camera crew.", "Each seminar room takes the feed it needs.", "IT can trace and repair a screen on the campus network.", "Viewing and recording rights are agreed for each room."],
    ["Which team owns the content and the AV VLAN?", "Which seminar rooms may take a live lecture, and may it be recorded?", "Should each building keep a local player as a fallback?"]),
  "manufacturing-control-room-operator-matrix": story(
    "We need supervisors to send the line-status dashboard, the work-order dashboard, their own workstation or the line camera to two situation boards, while the floor sees the current target and line state.",
    "Supervisors collect figures on paper and the floor sees nothing until the shift meeting. Comparing a workstation view with the line camera means walking to another screen.",
    ["A supervisor sends the line-status dashboard to a board before the shift starts.", "The work-order dashboard replaces one board when the job changes.", "The line camera is shown during a stoppage.", "The boards return to the standard target and line state."],
    ["Supervisors compare the sources they are responsible for without leaving the room.", "The floor sees the current target without asking a supervisor.", "Routing a view never reaches plant control or alarms."],
    ["Which dashboards and workstation views are approved for display?", "Who may change the boards, and how is a wrong route put back?"]),
  "healthcare-coordination-capacity-matrix": story(
    "We need coordinators to see bed capacity and patient flow at their own screens with an escalation board the room can see, and to bring an approved handover-bay camera view up during a surge.",
    "Capacity is read from printed boards and separate systems, so two coordinators can work from different numbers. During a surge the room also needs the handover bay on screen.",
    ["A coordinator opens the bed-capacity dashboard at their own screen.", "The shared boards show the current escalation state.", "The handover-bay camera is added to a board during a surge.", "A feed drops and the board holds the last approved picture until it is restored."],
    ["Every coordinator reads the same approved capacity figures.", "The room sees the escalation state without asking.", "A failed feed leaves a readable board.", "Patient information stays inside the clinical systems."],
    ["Which clinical systems may publish to the room, and who owns them?", "What may the corridor see through the glazing?", "Which picture holds when a feed drops?"]),
  "hospitality-guest-areas-signage-matrix": story(
    "We need six guest screens across the lobby, lift lobbies, restaurant entrance and bar, with the entertainment audio in the lobby and bar only.",
    "Each area runs its own player and memory stick today, so events are out of date in some zones and audio comes from a portable speaker at the wrong level. Guest services want one place to publish and one list of what each zone may show and play.",
    ["The lobby screens show welcome information and today's events.", "A lift lobby carries the message reception sent to that zone.", "The restaurant entrance and bar show the approved entertainment feed with audio at each zone's own level.", "The lift lobbies stay silent through the evening."],
    ["Every zone shows current information without a site visit.", "Reception can send a message to one zone and clear it.", "The entertainment feed and its audio appear only where approved.", "The lobby stays quiet enough for staff speech."],
    ["Which zones may show the entertainment feed, and at what level?", "Who publishes events content, and how is it approved?", "Which music licence covers the audio zones?"]),
};
