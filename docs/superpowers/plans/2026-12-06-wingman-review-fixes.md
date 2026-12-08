# Wingman Review Fixes Implementation Plan

> **For agentic workers:** Use the executing-plans workflow and track verification for each independent area.

**Goal** Repair the authorization, persistence, deployment, catalogue, and usability issues found in the review of `0413ee31`.

**Architecture** Use the authenticated workspace and the existing role-filtered project representation throughout the API. Keep the guarded project revision write and scope its read. Keep browser cache operations tied to their originating session. Use a durable Render API filesystem and the existing evidence rules for sales-facing catalogue data.

**Tech stack** React 18, TypeScript, Vite, Node HTTP, Supabase/PostgREST, Docker, Render, Vitest, and Playwright.

## Work areas

- [ ] **API authorization and performance.** Update `server/wingman-app-store.mjs`, `server/routes/agents.mjs`, and `server/competitor-lookup-server.mjs`. Share a project reader that returns `projectForClient` from the authenticated workspace. Require explicit development configuration and a loopback binding for local governance. Use the peer address or a trusted proxy for auth rate limiting and bound the bucket lifetime. Use scoped reads for Supabase project PUT with the existing guarded RPC, retaining the other storage modes. Verify via `check:api-contract` and the Supabase project sync tests.
- [ ] **Browser persistence and UX.** Update `projectRepository.ts` and `projectSyncService.ts` to bind pending work to a cache and session. Update the product cheat-sheet and both affected dialogs with isolated print navigation, modal focus management, and editable multiline comments. Move the Compare stylesheet behind its route while retaining cascade order. Verify focused Vitest and Chromium checks, route style checks, and the production build.
- [ ] **Render blueprint.** Set a paid API plan and a persistent disk mounted outside `/app/data`, set `WINGMAN_DATA_DIR` to the disk, and preserve the frontend's private backend reference. Align the runbook and check deployment wiring. Deploy only with access to the intended Render service and complete a restart and second-browser project check there.
- [ ] **Catalogue evidence.** Use the official NHD-0401-MV product information to repair ports, formats, and role data. Restore evidence aging to the standard and strict data lanes. Reconcile catalogue tests against current governed evidence while preserving review requirements and restore the release gate when warranted. Run catalogue acceptance and evidence aging checks.
- [ ] **Final verification.** Run typecheck, lint, build, API contract, browser smoke, and the relevant persistence, catalogue, and release checks. Review the changed files and record any hosted or evidence-dependent checks that require access beyond the checkout.

## Implementation status

- API authorization, the scoped project save, browser session persistence,
  printing, keyboard access and lazy Compare styles are implemented.
- The Render blueprint passed schema validation and an isolated Docker
  persistence check. A hosted restart requires access to the intended service.
- NHD-0401-MV evidence and the release checks are updated. The review register
  records 164 changed competitor outcomes. Catalogue acceptance still requires
  evidence review, profile reconciliation and story coverage.
- The video wall example uses the selected design and drops floating geometry
  when changing to fixed placement. Chromium verified a shared 3 × 3
  NetworkHD 600 design with four windows and a retained source assignment.
