# QA Post-Change Cross-Audit (`10b00a0`)

- **Scope:** Full end-to-end cross-cutting workflow audit across Tier-2 privacy & storage, kept-session / `.opsession` persistence, redaction & export pipelines, responsive dialog & portrait layout, two-page book view with deleted pages, keyboard shortcuts, and standalone `public/hilfe.html` (Desktop FHD/QHD, Tablet Portrait/Landscape, Smartphone Portrait/Landscape, Dark & Light color schemes, EN & DE locales).
- **Baseline:** `main` at commit `10b00a0` (PR #25: `docs(qa): record toolbar, dialogs, contrast and layout audit report`).
- **Date:** 2026-12-25
- **Verification Method:** Static cross-cutting analysis across sibling state/UI/export modules, automated test & proof suites (`typecheck`, `build`, `test`, `privacy`, `proof:bands`, `docs:check-drift`, `zero-leak-guard`), live headless Chromium E2E runs (`--mute-audio`) against `<worktree>/dist`, DOM bounding-box / `elementFromPoint` / touch-target / scroll-offset measurements, and direct visual inspection of rendered PNG screenshots. (Local OmniParser V2 was not installed on this runner; DOM bounding-box + visual screenshot inspection was used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite bundle built cleanly |
| Unit & integration tests | `npm test` | PASS | 216 test files, 1,575 tests passed |
| Privacy & CSP probe | `npm run privacy` | PASS | Built-in probe passed (misses Signature Vault & export-count; see #27) |
| Ribbon bands & status bar | `npm run proof:bands` | PASS | EN/DE bands & export progress verified |
| Help / video drift check | `npm run docs:check-drift` | PASS | All 6 video manifest entries in sync |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL** | Existing block from PR #13 (`2afc755`) commit trailer (tracked in #24) |

## 2. New Confirmed Findings (GitHub Issues Filed)

Every finding below was reproduced live in headless Chromium against `<worktree>/dist` (and/or verified directly in code with exact DOM/storage/file measurements) and visually confirmed on rendered screenshots. No product code was patched during this audit run.

| Issue | Key | Severity | Area | Confirmed Measurement / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #27 | `qa-key:privacy:signature-vault-bypasses-opt-in-and-clear-all` | Critical | Tier-2 Privacy & Storage (`SignatureDialog.tsx`, `signatureVaultStore.ts`, `actions.ts`, `exportCounter.ts`) | With `Keep unsaved work in this browser` OFF, `Save to vault` defaults to checked (`true`) and writes 39,487 bytes (`openpdf-studio-signature-vault`) to `localStorage`; exporting also writes plaintext filenames (`{"confidential-medical-2026":1}`) to `openpdf-studio-export-count`. Both survive **Clear all** + reload, and `"Dr. Alice Confidential"` remains visible in *Saved signatures*. |
| #29 | `qa-key:persistence:kept-session-data-loss-textedit-dup-insert-outline-hf` | Critical | Kept Session & `.opsession` (`document.ts`, `keepWrite.ts`, `keepRecord.ts`, `keptRecord.ts`) | Editing inline text and clicking *Duplicate page* keeps duplicate `textEdit.id`s; `fits()` rejects them on reload, losing the entire document (`"The work on contract-edit.pdf could not be brought back."`). Replacing `doc.source` via `insertBlankPage`/`insertImages`/`replaceActivePageFromPdf` leaves `KeepWriter` pointing to the stale blob size (`stored.size !== kept.sizeBytes` → `LOST`). Bookmarks (`2 → 0`) and Header/Footer (`""`) vanish silently on reload. |
| #26 | `qa-key:export:txt-leaks-redactions-and-image-export-password-crash` | Critical | Redaction & Export Pipeline (`exportActions.ts`, `delivery.ts`, `extractText.ts`) | After redacting `"QUARTERLY"` (`burnCountOnPage1: 1`) and editing line 2 inline, both *Extract TXT* and *Extract Markdown* still output `"QUARTERLY"` unredacted and omit the inline edit (`doc.viewer` read directly). Setting an export password and exporting PNG at `300 DPI` fails with `"This PDF is password protected. Remove the protection first."` (missing `password: null`). Default `150 DPI` PNG/JPG export calls `exportPages(doc)` with `settings = undefined`, silently dropping watermark, Bates, header/footer, form values, black-ink-only, and sanitize. |
| #28 | `qa-key:dialogs:mobile-media-query-overridden-compare-and-ocr` | High | Responsive Dialog CSS (`src/styles/workbench/dialog.css`) | `@media (max-width: 720px)` (lines 267–278) is declared before the desktop rules at lines 282, 358, 434, 542, and 600, making all 5 mobile single-column rules dead code. At `393x852`, `CompareDialog` `.compare__controls` resolves to `0px 0px 283px`, crushing both `<select>` dropdowns to `18x44 px` and overlapping them behind the mode buttons; `OcrDialog` stays 2-column and truncates `"All document pa"`. |
| #31 | `qa-key:layout:portrait-open-auto-scrolls-toolbar-offscreen` | High | Portrait Layout (`PageRail.tsx`, `narrow.css`, `index.html`) | Opening any PDF triggers `PageRail`'s `.rail__item--at.scrollIntoView()`, scrolling the outer `.workbench` container down to the bottom rail and pushing the Toolbar Header off-screen (`scrollTop: 300 px`, brand `top: -279 px`, Export `top: -294 px` at `393x852`; `scrollTop: 49 px`, Export `top: -43 px` at `820x1180`). Additionally, `src/styles/` defines zero `env(safe-area-inset-*)` rules despite `viewport-fit=cover`. |
| #32 | `qa-key:status:book-view-deleted-page-numbering-mismatch` | Medium | Status Bar & Search Navigation (`StatusBar.tsx`, `usePageNavigation.ts`, `actions.ts`) | With page 2 of 6 deleted, single-page view shows `Page 3 / 6` (matching Ribbon `3 / 6`), while toggling *Two pages* switches the Status Bar to live-page numbering (`Pages 1–2 / 5 · Spread 1 / 3`) while Ribbon stays `3 / 6`. Search navigation in `usePageNavigation.ts:77` omits `!entry.deleted` filtering. |
| #30 | `qa-key:shortcuts:empty-ctrl-g-prompt-and-hilfe-shortcut-drift` | Low/Medium | Shortcuts & Standalone Help (`workbenchKeys.ts`, `shortcuts.ts`, `public/hilfe.html`, `public/hilfe.css`) | Pressing `Ctrl+G` in the empty state opens `window.prompt("Page number")`. `public/hilfe.html` documents `?` (Help Center) and `Ctrl+Y` (Redo), neither of which is bound (`helpOpenedWithQuestionMark: false`). All 6 `.pill` video filter buttons on `hilfe.html` measure `40 px` tall (`< 44 px`). |

## 3. Existing Open Issues Verified (No Duplicates Filed)

- Open issues `#10` and `#18`–`#24` remain open on `main` and were not duplicated.

## 4. Clean Checks Confirmed

- **Zero console errors, zero uncaught page errors, zero off-origin network requests** across all E2E scenarios and viewports.
- **Zero horizontal document or header overflow (`docOverflowX = 0`, `headerOverflowX = 0`)** across `1920x1080` (Dark & Light), `2560x1440` (DE), `1180x820` (Tablet Landscape DE), `820x1180` (Tablet Portrait EN), `393x852` (Phone Portrait EN), `852x393` (Phone Landscape EN), and `public/hilfe.html` (`1920x1080` & `393x852`).
- **Desktop loaded workbench touch targets:** 0 violations across `1920x1080`, `2560x1440`, `1180x820`, `820x1180`, and `852x393` (outside previously reported dialog/ribbon issues).
