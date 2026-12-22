# Development pass - Compare Trust Layer and governed match decisions

## Goal

Prevent unreviewed or technically incompatible competitor products from being
presented as WyreStorm equivalents.

## Decision classes

Every comparison result must be one of:

1. Confirmed equivalent
2. Closest technical match
3. Architecture alternative
4. Review required
5. No suitable WyreStorm match

Only an approved, evidenced decision may be described as a confirmed
equivalent.

## Mandatory candidate gates

Evaluate these before scoring similarities:

- Product class
- Endpoint role: transmitter, receiver, transceiver, matrix, switcher,
  processor or controller
- Fixed matrix versus extender versus presentation switcher versus AV-over-IP
- Routed I/O, excluding mirrored and loop outputs
- 1G versus 10G transport
- Codec and bandwidth class
- Resolution, chroma and HDR
- USB host/device behaviour
- Audio and Dante behaviour
- Control and network requirements
- Distance
- Dependencies
- Lifecycle and regional availability

A candidate that fails a mandatory architecture or endpoint-role gate must be
rejected regardless of its keyword or similarity score.

## Governed decision ledger

The starter implementation creates:

- `data/governance/competitor-match-decisions.json`
- `data/schemas/competitor-match-decision.schema.json`
- `src/wingman2/lib/competitorMatchDecisionLedger.ts`
- `src/wingman2/lib/competitorMatchDecisionLedger.test.ts`
- `tools/check-compare-trust-layer.mjs`

The ledger stores reviewed match, alternative and no-match decisions. Runtime
storage begins with a versioned local-storage contract. A later server-backed
store can implement the same data contract.

## UI requirements

The Compare result should show:

- Competitor technical fingerprint
- Decision class and review status
- Selected WyreStorm SKU, where applicable
- Matched points
- Important differences
- Dependencies
- Quote blockers
- Evidence
- Confirm, change, reject and save controls

Do not display a generic confidence percentage unless the score is transparent
and repeatable.

## Golden baseline and engine drift gate

`data/governance/competitor-match-decisions.json` also holds a machine
**golden baseline**: the spec engine's current outcome for every approved
competitor row (decision type, lead candidate and option set), stored as
`pending-review` snapshots. Pending snapshots are inert at runtime. Approved
rows govern live Compare: the approved target leads the result, and an approved
`no-suitable-match` suppresses automated candidates. A structured
`reviewedOverride` keeps the human target when the engine snapshot moves.

- Regenerate: `npm run snapshot:competitor-decisions` (runs the live engine
  over all approved rows, writes the ledger, then verifies the written
  baseline against the engine). Only re-run after deliberately reviewing an
  engine or data change that legitimately alters a comparison outcome.
- Guard: `npm run check:competitor-decisions` re-runs the engine and fails
  loudly on any outcome flip (decision type, lead candidate, option set, rating
  drop or extra gap), on any approved row missing a baseline, on any ledger row
  without a reviewer, review date, evidence and quote blockers, on approved
  fingerprint notes that no longer match the source CSV notes, on fingerprint
  product classes or endpoint roles that no longer match the normalized
  competitor sheet, on fingerprint transport classes that no longer match the
  source rows, on generated engine-snapshot evidence that no longer matches the
  structured `engineSnapshot` fields, on any closest-technical-match row
  (including pending-review rows) whose ledger target is not matched by both
  the source CSV `closest_wyrestorm_sku_or_family` recommendation and the
  generated catalog, or on any approved decision with a target whose ledger
  target is not matched by both surfaces. The two recommendation surfaces must
  be identical and both name the target. Battle cards read that generated
  catalog recommendation, so they must match the target that live Compare
  promotes or that the closest-technical-match row records. Pending
  closest-technical-match rows remain inactive for Compare promotion while
  their recommendation surfaces track the recorded target. Approved
  no-suitable-match decisions have no target to align. Wired into
  `govern:wyrestorm` and the CI governed-data gate. Sync stale notes and
  fingerprint classification fields with `npm run refresh:competitor-decisions`,
  which reads the notes from the competitor CSV sources directly; align the
  recommendation in the source CSV and run `npm run data:canonical-products`.
  Each ledger row keeps a
  generated evidence entry (`sourceType: "review"`) whose note comes from the
  structured `engineSnapshot` fields, including the verification flag; refresh
  regenerates that entry, so an engine snapshot change needs no manual blocker
  or note wording edit. When a row has no source URL, the generated entry uses
  `urn:wingman:engine-snapshot` while the review gate still requires separate
  source evidence. Refresh strips legacy hand-written snapshot claims from
  blockers and notes once, keeping human caveats; those fields are not parsed
  with regex as a gate. Refresh leaves the
  ledger and its timestamp unchanged when the engine outcome and source fields
  already match. When an approved row's decision type, target, option set,
  rating or gap count moves, refresh stops and lists the rows that need review;
  review them, then run
  `npm run refresh:competitor-decisions -- --accept-demotions` to update the
  snapshots and return those rows to pending-review. After verification passes,
  refresh clears the resolved pending review register. Use
  `node tools/snapshot-competitor-match-decisions.mjs --review-register` to
  record changed leads and decision types without updating the baseline.
- Structure: `npm run check:compare-trust-layer` requires a populated ledger,
  unique decisions, and that only human decisions carry the approval
  contract.

## Missing competitor SKU workflow

1. Enter missing SKU.
2. Perform controlled live lookup.
3. Collect source evidence.
4. Create a quarantined competitor record.
5. Normalise the technical fingerprint.
6. Require manual review.
7. Approve a match, alternative or no-match decision.
8. Add it to the governed local database.

An unreviewed lookup result must not enter the trusted comparison pool.

## Behavioural tests required in the implementation pass

- Blustream IP250UHD-TX returns transmitter/encoder candidates only.
- Atlona AT-OME-EX-KIT is treated as an extender and any meeting-room
  switcher is labelled as an architecture alternative.
- Lightware LBN-4x3-HBT-PRO uses routed matrix outputs and excludes mirrored
  outputs.
- Unknown 1G AV-over-IP defaults towards NetworkHD 500 unless H.264/H.265 is
  confirmed.
- 10G SDVoE products return NetworkHD 600 candidates only.
- Decoder requests never return transmitter-only lead candidates.
- Unsupported products return an explicit no-match decision.
- Incomplete evidence returns review-required rather than an equivalence.

Tests must execute comparison functions. Source-marker checks are not adequate
as proof of behaviour.

## Integration sequence

1. Read approved ledger decisions before heuristic ranking.
2. Apply mandatory architecture and role gates.
3. Calculate candidate evidence and differences.
4. Return a governed decision class.
5. Add reviewer controls to Compare.
6. Persist decisions.
7. Write the selected decision and evidence to the active project.
8. Add executable end-to-end comparison scenarios.

## Acceptance criteria

- No unapproved result is labelled equivalent.
- Approved decisions are repeatable for the same manufacturer and SKU.
- A no-match decision is persisted and suppresses recurring bad suggestions.
- TX/RX and 1G/10G gates are absolute.
- Mirrored and loop outputs are not counted as routed outputs.
- Missing-SKU results stay quarantined until reviewed.
- Typecheck, Compare tests, full verification and production build pass.
## Runtime wiring completed

- The live Compare page reads approved decisions and promotes the approved target ahead of heuristic candidates.
- Approved no-match decisions suppress recurring automatic suggestions.
- A structured reviewed override supplies the approved target; the engine snapshot stays the drift baseline.
- Pending-review rows never change the live result.
- Only an approved server ledger row can govern live Compare. Browser-local saves are pending-review notes and never become approval authority, even when the server ledger is unavailable.
- Workspace admins review pending Compare decisions in the **Compare Decisions** tab of Data Manager. The queue reads `/api/governance/competitor-decisions/queue` and approves through `/api/governance/competitor-decisions/approve`; both require the admin workspace permission. Each queue row can approve the recorded outcome or select an explicit reviewed decision type, target SKU and reason before the first approval write.
- Compare reviewer controls save browser-local pending-review notes only. They do not approve a decision, enter the server queue, or change live matching. Legacy browser-local approved rows are sanitized to pending notes on read; local confirmed-equivalent claims are downgraded to pending closest-match notes. A workspace admin records confirmed equivalents, closest technical matches, architecture alternatives and no-match decisions in the admin queue.
- An engine row with `review-required` cannot be approved as-is. An admin must select a supported reviewed decision type (and reason and WyreStorm target where required) to record a reviewed override from the queue. The approval and override endpoints reject any target that stays `review-required`. Confirmed-equivalent approval requires a verified engine confirmed-equivalent outcome.
- A ledger row that is both `approved` and `review-required` is invalid. The frontend validator, server approval and override endpoints, approved/queue reads, Compare runtime and verdict pipeline, snapshot structural checks, refresh, JSON schema and trust-layer gate all reject or ignore it. Shared server policy normalizes invalid rows to pending review during ledger merges and writes. Run `npm run refresh:competitor-decisions` to validate engine snapshots; demote invalid rows to pending review in the ledger.
- Confirmed equivalents require a blocker-free good match, reviewer and source
  URL, a verified engine confirmed-equivalent outcome, and server approval from the admin queue.
- 1G and 10G AV-over-IP network classes are an absolute blocker.
- The temporary orphan allowlist was removed.
- Behavioural tests execute governance precedence, no-match suppression,
  transmitter/receiver gating and 1G/10G gating.
- One shared competitor classification and fingerprint model
  (`src/wingman2/lib/competitorCatalogDomain.ts`) supplies the Compare page
  profile, the spec engine normaliser and the ledger fingerprint identity.
  Matrix-purpose products with at least two routed outputs, such as CYP
  EL-44M-VW and CYP EL-42M-PIP, classify as MATRIX on every surface instead of
  splitting into Compare page Matrix and spec engine MULTIVIEW; single-output
  multiviewers stay in the MULTIVIEW lane. For a promoted matrix multiviewer
  with explicit video-wall processing, the spec engine applies the same
  matrix-fit ranking as the Compare page: CYP EL-44M-VW leads MX-0404-SCL
  directly and keeps its approval without a reviewed override.
- A presentation-switcher competitor with a matrix endpoint role may match a
  MATRIX candidate whose official family is Presentation / Room Core. CYP
  OR-32USBC-4K22 therefore resolves to MX-0402-MST-V2 on both the Compare page
  and the spec engine, as a pending-review closest technical match. Matrices
  from other families remain a hard class mismatch.
