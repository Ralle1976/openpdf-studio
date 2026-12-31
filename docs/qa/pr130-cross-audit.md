# QA Change-Audit: Post-Change Cross-Audit (PR #130)

- **Scope:** Cross-audit of PR #130 (`d416cee`, merged as `ede911b` — two fixture lines of the wiki publisher) and of what the change stands on: the publisher of PR #120 (`f4efc68`), the action filter of the export that came in with the same merge, the zero-leak gate, and the first screen of the workbench on every viewport.
- **Baseline:** `main` at merge commit `ede911b` (PR #130)
- **Date:** 2026-12-31
- **Verification Method:** Static Gate-S cross-cutting diff audit; mutation of the refused password path in a scratch copy outside the tree; the gate set of the repository; live headless Chromium E2E walks (`--mute-audio`) against `<worktree>/dist`; DOM bounding-box / `elementFromPoint` / clip-aware overflow / touch-target checks across six viewport profiles (`1920x1080`, `2560x1440`, `820x1180`, `1180x820`, `393x852`, `852x393`; English locale — the application paints dark only, there is no light scheme); a throttled cold-start measurement; direct visual inspection of the screenshots and a second pass by an image model over six of them. OmniParser was not installed on this runner; DOM measurement and visual inspection stood in.

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Lint | `npm run lint` | PASS | 0 errors |
| Production build | `npm run build` | PASS, with a warning | entry chunk 2,817.94 kB / 1,690.20 kB gzip — "Some chunks are larger than 500 kB" (#137) |
| Unit & config tests | `npm test` | PASS | 248 test files, 1,915 tests passed |
| Visual baseline | `npm run proof` | PASS | the pictures of the tree are the ones of this run; the tree stays clean |
| Buyer veto walk | `npm run veto` | PASS | 87 of 87 |
| Privacy & CSP probe | `npm run privacy` | PASS | 14 of 14 |
| Zero-leak (worktree and history) | `npm run hygiene` | PASS | #24 is resolved in fact and can be closed |
| Live smoke | `npm run live:smoke -- https://openpdf.ralle1976.cloud/` | PASS, with a note | 12 of 12; the live build carries an older entry chunk than this tree builds (#75) |
| Docs & video drift | `npm run docs:check-drift` | STALE (known) | all six videos `[watched_source_changed]`, exit 1 (#47) |
| Wiki | `npm run wiki:publish:check` | exit 2 (known) | the wiki has no page yet (#117) |

## 2. What PR #130 Changed, and Whether It Holds

The two fixtures of the publisher that named a real host with a password in the address name the reserved example domain now. Checked on `ede911b`:

- The refusal holds: a target with a password ends the run before git or a browser is asked, and the message names the cause (`repoUrl must be an https address without a password`).
- `npm run hygiene` passes over worktree and history.
- The tests that stand for the refusal do not hold it — they pass with the refusal deleted (#134).
- The gate that should have caught the original line does not know the class (#135).

## 3. New Cross-Cutting Findings (Issues Filed)

No product code was patched during this audit run. Every finding below was reproduced and documented as a GitHub issue with label `qa-audit`:

| Issue | Key | Severity | Area | Confirmed Measurement / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #134 | `qa-key:tests:password-refusal-unpinned` | Medium | Publisher tests (`tests/config/wikiHardening.test.ts`, `tests/config/wikiPublishLine.test.ts`) | With the password refusal deleted from `scripts/wiki-publish/repository.mjs` and `desktop.mjs`, both cases pass in three locales and the complete suite stays at 247 of 248 files green (the one red file is the version-badge check of a copy without commit metadata). The cases assert `status: 'failed'` and exit code 1, which git's own failure delivers as well. |
| #135 | `qa-key:hygiene:zero-leak-guard-blind-to-url-credentials` | Medium | `scripts/zero-leak-guard.mjs` | A commit message with a repository address of the form `user:password@host`, a remote of the same form and a bare token assignment passes `--commit-msg` with `PASS`; a control line with an AWS access key ID is blocked. The pre-#130 fixture line is still in the history and passes the history scan. |
| #136 | `qa-key:export:goto-dictionary-destination-stripped` | Medium | `src/pdf/actions.ts` (`carriesScript`) | A `/GoTo` link whose destination is a dictionary (`<< /S /XYZ /P <page> … >>`) is gone from the export; the array form beside it survives: `kept=[false,true]` on `ede911b`, `[true,true]` with the `actions.ts` of `f4efc68^1`. Regression of PR #120 (`6a16b45`); the live build (`b4c6103`) predates it, the next deploy of `main` would carry it. |
| #137 | `qa-key:perf:entry-chunk-carries-five-packed-fonts` | Medium | `vite.config.ts` (`gzipFaces`), `src/pdf/unicodeFont.ts` | Entry chunk 2.82 MB raw / 1.69 MB gzip; 82 % of it on the wire are five packed fonts (1,389,160 of 1,687,111 bytes gzip). First screen usable after 468 ms unthrottled and 12,539 ms on Slow 4G (1.6 Mbit/s, 150 ms, CPU ×4); without the fonts the entry chunk is 295,560 bytes gzip. |

## 4. Live Workflow Walk

Six viewports, English locale, headless Chromium against `<worktree>/dist`. Steps per viewport: first screen, opening the six-page sample, the ribbon tabs (Comment, Organize, Fill & Sign, Protect & Export), three refused files, seven dialogs, export, print, "Close everything and clear this browser". "Clean" below means: no control covered, none past the edge of the viewport, no two controls overlapping, no text clipped.

| Viewport | First screen | Open workbench | Ribbon | Dialogs | Export | Print / Clear |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `1920x1080` | clean | clean | 4 of 4 tabs, clean | 7 of 7 | 6 pages | once / first screen |
| `2560x1440` | clean | clean | 4 of 4 tabs, clean | 7 of 7 | 6 pages | once / first screen |
| `820x1180` | clean | clean; thumbnail rail under the status bar (below) | 4 of 4 tabs, clean | 7 of 7 | 6 pages | once / first screen |
| `1180x820` | clean; GitHub link 37 × 19 (#74) | same | 4 of 4 tabs, clean | 7 of 7 | 6 pages | once / first screen |
| `393x852` | same as `1180x820` | same | 4 of 4 tabs, clean | 7 of 7 | 6 pages | once / first screen |
| `852x393` | same as `1180x820` | same; the ribbon stands behind a Tools button | 4 of 4 tabs in the Tools panel, clean | 7 of 7 | 6 pages | once / first screen |

- Every dialog (Examples and templates, Help, Split, Extract, Merge, Compare, OCR) on every viewport: `aria-modal="true"`, labelled, the panel fits the viewport, focus lands inside, Tab stays inside, Escape closes it, focus returns to the opener.
- Export: `audit-sample-edited.pdf`, 7,026 bytes, `%PDF-1.7`, six pages, on every viewport. "Close everything and clear this browser" returns to the first screen with no canvas and no dialog left.
- Print: `window.print` is called once. On the landscape telephone that took longer than the 1.5 s the first walk waited; a second walk with a longer wait and a run without the walked tabs (0.65 s) both count one call.
- No `pageerror` and no `console.error` on any viewport.
- Screenshots read directly: first screen, open workbench, each tab, each dialog, the Tools panel of the landscape phone. An image model pass over six of them (desktop open, two first screens, phone and tablet open, landscape Tools panel, phone Help) rated clipped control 0.23, overlap 0.15, unreadable text 0.16, broken layout 0.09 — no defect.
- Observation, not filed — `820x1180`: with the workbench scrolled to the top, the lower 51 px of the page thumbnails lie under the sticky status bar (`ul.rail__list` at 1065–1237, `footer.status` at 1152–1180, z-index 1). The GitHub link is hit at its centre, the workbench scrolls 184 px and shows the rail whole, and the committed baseline picture shows the same. A layout choice of the tablet column, not a regression.

## 5. Refused Files

Opened one by one with a document already open and the banner closed in between on `1920x1080`, `820x1180`, `393x852` and `852x393`; the text file, the corrupt file and the empty file were also dropped into the walk on every viewport.

| File | Banner | After |
| :--- | :--- | :--- |
| `notes.txt` (text) | "That file is not a PDF." | no dialog, the banner closes, the open document stays, Next page works |
| `corrupt.pdf` (header and noise) | "That PDF could not be read — the file looks damaged." | same |
| sample truncated to half | "That PDF could not be read — the file looks damaged." | same |
| `locked.pdf` (encryption dictionary only) | "That PDF could not be read — the file looks damaged." | same |
| `empty.pdf` (0 bytes) | "That file is not a PDF." | same |

## 6. Cold Start of the First Screen

| | Unthrottled | Slow 4G (1.6 Mbit/s, 150 ms, CPU ×4) |
| :--- | --- | --- |
| First screen usable (open button present) | 468 ms | 12,539 ms |
| `load` | 315 ms | 12,194 ms |
| Opening the six-page sample afterwards | +804 ms | +3,950 ms |

Eight requests, 2.31 MB transferred and 4.36 MB decoded before any document is opened. The cause and the fix direction stand in #137.

## 7. Pre-Existing Open Issues (Re-Observed)

- **#24 (`qa-key:hygiene:zero-leak-history-blocked-by-pr13-coauthor`):** `npm run hygiene` passes on `ede911b` — resolved in fact, still open.
- **#75 (`sec-key:deploy:live-build-predates-security-batch`):** the live build carries `assets/index-Cn1yC4zu.js`; this tree builds another entry chunk. Still stale.
- **#117 (`qa-key:wiki:live-wiki-has-no-page`):** `wiki:publish:check` still reports no page.
- **#47 (`qa-key:docs:video-05-stale-after-the-shown-document-change`):** the drift gate still ends with exit 1.
- **#74 (`qa-key:ui:status-bar-github-link-under-44px`):** the GitHub link of the status bar is the only control under 44 px on tablet and telephone.

## 8. Leads That Were Not Verified (Not Filed)

A read-only census of the tree named the places below as thin or missing assertions. None of them was reproduced in this run; they are listed so that whoever takes the next batch does not have to find them again: `src/pdf/burn.ts`, `src/pdf/drawMarkups.ts`, `src/pdf/formCreate.ts`, `src/pdf/formScripts.ts`, `src/core/imageDataUrl.ts`, `src/pdf/bates.ts` and `src/core/bates.ts`, `src/core/keptRecord.ts`, `src/ui/FormPanel.tsx`, `scripts/live-smoke.mjs`; tests `tests/state/signatureVaultStore.test.ts`, `tests/ui/clearAllVault.test.tsx`, `tests/pdf/formPrototypeAndStreamGuard.test.ts`, `tests/state/vaultClearRetry.test.ts`.

## 9. Limits of This Run

- Node 22.22.1 ran below the engines floor of the tree (warning only); every gate was green with it.
- The independent counter-audit of another model family could not run on this runner (no registered provider); the second pass was the image model on the screenshots and a read-only census of the same family.
- The mutation and the before/after test of #136 ran in scratch copies outside the tree; the tree itself stayed clean.
- The touch-target heuristic of the walk flagged two select fields of the Split and Extract dialogs on the wide viewports: a one-line label wider than the control outranks it by area. The controls themselves measure 478 × 44.
