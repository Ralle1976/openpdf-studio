# QA Re-Verify & Full-Workflow Cross-Audit (`72b0296`)

- **Scope:** Closed-loop re-verification of `main` at commit `72b0296` (`fix(qa): resolve sandbox, privacy, and OCR guard batch (#92-#98)`) plus full-workflow E2E testing, Tier-2 client-first privacy verification, Gate-S cross-cutting sibling audit, Code-Guard review, and multi-viewport visual/DOM verification.
- **Baseline:** `main` at `72b0296f5d42b680d182c9e670477c82db3ec369`
- **Date:** 2026-12-30
- **Method:** Static Gate-S diff & neighbor audit across `src/core/`, `src/pdf/`, `src/state/`, and `src/ui/`; full automated verification suites (`typecheck`, `test`, `build`, `privacy`, `veto`, `proof`, `hygiene`, `check-dco`, `docs:check-drift`); live headless Chromium E2E workflows (`--mute-audio`) against `<worktree>/dist` including real IndexedDB blocked-delete and transient-error scenarios; DOM bounding-box / `elementFromPoint` / overflow / touch-target checks across 8 viewport/locale/color-scheme profiles (`1920x1080`, `2560x1440`, `1180x820`, `820x1180`, `393x852`, `852x393` in EN & DE, dark & light, plus `hilfe.html`); and direct visual inspection of 10 captured screenshots. (Local OmniParser V2 was not installed on this runner; direct screenshot inspection and DOM bounding-box / `elementFromPoint` / overflow measurements were used instead.) No product source files were modified during this audit run.

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Unit & config tests | `npm test` | PASS | 235 test files, 1,757 tests passed (0 skipped; includes `bandsProof.test.ts` and `proofPictures.test.ts`) |
| Production build | `npm run build` | PASS | Vite production bundle built cleanly (`v0.23.0 #72b0296`) |
| Privacy & CSP probe | `npm run privacy` | PASS | 14/14 checks green, zero off-origin requests, zero WebSockets/beacons/service workers |
| Buyer veto walk | `npm run veto` | PASS | 87/87 checks green |
| Linux visual proof | `npm run proof` | **FAIL (known #91)** | 3 of 23 baseline PNGs differ (`first-run.png`: 5,622 px, `kept-sealed-notice.png`: 5,622 px, `kept-sealed-question.png`: 4,019 px); tracked in open issue #91 |
| Zero-leak guard | `npm run hygiene` | PASS | `[ZERO-LEAK-GUARD] PASS (--worktree, --history)` |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | PASS | `Signed-off-by` verified on `72b0296` |
| Docs & video drift | `npm run docs:check-drift` | **STALE (known #47)** | `Docs=OK`; videos 01–05 stale (`watched_source_changed`), video 06 OK (unchanged from base `cc7f316`) |

## 2. Commit `72b0296` (#92–#98) Re-Verification Matrix

| Issue | Area | Re-Verify Verdict | Measured Evidence & Cross-Cutting Notes |
| :--- | :--- | :--- | :--- |
| #92 | Form calc circle detail (`src/core/formCalc.ts`) | **PASS** | `names()` caches per circle and stops building at `MAX_ISSUE_DETAIL_LENGTH`; 4,000-field circle test passes well under 2 s. |
| #93 | Clear all & signature vault IDB mirror (`src/state/keeper.ts`, `src/state/signatureVaultStore.ts`) | **FAIL (Regressions filed as #102, #103)** | Shipped `createSignatureVaultStore()` discards stale IDB mirror on startup when Keeping is OFF. However, live Chromium testing revealed: **(a) #102** clicking *Clear all* while another tab holds `openpdf-studio-vault` IDB hangs indefinitely (`settled: false` after `12,036 ms`, open documents never close) due to duplicate `signatureVaultStore.clear()` (`actions.ts:158` + `keeper.ts:247`) combined with `clearVaultIndexedDbDetailed()` clearing `pendingIdbDelete = null` on `timedOut` and stacking a second `deleteDatabase()` that never fires `onblocked` in Chromium; **(b) #103** `Keeper.onReturn` does not await `signatureVaultStore.clear()` while `this.sweep()` flips `this.cleared = true`, permanently dropping retries after a single failed focus (`attemptsAfterFocus1: 3`, `attemptsAfterFocus2: 3`, `vaultDbStillPresentAfterRecoveryFocus: true`), `Keeper.start()` ignores vault-clear failures, and `Workbench.tsx:305-312` hides the *Clear all* button (`clearBtnAfterFail: false`). |
| #94 | Prototype field names (`src/core/acroform.ts`, `src/core/formCalc.ts`) | **PARTIAL (Open #99 + New #101)** | `fieldValue`, `changedFields`, and `formCalc` output writes are guarded. Live browser open of a PDF with `__proto__`/`constructor`/`toString` fields still crashes `FormOverlay` at `typedValue.ts:39` (`TypeError: e.replace is not a function`, tracked in #99). Gate-S full-tree scan also uncovered a `__proto__` redaction-blanking bypass (`export.ts:517`) and 5 unguarded `FormValues` prototype reads (`formWrite.ts:58`, `formCreate.ts:49`, `FormPanel.tsx:303`, `reducer.ts:295,298`) plus prototype re-attachment via `{ ...values }`, filed as **#101**. |
| #95 | Bounded `/JS` stream decode (`src/pdf/formScripts.ts`) | **PARTIAL (Open #100)** | Multi-block FlateDecode streams are capped via `getBytes(MAX_SCRIPT_BYTES + 1)` (`tests/pdf/formScripts.test.ts`). Single-block deflate inflation remains tracked in open issue **#100**. |
| #96 | `hasExportCounts()` while Keeping OFF (`src/state/exportCounter.ts`) | **PASS** | `hasExportCounts()` gates on `profile()` and does not read/parse `openpdf-studio-export-count` while Keeping is OFF; live browser reload wipes stale `openpdf-studio-export-count` (`null`). |
| #97 | Clear all removes non-`'on'` keeping & locale entries (`src/state/keeper.ts`, `src/ui/locale.tsx`) | **PASS (Code-Guard note)** | Live Chromium test with pre-seeded `openpdf-studio-keeping = "off"`, `openpdf-studio-export-count`, and `openpdf-studio-locale = "de"` confirmed `localStorage` is completely empty (`{}`) after *Clear all*. Code-Guard note: `clearStoredLocale()` exported in `src/ui/locale.tsx:102` is unused dead code (recorded in **#103**). |
| #98 | OCR asset origin guard & language data floors (`tests/pdf/ocrAssets.test.ts`) | **PASS** | Same-origin resolution, traversal stay-on-origin, foreign `BASE_URL` rejection (`PdfError('unsupported')`), `MIN_LANGUAGE_BYTES`, and `content-length` mismatch are all directly unit-tested and pass; live privacy probe confirmed 0 off-origin requests during OCR proof runs. |

## 3. Multi-Viewport Layout, DOM & Visual Audit

Every viewport below was measured via DOM `getBoundingClientRect()`, `document.elementFromPoint()`, `scrollWidth > innerWidth`, and touch-target (`>= 44x44 px`) checks, and 10 screenshots were visually inspected directly:

| Profile | Viewport | State | Overflow X | Clipped | Occluded | Touch Targets `< 44 px` | Version Badge |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Desktop FHD Dark EN | `1920x1080` | Start / Loaded / OCR / Help | `false` | `0` | `0` | N/A | `v0.23.0 #72b0296` |
| Desktop FHD Light DE | `1920x1080` | Start / Loaded | `false` | `0` | `0` | N/A | `v0.23.0 #72b0296` |
| Desktop QHD Dark EN | `2560x1440` | Start / Loaded | `false` | `0` | `0` | N/A | `v0.23.0 #72b0296` |
| Tablet Portrait | `820x1180` | Start / Loaded | `false` | `0` | `0` | `GitHub` link `37x18.6 px` (known #74) | Start: `v0.23.0 #72b0296`; Loaded: yielded by status bar |
| Tablet Landscape | `1180x820` | Start / Loaded | `false` | `0` | `0` | `GitHub` link `37x18.6 px` (known #74) | `v0.23.0 #72b0296` |
| Phone Portrait Dark EN | `393x852` | Start / Loaded | `false` | `0` | `0` | `GitHub` link `37x18.6 px` (known #74) | Start: `v0.23.0 #72b0296`; Loaded: yielded by status bar |
| Phone Portrait Light DE | `393x852` | Start / Loaded | `false` | `0` | `0` | `GitHub` link `37x18.6 px` (known #74) | Start: `v0.23.0 #72b0296`; Loaded: yielded by status bar |
| Phone Landscape Dark EN | `852x393` | Start / Loaded | `false` | `0` | `0` | `GitHub` link `37x18.6 px` (known #74) | Start: `v0.23.0 #72b0296`; Loaded: yielded by status bar |
| Online Help (`hilfe.html`) | `1920x1080`, `393x852` | Standalone | `false` | `0` | `0` | `0` (Issue #85 verified fixed) | `v0.23.0` |

## 4. New Confirmed Issues Filed

| Issue | Key | Severity | Summary |
| :--- | :--- | :--- | :--- |
| #101 | `qa-key:export:proto-field-redaction-bypass-and-form-write-prototype-reads` | High | `export.ts:517` redaction blanking no-ops on `__proto__` field due to `{ ... }` spread; 5 additional unguarded `FormValues` prototype reads (`formWrite.ts:58`, `formCreate.ts:49`, `FormPanel.tsx:303`, `reducer.ts:295,298`) beyond #99 cause dropped fields or uncaught export `TypeError`. |
| #102 | `qa-key:vault:clear-all-hangs-on-blocked-idb-delete` | Critical | Regression of #93: *Clear all* hangs indefinitely in real Chromium when another tab holds `openpdf-studio-vault` IDB (`actions.ts:158` + `keeper.ts:247` duplicate clear + `signatureVaultStore.ts:419` clearing `pendingIdbDelete` on `timedOut` queues a 2nd `deleteDatabase` whose `onblocked` never fires). |
| #103 | `qa-key:keeper:vault-clear-retry-dropped-and-button-hidden` | High | `Keeper.onReturn` leaves `signatureVaultStore.clear()` unawaited while `sweep()` flips `this.cleared = true`, permanently dropping retries after one failed focus; `Keeper.start()` ignores vault failures; `Workbench.tsx:305-312` hides *Clear all* button on `sweep-failed`; unused `clearStoredLocale()` export in `src/ui/locale.tsx:102`. |

## 5. Pre-Existing Open Issues (Not Duplicated)

- **#99** (`qa-key:acroform:formvalues-prototype-reads`) — live-confirmed via `proto-fields.pdf` (`TypeError: e.replace is not a function` at `typedValue.ts:39`).
- **#100** (`qa-key:pdf:single-block-deflate-js-cap`) — single-block FlateStream `/JS` decode cap.
- **#91** (`qa-key:proof:linux-baselines-stale`), **#88–#90** (export magnitude/image hardening), **#74** (status bar GitHub link `< 44 px`, live-confirmed at `37x18.6 px`), **#70–#73**, **#75–#80**, **#47**, **#35**, **#24**.
