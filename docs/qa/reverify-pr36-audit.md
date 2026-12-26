# QA Re-Verify & Full-Workflow Cross-Audit (PR #36)

- **Scope:** Full-workflow re-verification of PR #36 (`015328a`) covering P0 privacy & kept-session persistence (#26, #27, #29), toolbar & dialogs (#10, #18–#23, #28, #30–#32), governance & build version badge (#33, #34), plus cross-cutting sibling inspection across OCR, Merge, Navigation, Responsive Safe-Area, and Help Center / Online Help.
- **Baseline:** `main` at merge commit `015328a` (PR #36)
- **Date:** 2026-12-26
- **Verification Method:** Static Gate-S cross-cutting diff audit of PR #36, full automated verification suites (`typecheck`, `build`, `vitest`, `privacy`, `proof`, `check-dco`, `zero-leak-guard`, `docs:check-drift`), live headless Chromium E2E workflows (`--mute-audio`) against `<worktree>/dist`, DOM bounding-box / `elementFromPoint` / overflow / touch-target checks across 8 viewport/locale/color-scheme profiles (`1920x1080`, `2560x1440`, `1180x820`, `820x1180`, `393x852`, `852x393` in EN & DE, dark & light), and direct visual screenshot inspection. (Local OmniParser V2 was not installed on this runner; DOM bounding-box + visual screenshot inspection was used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite bundle built with live SHA (`v0.23.0 #015328a`) |
| Unit & config tests | `npm test` | PASS | 224 test files, 1,606 tests passed (incl. `bandsProof` & `proofPictures`) |
| Privacy & CSP probe | `npm run privacy` | PASS | 14/14 checks green, zero off-origin requests |
| Linux visual baseline | `npm run proof` | PASS | 23/23 Linux baseline PNGs match cleanly |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | PASS | `Signed-off-by` verified |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL (known #24)** | Blocked by PR #13 (`2afc755`) commit-message trailer |
| Docs & video drift | `npm run docs:check-drift` | **STALE (see #39)** | `Docs=STALE (manifest_changed, wiki_or_hilfe_changed)` + videos 01/02 stale |

## 2. PR #36 Fix Re-Verification Matrix

Every closed issue from PR #36 (`015328a`) was re-tested live in Chromium against `<worktree>/dist`:

| Issue(s) | Area | Re-Verify Result | Live Measurement / Evidence |
| :--- | :--- | :--- | :--- |
| #26 | Extract TXT/MD redactions & PNG export with password | **PASS** | `txtLeaksRedacted: false`, `mdLeaksRedacted: false`, `txtHasUpdatedInlineEdit: true`, `txtStillHasOriginal: false`; 150 DPI PNG export succeeds with Export Password set (`secret-contract-001-150dpi.png`, zero errors). |
| #27 | Signature Vault & Export Counter Tier-2 privacy | **PASS** | Seeded stale `localStorage` entries wiped on startup with Keeping OFF (`keys: []`); `Save to vault` defaults unchecked (`false`); saving into RAM vault and exporting leave `localStorage` empty (`[]`); `Clear all` resets in-memory vault to `0`. |
| #29 | Kept-session persistence (TextEdit+Dup, Insert, Replace, H/F, Bookmarks) | **PASS** | Inline TextEdit + Duplicate survives reload (`railCount: 7`, `textEditBadges: 2`); Insert blank + Replace from PDF + Duplicate + Header & Footer survive reload (`railCount: 8`, `hfTopLeftAfterReload: "PERSIST_HF_MARKER"`). |
| #18 | Quick Find (`Ctrl+F` & typing) | **PASS** | `ctrlFFocused: true`, typing `"Contract"` at 30 ms/char preserves `"Contract"` (`1 of 4`). |
| #19 | Fill & Sign form tools, handlers & DE stamps | **PASS** | All 5 form-authoring buttons present; `Highlight form fields` (`true -> false`) & `Tab order` (`false -> true`) toggle cleanly; stamp presets localize via `useLocale()`. |
| #20 | OrganizeBar, Crop `aria-pressed`, Comment selects | **PASS** | `.organize-pro` renders (`1`); `Crop page` toggles `aria-pressed` (`false -> true`); `Stroke width` (`82x44 px`) and `Measurement scale` (`124x44 px`) sized properly. |
| #21 | Phone ribbon blank buttons & non-color-only stamps | **PASS** | Zero blank buttons across all 5 ribbon tabs at `393x852` and `852x393`; stamps display color dot + shape glyph + label; PNG/JPG/H/F/TXT/MD badges visually distinct. |
| #22 | Help Center focus trap, Shortcuts layout & Handbook EN | **PASS** | Focus lands inside dialog (`BUTTON:Close`), `Tab` advances (`BUTTON:Quickstart` -> `BUTTON:Video academy`), Shortcuts uses `.dialog__columns` + 54 `.sheetgroup__row` (`0` `ul.sheet`), Handbook renders EN cleanly. (Sibling Video Academy tab filed as #39.) |
| #23, #28 | HeaderFooterDialog, CompareDialog, OcrDialog on phone | **PASS** | Zero horizontal overflow (`393x852`), full-width selects, preview contrast `#475569` on `#ffffff` (`7.58:1` >= `4.5:1`), unchecking enabled + Apply persists disabled (`false`). |
| #30 | Empty `Ctrl+G`, `?`, `Ctrl+Y`, `hilfe.html` pills | **PASS** | `Ctrl+G` in empty state triggers no prompt; `?` opens Help Center; `Ctrl+Y` redoes; `hilfe.html` video filter pills measure `44 px` tall. (Sibling `<summary>` 36 px & drift filed as #39.) |
| #31, #10 | Portrait auto-scroll, Tablet left edge, safe-area | **PARTIAL (see #41)** | Portrait auto-scroll fixed (`wbScrollTop: 0`, `headerRect.top: 0` at `393x852` & `820x1180`; zero left-edge clipping). Phone Landscape (`852x393`) safe-area override filed as #41. |
| #32 | Book View deleted-page numbering & search | **PASS** | Status bar shows `Pages 1, 3 / 6` & `Spread 1 / 3` matching Ribbon/Rail; search excludes deleted page 2 (`1 of 3`). (Search wrap back to Page 1 regression filed as #40.) |
| #33, #34 | DCO enforcement, `SECURITY.md` 0.23.x, version badge | **PASS (Desktop)** | DCO hook + CI + unit tests pass; `SECURITY.md` lists `0.23.x`; Desktop shows `v0.23.0 #015328a` on Start Sheet & Status Bar. (Mobile/Landscape version badge hiding filed as #41.) |

## 3. New Cross-Cutting Findings (Issues Filed)

No product code was patched during this audit run. Every confirmed defect below was reproduced live in Chromium and documented as a GitHub issue with label `qa-audit`:

| Issue | Key | Severity | Area | Confirmed Measurement / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #37 | `qa-key:ocr:ocr-leaks-redactions-and-deleted-pages` | Critical | OCR (`OcrDialog.tsx`) | `runOcr()` scans raw `doc.viewer` (`0..pageCount-1`) and `exportSearchable()` writes from raw `doc.source`. On a 2-page PDF with page 2 deleted and `SECRET_REDACT_ME` redacted on page 1, OCR scans `"2 of 2 pages processed"`, outputs both `SECRET_REDACT_ME` and `DELETED_PAGE_SECRET_888`, and downloads a 2-page unredacted `*-ocr.pdf`. |
| #38 | `qa-key:export:merge-drops-header-footer-and-outlines` | High | Merge Export (`delivery.ts`) | `mergePages()` omits `headerFooter`, `filename`, and `dateText` from `ExportOptions`. Single export contains `"MERGE_HF_SENTINEL"` (`1 of 1`), while `Merge & export` outputs `"no hits"`. |
| #39 | `qa-key:docs:video-tab-german-in-en-and-hilfe-drift-summary-36px` | Medium | Help Center & Online Help (`VideoGuidesTab.tsx`, `public/hilfe.css`, `sync-wiki.mjs`) | Video Academy tab renders German filter pills (`1. Einstieg & Seiten`…), duration (`ca. 50 Sek.`), and summaries when `EN` locale is active; `npm run docs:check-drift` reports `Docs=STALE` (`public/hilfe.css` diverged from `sync-wiki.mjs`); `<summary>` targets in `hilfe.html` measure `36 px` tall (`< 44 px`). |
| #40 | `qa-key:navigation:jump-to-page-1-broken-by-sync-scrolltop-cancel` | High | Navigation (`useActivePage.ts`, `usePageNavigation.ts`) | `scrollToPage(0, true)` synchronously writes `portEl.scrollTop = Math.max(0, portEl.scrollTop - padding)` immediately after `slot.scrollIntoView({ behavior: 'smooth' })`, cancelling the smooth scroll in Chromium. Clicking Page 1 from Page 6 leaves `scrollTop = 5623` and snaps to `Page 5 / 6`; wrapping search from `3 of 3` to `1 of 3` stays on `Page 6 / 6`. Sibling `openOutline()` uses `positionOfSource()` without filtering deleted slots and bypasses `goTo()`. |
| #41 | `qa-key:layout:landscape-safe-area-overridden-and-version-badge-hidden` | Medium | Responsive Layout (`narrow.css`, `status.css`) | In `852x393` Phone Landscape, `narrow.css:354-357,425-430` overwrites `.toolbar__header` padding to `4px 8px` (dropping `env(safe-area-inset-*)`). `status.css:153-157` hides `.status__version` on `< 1024px` and `narrow.css:322-326` hides `.stage__sheethead` at `max-height: 540px`, leaving `852x393` Start Screen and all `< 1024px` loaded views without a visible version badge. |

## 4. Pre-Existing Open Issues (Tracked)

- **#24 (`qa-key:hygiene:zero-leak-history-blocked-by-pr13-coauthor`):** Still present in git history (`2afc755`); working tree passes `zero-leak-guard.mjs --worktree`.
- **#35 (`qa-key:tests:visual-proof-windows-baseline-stale`):** Windows baseline PNGs in `docs/visual-proof/windows/` require renewal on a Windows runner (Linux baseline 23/23 passes on this Linux runner).
