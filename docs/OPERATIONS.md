# Wingman Operations Runbook

## Advisory email and flake rehearsals

Email delivery is opt-in: set repository variables `ALERT_EMAIL_ENABLED=true`
and `ALERT_EMAIL_TO` to the desired recipient. Delivery uses authenticated SMTP
with STARTTLS. Configure repository secrets
`ALERT_SMTP_HOST`, `ALERT_SMTP_USERNAME`, and `ALERT_SMTP_PASSWORD` through
GitHub Settings; optional `ALERT_SMTP_PORT` defaults to 587 and
`ALERT_EMAIL_FROM` defaults to the SMTP username. Missing credentials produce
an explicit delivery failure. Credentials must never be committed or pasted
into a chat. No email credentials were present when this integration was added.

Dispatch Dependency Advisory Alert with `rehearsal=true` to use the synthetic
GHSA fixture: the collector must exit 1 and render its finding table. Rehearsals
do not send email. A survey error exits 2 and must never report a clean night. Unassessable OSV
records, empty dependency closures, and invalid npm reports are survey errors;
the log identifies unresolved packages and advisory IDs.

Dispatch Optional flake characterization with lane `crash` or `precommit` to
run the same tree twice. A mixed pass/fail result files an issue containing
both log tails and the run URL; all logs are retained as artifacts. CI's
`Pre-commit lane ×2` check runs the same `precommit:check` command as the local
hook in two parallel passes and summarizes them under one required check. The
`check:precommit-hook` guard keeps that lane and the hook's early steps aligned;
lint, typecheck and the wiring guards also run once in the other CI jobs. The
normal precommit characterization files issues on main pushes and same-repository
pull request runs; fork PRs retain logs without requiring write credentials.

Current default: Wingman uses local file storage and does not require Supabase.
The database-backed deployment procedures below are retained for later use.
See [data revision mode](DATA_REVISION_MODE.md) for current defaults and restoring gates.

Operational procedures for running Wingman in production: secrets, key rotation,
storage, monitoring, incident response, repository hygiene (dropping a stash without
losing it), and the CSRF protection layer (enabled by default).

This complements `DEPLOYMENT.md` (how to deploy) and `SUPABASE_SETUP.md` (database setup).

---

## 1. Environment & Secrets

All secrets are supplied via environment variables — **never commit a populated `.env`**.
Use the host's secret manager (the platform's "secrets"/"variables" settings, or a vault).

### Database-backed deployment configuration (optional)

| Variable | Purpose |
|----------|---------|
| `NODE_ENV=production` | Enables secure cookie defaults. Storage fail-closed is explicitly configured. |
| `SUPABASE_URL` | Supabase project URL (production storage). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase access. **High-privilege — protect closely.** |
| `WINGMAN_STORAGE_MODE=supabase-tables` | Forces normalized production database storage (not the file store). |
| `WINGMAN_SESSION_COOKIE_SECURE=true` | HTTPS-only session cookies (default true when `NODE_ENV=production`). |
| `WINGMAN_CORS_ALLOW_ORIGIN` | The exact front-end origin, e.g. `https://wingman.example.com`. Never `*` in production. |

### Optional / feature-dependent

| Variable | Purpose |
|----------|---------|
| `GEMINI_API_KEY` | Reserved for model-backed agent features; the active Guru route remains locally derived until that integration is promoted. |
| `GOOGLE_CSE_API_KEY` / `GOOGLE_CSE_CX` | Live competitor web look-up. Feature degrades gracefully if absent. |
| `GURU_GEMINI_MODEL` | Override the Guru model (default `gemini-2.5-flash`). |
| `WINGMAN_AGENT_TIMEOUT_MS` | Model call timeout (default 45000). |
| `WINGMAN_AGENT_FORCE_MOCK` | Forces locally-derived answers in the separate model-backed agent implementation. Leave false if that implementation is promoted. |
| `LOOKUP_RATE_LIMIT_MAX_REQUESTS` / `LOOKUP_RATE_LIMIT_WINDOW_MS` | Competitor look-up rate limiting. |
| `WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS` / `WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_WINDOW_MS` | Signed-out runtime telemetry limit per client address (default 20 per 60 s). |

A full annotated list lives in `.env.example`.

### Pre-launch secret checklist

- [ ] `NODE_ENV=production` is set.
- [ ] The approved Guru operating mode is recorded: locally derived, or a separately tested model-backed integration.
- [ ] `WINGMAN_CORS_ALLOW_ORIGIN` is a specific HTTPS origin, not `*`.
- [ ] No `.env` file with real secrets is committed (`git ls-files | grep -i env` returns only `.env.example`).
- [ ] Supabase service-role key is stored only in the secret manager.

---

## 2. API Key Rotation

Rotate keys on a fixed schedule (recommended every 90 days) and immediately on any
suspected exposure.

### Gemini API key
1. Create a new key in Google AI Studio / Google Cloud.
2. Update `GEMINI_API_KEY` in the secret manager.
3. Redeploy (or restart) the server so it picks up the new value.
4. Confirm the separately tested model-backed agent returns live answers without fallback warnings.
5. Revoke the old key.

### Supabase service-role key
1. In Supabase: Project Settings → API → roll the `service_role` key.
2. Update `SUPABASE_SERVICE_ROLE_KEY` in the secret manager.
3. Redeploy/restart; confirm projects load and save.
4. The old key is invalidated automatically on roll.

### Google Custom Search key
1. Roll the key in Google Cloud Console.
2. Update `GOOGLE_CSE_API_KEY`; redeploy.
3. Confirm competitor live look-up still resolves; revoke old key.

> Rotation requires a restart/redeploy because keys are read at process start.
> Schedule rotations during a low-traffic window.

---

## 3. Storage Operations

Wingman supports a file store (development) and Supabase (production), selected by
`WINGMAN_STORAGE_MODE` (`auto` | `file` | `supabase` | `supabase-tables`).

- **Production should run `supabase-tables`.** In production, storage is **fail-closed**: if Supabase
  is unreachable, writes fail loudly rather than silently falling back to the file store.
- **Backups:** Supabase provides automated backups; verify the retention setting meets your
  needs and test a restore before launch.
- **Migration from file store:** apply `server/migrations/001_initial_schema.sql` (and, for
  databases provisioned before the RLS policy role-scoping fix, also
  `server/migrations/002_scope_service_role_policies.sql`), import existing file-store data,
  then verify row counts and a sample project before switching `WINGMAN_STORAGE_MODE` to
  `supabase-tables`. Keep the file-store JSON as a backup.

---

## 4. Monitoring & Logging

- **Health checks:** point the platform's uptime monitor at the server health endpoint
  (see `DEPLOYMENT.md`). Alert if it fails 2 consecutive checks.
- **Error rate:** watch server logs for `[guruAgent] Gemini call failed` (degraded AI),
  storage errors, and 5xx responses. Alert on a sustained spike.
- **Key signals to track:** request error rate, agent fallback count (when model-backed agents are enabled), auth failure rate,
  competitor look-up rate-limit rejections.
- **Log hygiene:** never log secrets, full session tokens, or full customer briefs.

### Structured server logs

`server/wingman-app-store.mjs` emits one JSON line per notable event, so logs are greppable and
parseable by any aggregator. Level is controlled by `WINGMAN_LOG_LEVEL` (`debug` / `info` /
`warn` / `error`, default `info`).

| Event | Level | Meaning |
|---|---|---|
| `storage.mode.resolved` | info | Emitted once at startup. **Check this first in any storage incident** - it records which mode the instance actually landed on. |
| `auth.login.succeeded` | info | Successful sign-in. |
| `auth.login.failed` | warn | Bad credentials. Does not record whether the account exists, to avoid an enumeration oracle. |
| `auth.login.rate_limited` | warn | Sign-in rate limit tripped. A sustained run suggests credential stuffing. |
| `auth.signup.rate_limited` | warn | Sign-up rate limit tripped. |
| `storage.upsert.failed` | error | **A write was accepted by the UI and not persisted.** Always investigate. |
| `storage.delete.failed` | error | A delete did not apply. |

Email addresses are never logged. The `account` field is a short salted digest plus the domain, so
repeated failures against one account can be correlated without writing the address to disk.

### Client runtime errors

The browser reports uncaught errors and rejected promises to `POST /api/wingman/telemetry`
(`src/wingman2/lib/runtimeTelemetry.ts`). Signed-in events are stored in the workspace and read
back with `GET /api/wingman/telemetry`.

Signed-out pages use a limited anonymous path: the server accepts one `error`,
`unhandledrejection` or `info` event per request, strips project IDs and unknown
fields, redacts common personal data and secrets (emails, tokens, passwords, URL
query strings and fragments), removes control characters, normalizes routes to a known
path (with dynamic IDs masked), and bounds text and numeric fields. The request body
is capped at 16 KiB. It rate-limits by client address (default 20 per 60 s), keeps at
most 100 events in an in-process ring, and writes a structured `client.runtime.error`
log line with sanitized, shorter fields and no stack. Rate-limited requests log
`client.runtime.rate_limited` without the client address. Workspace telemetry reads
never expose these anonymous events.

Reporting is best-effort by design: it is capped per session and de-duplicates repeats within a
10-second window so a render loop cannot flood the backend. **Absence of telemetry is still not
proof of absence of errors** - offline or blocked requests leave no trace.

### Rate limiting across instances

Auth sign-up/sign-in and competitor look-up use one limiter (`server/rate-limit-store.mjs`).
With `WINGMAN_STORAGE_MODE=supabase-tables` it calls the atomic `wingman_consume_rate_limit`
RPC against `wingman_rate_limit_buckets`, so all instances share one window and buckets
survive restarts. Bucket keys are hashed and the table stores no raw client address. File/local
mode and a shared-RPC failure fall back to in-process buckets; a fallback logs
`rate_limit.shared_fallback` at warn level.

Before relying on the shared limiter, apply migration 016:

1. With `SUPABASE_URL` and a Supabase access token set, apply `016_rate_limit_buckets.sql`
   with `node tools/apply-wingman-migrations.mjs 016 --apply` (or apply
   `supabase/migrations/20261228_rate_limit_buckets.sql` through the Supabase migration
   route).
2. Run `npm run check:migration-live` with `SUPABASE_URL` and `SUPABASE_ACCESS_TOKEN` set.
   The check covers migration 014's two project constraints, migration 015's
   `wingman_project_put` function, and migration 016's five objects. It must show no
   drift. `npm run check:migration-manifest` runs the same manifest guard without
   credentials and is part of `verify:data`, so a new migration or migration object
   cannot merge without a manifest entry.
3. Run `npm run check:staging-security`, or trigger the `Staging security smoke` workflow
   (`.github/workflows/staging-security-smoke.yml`, manual or nightly) against the
   Supabase-backed staging service. Set `STAGING_BASE_URL`, `STAGING_SUPABASE_URL` and
   `STAGING_SUPABASE_SECRET_KEY` in the GitHub `staging` environment. The workflow maps
   the last two to the CLI's `SUPABASE_URL` and `SUPABASE_SECRET_KEY` so a missing
   staging credential cannot fall back to the shared Supabase secrets. The check
   must pass the CSRF and shared rate-limit probes, including rejection of a cross-origin
   login and a cross-site state-changing request. The workflow saves `evidence.json` and
   `smoke.log` under `docs/release-evidence/staging-security-smoke/latest/` and uploads them
   as the `staging-security-evidence` artifact. A failed run also files a GitHub issue, or
   comments on the open one, with the run link and evidence so a nightly failure does not
   go unnoticed. Confirm logs show no `rate_limit.shared_fallback` after normal auth and
   look-up traffic.

---

## 4a. Dependency audit exceptions

CI runs `npm run check:dependency-audit`, which wraps `npm audit` for both the root and server
packages and fails on any **high or critical** advisory.

Plain `npm audit --audit-level=high` has no way to accept a single assessed finding. On
2026-07-24 a newly published react-router advisory turned the gate red on every branch with no
code change at all — `main` had passed the same check hours earlier — and because Dependency
Audit is a required status check, nothing could merge.

The two bad answers are silencing the gate and downgrading a working dependency to satisfy a
finding that is not reachable in this app. The gate takes the third: a written, expiring
exception in `tools/dependency-audit-exceptions.json`.

**An exception records that an advisory does not apply to how Wingman uses the package. It is
not a way to silence a finding that has not been assessed.** Each entry needs a justification,
who accepted it, and an `expiresOn` date. The check **fails** once an exception expires, and
also fails if an exception no longer matches any advisory — so entries cannot quietly become
permanent, and resolved ones get deleted rather than lingering.

### Currently in force

None. The two most recent exceptions both ended as designed:

| Advisory | Package | Closed | How |
|---|---|---|---|
| `GHSA-vfj7-8cjw-p6xm` | `braces` (propagating through `micromatch`, `fast-glob`, `chokidar`, `ts-morph`, `shadcn`, `tailwindcss`) | 2026-10-16 | Remediated rather than renewed: the main checkout dropped the unused `shadcn` CLI and completed the Tailwind v3 → v4 migration (`@tailwindcss/vite`), which removes the `chokidar`/`micromatch`/`braces` glob-and-watch toolchain from the dev tree entirely. Neither exception file carries an entry any more. |
| `GHSA-qwww-vcr4-c8h2` | `react-router` / `react-router-dom` | 2026-10-16 | Resolved upstream: the tree has since installed 7.18.2, which is above the fixed release, and `npm audit` reports zero advisories again. |

No exceptions remain in either `tools/dependency-audit-exceptions.json` or
`tools/build-dep-exceptions.json`.

### Nightly advisory alert (new findings, any time)

The merge gates above run on pushes and PRs using the current lockfiles.
A newly published advisory can appear between runs even when no dependency
changes. The nightly alert checks this interval independently.

`report:audit-findings`
(`tools/audit-alert-findings.mjs`, scheduled nightly at 05:00 UTC by
`.github/workflows/audit-findings-alert.yml`) re-reads the advisory databases
directly and reports every actionable finding in one table in the run
summary:

- full `npm audit`, root and server — high/critical anywhere;
- production `npm audit --omit=dev`, root and server — moderate/low with **no
  fix available** at any severity (the sprintf-js class);
- the OSV build-time closure (root and server) — fresh data every run, no
  cache shipped.

The nightly run is an **alert, not a gate**: a finding turns the run red
(deliberate failure, like the other night jobs) but never blocks a merge. The
response is upgrade or remove; a reviewed, expiring exception remains the
last resort and is respected while in force (the finding is reported as
suppressed, not re-raised nightly). A survey crash fails closed with exit 2 —
the job also alerts on its own tooling, since a blind green is worthless.

---

## 5. Incident Response

| Symptom | Likely cause | First action |
|---------|--------------|--------------|
| A model-backed agent returns derived answers | Bad/expired `GEMINI_API_KEY`, or `FORCE_MOCK=true` | Check logs for the fallback warning; verify key and `FORCE_MOCK`. |
| Projects won't save | Supabase unreachable / bad service-role key | Check Supabase status; verify key; check storage fail-closed logs. |
| Login fails over HTTPS | Cookie `Secure` mismatch / wrong CORS origin | Verify `WINGMAN_SESSION_COOKIE_SECURE` and `WINGMAN_CORS_ALLOW_ORIGIN`. |
| CORS errors in browser | `WINGMAN_CORS_ALLOW_ORIGIN` doesn't match front-end origin | Set it to the exact origin and redeploy. |
| Competitor look-up empty | Missing/expired Google CSE key | Confirm key/quota; feature degrades gracefully without it. |

---

## 6. Rollback

1. Identify the last known-good release/tag.
2. Redeploy that image/build via the CI/CD pipeline (or `docker compose` with the prior tag).
3. If a schema migration was involved, restore the matching Supabase backup **before**
   pointing traffic back.
4. Verify the core Discovery → Proposal flow, then re-open to users.

> Rehearse this once against staging before launch so the steps are proven.

---

## 7. CSRF Protection (enabled by default)

Defence in depth on top of the production `SameSite=Strict` session cookie (which already
blocks cross-site cookie use). A stateless **double-submit** CSRF layer is implemented in
`server/security/csrf.mjs` and wired into the API request handler:

- `GET /api/csrf` issues a random token in a readable `wingman_csrf` cookie and returns it.
- State-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`) must echo that token in the
  `X-CSRF-Token` header; the server checks header == cookie (timing-safe). When a
  session token is present (session cookie, `Authorization: Bearer`, or
  `X-Wingman-Session`), the CSRF token must also be bound to that session, so a
  token minted for another session or a plain unsigned token is rejected.
- Enforcement is **ON by default**. Only `WINGMAN_CSRF_ENFORCE=false` (also `0`, `off` or
  `no`) turns it off as a deliberate local-test or rollback escape hatch.

The SPA is wired: `installCsrfFetch()` (in `src/main.tsx`, from
`src/wingman2/api/csrf.ts`) wraps `window.fetch` so every mutating `/api/*` call sends the
token from `/api/csrf` as `X-CSRF-Token`. If the server answers with a CSRF 403, the wrapper
refetches `/api/csrf` and retries that request once. This recovers after token rotation or
a cookie change from another tab.

Verify a deployment:

1. Keep `WINGMAN_CSRF_ENFORCE` unset or `true` in staging and production.
2. Test the full login → save-project → export cycle and confirm normal use works.
3. Confirm a mutating request sent **without** the header (e.g. via curl) is rejected with 403.

Exempt paths (token bootstrap / unauthenticated entry): `/api/csrf`,
`/api/wingman/auth/login`, `/api/wingman/auth/signup`. Login and signup still
check `Origin` (or `Referer` when `Origin` is absent) against the request host or
`WINGMAN_CORS_ALLOW_ORIGIN`, and return 403 for another or malformed origin.
Requests with neither header stay allowed for first sign-in and non-browser clients.
Every state-changing API request also rejects `Sec-Fetch-Site: cross-site` with 403
even when `Origin` is missing; missing or same-origin/same-site/none values stay allowed.
The auth origin and Fetch Metadata checks stay active when CSRF token enforcement is
disabled. Successful login, signup, development sign-in, and invitation acceptance
revoke the session token sent with the request; login also clears that user's other
sessions. Each response issues a new session cookie plus a freshly minted
`wingman_csrf` cookie bound to the new session. Logout clears both the session and
CSRF cookies.

---

## 8. Migrating the file store to Supabase (one-off)

The dev/file store lives at `data/runtime/wingman-app-db.json` (collections: users/members,
workspaces, sessions, projects, invitations, audit, telemetry). To move to production storage:

1. Provision the Supabase project and apply `server/migrations/001_initial_schema.sql` (plus
   `server/migrations/002_scope_service_role_policies.sql` if the database predates the RLS
   policy role-scoping fix).
2. Set the `SUPABASE_*` env (URL, service-role key, table names from `.env.example`).
3. **Back up** `data/runtime/wingman-app-db.json` (older installations may still use `data/wingman-app-db.json`).
4. Bring the app up once with `WINGMAN_STORAGE_MODE=supabase-tables`. The app-store reads Supabase
   as the source of truth; seed it by re-creating the workspace/owner via signup, or import
   the JSON rows into the matching tables with the Supabase SQL editor / `supabase` CLI.
5. Verify: row counts per table match, and a sample project loads and saves.
6. Keep the JSON backup until the migration is confirmed in production.

> Do not run a bulk importer blind against production — verify against staging first.

---

## 9. Dropping a stash without losing it

`git stash drop` is the one delete in this workflow with nothing behind it: the commit
stops being reachable, the reflog entry that named it expires, and a later
`git gc --prune` is entitled to collect it. Pin first, drop second.

Pin every stash you are about to drop under `refs/archive/`, one ref each:

```
git update-ref refs/archive/stashes-2026-10-30/0-videowall-template-home "$(git rev-parse stash@{0})"
```

A ref is what makes a drop reversible; the reflog is not. A pinned commit also keeps its
parents reachable, which matters here because a stash's never-committed work lives in its
third parent, `stash@{N}^3` — several of this repo's stashes kept the interesting half
there rather than in the tracked diff, so a pin that only looked at the stash commit
itself would still have lost it.

Drop from the highest index down. `git stash drop stash@{0}` renumbers the stack, so a
loop that counts upward drops a different entry each time after the first:

```
for i in 7 5 4 3 2 1 0; do git stash drop "stash@{$i}"; done
```

Then check the pins read. A ref pointing at the wrong commit lists nothing, and an empty
listing is the failure that otherwise looks like a clean run:

```
git for-each-ref --format='%(refname) %(objectname:short)' refs/archive/
git ls-tree -r refs/archive/stashes-2026-10-30/6-stabilization-clean-tree | wc -l
```

Anything worth keeping goes to disk before the drop, checked against the blob rather than
trusted:

```
git cat-file -p <pin>^3:public/brand/logo.webp > public/brand/logo.webp
git hash-object public/brand/logo.webp      # must equal the next line
git rev-parse  <pin>^3:public/brand/logo.webp
```

Pins are local. `git push` does not send them and neither does `git push --all`; they
survive collection on this machine and nothing else. Work that has to outlive a clone
belongs on a branch — a pin makes a drop undoable, it is not somewhere to store a change.
Delete them deliberately once the decision is settled:

```
git update-ref -d refs/archive/stashes-2026-10-30/0-videowall-template-home
```

A ref only helps while someone knows what it is. Name it for the stash it shelters rather
than an index, keep one date per cleanup, and say in the note beside the drop which pin
holds what — the refs are the only record, because a dropped stash leaves none behind.

> The eight stashes pinned on 2026-10-30 were each re-read out of their pins after the
> drop to confirm the refs held, and two files were then recovered from those pins to
> prove a deleted asset was still reachable.

---

## Quick reference — verification before any deploy

Run on the build machine:

```
npm run verify
npm run test
```

`verify` runs source validation, type-checking, the production build, and the data/workflow/UI guards.
Both must pass clean before promoting a build.

## Docker helper ports

Run `node tools/docker-standup.mjs` to build and start the tracked Compose
configuration on UI port 3100 and API port 8788. Set `WINGMAN_UI_PORT` and
`WINGMAN_API_PORT` to override these; health probes use the same values.
The helper explicitly selects `docker-compose.yml`, so it does not depend on
a local override file. Direct `docker compose up` retains defaults 3000/8787.
Use `node tools/docker-standup.mjs --down` to stop this stack. It uses the
same Compose project and volumes as the tracked deployment, not a separate
isolated deployment. Docker and its Compose plugin must be installed.
