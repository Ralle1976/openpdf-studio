# QA Re-Verify & Full-Workflow Cross-Audit (`e2720c4`)

- **Scope:** Full 5-stage closed-loop re-verification of commit `e2720c4` (`fix(security): harden sanitizeDocument, signatureVault, and pageLinks (Fixes #104, Fixes #105, Fixes #106)`), plus cross-cutting sibling inspection across `src/pdf/sanitize.ts`, `src/pdf/optionalContent.ts`, `src/pdf/redactPatch.ts`, `src/pdf/actions.ts`, `src/core/signatureVault.ts`, `src/core/keptRecord.ts`, `src/pdf/links.ts`, `src/ui/PageSheet.tsx`, `src/ui/SignatureDialog.tsx`, and workbench modal/overlay CSS stacking.
- **Baseline:** `main` at commit `e2720c4e58ec68ba786afc995d6526b48e0ad5ed`
- **Date:** 2026-12-31
- **Verification Method:** Static Gate-S cross-cutting diff audit and 6-dimension Code-Guard review of `e2720c4`, deterministic white-box security reproduction probes against `src/` modules, full automated test & gate suites (`build`, `typecheck`, `vitest`, `privacy`, `veto`, `proof`, `hygiene`, `check-dco`, `docs:check-drift`, `npm audit --omit=dev`), live headless Chromium E2E workflows (`--mute-audio`) against `<worktree>/dist`, DOM bounding-box / `elementFromPoint` / horizontal-overflow / touch-target checks across all 6 viewport classes (`2560x1440`, `1920x1080`, `1180x820`, `820x1180`, `393x852`, `852x393` in EN & DE, dark & light color schemes), and direct visual screenshot inspection. (Local OmniParser V2 was not installed on this runner; DOM bounding-box / `elementFromPoint` and direct visual screenshot inspection were used instead.) No product code was modified during this audit run.

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck & production build | `npm run build` | **PASS** | `tsc --noEmit` + Vite production bundle clean (`v0.23.0 #e2720c4`) |
| Full unit & config test suite | `npm test` | **PASS** | 236/236 test files, 1,761/1,761 tests passed (0 skipped) |
| Privacy & CSP probe | `npm run privacy` | **PASS** | 14/14 checks green, zero off-origin requests, CSP `connect-src` blocks external fetch |
| Buyer veto E2E walk | `npm run veto` | **PASS** | 87/87 checks green across forms, redaction, sealing, sessions, merge, CJK/Arabic, two tabs |
| Zero-leak hygiene (worktree + history) | `npm run hygiene` | **PASS** | `[ZERO-LEAK-GUARD] PASS (--worktree, --history)` |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | **PASS** | `Signed-off-by` verified on `e2720c4` |
| Production dependency audit | `npm audit --omit=dev` | **PASS** | 0 vulnerabilities |
| Linux visual baseline | `npm run proof` | **FAIL (known #91)** | 3/23 Linux PNGs differ (`first-run.png` 5,622 px, `kept-sealed-notice.png` 5,622 px, `kept-sealed-question.png` 4,019 px) — matches open issue #91 |
| Docs & video drift | `npm run docs:check-drift` | **STALE (known #47)** | `Docs=OK`; videos 01–06 flagged `watched_source_changed` |

## 2. Re-Verification Matrix for `e2720c4` (#104, #105, #106)

| Issue | Area | Re-Verify Result | Evidence & Cross-Audit Notes |
| :--- | :--- | :--- | :--- |
| #104 | `src/pdf/sanitize.ts` — non-JS unsafe actions & nested `AcroForm.Fields[].Kids` | **PARTIAL (fixed core scope; sibling gaps filed as #107, #108, #111)** | Non-JS actions on `Annots[].A` (`/Launch`, `/SubmitForm`, `/ImportData`, `/GoToR`, `/GoToE`, `/JS` without `/S`, unsafe `/URI`, unsafe `/Next`) and recursive `AcroForm.Fields[].Kids` with cycle protection are stripped and counted (verified in unit tests and live non-OCG Chromium export: `Title` cleared, `/SubmitForm` & `javascript:` stripped, safe `https://example.org/ok` & `ClientName` preserved). Remaining gaps in Link `/PA`, nested script sub-dicts, URI control chars (#108), Form XObject / multi-doc / `/BaseState /OFF` hidden OCG leaks (#107), and `PDFContentStream` Flate crash when burning ink onto hidden-layer PDFs (#111) were confirmed and filed. |
| #105 | `src/core/signatureVault.ts` — raster data-URL allowlist & length caps | **PARTIAL (fixed `parseSignatureVault`; `upsertSignature` gap filed as #109)** | `parseSignatureVault` rejects `data:image/svg+xml`, control chars, >5 MB `imageDataUrl`, and >500 KB `svgPath`. Live Chromium confirmed stale SVG vault entry wiped on start with Keeping OFF (`localKeys: []`), and uploaded `.svg` containing `<script>` rasterizes cleanly to `data:image/png;base64,...` (`xssFlag: false`). However, `upsertSignature` still inserts an empty zombie item and demotes existing valid defaults when stripping an invalid `imageDataUrl`, and skips `inkColor`/`strokeWidth`/`strokes`/`text` bounds (#109). |
| #106 | `src/pdf/links.ts` & `src/ui/PageSheet.tsx` — app-level link scheme allowlist | **PASS** | `sanitizeLinkUrl` passes all 22 positive/negative probes (`http:`, `https:`, `mailto:` allowed; `javascript:`, `data:`, `vbscript:`, `file:`, `ftp:`, `blob:`, protocol-relative `//`, percent-encoded & control-char schemes rejected). Live Chromium DOM rendered only `https://example.org/safe-docs`, `mailto:docs@example.org` (with `target="_blank" rel="noopener noreferrer"`), and internal `Go to page 2` (jumped to `Page 2 / 2`); `javascript:` and `data:` annotations were absent from DOM. |

## 3. Live E2E & 6-Viewport Visual / DOM Audit Summary

- **Viewports verified visually (`read_file`) and via DOM geometry:**
  - Desktop QHD (`2560x1440`, dark, EN) & Desktop FHD (`1920x1080`, dark/light, EN/DE): `docOverflowX: 0`, `bodyOverflowX: 0`, `clippedOutCount: 0`, build badge `v0.23.0 #e2720c4` visible on Start Sheet and Status Bar, zero console/page errors.
  - Tablet Landscape (`1180x820`, dark, EN) & Tablet Portrait (`820x1180`, light, DE): `docOverflowX: 0`, `clippedOutCount: 0`, clean toolbar wrapping.
  - Smartphone Portrait (`393x852`, dark, EN, touch) & Smartphone Landscape (`852x393`, light, DE, touch): `docOverflowX: 0`, `clippedOutCount: 0`, `SignatureDialog` fits `393x852` cleanly with zero overflow; Start Screen keeps `v0.23.0 #e2720c4` visible; loaded narrow views omit `.status__version` per documented `status.css:208-217` rule.
- **Visual defect caught in screenshot inspection:** With a placed signature selected on the sheet, opening `Help & Video Academy` (or any modal) lets `.sheet__burnedits` (`z-index: 4`) render its selection frame, 4 corner resize handles, and red `×` delete button above `.dialog` (`z-index: 3`) and intercept pointer clicks (`elementFromPoint` returns `BUTTON.btn.btn--danger.sheet__burndelete`) — filed as **#110**.
- **Pre-existing tracked UI issue confirmed (not re-filed):** Status bar `GitHub` link remains `37x19 px` (`< 44x44 px`, tracked in open issue **#74**).

## 4. Code-Guard Assessment of `e2720c4`

- **Kommentare / Naming / Idiom:** Clean, domain-aligned naming and concise *why*-comments matching repository style across `sanitize.ts`, `signatureVault.ts`, `links.ts`, and `PageSheet.tsx`.
- **Abstraktion & Komplexität:** Linear early-return validation in `links.ts` (`sanitizeLinkUrl`) and `signatureVault.ts` (reusing `keptParse.ts` constants). Minor duplication between `sanitizeNextChain` and `sanitizeActionEntry` array loops in `sanitize.ts` and `isScriptAddress` vs `actions.ts` (acceptable, candidate to unify when addressing #77 / #108).

## 5. New Confirmed Findings Filed as GitHub Issues (`qa-audit`)

| Issue | Key | Severity | Area | Confirmed Repro / Measurement |
| :--- | :--- | :--- | :--- | :--- |
| #107 | `qa-key:sanitize:hidden-ocg-leaks-via-form-xobject-resources-and-multidoc-merge` | Critical | `src/pdf/sanitize.ts`, `src/pdf/optionalContent.ts` | Hidden OCG inside a Form XObject's own `/Resources /Properties` survives sanitized export while `/OCProperties` is deleted (text permanently visible, `hiddenLayersRemoved: 1`); `hiddenNamesOf` stops at the first source with `/OCProperties` (2nd source hidden layer leaks in merge) and ignores `/D /BaseState /OFF`; `groupsOf` misses `page.node.Resources().Properties` on non-sanitized export (`ocgsCount: 0, offCount: 0`). |
| #108 | `qa-key:sanitize:pa-nested-script-and-uri-crlf-bypass-after-104` | High / Medium | `src/pdf/sanitize.ts` | Link `/PA` actions survive direct `sanitizeDocument` (`/JavaScript`, `/SubmitForm`) and full `exportPdf(..., { sanitize })` (`/SubmitForm`, `scriptsAndActionsRemoved: 0`); nested script sub-dict (`/O << /S /JavaScript >>`) inside `/GoTo` survives; `/URI` containing `\r\n` control characters survives (unlike `sanitizeLinkUrl`). |
| #109 | `qa-key:vault:upsert-creates-zombie-item-demotes-default-and-skips-bounds` | Medium | `src/core/signatureVault.ts` | `upsertSignature` with rejected `data:image/svg+xml` on image-only entry inserts an empty zombie item (`hasZombie: true`), demotes valid default (`validStillDefault: false`), then vanishes on `parseSignatureVault` roundtrip (`roundtripDefault: NONE`); `upsertSignature` omits `inkColor`/`strokeWidth`/`fontPreset` validation and both `parse`/`upsert` omit `MAX_STROKES`/`MAX_STROKE_POINTS`/`MAX_TEXT_LENGTH` caps. |
| #110 | `qa-key:ui:sheet-edit-layers-bleed-above-open-modals` | High | `src/styles/workbench/dialog.css`, `src/styles/workbench/canvas.css` | `.dialog` (`z-index: 3`) sits below `.sheet__burnedits` (`4`), `.sheet__textedits` (`4`), `.sheet__tabbadge` (`5`), and `.sheet__textedit-wrap` (`6`) with no stacking isolation on `.sheet`; selected signature handles and red `×` delete button paint over open modals and `elementFromPoint` returns `BUTTON.sheet__burndelete` (`burnDeleteInterceptsModal: true`). |
| #111 | `qa-key:sanitize:pdfcontentstream-flate-crashes-hidden-layer-sanitize` | Critical | `src/pdf/redactPatch.ts`, `src/pdf/sanitize.ts` | `streamBytes()` only decodes `PDFRawStream`, not `PDFContentStream` with `/Filter /FlateDecode`; placing any burned ink (signature, text, stamp, etc.) on a PDF with a hidden OCG layer and exporting with `Sanitize document on export` always fails with `"Sanitize could not parse a content stream with hidden layers, so no file was written."` (`readOperators` receives raw zlib bytes `0x78 0x9C...`). |

## 6. Pre-Existing Open Issues Confirmed Unchanged (Not Re-Filed)

- **#91:** Linux visual-proof baseline stale (3 of 23 PNGs differ after `KeepSwitch` copy change).
- **#74:** Status bar `GitHub` link remains `37x19 px` (`< 44x44 px`).
- **#47:** Tutorial videos stale (`watched_source_changed`).
- **#77, #78, #99–#103, #70–#73, #75, #76, #79, #80, #88–#90, #24, #35:** Tracked separately and not duplicated.
