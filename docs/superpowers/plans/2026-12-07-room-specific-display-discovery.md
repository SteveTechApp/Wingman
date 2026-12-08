# Room-specific Display Discovery Implementation Plan

**Goal** Capture the display roles that fit the room. A sports venue can specify zoned TVs, menu boards or signage, a main projector and an LCD or LED wall together.

**Architecture** Add a governed display question with room-specific choices. Keep its selections and quantities in Discovery answers. Derive video feed sizing from the quantities the rep confirms, and use the same data for the saved brief, recommendations and generated topology.

- [x] Define display roles, room eligibility and quantity rules in the shared display model. Count each TV or signage screen as a destination, one feed for the main projector and confirmed upstream feeds for each wall. Keep partial quantities open.
- [x] Use the shared question and quantity controls in Simplified, the full interview and Expert. Keep existing primary and repeater answers editable for stored briefs.
- [x] Carry each selected role into the room summary and topology. Retain existing wall qualification questions and keep the proposed equipment dependent on the captured routing and network.
- [x] Verify a mixed sports venue, a control room, a retained older brief and quantity changes with focused tests and a browser check.

## Expert virtual site survey

- [x] Put editable market, room type and room description at the top of the survey.
- [x] Show all applicable fields together in each section. Keep save, export, review links and the governed answer rules.
- [x] Verify direct section access on desktop and mobile, saved venue quantities, view switching and the proposal handoff.
