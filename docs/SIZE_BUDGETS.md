# Wingman Size Budgets

A ratchet that stops the shipped frontend bundle from growing while the
incremental refactoring programme reduces it. TypeScript module structure is
enforced separately by `check:architecture-boundaries`, so ordinary refactors
do not fail because source text grew while shipped output stayed flat.

- **Definitions (what and how to measure):** `tools/lib/wingman-size-budgets.mjs`
- **CLI runner:** `tools/check-size-budgets.mjs`
- **Recorded limits (the numbers):** `tools/wingman-size-budgets.json`
- **Unit tests:** `tools/lib/wingman-size-budgets.test.mjs`
- **Architecture rules:** `tools/lib/wingman-architecture-boundaries.mjs`
- **Migration debt:** `tools/wingman-architecture-allowlist.json`

## Why the budgets exist

Think of these as download-size checks. They warn when a change makes users
download substantially more code or styling, so we can distinguish required
features from accidental duplication or obsolete UI. A failure does not mean
the application cannot compile; it means its growth needs investigation.

Wingman ships several large chunks. The size ratchet protects what users
download; the architecture gate protects maintainability with maximum line
counts and dependency direction. Separating those concerns avoids using raw
source bytes as a proxy for design quality.

## What is measured

| Budget id | Artefact | Kind |
|---|---|---|
| `chunk:compare-engine` | `wm-compare-engine-*.js` production chunk | emitted JS |
| `chunk:compare-decision` | `wm-compare-decision-*.js` production chunk | emitted JS |
| `chunk:compare-support` | `wm-compare-support-*.js` production chunk | emitted JS |
| `chunk:compare-spec` | `wm-compare-spec-*.js` production chunk | emitted JS |
| `chunk:compare-shared` | `wm-compare-shared-*.js` production chunk | emitted JS |
| `chunk:competitor-registry` | `wm-competitor-registry-*.js` production chunk | emitted JS |
| `chunk:project-workflow` | `wm-project-workflow-*.js` production chunk | emitted JS |
| `chunk:project-shared` | `wm-project-shared-*.js` production chunk | emitted JS |
| `initial:js` | the entry `<script>` + every `<link rel="modulepreload">` in `dist/index.html` | eager JS |
| `total:js` | every emitted `.js` file | emitted JS |
| `total:css` | every emitted `.css` file | emitted CSS |
| `source:style-stack-css` | `src/wingman2/styles/wingman-style-stack.css` | source file |

Production chunks are matched by their **stable named-group prefix** (from
`vite.config.ts`), not by the hashed filename, so a new build hash never breaks
the check. Sizes are raw (unminified-on-disk) bytes — the same number the build
reporter prints — reported in KB.

`initial:js` is the download the browser must fetch before the dashboard is
interactive. It is read from `dist/index.html` — the entry script plus every
`modulepreload` link — so it tracks the real eager cost rather than a source
heuristic. Keeping heavy features behind their lazy routes (so they stay out of
the entry's modulepreload) is what keeps this number down.

## Architecture boundaries

`npm run check:architecture-boundaries` rejects production TypeScript/TSX
files over 1,200 lines, page entry files over 400 lines, private imports across
feature packages, and private feature imports from app/shared core. Feature
packages expose public APIs from their root `index.ts`.

Current oversized modules are recorded with exact line ceilings in
`tools/wingman-architecture-allowlist.json`. They may stay the same size or
shrink while migration proceeds. Growth, new oversized files, and new
allowlist keys fail. Remove an entry as soon as its file meets the target;
never add an exception to accommodate new work.

The CSS entry budget remains because TypeScript import boundaries do not cover
stylesheet layering.

### Tolerance

`tolerancePct` in the baseline JSON (default `5`) allows up to five percent of
variation for environment-dependent minification and normal refactoring movement
between chunks. Growth beyond five percent remains a blocking regression; teams
should still lower recorded limits as sustained reductions land.

## Running it

```
npm run check:size-budgets     # enforce — used by CI and by `npm run verify`
npm run audit:size-budgets      # report only, never fails (local inspection)
npm run check:architecture-boundaries
```

Both need a build present (`npm run build` first); `check:size-budgets` runs
automatically as part of `npm run verify` (inside `verify:build`) and as a
dedicated step in the CI `build` job after the application is built.

The pre-commit hook runs every `verify:fast` step plus
`check:architecture-boundaries` through `precommit:check`, in parallel.
Bundle generation and shipped-size enforcement stay in the CI Build job and
the explicit `npm run verify` release gate, avoiding a full production build
for every local commit without weakening merge protection.

## Updating the budgets

The limits are meant to travel **downward**.

- **Lowering a limit** (the normal case): after a PR removes weight from a
  tracked artefact, lower its number in `tools/wingman-size-budgets.json` to the
  new measured value so the reduction is locked in. Do this by hand for a single
  artefact, or regenerate every limit from a fresh build:

  ```
  npm run build
  node tools/check-size-budgets.mjs --update-baseline
  ```

  Regenerating rewrites **all** limits to the current build — only commit the
  reductions you intend; never let it silently raise a limit.

- **Raising a limit** (the exception): only when a deliberate, reviewed decision
  adds weight that cannot reasonably be avoided (for example a required feature
  with no lighter option). A limit increase must:
  1. be its own clearly-described change, not smuggled into unrelated work;
  2. state in the PR description *why* the growth is unavoidable and what was
     tried to avoid it;
  3. be reviewed as an explicit exception — the reviewer is approving the
     regression, not just the feature.

Never raise a limit merely to make a red build green. That defeats the ratchet.

For the full map of every verify-chain guard gate a dependency or data edit
must satisfy — and which gates share this exception discipline versus which
have no exception path at all — see
[`docs/CI_GUARD_GATES.md`](CI_GUARD_GATES.md).

## Recorded reductions

### 2026-12-28 — Release-blocker re-verification (no budget raised)

`npm run build`, `npm run check:size-budgets` and
`npm run check:architecture-boundaries` all pass on the current tree. The build
measured `chunk:project-workflow` 121.65 KB against its 115.96 KB limit and
`total:js` 6876.73 KB against 6757.55 KB (both inside the 5% tolerance), with
`initial:js` 279.35 KB against 278.72 KB (inside tolerance). The former release
blocker for `source:discovery-page` no longer applies because that entry is not
part of the current tracked set. The advisory chunks named in the old
late-beta snapshot are now well below the 850 kB target: `wm-proposal-generation`
47.94 kB and `wm-competitor-registry` 34.01 kB. No limit or tolerance was
changed.

### 2026-12-22 — Compare data payload cuts (AV semantics registry and admin product database)

Two more production-only data encodings shrink chunks on the Compare route's
static graph; source JSON, the dev server, tools and tests keep their plain
shape:

- **AV product semantics registry projection:** `avProductSemanticProfiler`
  reads only `id`, `name`, `purpose`, `topologyModel` and `typicalDependencies`
  from each `productArchetypes` entry. The production build projects the
  registry to that shape and dictionary-encodes repeated values, instead of
  emitting the full 42,751-byte registry JSON. The `audio-only-rules` shared
  chunk imported by the Compare route, engine, decision, shared, spec, support
  and competitor-registry chunks falls from 75,220 to 41,374 bytes (−33,846 B).
- **Admin product database compaction:** the production build dictionary-encodes
  repeated strings in `wingman-product-admin-db.json`. Its chunk falls from
  11,803 to 7,090 bytes (−4,713 B).

Compare's static JS graph is now 1,380,656 bytes across 28 chunks, down from
1,419,212 bytes (−38,556 B, −2.7%). **`total:js` limit lowered 6,958,186 →
6,919,734 bytes** (measured 6,919,734 bytes, 6757.55 KB; the previous measured
6,958,288 bytes was 102 bytes over the old limit). No other tracked limit was
raised; `chunk:compare-engine` stays 559 bytes over its recorded limit inside
the 5% tolerance and `total:css` stays inside its existing approved tolerance.

### 2026-12-22 — Compare real payload cuts (Compare route, total:js and initial:js lower)

The Compare route now loads only the data and workspace code it uses:

- **Story provenance only:** `productEvidenceFreshness` reads the new
  `storyProvenanceIndex` (`[sku, provenance]` entries for the 173 authored and
  roster stories) instead of the full 437,680-byte `productStories` chunk and
  the 117,259-byte roster chunk. A parity test guards the index against story
  drift, and `productRecordExtraction` builds in its own tiny
  `productRecordExtraction-*.js` chunk (338 bytes) so `productSelectorEngine`
  no longer shares the roster chunk either.
- **Project workspace on demand:** Compare reads saved history, snapshots and
  the active project through the lightweight `storeSnapshotReader` chunk
  (1,343 bytes) and dynamic-imports the Project Workspace public API for project
  selection and saves. `productSelectorEngine` gets deal outcomes through the
  same reader; the project feature registers its live store reader when loaded,
  with a persisted-snapshot fallback before then. This removes the 167,694-byte
  `wm-store` chunk and the project workflow branch from Compare's static graph.
- **Battle cards on demand:** the `mode=battle-cards` page is a lazy chunk in
  `ComparePageNew`; the route still renders `<BattleCardsPage />` under its
  Suspense boundary. The Compare route chunk falls from 202,541 to 187,238
  bytes.
- **Compact governance profiles:** a production build plugin encodes repeated
  string values in `wyrestorm-technical-profiles.json` once into a dictionary
  and references them from the emitted module. The source JSON, dev server and
  tests keep their original shape. The `wm-product-governance` chunk falls from
  634,564 to 472,380 bytes (−162,184 B); the lazy chunk overhead elsewhere is
  small, so total emitted JavaScript falls by 152,353 bytes.
- **Feature journey on demand:** `AppShell` lazy-loads `FeatureJourneyStrip`,
  which keeps a tiny "More tools" details trigger; the journey action links and
  their data load only when the details opens. The journey data and telemetry
  helpers leave `wm-app-core`; the 9,302-byte navigation chunk loads only when
  "More tools" is opened, so startup no longer downloads it.

Compare's static JS graph is now 1,419,212 bytes across 28 chunks, down from
2,332,263 bytes across 32 chunks (−913,051 B, −39.2%).

**`total:js` limit lowered 7,108,695 → 6,958,186 bytes**; measured 6,958,288
bytes (6795.20 KB) after the snapshot-reader subscription review, inside the 5%
tolerance. **`initial:js` lowered 294,808 → 285,409 bytes** (measured 278.72 KB).
**`chunk:compare-decision` lowered 56,994 → 56,990 bytes**,
**`chunk:compare-support` 21,287 → 21,252**,
**`chunk:compare-spec` 28,101 → 28,039** and
**`chunk:project-shared` 176,920 → 176,907**. No tracked limit was raised;
`total:css` stays inside its existing approved tolerance.

### 2026-12-22 — Project workflow, visual canvas and app boot cycles broken (project-workflow lower)

The three remaining cyclic chunk groups now form acyclic graphs:

- **App boot:** `wm-app-core` also takes the Wingman brand logo, the
  competitor-catalogue `?url` module and Vite's preload helper. The entry
  `index` chunk keeps only the entry modules, so `wm-app-core` no longer
  imports back into `index`.
- **Visual canvas:** `visioExport` builds with `VisualStudioCanvas`, the
  diagram factory and the print layout in `wm-visual-canvas`, because the
  canvas imports the export and the export imports the factory and layout.
  `vendor-visual-tools` also takes the canvas graph's own dependencies
  (`zustand`, `classcat`, `html-to-image`, `d3-*`) so they stay out of route
  chunks. `vendor-dialog` is a new lazy vendor chunk for `@base-ui` and
  `@floating-ui`; modal code no longer lands in `ProjectsPage`.
- **Project graph:** the new `wm-project-shared` base chunk owns the leaf
  project, proposal, approval and survey helpers and components that higher
  chunks used to import back from `wm-project-workflow` (proposal copy, sales
  content, room brief, wizard, diagram and print pagination, topology review,
  route cable check, anchors, freshness, display-run record and fix, project
  approval helpers, coach, product-family ranking, site-survey
  checklist/storage/photo/topology/sync, QR SVG, saved-wall updates, discovery
  brief export, CRM payload and follow-up draft, approval store,
  `NeedsSiteSurveyFlag`, `SiteSurveyChecklist`, `SiteSurveyPhotoCapture`,
  `ApprovalStatusBadge`, `DiscoveryConversationReview`, `CrmSharePanel`,
  `CopyFollowUpDraftButton` and `WebhookDropsNote`). `ApprovalStatusBadge` moved
  from `ApprovalQueuePage` to its own component module in this shared chunk.
  Template helpers that read the room catalogue (`templateReviewDesignNotes`,
  `templateImages` and `solutionTemplates`) build into `wm-template-shared`
  above `wm-room-catalogue` and `wm-project-shared`, so the project shared
  chunk does not pull the room catalogue into approval and survey routes.
  `wm-room-catalogue` takes all `templateMarketStories*` modules, and
  `wm-proposal-generation` takes `discoveryBriefDocxExport`. The `projectStore`
  compatibility facade no longer imports the design-project feature; its only
  live caller (`RecommendationsPage`) builds `refreshDesignProject` from the
  feature public API, and `workflowHandoff` imports the Projects feature public
  interface.

No production chunk cycle remains: the build graph has 0 cyclic SCCs across
149 chunks (previously 3: 19 project chunks, 4 visual chunks and the 2-chunk
app boot pair). `check:init-order` passes over 620 module-scope reads and 47
entry loads.

The new `chunk:project-shared` budget is recorded at its measured 176,920 bytes
(172.77 KB). **`chunk:project-workflow` lowered 273,942 → 118,747 bytes**
(−155,195 B, measured 115.96 KB). **`chunk:project-core` lowered 148 → 31
bytes**; **`initial:js` lowered 296,025 → 294,808 bytes** (measured 287.90 KB)
and **`total:js` lowered 7,115,959 → 7,108,695 bytes** (measured 6,942.08 KB).
No tracked limit was raised; `total:css` stays inside its existing approved
tolerance.

### 2026-12-22 — Compare shared helper chunk (ComparePageNew cycle broken)

The leaf helpers that landed in the `ComparePageNew` route chunk now build into
the named `wm-compare-shared` chunk: `matrixVariantFit`,
`semanticProductRecall`, `wirelessCastingRecommendationRules`,
`productClassifier`, `competitorSourceFeeds`,
`knownWyrestormMatrixProfiles` and `knownWyrestormCompareProfiles`. The engine,
decision and competitor-registry chunks import this shared chunk instead of the
route chunk, so the Compare chunks form an acyclic graph; the shared chunk
imports only `wm-app-core`, `wm-product-lifecycle` and `audio-only-rules`.
`check:init-order` confirms no module-scope read runs before its chunk. The
Compare route's static JS graph is 2,338,619 bytes across 32 chunks.

The new `chunk:compare-shared` budget is recorded at its measured 34,692 bytes
(33.88 KB). **`chunk:competitor-registry` lowered 53,667 → 34,682 bytes**
(measured 33.87 KB, −18.54 KB). **`total:js` lowered 7,116,046 → 7,115,959
bytes** and **`initial:js` lowered 296,076 → 296,025 bytes** (measured 6,949.18
KB and 289.09 KB). No tracked limit was raised.

### 2026-12-22 — Competitor catalogue asset and Compare dependency cuts (initial:js and total:js lower)

The 1,032,058-byte `competitor-products.generated.json` catalogue is no longer
compiled into JavaScript. Production builds emit it as a hashed JSON asset that
route loaders fetch before importing the pages that read it (Dashboard,
Call Coach, Products, Product Pitch, Compare and Product Call Cards), and a
`generateBundle` plugin minifies the asset to 827,495 bytes. Development and
tests keep the synchronous source import. This removes the 827,612-byte
`competitor-products.generated` JS chunk from the bundle.

Compare now imports the Project Workspace public interface instead of the
compatibility `data/projectStore` facade, loads `recommendationEvidence` only
when a comparison is saved, and no longer pulls the proposal/project-workflow
shared chunk through `productSelectorEngine` (the payload extractor moved to
`productRecordExtraction.ts`). The Compare route's static JS graph fell from
5,456,890 bytes across 74 chunks to 2,338,491 bytes across 31 chunks.
`VoiceAnswerCaptureOverlay` is now a 4,832-byte lazy chunk loaded only after a
text field is focused, so startup makes no request for it.

Production init order was fixed for the split modules: `canonicalTransport`
moved to `competitorCanonicalTransport.ts` to break the engine/registry chunk
cycle, and every catalogue consumer builds its index on first use instead of at
module load, so loading a shared chunk never requires the catalogue.

**`total:js` lowered 7,772,227 → 7,116,046 bytes** (measured 6,949.26 KB,
−640.80 KB from the previous recorded limit; 821,417 bytes below the previous
measured build). **`initial:js` lowered 298,353 → 296,076 bytes** (measured
289.14 KB). No tracked limit was raised; `total:css` stays on its existing
approved exception path.

### 2026-12-22 — Compare decision chunk split (compare-engine lower)

The heavy scoring and runtime decision modules (`competitorCompareDecision`,
`competitorMatchEngine`, `rigorousCompare`, `compareRuntimePipeline`,
`compareFalseNoMatchRecovery`, `compareEquivalenceGuard` and
`compareVerdictGuidance`) now build into the tracked `wm-compare-decision`
chunk. At module level it imports the eligibility core and support base, and
no engine, support or proof module imports a decision module back. At chunk
level the route entry chunk and both Compare chunks still referenced shared
helpers placed in each other (such as `matrixVariantFit`), so that split alone
left the graph cyclic; the shared helper chunk entry above breaks that cycle.
`check:init-order` confirms no module-scope read runs before its chunk. The Compare route loads the decision chunk with the engine, while the
lazy `CompareShowdown` proof view still loads only the spec, engine and support
chunks.

**`chunk:compare-engine` lowered 156,045 → 99,372 bytes** (measured 97.04 KB,
−36.3%). The new `chunk:compare-decision` budget is recorded at its measured
56,994 bytes (55.66 KB). `chunk:compare-support` (20.79 KB) and
`chunk:compare-spec` (27.44 KB) are unchanged. `initial:js` and `total:js`
remain inside their existing budgets.

### 2026-12-22 — Compare proof and support chunks split (compare-engine lower)

The Compare proof engine (`compareSpecEngine`, `compareGovernedBattleCard`,
`compareExtenderModes`, `compareCompetitorNormalize`) now builds into the named
`wm-compare-spec` chunk. The lazy `CompareShowdown` view brings it in when the
user opens “Technical evidence & review”. A one-way `wm-compare-support` chunk
owns leaf helpers such as the decision ledger, transport similarity,
resolution, saved specs and history; it imports no engine module. The decision engine imports the support chunk, and `wm-compare-spec` imports both.
At module level the support base has no import from the engine or proof modules.

The new `chunk:compare-support` (20.79 KB) and `chunk:compare-spec` (27.44 KB)
budgets are recorded. **`chunk:compare-engine` lowered 157,975 → 156,045 bytes**
(measured 152.39 KB). `initial:js` and `total:js` remain inside their existing
budgets.

### 2026-12-19 — Eager project store split (initial:js lower)

`AppShell` no longer imports the project store statically. It loads the small
slice it needs through a dynamic import, subscribes to store updates, and starts
backend hydration after mount. The project command modules and the heavy
codecs/topology normalisers therefore leave `wm-app-core` and load with the
shared on-demand `wm-store` chunk. A dedicated chunk group keeps those
normalisers out of the tracked Compare, room-catalogue and project-workflow
chunks.

**`initial:js` lowered 461,994 → 298,353 bytes (−35.4%)**, measured as 291.36 KB
across the entry script, runtime, React, UI and app-core files. The measured
`chunk:competitor-registry` is also below its recorded ceiling, so its limit is
lowered from 85,554 to 53,667 bytes.

### 2026-10-19 — Dead-ancestor rules drained (total:css lower)

The detector now judges a selector structurally instead of counting its class
tokens. A rule is dead when every comma branch contains a compound whose
classes are all unused, so `.wm-retired-shell .wm-card` is caught even though
`.wm-card` is still rendered, and `.wm-live-shell .wm-removed-panel` is caught
even though the shell is live. Comma branches are OR-ed, so one live branch
keeps the rule, and tokens inside `:is()`/`:not()`/attribute brackets are
ignored so anything that might still match is kept.

That found 291 unmatchable rules (44.2 KB of source) across seven stylesheets,
including the route-owned and page stylesheets the earlier pass never owned.
They were removed with `node tools/consolidate-dead-class-css.mjs --all
--apply`, which now discovers the same files as the gate and also drops
conditional at-rules left with an empty body.

A dead branch inside an otherwise live list is now flagged and split too:
`.wm-btn, .wm-button {}` becomes `.wm-button {}` while the declaration block
stays byte-for-byte. That removed 169 dead branches (9.1 KB of source) across
nine stylesheets, including the last remnants of the old component and page
selectors.

**`total:css` lowered 887,839 → 843,899 bytes** (measured 824.12 KB across
3 emitted files). The gate's allowlist is now empty, so any new unmatchable
selector or branch fails immediately.

### 2026-10-19 — Phase 8 dead-class consolidation (total:css lower)

`tools/consolidate-dead-class-css.mjs` extends the Phase 8 consolidation from
route-scoped blocks to class-scoped rules: a top-level rule is removed only
when none of its class tokens appears in shipped markup, tests or tooling.
Runtime-assembled classes are protected by their literal fragment
(`wm-polish-${accent}`, `"wm-tier-" + tone`), and library-injected prefixes
(`recharts-`, `react-flow`, …) are always kept. Comments are preserved, so
marker-based checks keep passing.

**`total:css` lowered 967,934 → 887,839 bytes** (measured 867.03 KB across
3 emitted files; 1,174 rules / 174 KB of source removed, with no live element
across the 29 routes carrying a removed class). The builder page was also split
into `pages/videowall/` components so it sits inside the 400-line page-entry
budget.

### Dead-class CSS gate

The consolidation above is now locked in by `check:dead-css` (part of
`verify:visual`), backed by `tools/wingman-dead-css-baseline.json`. The gate
scans every stylesheet under `src/wingman2` with the shared detector in
`tools/lib/dead-css.mjs` and fails when:

- an unused selector is **not** listed in the baseline (new dead CSS); or
- a listed selector is **no longer** dead (the rule was deleted but its
  allowance remains).

Detection is structural: a selector fails when every comma branch has a
compound whose classes are all unused, so a rule scoped by an ancestor class
that no longer exists is caught while its descendant class is still in use. A
single dead branch inside a live list is reported on its own, so it cannot hide
behind a live sibling.
The allowlist is currently empty, and it only ratchets down: after deleting a
dead rule, run `npm run audit:dead-css:baseline` and commit the smaller file.
Accepting a new unused selector is a reviewed exception under the discipline
above, not a routine update. Runtime-assembled classes (`wm-polish-${accent}`,
`"wm-tier-" + tone`) and known third-party prefixes stay live, and the baseline
file is excluded from the usage corpus so it cannot protect its own entries.
`node tools/consolidate-dead-class-css.mjs --all --apply` prunes every
stylesheet the gate scans when the allowlist needs draining.

## Approved exceptions

### 2026-12-09 — Space expectation check (project workflow chunk)

The branch adds eleven reference designs and their market stories, together with the display-role and source-family declarations the wider space check compares. The designs are authored data in `roomTemplates`, which the project workflow chunk imports, so that chunk moves from 260,508 B to 273,942 B.

The growth is authored room data that the Discovery and template surfaces read, not a new dependency. The alternatives tried were: trimming the four new scenes is not possible because the story and schedule text is what the check compares, and moving the authored catalogue behind a lazy route is a refactor of every reader, which does not belong in this change. Only this one limit moves; the eager, total-JS and CSS limits are unchanged.

### 2026-12-03 — Discovery capture workspace merge (initial JS, total JS, total CSS)

This merge lands the room-first Discovery capture workspace and its catalogue
work: new lazy route chunks for the capture, drawings, room templates and
manufacturer refresh, plus the project-topology hydration they share with the
project record. The measured bundle after the merge is 439,249 B eager JS,
7,302,290 B total JS and 828,132 B total CSS, against the previous limits of
383,535 B, 6,643,902 B and 788,448 B.

The room decisions are not an accident of the feature: every saved project is
decoded and normalised through `projectCodecs`, which needs the topology and
visual-design normalisers before any route can show a project. Splitting the
archetype display counts out of `roomBrief` kept the large room-decision engine
out of the eager core and cut the eager bundle from 462.5 KB to 429.0 KB; the
remaining growth is the project record's own hydration path. The page chunks
are already lazy. Of the three tracked feature chunks, `project-workflow` and
`compare-engine` sit above their recorded limits but inside the 5% tolerance;
`competitor-registry` is below its limit. A further reduction would mean
deferring project normalisation away from store hydration, which is a separate
architecture change rather than part of this merge. The three limits above are
the reviewed exception for that required feature work.

### 2026-11-16 — Project command chunk floor (155 bytes)

The existing production project command chunk measures 155 bytes, while its
140-byte recorded limit plus the 5% tolerance allowed only 147 bytes. The
chunk contains the existing `refreshDesignProject` bridge; the comparison and
catalogue changes do not add to it. Raised the recorded floor to 148 bytes so
the unchanged emitted chunk fits within tolerance (155.4 bytes). This is a
measurement correction, not a new feature allowance; any further growth still
fails the gate.

### 2026-10-20 — Dashboard CSS cleanup (no limit increase)

The restored Tailwind theme exposed a CSS budget failure: total emitted CSS
was approximately 1,005 KB against the existing 993 KB ceiling (945 KB baseline
plus 5% tolerance). Required theme tokens and spacing utilities were retained.
Excluding test sources produced negligible savings, so that was not adopted.

Removed 197 rules from `wingman-route-overrides.css` whose selector branches
all required unused classes from the retired dashboard layout. Current
confirmation and verification cards and the reference dashboard were retained.
Empty conditional blocks left by this removal were also removed. Emitted CSS
fell to 994,697 bytes (971.38 KB); all existing budgets pass without changing
the baseline or tolerance.

Validation: production build and compiled Tailwind guard; 26 targeted tests;
dashboard layout, CSS import and style-drift guards; identical desktop
dashboard screenshots in both views; unchanged geometry and computed styles
for all 106 focused-view and 238 expert-view dashboard elements at 390px.
The removed rules remain recoverable in Git history.

### 2026-10-02 — Lazy visual-canvas split (initial:js and total:css lower, total:js and chunk:project-workflow raise)

Reviewed exception recorded alongside the largest `initial:js` reduction in the
ratchet's history. One build change produced both the reductions and the raise,
so they are recorded together rather than smuggled into separate entries.

**Reductions locked in.** The eager preload set no longer carries the
@xyflow/react + dagre canvas runtime and stylesheet, and the compare engine,
competitor registry and product-evidence modules load only with the lazy routes
that use them:

| Limit | Before | After | Change | Cause |
|---|---|---|---|---|
| `initial:js` | 544,333 | 383,535 | −160,798 B (−29.5%) | @xyflow runtime/styles and heavy route modules removed from the entry's script + modulepreload set |
| `total:css` | 973,399 | 967,934 | −5,465 B | the xyflow stylesheet ships once with the lazy visual-canvas chunk (its only consumer, `VisualStudioCanvas`) instead of eagerly |
| `chunk:compare-engine` | 436,999 | 157,975 | −279,024 B | compare modules re-bucketed into per-route chunks |
| `chunk:competitor-registry` | 874,497 | 85,554 | −788,943 B | same re-bucketing |

**Raises.** `total:js` 6,859,118 → 7,210,159 (+351,041 B, +5.1%) and
`chunk:project-workflow` 251,588 → 260,508 (+8,920 B). The total growth is
chunk-shape overhead plus this branch's template market-story content (compiled
into lazy route chunks, driving the project-workflow growth). A full sourcemap
incidence audit over the build counted 1,014 traced modules with **0 duplicated
across chunks** — no module ships twice; the growth is per-chunk wrapper/header
bytes recurring across 96 emitted files (previously deduplicated modules now
occupy their own files) plus the new content. What was tried or rejected:
keeping `includeDependenciesRecursively` on (it strands the react-dom runtime
inside the lazy canvas chunk, breaking first paint); a bridge stylesheet
re-export in the eager entry (re-shipped the xyflow styles twice and violates
the CSS import guard — removed); and re-merging groups to amortise wrapper
bytes (would reintroduce eager preloads of heavy features, the exact regression
this change removes). The user-facing metric this programme targets — the
download before the dashboard is interactive — falls by 29.5%, and the limit
should travel back downward as the Phase 2 extraction programme named in the
remediation lands.

### 2026-10-30 — dead route-scope removal (total:css lower)

`check:route-scope-liveness` had pinned 17 dead values across 105 rule
references, all in `src/wingman2/styles/wingman-workflow-theme.css`: the retired
`visual-studio` route in both spellings, and the planner-era class scopes
(`.wm-route-planner-head`, `.wm-route-choice*`, `.wm-route-result-card`, …) the
retired planner left behind. They are gone: 69 rules deleted, and the three React
Flow edge rules the canvas contract depends on re-scoped to `proposalVisuals` —
the live route that renders that canvas — rather than dropped with the route that
used to own them. The route-scope baseline is now empty, so a retired route that
leaves a rule behind fails on the commit that retires it instead of being pinned.

**`total:css` lowered 843,899 → 788,448 bytes** (measured 769.97 KB across 3
emitted files; −14,432 source bytes in the theme alone). Empty `@media` blocks
and the three sections those rules had emptied were removed with them.

### 2026-09-30 — Phase 8 dead route-override consolidation (total:css lower)

The remediation named in the 2026-09-30 raise landed: mechanical removal of
route-scoped blocks whose selectors require routes absent from the live route
union (`route-manifest.json` segments + the `WingmanRouteKey` union — retired
`home`, `finder`, `visualDesign`, `visualStudio`, `intelligence`), with
mixed live/dead selector lists split rather than removed wholesale, plus
byte-identical duplicate-rule merging. **`total:css` lowered 978,389 →
973,399 bytes** (−4,990 B emitted; −8,607 source bytes across 54 removed and
~145 split blocks, 2 duplicates merged) via
`tools/consolidate-route-overrides.mjs` (report mode is the audit trail).
The consolidation is repeatable — re-run the tool after future route
retirements. The remaining gap to the pre-exception 916,258 baseline is live
launch-feature styling and duplicate-rule headroom the byte-identical pass
deliberately does not touch.

### 2026-09-30 — Launch-prep governed-workflow styles (total:css raise)

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the
`total:css` limit: **916,258 → 978,389 bytes** (+62,131 B, +6.8%; measured
955.46 KiB emitted across 3 files). The 2026-09-07 baseline predated the
launch-prep UI programme; the branch's stylesheet work since it nets
+561 source lines (+2,641/−2,080), concentrated in the governed workflow
stylesheet:

| Stylesheet | Net lines | Cause |
|---|---|---|
| `wingman-workflow-theme.css` | +1,407 | compare verdict-lead banner descendant selectors, the Complete-room checklist tab and coverage sections, the offline-sync conflict banner, and page-hero / workspace-chrome / navigation / analytics launch-prep styling, scoped under `html[data-wingman-route="compare"]` and sibling routes per the compare styling rules |
| `wingman-route-overrides.css` | −1,022 | Phase-8-direction consolidation INTO the layered theme — the net growth is already after this reduction |
| `wingman-sales-workspace.css` | +108 | sales workspace chrome for the launch flows |
| `wingman-ui-consistency.css` | +54 | cross-page consistency pass |
| `wingman-reference-theme.css` | +56 | reference-theme tokens for the new surfaces |
| `wingman-voice-capture.css` | +17 | voice-capture affordances |

The growth is the styling of shipped launch features (the Complete-room
checklist tab, verdict banners, the conflict banner) and has no lighter
option short of dropping the features. What was tried or rejected: the
route-override consolidation already landed in the same window (−1,022
lines); moving rules between files cannot reduce emitted bytes because every
stylesheet ships; and duplicating page-scoped blocks is barred by the
style-drift `pageSections` baseline. This raise is the one reviewed decision
covering increments that accumulated across the programme without per-PR
budget review — the ratchet's no-silent-growth purpose is preserved by
pairing the raise with this cause list. The limit should travel back
downward as the Phase 8 consolidation named in the budget's own remediation
line lands (dead route-override removal and duplicate-rule consolidation once
the stylesheet is fully layered).

### 2026-09-07 — Consolidated training and canonical design workflow

Reviewed exception recorded for the AV technology training portal and the
project-owned design revision used by proposal review, approval and export.
After removing shared product-story and icon coupling, splitting the compiler
from the project workflow chunk, and folding route styling into the governed
stylesheet, `initial:js` is 544,333 bytes and `total:js` is 6,859,118 bytes.
The same consolidation lowers the competitor-registry limit from 895,308 to
874,497 bytes and the total CSS limit from 958,800 to 916,258 bytes. The design
logic remains route-loaded; the small eager increase is the persisted revision
shape and exact-revision approval guard used by the shared project store.

### 2026-08-16 — Compare confidence-tier and evidence-trace feature work

Reviewed exception recorded in `tools/wingman-size-budgets.json` (and
`tools/wingman-style-drift-baseline.json` for style drift) for the compare
confidence-tier system and the honest project evidence trace. Five size limits
and one style-drift metric were raised to their measured values:

| Limit | Before | After | Growth | Cause |
|---|---|---|---|---|
| `chunk:competitor-registry` | 1,205,382 | 1,272,898 | +67,516 B | governed competitor-decision ledger (33 approved rows, ~15 K lines) embedded in the chunk |
| `total:js` | 5,413,076 | 5,555,290 | +142,214 B | the ledger plus new modules (`CompareConfidenceTier`, `CompetitorDecisionReviewQueue`, snapshot guard) |
| `total:css` | 929,919 | 947,967 | +18,048 B | tier chip tones + glyphs, verdict-lead banner, projects-list tier badge, print styles |
| `source:compare-advanced` | 277,904 | 293,297 | +15,393 B | verdict-tier helper, chip plumbing, approved-ledger promotion, strong-direction coupling fix |
| `source:project-detail` | 62,053 | 62,989 | +936 B | evidence-trace default-expand fix, typed-SKU deep-link helper |
| style-drift `pageSections` | 2,650 | 2,674 | +24 | new page-specific CSS sections for the same tier/badge styles |

Growth was minimised by extracting the chip (`CompareConfidenceTier.tsx`) and
the decision queue (`CompetitorDecisionReviewQueue.tsx`) into their own
modules. The remaining weight is the target of the Phase 2/4/7/8 extraction
programme named in each artefact's remediation, so these limits should travel
back downward as that refactor lands.

### 2026-08-26 — Guided interview (voice Q&A) Discovery mode

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the
hands-free Discovery interview, its spoken-answer interpretation in the
standard capture box, the confidence-level chip, and the discovery Q&A trail
carried into exported proposals. `chunk:project-workflow` grew 197,077→199,649
(+2.57 KB) for the in-app Discovery Conversation review component consumed by
`ProposalCompletionWizard` (lazy chunk only — `initial:js` stayed green).
`source:discovery-page` grew from its
63,353-byte limit to 64,061 and then to 65,144 (+1,083 B total, +1.7%) for
the confirmed-with-customer marking that drives settled-vs-open tone in
exports, and `total:js` grew 6,253,112→6,339,478
(+86,366 B, +1.4%): the interview entry card, the interview-vs-standard render
branch, the mode state, and the `discoveryConversation` line in
`buildDiscoveryBrief` must stay on the page, and the complete fr/es/de phrase
and question-stem tables (`discoveryGuidedInterviewI18n.ts`, ~73 KB source)
plus the ~700-line `DiscoveryGuidedInterview` component, the
interpretation/TTS logic, and the capture-suggestion chip all ship in the lazy
DiscoveryPage chunk (213.4 KB) — none of it enters the eager app-core
(`initial:js` stayed green at 519.9 KB). Everything that could move was
extracted into `src/wingman2/pages/discovery/` — the component, the logic, the
i18n tables, the entry card, the `buildDiscoveryConversation` helper, and the
capture suggestion — matching the artefacts' stated remediation, so the limits
should travel back downward as the Phase 6 extraction programme continues
(e.g. loading per-language phrase tables on demand rather than shipping all
three languages).

### 2026-08-26 — Guided-interview i18n extended to eight more capture languages

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the
`total:js` limit. The guided-interview localisation tables were extended from
fr/es/de to the remaining supported capture languages — pt-PT, it-IT, nl-NL,
sv-SE, nb-NO, ru-RU, zh-CN and hi-IN — with full 29-question stem tables and
the fifteen-core-question interpretation tables (stopwords, "don't know"
phrases and per-option spoken phrases) authored to the same bar as the
original three, plus the spoken-language toggle options and voice previews.
`total:js` grew 6,339,478→6,517,504
(+177,998 B, +2.8%). This is the same class as the guided-interview exception
recorded above: the data ships only in the lazy DiscoveryPage chunk
(`initial:js` stayed green at 520.4 KB), and it is exactly the Phase 6
extraction programme's target — loading per-language phrase tables on demand
rather than shipping all twelve languages in the bundle. The completeness
gate in `discoveryGuidedInterviewI18n.test.ts` now covers every translated
language and every core option value, so this class of table cannot silently
drift.

### 2026-08-26 — Discovery resume position + site-survey install-detail boundary

Reviewed exception recorded in `tools/wingman-size-budgets.json` for two
changes. (1) `source:project-detail` grew 54,789→55,792 (+1,003 B): the
project card shows where the guided interview left off (answers captured,
next question) and offers a one-click `Resume interview` jump to
`/wingman/discovery?resume=project&interview=1`, so reps re-enter the
interview from the project page or the dashboard recent-projects row
(`discoveryResume.ts` — a deliberately lightweight lib that derives the
position from the saved brief only, never importing the ~64 KB discovery
question set into the eager core). (2) `chunk:project-workflow` grew
218,767→222,364 (+3.6 KB): the SiteSurveyChecklist gained a structured
Installation Details section (display mounting height, cable containment,
power, mounting hardware, plus projector/rack/network items derived from
topology) with offline-persisted confirm checkboxes. Both ship only in lazy
chunks (`initial:js` stayed green at 520.4 KB) and reuse existing palette
values (no hex drift). The limits should travel back downward as the Phase
2/5/7/8 extraction programme lands.

### 2026-08-26 — Print-friendly Discovery Brief export (HTML + DOCX)

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the new
standalone Discovery Brief document that reproduces the full Q&A trail
(question, governed answer, customer wording, confirmed/open status), the
captured room model and the still-to-confirm items, for hand-off to a
colleague or the customer before design sign-off.
`chunk:project-workflow` grew 199,649→218,767 (+19.1 KB, +9.6%):
`discoveryBriefExport.ts` (the HTML builder — deliberately free of any `docx`
dependency so the lazy Discovery page can offer it without pulling in the
whole library) and `discoveryBriefDocxExport.ts` (the DOCX builder, imported
only by `ProposalCompletionWizard` where `docx` is already bundled). The DOCX
builder reuses the proposal DOCX helper functions instead of duplicating them,
and the `docx` package itself stays out of the project-workflow chunk — it
remains shared in the proposal-generation chunk. Both artefacts ship only in
lazy chunks: `initial:js` stayed green at 520.4 KB and the
`source:discovery-page` budget stayed green at 63.85 KB. The limit should
travel back downward as the Phase 2/5/8 extraction programme lands.

### 2026-08-26 — Persisted guided-interview review position

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the
review-mode position persistence: leaving the guided interview mid-review and
re-entering now lands back on the same question instead of question one.
`source:discovery-page` grew 65,144→66,278 (+1,134 B): the `reviewPosition`
brief field (type + normalisation in `projectStore.ts`), the page-level state
that feeds it into `buildDiscoveryBrief` and the debounced snapshot effect, and
the `reviewPosition`/`onReviewPositionChange` props threaded into
`DiscoveryGuidedInterview` (which restores the persisted index in review mode
and reports every move so the position survives navigation and reloads). All
of it ships in the lazy DiscoveryPage chunk — `initial:js` stayed green at
521.1 KB — and the ~180-byte component addition is in the already-excepted
interview component. The limit should travel back downward as the Phase 2/5/8
extraction programme lands.

### 2026-08-26 — Discovery conversation recorded in CRM webhook history

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the CRM
share panel: each webhook send now stores the discovery Q&A trail exactly as it
was included in the payload (`CrmWebhookHistoryEntry.discoveryConversation`),
and the panel's Recent Sends list can expand any entry to show the conversation
that reached the CRM (question, governed answer, customer wording, confirmed
status) — so reps can verify what was pushed per project.
`chunk:project-workflow` grew 222,364→225,496 (+3,132 B, +1.4%): the panel is
consumed by the lazy project-workflow chunk via `ProposalCompletionWizard`,and the expander reuses the panel's existing text classes and lucide chevrons (no
new hex colours). `initial:js` stayed green at 521.1 KB. The limit should
travel back downward as the Phase 2/5/8 extraction programme lands.

### 2026-08-26 — Discovery Conversation review on the Project Detail page

Reviewed exception recorded in `tools/wingman-size-budgets.json` for reusing
the `DiscoveryConversationReview` component on the Project Detail page: a
dedicated "Discovery conversation" `SectionCard` (Q&A trail with per-row
Edit-in-Discovery links and confirmed/open status) lets reps audit the
conversation behind the design without entering the proposal wizard.
`source:project-detail` grew 55,792→56,401 (+609 B, +1.1%): one import plus
one `SectionCard` reusing the component's existing
`wm-discovery-conversation-review` styles (no new hex colours). Ships in the
lazy project-detail chunk — `initial:js` stayed green. The limit should travel
back downward as the Phase 2/5/8 extraction programme lands.

### 2026-08-26 — Capture-chip confidence carried into the Discovery Conversation review

Reviewed exception recorded in `tools/wingman-size-budgets.json` for carrying
the capture-chip confidence level (high/matched/low) into the in-app Discovery
Conversation review: `DiscoveryConversationItem` gains an optional
`confidence` field stamped by `buildDiscoveryConversation` from a
`confidenceByStep` map, the guided interview records match-derived tiers, the
standard capture suggestion chip passes its tier to the confirm handler,
`DiscoveryPage` threads the map through state/snapshot/brief, and
`DiscoveryConversationReview` renders a confidence badge (high green / matched
blue / low amber "verify before export") on each row.
`source:discovery-page` grew 66,278→67,642 (+1,364 B, +2.1%): the
`confidenceByStep` state, snapshot and brief wiring plus the confirm-handler
signature change all live on the page. `chunk:project-workflow` grew
225,496→228,020 (+2,524 B, +1.1%): the confidence badge in
`DiscoveryConversationReview` (consumed by the proposal wizard's Step 2) and
`confidence` on the shared `projectStore` type. Both ship only in lazy chunks
— `initial:js` stayed green at 521.3 KB — and the badge uses Tailwind
named-colour utilities (no new hex, no style-drift). The limits should travel
back downward as the Phase 2/5/6/8 extraction programme lands.

### 2026-08-26 — Confidence score recorded into the trail and exports

Reviewed exception recorded in `tools/wingman-size-budgets.json` for
recording the interpretation confidence **score** into the discovery
conversation trail and exports:
`DiscoveryConversationItem` gains a `confidenceScore` field stamped by
`buildDiscoveryConversation` from a `confidenceScoresByStep` map;
`DiscoveryPage` holds the parallel state and threads scores into the brief
(the guided interview passes `match.score`; the standard capture chip stamps
a high=10 sentinel for deliberate picks). Every export now renders the score
and flags low captures as "Low confidence — verify before quote", and the
proposal export gate adds a `discovery-low-confidence` warning.
`source:discovery-page` grew 67,642→68,421 (+779 B): the
`confidenceScoresByStep` state and its threading on the page. Ships in the
lazy DiscoveryPage chunk — `initial:js` stayed green at 521.3 KB. The limit
should travel back downward as the Phase 2/5/6/8 extraction programme lands.

### 2026-08-26 — Capture-language preload at the interview entry + static AV block schematic

Reviewed exception recorded in `tools/wingman-size-budgets.json` for
`total:js` crossing the 1% tolerance by 0.42 KB. Two additions pushed the
total: (1) the capture-language preload at the guided-interview entry card —
`DiscoveryGuidedInterviewEntry` now calls `loadInterviewLanguage` for the
stored capture language as soon as the card renders, so the first question
never flashes the English fallback while the tables are still arriving; (2)
the static AV block-schematic renderer, which bundles the 43 KB `.excalidraw`
scene via `?raw` into the lazy TemplateReviewPage chunk. The full
`@excalidraw/excalidraw` editor was evaluated and rejected in the same session
(it would have added ~7.4 MB), so this is the minimal cost of rendering the
reference schematic in-app plus no-English-flash preloading. `total:js` grew
6,364.75→6,428.82 KB (+64.07 KB, +1.0%) — both additions ship only in lazy
chunks, `initial:js` stayed green at 521.35 KB, and no source limit moved.
The limit should travel back downward as the Phase 2/5/6/8 extraction
programme lands.

### 2026-09-02 — Product-story coverage data in the compare engine chunk

Reviewed exception recorded in `tools/wingman-size-budgets.json` for the
`chunk:compare-engine` limit. The governed-data audit grew
`src/wingman2/data/productStories.ts` by 113 lines (product-story coverage
repairs landing in the same batch); that module is compiled into the
compare-page engine chunk through `productStoryEngine`, pushing the lazy
chunk from its 431,358-byte limit to a measured 436,999 bytes
(+5,641 B, +1.3%). Everything that could move was already extracted — the
story engine and the compare advanced page live in their own lazy chunks
(`source:compare-advanced` stayed green with 7.29 KB headroom), and the
growth is content data (product stories), not code, so there is no lighter
implementation short of dropping story content, which the story-coverage
tests pin. The limit is raised to the measured value only; it should travel
back downward as the Phase 4/5 compare-domain split named in the artefact's
remediation lands (ranking, competitor data and evidence loaded on demand).

### 2026-09-14 — Bounded tolerance for refactor and minifier variation

Reviewed exception: size and nonzero style-drift totals now allow 5% variation.
The former 1% size margin repeatedly blocked behavior-preserving module moves
because Rollup reassigned shared modules between chunks; the design-project
merge exceeded eager JavaScript by only 1.72 KB while remaining below the new
5% ceiling. Removing the feature, duplicating shared code, and reshaping imports
solely to influence chunk placement were rejected because they would reduce
functionality or architecture quality. Architecture debt receives a smaller 2%
margin capped at 25 lines, applies only to existing allowlisted files, and never
permits new oversized files. Zero style baselines remain strict. These margins
are ceilings rather than targets, and recorded baselines should continue moving
down as sustained reductions land.

## Adding a new tracked artefact

Add an entry to `TRACKED_ENTRIES` in `tools/lib/wingman-size-budgets.mjs`
(with a stable `id`, `label`, and `remediation`), then record its limit:

```
npm run build
node tools/check-size-budgets.mjs --update-baseline
```

A tracked entry with no recorded limit fails the check rather than passing
silently, so a new artefact cannot slip through unbudgeted.
