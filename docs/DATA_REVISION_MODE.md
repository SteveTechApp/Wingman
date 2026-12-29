# Working while product data is revised

Wingman currently defaults to local file storage, including production startup.
Supabase credentials and migrations are optional. Existing remote storage code
is retained for later use. An explicit remote mode with fail-closed enabled still
rejects missing credentials or an unavailable database.

Local application data lives on the server's disk. A deployment with an ephemeral
disk loses local changes on replacement or redeployment; retain that directory
on persistent storage if those changes need to survive.

## Everyday commands

- `npm test`: behavioural tests; current-catalogue acceptance suites are excluded.
- `npm run check:compare-core`: comparison, technology, role and verdict tests.
- `npm run build`: compile the UI without rewriting catalogue sources.
- `npm run build:prepare-data`: regenerate catalogues and indexes after data edits.
- `npm run sync:governed-profiles`: apply approved governed profile facts and rebuild catalogue data.
- `npm run sync:catalogue-confirmations`: regenerate the pending competitor list in `docs/CATALOGUE_CONFIRMATIONS.md` from the decision ledger.
- `npm run verify`: routine application and data checks, including competitor evidence age.

The NHD-0401-MV record uses the reviewed HDMI, control and power specification.
Other records still need reconciliation where reviewed profiles and generated
product data disagree. Comparison uses the regenerated facts alongside its role,
topology, and capacity checks.

## Retained checks

`npm run test:catalogue` runs catalogue acceptance on its own.
`npm run test:strict` includes ordinary behavioural tests and catalogue
acceptance while preserving the separate crash-atomicity lane. Use
`npm run verify:strict` for release verification. It runs the strict suite
and the build, data, contract, and visual gates.

Release acceptance remains blocked on uncovered active-product stories,
technical profiles awaiting human confirmation, and competitor decisions
that need evidence review. The comparison change register identifies models
whose lead SKU or decision type changed against the committed baseline.
Review those directions against manufacturer evidence before issuing affected
recommendations. Refresh the register with
`node tools/snapshot-competitor-match-decisions.mjs --review-register`.
The register leaves the decision baseline and its review status intact.

CI runs the evidence-age gate as part of `verify:data`. The live
evidence-freshness workflow also runs weekly and can be dispatched manually.
The governed-data and vendor-refresh workflows are manually dispatched.
Automatic Supabase jobs run when `WINGMAN_ENABLE_SUPABASE_GATES` is `true`.

`check:competitor-evidence-aging` runs in both data lanes and holds approved competitor evidence to
the same 60-day warn and 120-day failure clock as a confirmed WyreStorm profile,
read from `data/governance/profile-confirmation-aging.json`. A paused refresh
job therefore cannot let a quoted competitor spec go quiet.
The weekly workflow uploads a review queue grouped by manufacturer, including
the source CSV and evidence URL for approved entries past the warning age.
It checks liveness and age without writing catalogue data or advancing a
review date. A reviewer checks the official source and updates the record.

To restore remote persistence, configure `WINGMAN_STORAGE_MODE=supabase-tables`,
the Supabase credentials, and `WINGMAN_STORAGE_FAIL_CLOSED=true`. See
[Supabase setup](SUPABASE_SETUP.md) for the retained migration instructions.
The current Render defaults use file storage and do not request Supabase secrets.
