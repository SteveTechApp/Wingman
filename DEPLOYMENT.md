# Wingman Deployment Notes

Use the [Render stand-up runbook](docs/RENDER_STANDUP_RUNBOOK.md) to bring up staging and check that a saved project survives an API restart.

## Build validation

Before deployment, run the full verification chain:

```sh
npm run verify
```

At minimum, deployment candidates must pass:

```sh
npm run typecheck
npm run build
```

## Data preparation

The server image builds canonical catalogues from tracked sources. The frontend build uses the checked-in product indexes. Run `npm run build:prepare-data` after a catalogue source change to regenerate those indexes before building.

## Environment

The [Render blueprint](render.yaml) gives `wingman-api` a paid compute plan for private ingress from Nginx and a persistent disk at `/var/data/wingman`. `WINGMAN_DATA_DIR` points to this mount. File storage writes workspace data to `runtime/wingman-app-db.json` under that directory. The API serves its compiled catalogue separately from `/app/data`. See [Render private networking](https://render.com/docs/private-network) and [persistent disks](https://render.com/docs/disks).

Docker Compose persists its workspace store under `/app/data/runtime`. When configuring another deployment, place `WINGMAN_DATA_DIR` on durable storage outside the compiled catalogue directory. For a Supabase deployment, follow the [setup guide](docs/SUPABASE_SETUP.md) and enable `WINGMAN_STORAGE_FAIL_CLOSED` so a remote storage outage surfaces as a write failure.

## Security

Security issues should be handled privately through the project security process rather than public issue threads.
