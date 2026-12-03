# AV Design Audit Fixes Implementation Plan

> Execute the steps in order and verify each design path before integrating.

**Goal** Preserve confirmed room facts and reconcile routing, equipment, cable and issue checks.

**Architecture** Discovery supplies requirements. The wall model supplies physical endpoints, while proposal validation reads assigned NetworkHD roles and routes.

**Tech stack** TypeScript, React, Vitest.

**Spec** The seven findings from the AV design guidance review in this chat.

## Discovery and recommendations

- [x] Preserve captured source count and the explicit no-network answer in `discoveryVideoWallHandoff`. Verify 24 sources survive a four-by-two wall handoff.
- [x] Read captured mirrored and independent routing before using counts. Verify one and 24 sources both support four mirrored displays and confirm that 13 displays alone keep AV-over-IP evaluation advisory.
- [x] Add LED composition only for simultaneous sources. Verify six selectable inputs to a full-wall picture still produce a switching path.

## Wall equipment and cabling

- [x] Size decoder quantities from `wallDisplayFeedCount` for grouped LCDs. Verify a two-feed plan purchases two decoders and draws two decoder drops.
- [x] Map each group of up to four local source leads to one NHD-124-TX drop. Verify eight sources produce eight HDMI leads and two network channels.
- [x] Record the conflicting NHD-120-RX documentation and keep bezel and rotation verification open for the installed model and firmware.

## Proposal release

- [x] Verify NetworkHD transmit and receive roles and family pairing using the selected equipment and topology. Check a mixed direct stream, a documented HDMI conversion path, and a transceiver allocated to one role.
- [x] Run the targeted Vitest suites, typecheck and documentation contract after syncing the changed files.
