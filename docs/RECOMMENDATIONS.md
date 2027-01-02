# Recommendations

The narrative behind the recommendation handoff invariants in `AGENTS.md`.

## Product searches and manual equipment

Product Finder remembers recent searches by navigation entry within the app
session. On Back it reruns the current catalogue rules. Both Expert links carry
the requirements and any candidate, including the HDMI and HDBaseT split on a
mixed matrix. **Save search with room** stores the summary in the Discovery
draft. A saved search leaves captured facts, quantities and verification alone.

Start with the WyreStorm options that meet the role, signal, lifecycle and
capacity requirements. Confirm the site facts before issue. A mixed camera
system can need several models. Count each type against its own inputs and
record the bridge separately. A provisional independent-display option for a
1GbE system needs proof of simultaneous streams and layout recall before it
can be treated as a working design.

In room equipment, save the alternative with its exact model and manufacturer.
Adding equipment creates another device. Replacing equipment changes all units
in the selected row. Check the affected routes, enter the reason and reviewer
and acknowledge responsibility for compatibility. The original model remains
available for restoration. Review changed ports, cable reach, signal format,
network, control and power. Confirm the device and routes and record fresh
technical evidence. Review third-party supply separately from the WyreStorm
product list. Confirm who is providing equipment even when the brand is known.

For powered network devices, check the switch-side reservation, controller
power source and available switch budget. Only use a reduced reservation when
verified on the switch. Native Dante unicast audio does not require a video
codec. Confirm the protocol and multicast configuration for AES67.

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
| MX-0402-MST-V2 product application | Single-screen laptop-first meeting room with HDMI/USB-C, MST or switched room USB devices | Use the presentation switcher as the core rather than a matrix plus extenders. Confirm MST is video routing, not USB switching, and switch to SW-640L-TX-W when wireless presentation or wireless UC/BYOM is required. |
| Corporate Solutions, 7–8 | Local meeting room with two independently routed displays | Qualify the MX-0402-MST v2 for wired sharing and USB switching, or the SW-640L-TX-W when casting is required. Remove the separate input stage only when the integrated core accepts the captured interfaces. For wireless UC/BYOM, SW-640L-TX-W is the host core and APO-DG2 is a dongle accessory, not a standalone receiver. |
| SW-640L-TX-W product application | Single- or dual-display meeting room with wireless presentation or wireless UC/BYOM | Use SW-640L-TX-W as the compatible wireless host core; add APO-DG2 dongles only for the confirmed button workflow and verify which fixed room USB devices the visiting laptop uses. |
| Unified Communications, 7 and 9–10, and MX-0403-H3-MST quickstart wiring diagram | Three independent outputs with one measured HDBaseT 3.0 run | Check the run length, cable category and timing. Qualify the MX-0403-H3-MST and RX3-100 together. Keep USB extension outside this video-only rule. |
| Corporate Solutions, 11 | NetworkHD 500 with separate and combined partition modes (2-way or 3-way divisible room) | Keep video encoders and receivers in the same series. Capture one mode per separate partition and the combined mode, including partition state, video/USB/audio isolation and host ownership. Require a partition-state interlock and control preset for every mode (NetworkHD Touch App, Synergy Flow SYN-CTL-FL10 + SYN-TP10-B or named third-party control). The same rule covers Education Solutions page 12 and Hospitality & Retail Solutions page 13, with market-specific input examples. |
| Corporate Solutions, 13 | In-room training matrix, presenter inputs, room PC and USB PTZ | Check whether the matrix can take the laptop directly and carry the camera to the room PC. Verify the separate audio path. |
| Education Solutions, 9 | Medium/small classroom with two displays, wired and wireless sharing and optional dongle workflow | Qualify SW-640L-TX-W as the core: 2 HDMI + 2 USB-C inputs, up to four-source multiview, dual display outputs, USB 3.0 host switching for the room camera/speakerphone and optional APO-DG2 dongles only for a confirmed button workflow. APO-DG2 is not a standalone receiver. |
| Education Solutions, 10 | Local dual-display teaching, a Teams Room output into the system and one fixed USB camera | Compare the brochure’s matrix with the current v2 and the USB bar. Keep dedicated microphone and room audio requirements separate. |
| Education Solutions, 12 | NetworkHD 500 divisible classroom with separate and combined modes | Use NHD-510-TX for laptop/USB-C inputs and NHD-500-TX-V2 for room PC or document-camera inputs where required. NHD-500-RX v2 drives displays and CAM-210-PTZ cameras use NHD-USB-TRX. Apply the same per-mode isolation, interlock and control presets as the corporate divisible room. |
| Education Solutions, 15 | NetworkHD 500 lecture theatre | Carry lectern and room PC video to the required outputs and verify the separate USB path to the call or capture host. |
| Hospitality & Retail Solutions, 7 | Distributed sports viewing with a composed display | Use the multiview role when one composition and its destination are known. Grouped encoders and mixed standard/multiview receivers require source locations and output assignments. |
| Hospitality & Retail Solutions, 13 | NetworkHD 500 divisible hotel conferencing room | Use NHD-510-TX, NHD-500-TX-V2 and NHD-500-IW-TX-V2 for laptop, room PC and wall-plate sources, with NHD-500-RX-V2 displays and NHD-CTL-PRO-V2 plus the NetworkHD Touch App for separate and combined modes. Keep Dante/audio zones on their own scheduled path. |
| Hospitality & Retail Solutions, 21 | Local LCD signage canvas | Verify panel count, layout and player output before sizing the processor. |

Brochure names differ from the governed active SKUs: the brochures print
MX-0402-MST for the current MX-0402-MST-V2, SYN-TOUCH10 for the current
SYN-TOUCH10-V3, and NHD-500-TX v2 / NHD-500-RX v2 / NHD-500-IW-TX v2 /
NHD-CTL-PRO v2 for the hyphenated V2 SKUs used in proposals. The brochures also
list APO-DG2 / APO-DG2-PRO; Wingman quotes active APO-DG2 only because
APO-DG2-PRO is marked do-not-spec in the governed catalogue. SYN-TOUCH10-V3 is
active but currently blocked from proposal/recommendation BOMs by its governed
approval gate; the optional template row carries the same warning.

The application checks and product combination behavior are covered by
`marketApplicationReference.test.ts`.

The single-screen dedicated-conferencing template uses its video bar for the
room computer’s peripherals. Its alternatives point to the local presentation
cores when the outputs or guest workflow change. The short meeting-room flow
captures shared versus independent pictures in the same answer Expert edits.
The review gives the rep a place to refine the input count and laptop connections.

The library audits measure quantities, transport and complete signal paths.
They also report whether each authored template covers human factors, control,
environment, assurance and compliance. A passing transport audit still leaves
those design reviews open. Education’s touch return, hospitality’s audio zones
and the UC guide’s camera-to-host path each depend on separate site answers.
