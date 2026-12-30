# WyreStorm product lifecycle mechanism

How Wingman keeps WyreStorm product information current: how end-of-life products
are flagged and archived, and how superseded versions are identified and routed to
their replacement.

## Sources of truth

The authoritative inputs are the governed WyreStorm source files:

| File | Meaning |
|------|---------|
| `data-sources/wyrestorm/lifecycle.csv` | Active, review, discontinued, do-not-spec and cable business decisions |
| `data-sources/wyrestorm/products.csv` | Product identity, classification and commercial facts |

These are parsed by [`wyrestormSkuBusinessStatus.ts`](../src/wingman2/lib/wyrestormSkuBusinessStatus.ts)
into a single `active | discontinued | do-not-spec | cable | unlisted` status.

## Runtime: never present an EoL or superseded product as current

[`wyrestormProductLifecycle.ts`](../src/wingman2/lib/wyrestormProductLifecycle.ts)
is the single entry point. `resolveProductLifecycle(sku)` returns the business
status, whether the SKU is `recommendable`, and — when it is superseded — the
current `supersededBy` replacement plus rep-facing guidance. Call it anywhere the
app is about to position a SKU (Compare leads, Finder, Product Positioning,
Proposal) so an EoL or superseded product is flagged rather than sold as current.

Confirmed supersessions live in the curated `WYRESTORM_SUPERSESSIONS` map (a
discontinued predecessor → its active successor, e.g. `SYN-TOUCH10 → SYN-TOUCH10-V2`).
Entries are promoted there from the reconciliation report once a human confirms the
successor is current.

## Direct route gate vs reconciliation

Direct product routes use the shared `isRetiredProductSku` gate. It blocks
`discontinued`, `do-not-spec`, superseded and admin-blocked SKUs. It does not block
`cable` or `unlisted` SKUs. Cable SKUs are current catalogue accessories and can open
as product details, but they are not lead recommendations. Unlisted SKUs are
unproven, not confirmed retired, so they stay reachable while the REVIEW list asks
for a status decision. The same gate is used by Product Pitch, Proposal Visuals,
Product Family links and the catalog browser.

The reconciliation copy checks report every non-active SKU on their six surfaces:
call-card records, positioning cards, commercial overrides, curated call-card copy,
solution product display names and practical-copy tool seeds. Discontinued and
do-not-spec entries fail CI. Unlisted, review and cable entries stay in the report
for human review without failing, so valid family cards and unlisted records remain
visible instead of being deleted just to make the check pass.

## Keeping it up to date — the cadence

1. **Discover new / removed products from WyreStorm's site:**
   `node tools/check-wyrestorm-product-updates.mjs` crawls the WyreStorm sitemap and
   writes `public/wyrestorm-product-update-check.json` (products on the site but not
   in the index).
2. **Refresh lifecycle:** import the latest WyreStorm exports with
   `npm run product-update:import-lifecycle -- <active.txt> <discontinued.txt> <do-not-spec.txt> <cables.txt>`,
   then review the resulting source CSV diff. Raw lists are import inputs, not a
   second runtime authority.
3. **Reconcile:** `npm run lifecycle:reconcile`
   ([reconcile-wyrestorm-lifecycle.mjs](../tools/reconcile-wyrestorm-lifecycle.mjs))
   diffs the governed lifecycle source against the live index and stories and writes
   [`docs/wyrestorm-lifecycle-reconciliation.md`](./wyrestorm-lifecycle-reconciliation.md)
   with action lists:

   | Section | Action |
   |---------|--------|
   | **BLOCKED** | Indexed products now discontinued or do-not-spec — retained for catalogue history but excluded from active recommendation paths |
   | **ADD** | Active products missing from the index — add to `data-sources/wyrestorm/products.csv` and `enrichment.json`, then rebuild |
   | **REVIEW** | Indexed products on no business list — verify status, then archive or confirm |
   | **SUPERSEDED** | Version families where a discontinued SKU has an active successor — promote into `WYRESTORM_SUPERSESSIONS` |
   | **STORIES** | Governed stories leading with or recommending a non-active SKU — update the story to the current SKU |
   | **CALL CARDS** | Call-card records that name a non-active SKU — review unlisted entries; remove discontinued or do-not-spec records and their audit entries |
   | **POSITIONING** | Positioning cards or attach references that name a non-active SKU — review unlisted/family cards; update retired or do-not-spec entries |
   | **COMMERCIAL OVERRIDES** | Commercial call-card overrides that name a non-active SKU — review unlisted entries; remove retired or do-not-spec overrides |
   | **CURATED COPY** | Static curated call-card copy that names a non-active SKU — review unlisted entries; update retired or do-not-spec entries |
   | **SOLUTION NAMES** | Solution product display names that name a non-active SKU — review unlisted entries; update retired or do-not-spec entries |
   | **TOOL SEED COPY** | Practical-copy tool seeds that name a non-active SKU — review unlisted entries; remove retired or do-not-spec seeds |

   Reconciliation exits non-zero when **CALL CARDS**, **POSITIONING**, **COMMERCIAL OVERRIDES**,
   **CURATED COPY**, **SOLUTION NAMES** or **TOOL SEED COPY** contain discontinued or
   do-not-spec entries. Unlisted, review and cable entries are reported without failing.
   `npm run verify:build` and the CI `Build` job run `lifecycle:reconcile` and
   `check:product-lifecycle` on every pull request.

4. **Act and re-run** until the actionable lists are clear or consciously deferred.

## Guard rails (enforced in CI)

- [`productStoriesLifecycle.test.ts`](../src/wingman2/data/productStoriesLifecycle.test.ts)
  fails the build if any governed story leads with, or recommends as a companion, a
  do-not-spec or cable SKU. This is what stops an EoL/never-spec product reaching a
  customer-facing card.
- [`wyrestormProductLifecycle.test.ts`](../src/wingman2/lib/wyrestormProductLifecycle.test.ts)
  locks the status and supersession behaviour.
- [`reconcile-wyrestorm-lifecycle.test.mjs`](../tools/reconcile-wyrestorm-lifecycle.test.mjs)
  fails `npm run test` when call-card records, positioning cards, commercial
  overrides, curated call-card copy, solution product names or practical-copy
  tool seeds name a retired or do-not-spec SKU. Unlisted entries are reported for
  review without failing. `npm run lifecycle:reconcile` also exits non-zero for
  the same blocking drift.

Story SKU checks use canonical and alias-aware matching, so malformed spellings such as
`HALO 80` do not match `HALO-80` and appear in the STORIES section for review.

Discontinued/unlisted *references* in stories are reported for review rather than hard-failed,
because some business-list entries are contested (e.g. a controller whose stated
successor is itself listed discontinued) and need a human decision, not an automated
block.
