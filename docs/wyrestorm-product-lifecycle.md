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
discontinued predecessor → its active successor, e.g. `SYN-TOUCH10 → SYN-TOUCH10-V3`).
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

The reconciliation checks report every non-active SKU on eighteen copy, data and
code surfaces: call-card records, positioning cards, commercial overrides, curated
call-card copy, solution product display names, practical-copy tool seeds, product
media records, extender operating modes, product-guide import records, media kit
overrides, catalog overrides, USB tier rules, real AV scenario references, compare
scoring SKU references, active story copy, active positioning copy, active
call-card copy and active product-media names or alt text. Discontinued and
do-not-spec entries fail CI.
Unlisted, review and cable entries stay in the report
for human review without failing, so valid family cards and unlisted records remain
visible instead of being deleted just to make the check pass.

The copy scan reads the fields of active story, positioning, call-card and
product-media records and flags retired SKU mentions in customer-facing copy.
Active product-media display names and `alt` text are scanned too. Retired SKUs
match loose spellings such as `HALO 80` or `HALO80` for `HALO-80`, and distinctive
official product names of retired SKUs are scanned unless an active product has
the same or a near-matching title. It has explicit rules:
- Story and positioning title fields are exempt as official names
  (`plainEnglishName`, `productName`). Call-card display names are Wingman copy
  and are scanned; they must use current active SKUs. For example, the
  APO-DG-DOCK, APO-DG-HDMI and SYN-CTL-HUB display names use APO-DG2,
  APO-DG-HDMI and SYN-TOUCH10-V3 instead of APO-DG1 or SYN-TOUCH10. A call-card
  tag may keep a retired sibling only when it is the exact manufacturer title
  from `products.csv`, compared after decoding HTML entities and dropping the
  trailing ` - WyreStorm`. APO-DG-HDMI's official title names APO-DG1 and DG2, so
  that tag stays because it is the official name, not Wingman copy; a tag that
  only repeats the call-card display name is scanned unless it also matches the
  official title. A version-style mention of the active SKU, such as
  `NHD-CTL-PRO v2` for `NHD-CTL-PRO-V2`, is also exempt.
- Compatibility tags are exempt. A call-card tag that starts with `Compatible`
  describes supported hardware, not an active lead product.
- An active SKU spelling is exempt. A retired SKU followed by tokens that form
    the active record's own SKU (for example `FOCUS 200 PRO` on `FOCUS-200-PRO`
    or `NHD-CTL-PRO v2` on `NHD-CTL-PRO-V2`) is not flagged.
  - History notes are exempt. Fields that hold history, notes, provenance or
    copy-refresh metadata (such as `historyNotes`, `provenance`,
    `copyRefreshRule` and `copyRepairRule`) are not current copy fields.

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
   with action lists. The report and console summary show only surfaces with
   findings by default; run `npm run lifecycle:reconcile -- --all-surfaces` to
   include the zero-count surfaces too. Findings include an active-successor hint
   when one is known (for example `→ use NHD-CTL-PRO-V2`). Use `--surface=name`
   and `--status=status` to filter sections or findings, `--json` to print the
   same filtered data as JSON without writing the Markdown report, and `--strict`
   to make unlisted, review and cable advisory findings fail the run. The lists
   are:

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
   | **PRODUCT MEDIA** | Product-media index entries for a non-active SKU — review unlisted entries; keep retired or do-not-spec records out of the generated index |
   | **PRODUCT MEDIA COPY** | Active product-media display names or alt text mentioning a retired SKU — replace the old name with the active SKU |
   | **EXTENDER MODES** | Extender operating-mode rows for a non-active SKU — review unlisted entries; remove retired or do-not-spec modes |
   | **GUIDE RECORDS** | Product-guide import records for a non-active SKU — review unlisted entries; remove retired or do-not-spec records |
   | **MEDIA KIT OVERRIDES** | Kit overview photo keys for a non-active SKU — review unlisted entries; remove retired or do-not-spec keys |
   | **CATALOG OVERRIDES** | Catalog intelligence override keys for a non-active SKU — review unlisted entries; remove retired or do-not-spec overrides |
   | **USB TIER RULES** | USB tier rule keys for a non-active SKU — review unlisted entries; remove retired or do-not-spec rules |
   | **SCENARIOS** | Real AV scenario references to a non-active SKU — update retired or do-not-spec references to the current SKU |
   | **COMPARE SCORING** | Compare scoring SKU references to a non-active SKU — update retired or do-not-spec literals to the current SKU |
   | **STORY COPY** | Active story copy mentioning a retired SKU — update the copy to the current SKU, or apply an official-name, compatibility-tag or history-note rule |
   | **POSITIONING COPY** | Active positioning copy mentioning a retired SKU — update the copy to the current SKU, or apply an official-name, compatibility-tag or history-note rule |
   | **CALL CARD COPY** | Active call-card copy mentioning a retired SKU — update the copy to the current SKU, or apply an official-name, compatibility-tag or history-note rule |

   Reconciliation exits non-zero when any of these surfaces contains a discontinued or
   do-not-spec entry. Unlisted, review and cable entries are reported without failing.
   `npm run verify:data` and the CI `Verify (data)` stage run
   `check:lifecycle-reconciliation` and `check:product-lifecycle` on every pull
   request. `npm run verify:build` and the CI `Build` job run the same two checks
   with `check:lifecycle-manual-decisions`. The reconciliation and
   manual-decisions checks run in check-only mode and fail when the committed
   report, manual decisions doc or generated backlog section is stale or
   blocking drift remains, without rewriting the tracked files. Run `npm run lifecycle:reconcile` or
   `npm run lifecycle:manual-decisions` and commit the refreshed output after
   lifecycle or product data changes.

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
  overrides, curated call-card copy, solution product names, practical-copy tool
  seeds, product media, extender modes, product-guide records, media kit overrides,
  catalog overrides, USB tier rules, real AV scenarios, compare scoring, active
  story copy, active positioning copy, active call-card copy or active
  product-media names or alt text name a retired or do-not-spec SKU. Unlisted,
  review and cable entries are reported for review without failing.
  `npm run lifecycle:reconcile` also exits non-zero for the same blocking drift;
  `--strict` makes advisory findings fail too.

Story SKU checks use canonical and alias-aware matching, so malformed spellings such as
`HALO 80` do not match `HALO-80` and appear in the STORIES section for review.

Discontinued/unlisted *references* in stories are reported for review rather than hard-failed,
because some business-list entries are contested (e.g. a controller whose stated
successor is itself listed discontinued) and need a human decision, not an automated
block.
