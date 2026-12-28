# Late-beta v1 candidate evidence

## Current release-gate re-verification (2026-12-28)

All five blockers recorded from the 2026-09-11 Task 9 snapshot below are resolved on `main`. This section records the commands and results from 2026-12-28; it does not replace the real-device offline UAT or other launch-checklist items.

- **Size budgets:** `npm run build`, `npm run check:size-budgets` and `npm run check:architecture-boundaries` all PASS. The build measured `chunk:project-workflow` 121.65 KB against its 115.96 KB limit (inside the 5% tolerance), `total:js` 6876.73 KB against its 6757.55 KB limit (inside tolerance), and `initial:js` 279.35 KB against 278.72 KB (inside tolerance). No budget or tolerance was raised.
- **Bundle advisory sizes:** the current build emits `wm-proposal-generation` 47.94 kB (gzip 16.64 kB) and `wm-competitor-registry` 34.01 kB (gzip 10.85 kB), both below the former 850 kB advisory target.
- **DOCX page-image sign-off:** `npm run check:proposal-output-parity` PASS (12 semantic markers and 3 SKU quantities agree across screen, DOCX and PDF). The parity script found LibreOffice 26.2.5.2 (`C:/Program Files/LibreOffice/program/soffice.com`), converted `proposal.docx` to `proposal-docx.pdf` with 11 pages, and rasterized them at scale 2 with `pdfjs-dist` + `@napi-rs/canvas` into `docx-pages/page-1.png` through `page-11.png`; the manifest records `docxRender`. All 11 page images and the screen capture were inspected: cover, tables, product pages, cable schedule, headers/footers and disclaimer are legible with no clipping, overlap, missing content or broken images. Narrow table cells wrap long URLs across lines, and the Equipment Schedule heading/introduction sits at the bottom of page 5 with its table starting page 6; nothing is obscured. The script looks for LibreOffice at `WINGMAN_SOFFICE_PATH`, on `PATH`, and at the standard Windows install paths, and prints a clear skip message when LibreOffice is absent (for example on a runner without it).
- **Legacy real-flow helper:** `node tools/e2e-proposal-docx-check.mjs` PASS. The helper now follows the current guided sports-venue Discovery template (12 zoned TVs, 3 menu boards, 4 available feeds), builds the proposal draft from Recommendations, fills customer/project details, clears the technical release gate by recording the AV-network dependency, and exports `hospitality-sports-bar-av-system.engineering-appendix.docx` (184,678 bytes on the latest run). It verified the ZIP/DOCX archive, required proposal content and the absence of pricing fields through the real browser flow without weakening the export gate.
- **Standalone offline command:** `npx playwright test e2e/offline-reconnect.spec.ts --project=chromium --workers=1 --retries=0` PASS: 6/6 tests in 40.8s. With no `PLAYWRIGHT_BASE_URL`, the Playwright config starts its own throwaway file-mode API on 127.0.0.1:8787 and Vite on 127.0.0.1:4310, so the documented direct command is self-contained. The isolated `node tools/run-windows-critical-e2e.mjs --offline` runner remains available.

## Task 6 — responsive and offline reconnect (2026-09-11)

Command: `node tools/run-windows-critical-e2e.mjs --offline`

Result: 4 passed, 0 failed (Chromium, retries disabled). The runner used isolated API/UI ports 8903/4193, separate process logs, and confirmed both ports were free after Windows `Stop-Process` cleanup. The HTML report is at `playwright-report/offline-reconnect/index.html`.

Responsive critical-path command: `node tools/run-windows-critical-e2e.mjs --responsive`

Result: 16 passed, 0 failed (8 tablet + 8 mobile, retries disabled). The report is at `playwright-report/windows-critical/index.html`.

| Device / viewport | Workflow | Transition | Result | Evidence | Residual issue |
| --- | --- | --- | --- | --- | --- |
| Desktop 1280x800 + tablet 768x1024 touch | Same site-survey project; cable length and confirmation | Tablet online → offline edit → desktop update → tablet reconnect | PASS: real authenticated API returns an explicit conflict; tablet length 42 m and dirty state retained while server remains at desktop length 18 m; retry based on the current server revision succeeds and GET confirms 42 m | `e2e/offline-reconnect.spec.ts`; HTML report | The current auth policy maintains one active session per account, so the test re-authenticates each device before its online operation. |
| Mobile 390x844 touch | Dashboard, Discovery, Compare, Templates, Proposal and populated Site Survey Checklist | Online | PASS: loaded, proposal advanced to the populated checklist, and no document-level horizontal overflow | `test-results/offline-reconnect-responsive-UAT-mobile-chromium/mobile-*.png` | None observed. |
| Tablet 768x1024 touch | Dashboard, Discovery, Compare, Templates, Proposal and populated Site Survey Checklist | Online | PASS: loaded, proposal advanced to the populated checklist, and no document-level horizontal overflow | `test-results/offline-reconnect-responsive-UAT-tablet-chromium/tablet-*.png` | None observed. |
| Desktop 1280x800 | Dashboard, Discovery, Compare, Templates, Proposal and populated Site Survey Checklist | Online | PASS: loaded, proposal advanced to the populated checklist, and no document-level horizontal overflow | `test-results/offline-reconnect-responsive-UAT-desktop-chromium/desktop-*.png` | Reference viewport only; release requirement focuses on mobile/tablet. |

Focused unit command: `npx vitest run src/wingman2/lib/siteSurveyStorage.test.ts src/wingman2/lib/siteSurveySync.test.ts`

Result: 28 passed, 0 failed. Coverage includes offline save, failed upload, server-newer conflict, repeated acknowledged replay, and a late acknowledgement racing a newer local edit.

## Task 7 — proposal screen, DOCX and PDF parity (2026-09-11)

Command: `npm run check:proposal-output-parity`

Result: PASS. The canonical Northstar Operations Room fixture was generated once and used for the screen HTML, formatted DOCX, and Chromium print PDF. Eleven content markers and the quantities for `NHD-600-TX` (2), `NHD-600-RX` (4), and `NHD-CTL-PRO-V2` (1) agree across all three outputs. The focused DOCX suite passed 7 tests; the Chromium parity test passed without retries.

Artifacts: `npm run check:proposal-output-parity` generates `docs/release-evidence/proposal-output-parity/latest/` with the screen HTML and full-page PNG, DOCX and extracted Word text, PDF and extracted PDF text, plus the normalized manifest. The folder is generated output and is ignored by git; CI's Verify (visual) job uploads it as the `proposal-output-parity-evidence` artifact. Chromium PDF pages were rendered at 144 DPI to `pdf-pages/`.

Visual review: all nine PDF page PNGs and the full screen capture were inspected. No horizontal clipping, table overflow, broken image scaling, missing content, or out-of-order headings were observed. Tables split at row boundaries and retain their headers; the long disclaimer continues legibly onto the next page. The final PDF page has substantial unused space after the safety summary, but no content is missing or obscured.

DOCX render status (historical 2026-09-11 snapshot): semantic Word XML parity passed, but page-image sign-off was blocked on this host because bundled `render_docx.py` reported `LibreOffice soffice.exe was not found on PATH` and no bundled LibreOffice was in the workspace runtime. **Resolved 2026-12-28:** see Current release-gate re-verification above; LibreOffice 26.2.5.2 rendered all 11 DOCX pages and all were visually inspected.

Legacy real-flow command: `node tools/e2e-proposal-docx-check.mjs`

Result (historical 2026-09-11 snapshot): NO-GO for the older helper. The browser reached a 100% captured Discovery, added six selections, and priced all 14 BOM rows, but the strengthened technical assurance gate correctly prevented export because the helper did not prove managed AV-network infrastructure and retained estimated/site-confirmation items. **Resolved 2026-12-28:** the helper was updated to the current guided Discovery flow and now PASSES, exporting a valid DOCX as recorded above.

## Task 9 — historical release gate and decision (2026-09-11)

**Historical decision (2026-09-11): NO-GO.** This snapshot is retained for history; see Current release-gate re-verification (2026-12-28) above for the resolved state. The functional, data, recommendation, compile, unit, browser, offline-sync, and semantic proposal-parity checks are green, but the complete release gate fails the unchanged size ratchet. DOCX page-image sign-off is also unavailable in the mandated bundled runtime, and the legacy authenticated proposal-export helper remains incompatible with the strengthened assurance gate. These are classified release blockers rather than waived failures.

Candidate commit: `26f7efde5f95e4ea93fb650052bbb2058420b243` (working tree contains the uncommitted Tasks 1–9 changes). Exact final `git status --short` output is preserved in `docs/release-evidence/task9-git-status.txt`; the commit hash is also preserved in `docs/release-evidence/task9-commit.txt`.

### Automated gate results

| Gate | Result | Exact count / note | Log |
| --- | --- | --- | --- |
| `npm run verify:data` | PASS | 4/4 technical-data files (18 tests), 1/1 story file (6 tests), 3/3 lifecycle files (22 tests), 1/1 fingerprint file (11 tests); 55 templates; 314 classified products; semantic integrity clean | `task9-verify-data.log` |
| `npm run check:wingman-recommendation-scenarios` | PASS | 11 scenario-contract records inspected; 8/8 blind scenarios passed through the shared Recommendations boundary; 314 products loaded | `task9-recommendation-scenarios.log` |
| `npm run test:recommendation-scenarios` | PASS | 3/3 files, 96/96 tests | `task9-recommendation-tests.log` |
| `npm run typecheck` | PASS | Strict `tsconfig.typecheck.json`; no diagnostics | `task9-typecheck.log` |
| `npm run lint` | PASS with classified warnings | 0 errors, 35 warnings; orphan check reached all 170 modules | `task9-lint.log` |
| `npm run test` | PASS | 318/318 files, 2,426/2,426 tests, 0 skipped; jsdom emitted known non-fatal navigation diagnostics | `task9-test.log` |
| `npm run build` | PASS with reporting warnings | 2,645 modules transformed; two chunks above the non-strict 850 kB target and one ineffective dynamic-import warning | `task9-build.log` |
| `npm run test:e2e:windows-critical` | PASS | 24/24, retries disabled: 8 desktop + 8 tablet + 8 mobile critical workflows | `task9-windows-critical.log` |
| `npx playwright test e2e/offline-reconnect.spec.ts` | FAIL (invocation defect) | 16/16 connection-refused failures because the literal plan command starts no UI/API and expands the spec over all four configured projects | `task9-offline-reconnect.log` |
| `node tools/run-windows-critical-e2e.mjs --offline` | PASS | 4/4 Chromium tests, retries disabled; isolated UI/API ports and cleanup | `task9-offline-reconnect-isolated.log` |
| `npm run check:proposal-output-parity` | PASS (semantic/browser) | 7/7 DOCX unit tests; 1/1 Chromium flow; 11 markers and 3 SKU quantities agree | `task9-proposal-parity.log` |
| `npm run verify` | FAIL | `verify:fast` passed (2,426 tests); `verify:build` stopped at size budgets, so later data/contract/visual phases were not reached in this invocation | `task9-verify.log` |

### Browser/device matrix

| Project | Viewport | Touch/mobile | Workflows | Result |
| --- | --- | --- | --- | --- |
| `windows-critical-desktop` | 1280×800 | no / no | Dashboard, Discovery, Recommendations, Compare, Battle Cards, Templates, Proposal, Product Call Cards | 8/8 PASS |
| `windows-critical-tablet` | 768×1024 | yes / no | same eight workflows | 8/8 PASS |
| `windows-critical-mobile` | 390×844 | yes / yes | same eight workflows | 8/8 PASS |
| `chromium` offline suite | desktop 1280×800 plus tablet 768×1024; responsive mobile/tablet/desktop contexts | mixed | conflict-preserving reconnect and responsive UAT | 4/4 PASS via isolated runner |

### Warnings and classified residuals

- Technical-data confirmation aging: 90 unconfirmed profiles, with 3 beyond the 14-day warning threshold and 0 beyond the 30-day failure threshold (`APO-COM-MIC`, `APO-VX20-MNT`, `CAB-HAOC-20`).
- AVoIP governance: 27 competitor records require network-speed review; the governance gate still passed.
- Lint: 35 pre-existing/non-blocking warnings, 0 errors.
- Build reporting: `wm-competitor-registry` 854.43 kB and `wm-proposal-generation` 1,335.49 kB exceed the advisory 850 kB target; `visionAttachments.ts` has an ineffective dynamic import.
- Skips: none in the current full Vitest run or the recorded Playwright runs.
- Template source/display ratio warnings: 0 across all 55 templates.
- Connector semantics: clean across governed authority and published derivatives.

### Release blockers

1. The unchanged size-budget ratchet fails for `chunk:project-workflow`: measured 249.30 kB, allowed 248.15 kB after tolerance, 1.15 kB over.
2. The unchanged size-budget ratchet fails for `source:discovery-page`: measured 72.86 kB, allowed 72.72 kB after tolerance, 0.14 kB over.
3. DOCX visual sign-off cannot be completed: bundled `render_docx.py` reports that `soffice.exe` is not on PATH, and the workspace dependency inventory contains no bundled LibreOffice. No desktop-office workaround was used. The latest parity directory therefore contains semantic DOCX text but no DOCX page PNGs.
4. `node tools/e2e-proposal-docx-check.mjs` remains blocked by the strengthened technical-assurance requirements and does not complete a real-flow export.
5. The plan’s literal standalone offline Playwright invocation is not self-contained; the isolated runner passes, but the documented release command itself must be corrected or wrapped before a reproducible GO.

**Resolution status (2026-12-28):** blockers 1–5 are resolved. Size budgets and architecture boundaries pass with no raised limits; emitted `wm-proposal-generation` and `wm-competitor-registry` are well under the old advisory target; all 11 DOCX page images rendered and were inspected; `node tools/e2e-proposal-docx-check.mjs` passes the real flow; and the standalone offline Playwright command passes 6/6 by starting its own API/UI pair.

### Generated artifacts

These files are produced by the commands above and are not stored in git.

- `docs/release-evidence/proposal-output-parity/latest/proposal-screen.html`
- `docs/release-evidence/proposal-output-parity/latest/proposal-screen.png`
- `docs/release-evidence/proposal-output-parity/latest/proposal.docx`
- `docs/release-evidence/proposal-output-parity/latest/proposal-docx.txt`
- `docs/release-evidence/proposal-output-parity/latest/proposal.pdf`
- `docs/release-evidence/proposal-output-parity/latest/proposal-pdf.txt`
- `docs/release-evidence/proposal-output-parity/latest/proposal-docx.pdf`
- `docs/release-evidence/proposal-output-parity/latest/docx-pages/page-1.png` through `page-11.png`
- `docs/release-evidence/proposal-output-parity/latest/manifest.json`
- `playwright-report/windows-critical/index.html`
- `playwright-report/offline-reconnect/index.html`

No size/style baseline or ratchet was raised, and no commit was created.
