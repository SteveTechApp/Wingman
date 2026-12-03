# Device positions and cable routes implementation plan

**Goal** — Place each physical endpoint, estimate its installed cable routes and carry the results into system design.

**Architecture** — Store unit positions on the existing topology. Show the same placement and route fields in Focused, Expert and Room Builder. Use the existing transport planning rules and preserve authored measurements until a relevant endpoint moves.

- [x] Persist individual unit placements and reopen cable checks on routes affected by moving a unit.
- [x] Expose endpoint positions and route length, basis and transport planning together. Keep model-specific reach open for verification.
- [x] Verify legacy data, unit-specific invalidation and the Discovery-to-proposal path.
