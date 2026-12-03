# Recommendations

The narrative behind the recommendation handoff invariants in `AGENTS.md`.

- Resolve is a working queue for moving the room design forward, not a second
  survey and not a place to type a note that only appears to clear a blocker.
  Each missing requirement is matched to the governed Discovery question that
  owns it. The action opens that question in the current room, where its answer
  updates the shared brief used by matching, the system design and the proposal.
  The Resolve link opens a single question with save actions for the next open
  room question or the Resolve summary. It uses the same project and question
  editor as the full Discovery workspace. Site survey follow-ups embed the
  room dimension and installation fields. A field marked for survey keeps
  its verification status when the known details are saved.
- Resolve counts unique questions that still have an answer to capture. It
  shows up to three first and offers the rest on demand. A cable route or
  compatibility check keeps its evidence classification even when its
  description mentions a source, display or USB host. Verification stays
  grouped by topic and can be reviewed alongside the draft system.

- Some checks require evidence Discovery cannot supply: a measured cable route,
  a confirmed network configuration, or product/compatibility validation. They
  remain open and state the site or technical follow-up needed. A generic note
  does not count as that evidence and cannot change quote readiness.
- The question map is deliberately tied to the governed question IDs and the
  current room's visible question set. When a recommendation reveals a genuine
  missing input that the applicable workflow never asks, add the question to
  Discovery's visibility rules and map the check to it; do not broaden the
  Resolve page into an independent source of room facts.
- Network-path Discovery appears for a contained single-room system when the
  source connection is network video or an AV-over-IP profile has been chosen.
  This allows a network dependency raised by matching to be answered from the
  same saved room record without asking every small local room about managed
  switching.
- The next action follows the state of the design: answer open Discovery checks,
  fill unresolved system roles, then validate the assembled design. A completed
  Resolve step can continue even when evidence-based site or technical checks
  remain visible for the validation and proposal stages.

The focused resolver and page contract are covered by
`recommendationResolution.test.ts`, `RecommendationsPage.resolution.test.tsx`
and `discoveryNetworkPath.test.ts`.

## Manufacturer application schematics

The room and its captured workflows select a reference schematic on Build
system. Wingman checks candidate roles, ports, counts, resolution and catalogue
approval before a cited combination can lead the system. The room still sets
the equipment quantities and routing; the example BOM carries no quantities
or installed details into the project.

Recommendations load the individual catalogue records needed for these checks.
The selector caches summary and detail profiles separately so an earlier
summary read cannot hide verified connectors loaded for a later role check.

| Guide and PDF page | Captured workflow | System implications |
|---|---|---|
| Corporate Solutions, 11 | NetworkHD 500 with separate and combined partition modes | Keep video encoders and receivers in the same series. Survey USB host and audio ownership for both modes. |
| Corporate Solutions, 13 | In-room training matrix, presenter inputs, room PC and USB PTZ | Check whether the matrix can take the laptop directly and carry the camera to the room PC. Verify the separate audio path. |
| Education Solutions, 10 | Local dual-display teaching, a Teams Room output into the system and one fixed USB camera | Compare the brochure’s matrix with the current v2 and the USB bar. Keep dedicated microphone and room audio requirements separate. |
| Education Solutions, 15 | NetworkHD 500 lecture theatre | Carry lectern and room PC video to the required outputs and verify the separate USB path to the call or capture host. |
| Hospitality & Retail Solutions, 7 | Distributed sports viewing with a composed display | Use the multiview role when one composition and its destination are known. Grouped encoders and mixed standard/multiview receivers require source locations and output assignments. |
| Hospitality & Retail Solutions, 21 | Local LCD signage canvas | Verify panel count, layout and player output before sizing the processor. |

The application checks and product combination behavior are covered by
`marketApplicationReference.test.ts`.
