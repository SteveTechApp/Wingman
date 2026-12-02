# Wingman Code Baseline Stabilization Plan

> **For agentic workers:** Execute this plan inline in the isolated `codex/stabilize-wingman-baseline` worktree. Keep all pre-existing dirty worktrees unchanged until their diffs are reviewed.

**Goal:** Establish one clean, current, runnable Wingman baseline and make all other work recoverable without losing changes.

**Architecture:** Base the stable working copy on the current `origin/main` commit, not on a divergent feature branch or the bare metadata root. Keep Product Finder, Governed Compare, virtual room survey (Focused and Expert), market room templates, and Video Wall as five primary user paths. Video Wall must remain available standalone and integrate with a project when selected as a display solution.

**Tech Stack:** Git linked worktrees; Node.js; npm; Vite; Wingman local Node backend.

**Spec:** `CONTEXT.md`, `docs/PURPOSE.md`, and the user-approved five-path product direction in the current conversation.

## Global Constraints

- Never overwrite, reset, or delete the `discovery-ux` or `product-finder` dirty worktrees.
- Preserve the clean baseline's base commit as `194e8bcf` (`origin/main` at start of this work).
- Keep all changes scoped to this task branch; do not commit or push without an explicit request.
- Do not run tests in this stabilization task; health and startup checks are allowed and must use ports not already in use.
- Keep the five primary user paths explicit: Product Finder, Competitor Compare, Virtual Room Survey, Market Room Templates, and Video Wall Builder.

---

### Task 1: Establish a clean current worktree

**Files:** Git worktree metadata only; no tracked source files.

- [x] Create `C:\Users\steve\wingman\.freebuff\worktrees\stable-baseline` from `origin/main` as `codex/stabilize-wingman-baseline`.
- [x] Set per-worktree `core.bare=false` because the shared Git directory is bare.
- [x] Confirm the branch points at `194e8bcf` and starts with no tracked/untracked changes.

### Task 2: Preserve, classify, and isolate divergent work

**Files:** None in existing worktrees.

- [x] Record `discovery-ux` (537 dirty paths) and `product-finder` (14 dirty paths) as preserved review sources; do not merge them wholesale.
- [x] Keep clean `discovery-conflict-resolution` and `canonical-rename-fix` unchanged while the selected baseline is established.
- [ ] Before integrating any feature work, compare each intended change against `origin/main`, save a named diff/commit, and promote only scoped changes onto this branch.

### Task 3: Run Wingman from the stable baseline without disturbing the existing local app

**Files:** Runtime processes and ignored logs only.

- [x] Start the backend on `127.0.0.1:8788` and Vite on `127.0.0.1:3001`, with Vite proxying to port `8788`.
- [x] Run `WINGMAN_UI_BASE=http://127.0.0.1:3001 WINGMAN_API_BASE=http://127.0.0.1:8788 node tools/check-dev-pair-health.mjs` from the stable worktree.
- [x] Record the baseline URL and process ownership; leave the existing `3000`/`8787` pair untouched.

### Task 4: Promote the approved product direction one path at a time

**Files:** To be scoped after baseline startup; do not edit during stabilization.

- [ ] Keep Product Finder and Compare as separate product journeys with shared governed product evidence.
- [ ] Keep Focused and Expert as two depths of one virtual-survey record.
- [ ] Keep market-driven room templates as a fast-start design path.
- [ ] Treat Video Wall as a primary standalone path and a selectable in-project display output; preserve its current wall sizing, product matching, routing and handoff logic.
- [ ] For room designs, promote the uncommitted room-first topology changes only after review and focused validation.
