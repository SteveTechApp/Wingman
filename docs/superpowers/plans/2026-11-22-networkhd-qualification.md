# NetworkHD Qualification Implementation Plan

**Goal:** Ask for the network and endpoint requirements that distinguish NetworkHD models before presenting equipment.

**Architecture:** Product Finder screens AV-over-IP candidates using its catalogue-backed requirements. Video Wall qualifies the ordering build after the connection and layout are known and carries the answer into the existing variant selector and bill of materials.

**Tech Stack:** TypeScript, React, Vitest, Playwright.

## Product Finder

- [x] Route AV over IP through a qualification screen before Product matches. Reuse `ProductFinderRequirements` and its existing evidence-based filters for endpoint role, installed series, media, video mode, processing and I/O. Leave an unanswered field open.
- [x] Apply known 1GbE or 10GbE constraints to NetworkHD product eligibility using the structured series evidence. Avoid treating a management port as the AV feed.
- [x] Verify a 1GbE search excludes 600-series endpoints, an existing series restricts the shortlist and a missing capability produces no match.

## Video Wall

- [x] Ask about additional full-500 interfaces or the 600-series Ethernet medium before the result. Use the existing NetworkHD build definitions and record the answer in `WallRequirements`.
- [x] Apply the qualified build to the current design, the draft and the saved equipment schedule. Preserve old drafts that have no qualification and keep an explicit unknown visible as an ordering check.
- [x] Verify the guided browser workflow and ordering SKU changes for 500, 500-E and fibre 600. Run typecheck and affected suites.
