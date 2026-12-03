# Simplified Discovery Implementation Plan

**Goal:** Give novice reps a job-first route that asks one question at a time and finishes at a room recommendation or a shortlist of products.

**Architecture:** Keep existing mode IDs, room question IDs, answer merging, route keys and project handoffs. Simplified renders an essential room interview and offers a link to the Product Finder. Product Finder asks the job-specific questions, then selects optional follow-ups from the verified facts of the remaining candidates.

**Tech Stack:** React, TypeScript, Vitest, Playwright.

- [x] Relabel the public mode and update its UI and navigation contract tests.
- [x] Make the room entry use the essential question flow by default. Keep market, measurement, voice and Expert entry within reach. Verify that shared room answers survive switching views.
- [x] Ask one evidence-backed product refinement at a time. Keep unsupported products out of the shortlist, preserve unknown answers and allow the rep to see matches early. Verify the HDMI extension path and the existing AV-over-IP qualification.
