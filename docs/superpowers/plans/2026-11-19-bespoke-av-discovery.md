# Bespoke AV Discovery Implementation Plan

**Goal** — A rep can capture, review and hand off a bespoke room from Focused Discovery.

**Architecture** — Focused and Expert share the governed answers and room topology. Refresh generated equipment from current answers and retain authored evidence. Recommendations and proposals read the same room record.

**Tech stack** — TypeScript, React, Vitest and Playwright.

**Spec** — The Focused Discovery assessment in this chat and the room-design invariants in AGENTS.md.

- [x] Preserve authored equipment, unit pairings and route evidence in operationalDiscovery.ts. Verify a confirmed fibre route and USB pairing survive refreshing.
- [x] Share answer updates across modes and keep the active question stable as branches change. Verify a newly visible network question, camera quantity on a recording path and a Focused resume link.
- [x] Extend the governed interview for independent KVM, call peripherals and touch, control and remote support. Reuse the site and topology fields, and forward exact counts and captured scope to the shared brief.
- [x] Honour display-only audio, explicit exclusions, and unverified equipment dependencies in topology, Recommendations and proposal coverage.
- [x] Exercise the teaching, Teams, recording, display-only and third-party room scenarios through the handoff. Verify the workspace typecheck, relevant tests and the changed files in both checkouts.
