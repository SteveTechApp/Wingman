# Render stand-up runbook: Blueprint launch to verified staging

Use the [Render blueprint](../render.yaml) to stand up staging and verify that
the frontend can sign in, save workspace projects, and read them after an API
restart. See [Operations](OPERATIONS.md) for monitoring and recovery after setup.

## 0. Prerequisites

- [ ] GitHub access to the Wingman repository and access to the intended Render workspace.
- [ ] Approval for the paid API compute plan and 1 GB persistent disk.
- [ ] `npm run verify` passes on the commit you will deploy. Record the commit hash.
- [ ] A quota-capped Gemini key if the staging test needs model-backed agents.

## 1. Prepare the staging store

The blueprint uses file storage on an attached Render disk. For a fresh staging
service, Render creates an empty disk. When replacing an existing file-backed
service, back up the old writable data directory while that instance is still
available. Restore the backed-up files under the new mounted data directory
before accepting live edits.

If the existing service uses Supabase, preserve its database configuration
during the upgrade. See [Supabase setup](SUPABASE_SETUP.md) and
[storage operations](OPERATIONS.md#3-storage-operations).

## 2. Launch the blueprint in Render

1. In the Render dashboard, choose **New + → Blueprint**.
2. Select the Wingman repository and its staging branch. The checked-in
   blueprint uses `main`. Authorize Render's GitHub app if prompted.
3. Confirm both services are in **Frankfurt**. `wingman` uses `Dockerfile`
   and checks `/`. `wingman-api` uses `Dockerfile.server` and checks `/api/ready`.
4. Confirm the API uses paid compute plan `0.5c-512mb` (Starter) and has a 1 GB
   disk named `wingman-runtime` mounted at `/var/data/wingman`. The free frontend
   sends private requests to the paid API. Render requires paid compute for a
   web service that receives private traffic or attaches a disk.
   [Render private networking](https://render.com/docs/private-network) ·
   [Render persistent disks](https://render.com/docs/disks)
5. Enter the quota-capped `GEMINI_API_KEY` if needed. If Render prompts for a
   value and the environment uses local agents, enter `SET-ME`.
6. Click **Apply Services** to deploy both services. The first Docker builds
   can take several minutes.

`autoDeploy: false` keeps Git pushes from deploying automatically. Use
**Manual Deploy → Deploy latest commit** for a later approved commit, then
repeat the acceptance checks in §5. A disk-backed API redeploy briefly
interrupts service while Render transfers the disk to the new instance.
[Render disk limitations](https://render.com/docs/disks#disk-limitations-and-considerations)

## 3. Verify the environment

Check **Environment** on each service against the table. Batch changes because
Render can redeploy a service when its environment changes.

| Service | Variable | Expected value |
|---|---|---|
| wingman-api | `GEMINI_API_KEY` | Quota-capped key for model-backed agents or `SET-ME` for local agents |
| wingman-api | `WINGMAN_STORAGE_MODE` | `file` for the disk-backed blueprint |
| wingman-api | `WINGMAN_DATA_DIR` | `/var/data/wingman`, the persistent disk mount |
| wingman-api | `WINGMAN_STORAGE_FAIL_CLOSED` | `true`, which disables fallback if Supabase is enabled later |
| wingman-api | `WINGMAN_CORS_ALLOW_ORIGIN` | The frontend's `RENDER_EXTERNAL_URL`, wired by the blueprint |
| wingman-api | `WINGMAN_SESSION_COOKIE_SECURE` / `WINGMAN_SESSION_COOKIE_SAMESITE` | `true` / `Strict` |
| wingman-api | `WINGMAN_CSRF_ENFORCE` | `true` |
| wingman-api | `NODE_ENV` | `production` |
| wingman | `BACKEND_HOST` / `BACKEND_PORT` | The API's private hostname and port, wired by the blueprint |
| wingman | `VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC` | `true` |
| wingman | `VITE_WINGMAN_ENABLE_GURU_EXTERNAL_LOOKUP` | `false` |

Check tracked environment files with `git ls-files -- '.env*'`. Keep real
credentials in the Render environment settings or the provider's secret store.

## 4. Check first boot

1. Record the frontend and API URLs after both deploys finish.
2. In the API logs, find `storage.mode.resolved`. The default blueprint should
   report `configured: "file"`, `resolved: "file"`, and `failClosed: true`. An
   intentionally Supabase-backed staging service should report
   `supabase-tables` for both mode values.
3. Confirm the deploy commit shown in Render matches the hash recorded in §0.

## 5. Verify staging

Run these checks before inviting users. Replace `<api>` and `<app>` with
the API and frontend hostnames.

1. **Liveness** — `curl https://<api>/api/health` returns HTTP 200 with `status: "ok"`.
2. **Private proxy and readiness** — `curl https://<app>/api/ready` returns
   HTTP 200 with `ready: true` and `storageMode: "file"` for the default
   blueprint. That response passes through Nginx and the private network.
3. **Frontend** — open `https://<app>/wingman` and confirm the app loads.
4. **Write path** — create a disposable workspace owner in the staging UI.
   Save a project with a recognizable name and edit one detail. Wait for the
   Projects page to report that the project synced to the workspace.
5. **Restart and independent session** — in `wingman-api`, choose
   **Manual Deploy → Restart service**. When step 2 passes again, sign in from
   a fresh browser profile. Find the project and confirm the edited detail.
   [Render service restart](https://render.com/docs/deploys#restarting-a-service)
6. **Session controls** — check that the successful save in step 4 used the
   app's CSRF token and that the session cookie has Secure and SameSite Strict.
7. **Telemetry readback** — while signed in as the staging workspace owner,
   confirm the telemetry endpoint loads through the frontend. An empty event
   list is valid.
8. **Instance count** — confirm the API runs as one instance. Render attaches
   each persistent disk to one instance. Auth and look-up rate limits are shared
   through Supabase RPC when `WINGMAN_STORAGE_MODE=supabase-tables`; file mode
   keeps in-process buckets. See [Operations](OPERATIONS.md#4-monitoring--logging).
9. **Security smoke** — for Supabase-backed staging, apply migration 016 first
   (see [Operations](OPERATIONS.md#rate-limiting-across-instances)). Then trigger the
   `Staging security smoke` workflow from Actions, or run
   `npm run check:staging-security` with `STAGING_BASE_URL`, `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) set. It must confirm CSRF
   rejects missing and mismatched tokens, rejects cross-origin login and cross-site
   state-changing requests, accepts the issued token, and that the CSRF
   cookie is Secure with SameSite Strict on HTTPS. It must also confirm the shared
   rate-limit RPC works while `/api/ready` reports `supabase-tables`. The workflow saves
   `evidence.json` and `smoke.log` under
   `docs/release-evidence/staging-security-smoke/latest/` and uploads them as the
   `staging-security-evidence` artifact. File-backed blueprint staging skips this step
   because it uses in-process buckets.

Record both URLs, the commit hash, the storage mode log line, and the result
of each check in the launch checklist.

## 6. Configure uptime monitoring

1. In the Render project's notification settings, enable deploy failure and
   deploy success notifications.
2. Monitor `https://<app>/api/ready` with an HTTP 200 and `"ready":true` check.
   This covers the frontend proxy and the API. In file mode the write and
   restart checks in §5 verify persistence.
3. Monitor `https://<app>/` for frontend availability. Alert after two
   consecutive failures and confirm both monitors report healthy.

## 7. Record the handover

| Artifact | Where |
|---|---|
| Frontend and API URLs | §5 staging record |
| Deployed commit | Render deploy record matched to the §0 hash |
| Storage | API plan, disk mount and §5 restart result |
| Secrets | Render Environment tab |
| Monitoring | Render notifications and external checks from §6 |

Keep the storage and recovery procedures in [Operations](OPERATIONS.md)
with the staging record. Production promotion follows the
[launch checklist](LAUNCH_CHECKLIST.md).

## 8. Troubleshoot

| Symptom | Check |
|---|---|
| Frontend loads but `/api/ready` returns an upstream error | Confirm both services are in the same region and workspace, the API has paid compute, and the frontend uses the private host and port from §3. |
| Projects disappear after an API restart | Verify the API disk is mounted and `WINGMAN_DATA_DIR` equals its mount path. Check for `runtime/wingman-app-db.json` on the disk and restore the previous store if applicable. |
| API readiness returns 503 in Supabase mode | Check the configured credentials and database availability. Correct the configuration and deploy it. |
| Sign-in succeeds but the cookie disappears | Confirm the browser uses the exact frontend HTTPS URL, and check the Secure, SameSite, and origin values from §3. |
| A project write returns 403 after sign-in | Check CSRF enforcement and that the frontend fetch bootstraps `/api/csrf` before submitting the write. |
| The frontend responds slowly after an idle period | Check for a cold start on the free frontend tier. The paid API and its disk can stay available during the frontend cold start. |
