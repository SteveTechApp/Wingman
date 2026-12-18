# Room template product attribution

This note records how the room-template BOM relates to the real installation.
The generated rows come from `roomTemplateDeployment.ts` and
`roomTemplateAudio.ts`; the authored room schedule and capability flags decide
which WyreStorm products appear.

## Complete system, with the right exclusions

A template should describe a plausible room in use and carry the WyreStorm
products that perform the specified video, distribution, UC, USB, control and
audio roles. A high SKU count is useful only when each product has a job in the
signal or control path. Do not add unrelated hardware to make a template look
more complete.

Displays, projection screens, loudspeakers and specialist audio systems stay in
the room scope where they are needed, but are not attributed as WyreStorm SKUs.
Their manufacturer, model, coverage and mounting remain open for the customer
or specialist contractor to confirm. WyreStorm amplifiers may be included
without WyreStorm speaker rows.

## Product choices follow the room

- A source/output schedule selects the local matrix, presentation switcher,
  HDBaseT or NetworkHD core and matching endpoints. NetworkHD uses the NHD-CTL-
  PRO-V2 route controller and a managed AV fabric sized from encoder, decoder,
  controller and scheduled USB endpoints.
- The laptop-first boardroom template (`corporate-boardroom-laptop-first-matrix`)
  uses an MX-0402-MST-V2 presentation switcher as its core: two HDMI and two
  USB-C inputs, two HDMI display outputs, separate USB host switching and USB-C
  MST. It does not add an MX-0404-HDMI matrix or EX-70-H2 extenders by default;
  add extension only where the confirmed run needs it. The template ID remains
  for compatibility.
- Wireless presentation changes the room core rather than adding a conflicting
  accessory row. SW-220-TX-W suits a small single-screen, presentation-only
  huddle room with no fixed room USB devices shared by visitors. SW-640L-TX-W is
  the wireless core for dual-display, wireless presentation or wireless
  UC/BYOM rooms. APO-DG2 is a dongle accessory only for compatible wireless
  hosts (SW-640L-TX-W, SW-620-TX-W and APO-VX20-UC-V2); it is not a standalone
  receiver and is not compatible with MX-0402-MST-V2 or SW-220-TX-W. Apollo
  templates use the bar's own casting workflow and may list APO-DG2 only for
  compatible APO-VX20-UC-V2 rooms. The reference brochures list APO-DG2 /
  APO-DG2-PRO; templates quote active APO-DG2 only because APO-DG2-PRO is
  currently marked do-not-spec in the governed sale catalogue.
- A separate UC camera is an optional CAM-210-PTZ or CAM-420-PTZ selection,
  based on room coverage and format. Integrated bars already carry camera and
  microphone functions; do not add another camera by default. Check field of
  view, host input, mounting and platform compatibility on survey.
- NHD-USB-TRX is an optional two-endpoint USB-over-IP path only where a
  NetworkHD 500 room separates the conferencing host from the room-side USB
  camera or microphone devices. Count both endpoints in the AV network port
  schedule. Other rooms need a specifically engineered USB extension, not an
  automatic network product.
- COM-MIC-HUB is an optional WyreStorm USB/AEC microphone hub when the selected
  microphone interfaces and room host path match. It does not replace a full
  channel-count DSP where more processing, routing or zones are required.
- A NetworkHD 500 Dante design uses NHD-500-DNT-TX where the source audio must
  enter Dante/AES67. NHD-500 receivers do not provide Dante output. AMP-2120-DNT
  is included where the authored zone explicitly calls for its suitable 100V
  or low-impedance output; AMP-260-DNT may be offered as an optional low-Z
  match only when the channel and power schedule fits. Loudspeakers remain
  separately specified.
- DSP-88-DNT is not assigned to current template BOMs while the manufacturer's
  shop lists it as coming soon and the governed sale catalogue does not yet
  carry it as an active selectable SKU. Keep DSP selection as a validation
  item; add the product only after availability, governance and channel
  compatibility are confirmed.
- Control has several distinct routes. NHD-CTL-PRO-V2 manages NetworkHD AV
  routes and is not a whole-room automation processor. The free NetworkHD Touch
  App can give source routing from a customer/integrator tablet. SYN-KEY10 is a
  fixed-button wall keypad (confirm regional backbox/plate needs, for example
  SYN-KEY12-UK-EU). SYN-TOUCH10-V3 is a 10.1-inch PoE room touch panel; add
  SYN-CTL-HUB where a device needs RS-232, relay or IR conversion. Its governed
  approval currently blocks it from proposal/recommendation selection until
  commercial review is confirmed; confirm eligibility before quoting the
  optional template row. Synergy Flow
  pairs the SYN-CTL-FL10 automation processor with the dedicated SYN-TP10-B
  panel for scenes, logic and divisible-room presets; SYN-TP10-B is not a
  standalone controller. A named third-party controller is the alternative
  when that is the customer's control standard. Every generated template lists
  these WyreStorm control options as optional rows so they are visible without
  forcing competing controllers into the required kit; confirm one route and
  its programming owner before issue.

The generator tests pin representative huddle, boardroom, Dante-distribution
and NetworkHD UC routes, including optional status, SKU quantity, control
guidance and the non-WyreStorm speaker boundary. They also pin the laptop-first
boardroom's MX-0402-MST-V2 core, USB scope note and optional WyreStorm control
rows. The lifecycle and signal-path gates remain the final check for every
generated template.
