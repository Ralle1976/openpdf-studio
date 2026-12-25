# QA Module Audit: Toolbar, Dialogs, Contrast & Layout

- **Scope:** `toolbar-dialogs-omniparser` (Toolbar header, 5 ribbon tabs, all modal dialogs, contrast, touch targets, responsive layout across Desktop / Tablet / Smartphone in EN & DE)
- **Baseline:** `main` at merge commit `8a237dd` (PR #17, following PR #13 `2afc755` and PR #11 `e5e33b3`)
- **Date:** 2026-12-25
- **Verification Method:** Static cross-cutting diff against pre-split `2afc755^`, automated unit/proof suites (`typecheck`, `build`, `vitest`, `proof:bands`, `privacy`, `book-view-proof`), live headless Chromium E2E workflows (`--mute-audio`), DOM bounding-box / overflow / contrast / touch-target inspection, and direct visual screenshot inspection. (Local OmniParser V2 was not installed on this runner; DOM bounding-box + visual screenshot inspection was used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite bundle built cleanly |
| Unit & config tests | `npm test` | PASS | 216 test files, 1,575 tests passed |
| Ribbon bands & status bar | `npm run proof:bands` | PASS | EN/DE bands & export progress verified |
| Privacy & CSP probe | `npm run privacy` | PASS | 4/4 checks passed, zero external requests |
| Book view proof | `node scripts/book-view-proof.mjs` | PASS | Desktop, mixed shapes & phone verified (`docs/visual-proof-book` reset afterward) |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL** | Blocked by PR #13 (`2afc755`) commit-message trailer (see #24) |

## 2. Live E2E & Visual-Proof Findings (New Issues Created)

Every finding below was reproduced live in Chromium against `<worktree>/dist`, measured via DOM bounding boxes / computed contrast, and visually confirmed on rendered screenshots. No product code was patched during this audit run.

| Issue | Key | Severity | Area | Confirmed Measurement / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #18 | `qa-key:toolbar:quick-find-broken-after-split` | Critical | Toolbar Header (`Toolbar.tsx`, `ToolbarActions.tsx`) | `Ctrl+F` focuses nothing (`ctrlFFocusedInput: false`) because `findInput` ref is never passed to `ToolbarActions`. Typing `"Contract"` at 30 ms/char leaves only `"t"` (`1 of 225` hits) because local `findValue` state was dropped while `onSearch` stays 220 ms debounced. |
| #19 | `qa-key:toolbar:sign-tab-form-tools-missing-and-dead-handlers` | Critical | Fill & Sign Ribbon (`ToolbarSignOps.tsx`, `ToolbarCommentOps.tsx`) | All 5 form-authoring buttons (`Text field`, `Checkbox`, `Dropdown`, `Radio group`, `Signature field`) are missing from `.toolbar__ops`. `Highlight fields`, `Tab order`, and `Form` have empty `onClick={() => {}}` handlers (`aria-pressed: null`). Stamp presets hardcode `'en'` and raw ISO timestamps (`APPROVED`..`URGENT` in DE mode). |
| #20 | `qa-key:toolbar:organize-bar-and-measure-scale-dropped` | Critical | Organize & Comment Ribbons (`Toolbar.tsx`, `ToolbarOrganizeOps.tsx`, `ToolbarCommentOps.tsx`) | `<OrganizeBar>` is never rendered (`.organize-pro` count `0`), `Crop page` lost `aria-pressed`, `onMeasureConfig` is never passed (`Measurement scale` count `0`), and `Stroke width` `<select>` collapses to `377x17 px` (Desktop) / `270x17 px` (Phone) without `.toolbar__zoomwrap`. |
| #21 | `qa-key:toolbar:phone-blank-buttons-and-dot-only-stamps` | High | Responsive Toolbar (`narrow.css`, Comment / Sign / Protect tabs) | At `393x852` and `852x393`, hiding `.toolbar__btnlabel` turns 11 iconless buttons into blank 44x44 empty boxes (Comment: `Select / Pan`, `Line`, `Arrow`, `Ellipse`, `Freehand ink`, `Measure`; Sign: `Select / Pan`; Protect: `Redact all hits`, `Header & Footer`, `Extract TXT`, `Extract Markdown`), leaves `Saved signatures` chevron-only, collapses 5 stamps to color-only dots (WCAG 1.4.1; dark `CONFIDENTIAL` dot nearly invisible), and makes PNG/JPG icons identical. |
| #22 | `qa-key:dialogs:help-center-keyboard-trap-and-shortcuts-layout` | High | Help Center Modal (`HelpCenterModal.tsx`, `useDialogFocus.ts`) | `tabIndex={-1}` on `.dialog__panel` matches `UNREACHABLE` (`closest('[tabindex="-1"]')`) in `useDialogFocus.ts`, making `tabbables(panel)` return `[]`: focus stays behind the modal (`insideDialog: false`) and `Tab` is completely blocked (WCAG 2.1.2). Shortcuts tab renders raw bulleted `<ul class="sheet">` (colliding with `canvas.css`) instead of `.dialog__columns` / `.sheetgroup__row`. Handbook & FAQ tab renders German text when `EN` locale is active. |
| #23 | `qa-key:dialogs:header-footer-phone-layout-contrast-and-disable-bug` | High | Header & Footer Dialog (`HeaderFooterDialog.tsx`) | Inline `repeat(4, minmax(0, 1fr))` / `repeat(3, minmax(0, 1fr))` grids collapse at `393x852` (`HORIZONTALPAGE` collision in EN, staggered inputs, `scrollWidth 354 > clientWidth 343` overflow in DE). `"Page preview"` `#94a3b8` on `#ffffff` measures `2.56:1` (fails WCAG AA `4.5:1`). Clicking Apply unconditionally passes `enabled: true`, ignoring an unchecked toggle. |
| #24 | `qa-key:hygiene:zero-leak-history-blocked-by-pr13-coauthor` | Medium | Repository Hygiene (`scripts/zero-leak-guard.mjs`) | `npm run hygiene` (`--worktree --history`) fails on `main` (`8a237dd`) due to a synthetic co-author trailer with a non-public domain in PR #13 commit `2afc755`. |

## 3. Existing Open Issue Re-Verification

- **#10 (`qa-key:layout:tablet-left-edge-clipping`):** Re-verified at `820x1180` (Tablet Portrait, loaded document). DOM bounding-box audit confirmed `.toolbar__brand` at `left = 8 px`, `leftEdgeNeg = []`, `docOverflowX = 0`, `headerScrollOverflowX = 0`, and visual inspection showed clean left padding with no clipping. Matches PR #11 (`e5e33b3`) conclusion that the earlier `x0 = -0.8` detection was a sub-pixel artifact.

## 4. Clean Viewports & Dialogs Verified

- **Zero console errors, zero uncaught page errors, zero external network requests** across the full E2E run.
- **Privacy Opt-In gate:** Browser keeping switch defaults to OFF (`checked === false`); Clear All returns cleanly to the empty state.
- **Dialogs with zero phone overflow (`393x852`) and clean touch targets (`>= 44x44 px`):** `SignatureDialog`, `SplitDialog`, `ExtractDialog`, `MergeDialog`, `CompareDialog`, `OcrDialog`, `TemplatesDialog`.
- **Desktop viewports verified:** `1920x1080` (EN & DE, dark + light media emulation), `2560x1440`, `1180x820` (Tablet Landscape), `820x1180` (Tablet Portrait), `393x852` (Phone Portrait), `852x393` (Phone Landscape).
