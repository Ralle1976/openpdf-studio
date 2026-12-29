# QA Re-Verify & Full-Workflow Cross-Audit (`ee91ae1` / Issue #81)

- **Scope:** Closed-loop re-verification of commit `ee91ae1` (`fix(vault): abort IDB write on transient localStorage read failure (#81)`) plus Gate-S cross-cutting audit across persistence (`signatureVaultStore`, `keeper`, `keptRecord`, `sessionFile`, `exportCounter`), full end-to-end workbench workflows, and universal-device layout verification.
- **Baseline:** `main` at commit `ee91ae141116e0299fdf4c6b45d30cd30565acc3` (Issue #81)
- **Date:** 2026-12-29
- **Verification Method:** Static Gate-S cross-cutting diff & sibling-module review, Code-Guard review of `ee91ae1`, full automated verification suites (`typecheck`, `build`, `vitest` incl. `bandsProof` & `proofPictures`, `privacy`, `veto`, `check-dco`, `zero-leak-guard`, `docs:check-drift`), live headless Chromium E2E workflows (`--mute-audio`) against `<worktree>/dist`, DOM bounding-box / `elementFromPoint` / overflow / touch-target checks across 6 viewport classes (`1920x1080`, `2560x1440`, `820x1180`, `1180x820`, `393x852`, `852x393` in EN & DE, light & dark color-scheme preferences), and direct visual screenshot inspection. (Local OmniParser V2 was not installed on this runner; DOM bounding-box / `elementFromPoint` / overflow metrics and direct visual screenshot inspection were used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | **PASS** | `tsc --noEmit` clean |
| Production build | `npm run build` | **PASS** | Vite bundle built (`v0.23.0 #ee91ae1`) |
| Unit, UI & visual-proof tests | `npm test` | **PASS** | 234 test files, 1,730 tests passed (0 failures, 0 skips; includes `bandsProof` & 23/23 Linux `proofPictures`) |
| Privacy & CSP probe | `npm run privacy` | **PASS** | 14/14 checks green, zero off-origin requests, zero service workers |
| Buyer Veto E2E suite | `npm run veto` | **PASS** | 87/87 checks green |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | **PASS** | `Signed-off-by` verified |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | **PASS** | Working tree clean |
| Zero-leak (worktree + history) | `npm run hygiene` | **PASS** | Clean with recorded historical exception for PR #13 (`2afc755`) |
| Docs & video drift | `npm run docs:check-drift` | **STALE (tracked #47)** | `Docs=OK`; Videos 01, 02, 03, and 05 marked `STALE [watched_source_changed]` (Video 03 newly stale after `f890f2f`/`a58d3e5`) |

## 2. Issue #81 (`ee91ae1`) Re-Verification & Code-Guard Review

### Live Browser Re-Verification (Chromium against `<worktree>/dist`)

| Scenario | Result | Live Measurement / Evidence |
| :--- | :--- | :--- |
| Transient `localStorage.getItem` failure during vault mutation (`Keeping ON`, peer-retired IDB mirror) | **PASS** | Saved `Sig Alpha` and `Sig Beta` into `localStorage` (`preHasVaultDb: false`). Injected transient `SecurityError` on `localStorage.getItem('openpdf-studio-signature-vault')` and renamed `Sig Alpha` -> `Sig Alpha Renamed`. Verified `openpdf-studio-vault` IDB was **not** materialized (`hasVaultDb: false`), `localStorage` preserved original `Sig Alpha` + `Sig Beta`, and RAM kept `Sig Alpha Renamed`. Restored `getItem` and triggered storage sync -> reconciled cleanly into `localStorage` (`localHasRenamed: true`, `localHasBeta: true`). |
| Unit test coverage for `ee91ae1` | **PASS** | `tests/state/signatureVaultStore.test.ts` (47/47 tests pass), including `backing === null` with `useIndexedDb: true` and flaky-`getItem` abort/recovery cases. |
| Dead guard removal (`peerDeletedRecord`) | **PASS** | Verified in `src/state/signatureVaultStore.ts:1114-1169`: `removeFromStorage(backing)` runs only when `hasLocalBefore && localNow.raw === localBefore.raw`, and `peerRetiredRecord` aborts RMW before write. |

### Code-Guard Review (`ee91ae1` diff in `src/state/signatureVaultStore.ts`)

- **Kommentare:** Handwerklich — explains *why* aborting before touching IDB avoids creating an empty DB or retiring `localStorage` on a transient read failure.
- **Abstraktion / Komplexität / Error-Handling / Naming / Idiom:** Handwerklich across all 6 dimensions (linear early returns, fail-closed `idbHydrated = false` + `persistError = 'Storage read failed'`, dead `peerDeletedRecord` flag removed cleanly). Verdict: **Handwerklich**.

## 3. Full-Workflow & Universal-Device Audit Matrix

| Area / Viewport Profile | Overflow X | Console / Page Errors | Off-Origin Requests | Version Badge (`v0.23.0 #ee91ae1`) | Key Observations |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `1920x1080` Desktop (EN, Light pref & DE, Dark pref) | 0 | 0 / 0 | 0 | Visible (Start & Loaded) | Full Comment (Highlight, Line, Arrow, Ellipse, Ink, Measure), Edit Text, Compare (Word by word), Split, Extract, Merge, Header/Footer, Help Center all verified cleanly. Drawings/measurements vanish on reload & `.opsession` import (#83); `1:100 (m)` snaps back to `1 cm = 1 m` (#84). |
| `2560x1440` Desktop QHD (EN) | 0 | 0 / 0 | 0 | Visible (Start & Loaded) | Clean layout; known `.status__link` 37x19 px (#74). |
| `820x1180` Tablet Portrait (EN) | 0 | 0 / 0 | 0 | Visible (Start) | Clean stacked layout, zero clipping/overflow; known `.status__link` (#74). |
| `1180x820` Tablet Landscape (DE, Dark) | 0 | 0 / 0 | 0 | Visible (Start & Loaded) | Clean 3-column German layout; zero clipping/overflow; known `.status__link` (#74). |
| `393x852` Phone Portrait (EN & DE) | 0 | 0 / 0 | 0 | Visible (Start) | Start Screen, Loaded Workbench, Signature Dialog, and Help Center fit cleanly. Known Saved Signatures popover right-edge overflow (`left: 158, right: 498` in 393 px viewport, #73) and `.status__link` (#74) still open. |
| `852x393` Phone Landscape (EN) | 0 | 0 / 0 | 0 | Visible (Start) | Compact single-row header, collapsible ribbon toggles cleanly, zero horizontal overflow; known `.status__link` (#74). |
| `/hilfe.html` (`1920x1080` & `393x852`) | 0 | 0 / 0 | 0 | N/A (standalone help) | Pills, buttons, and `<summary>` measure >= 44 px, but all 6 `MP4 direkt öffnen` links measure `102.5 x 20.3 px` (#85). |

## 4. New Confirmed Findings Filed (`qa-audit`)

No product code was modified during this audit run. Each new confirmed defect was reproduced live in Chromium and filed with label `qa-audit`:

| Issue | Key | Severity | Area | Confirmed Evidence |
| :--- | :--- | :--- | :--- | :--- |
| #83 | `qa-key:keep:drawings-and-measurements-lost-on-reload-and-session-import` | **High** | Persistence (`keptRecord.ts`, `keepRecord.ts`) | `parseEntry` (`src/core/keptRecord.ts:255-269`) omits `drawings` and `measurements`, so `read()` strips them on reload and `.opsession` import. Live repro: IDB held `drawingsStored: 4, measurementsStored: 1` -> after reload `0 / 0`; `.opsession` header held `drawingsInFile: 1, measurementsInFile: 1` -> after import `0 / 0`, while the notice reported work restored. |
| #84 | `qa-key:ui:measure-scale-select-duplicate-value-1-100` | **Low** | Comment Toolbar (`measure.ts`, `ToolbarCommentOps.tsx`) | `1 cm = 1 m` and `1:100 (m)` both map to `<option value="100:m">`; selecting `1:100 (m)` snaps `selectedIndex` back to `1 cm = 1 m`. |
| #85 | `qa-key:ui:hilfe-mp4-direct-links-under-44px` | **Low** | Standalone Help (`hilfe.html`, `hilfe.css`, `sync-wiki.mjs`) | All 6 `MP4 direkt öffnen` anchors inside `.video-foot` measure `102.5 x 20.3 px` (< 44 px touch target) on desktop and phone. |

## 5. Pre-Existing Open Issues (Verified Not Duplicated)

- **QA issues still open:** #70 (per-tab `pendingIdbDelete` / stale creates), #71 (second tab wipes RAM signatures with Keeping OFF), #72 (`persistError` never surfaced in UI when IDB fails), #73 (Saved Signatures popover overflows 393 px phone width — re-confirmed `[158..498]`), #74 (`.status__link` GitHub 37x19 px touch target — re-confirmed at all 6 viewports), #47 (video drift — now videos 01, 02, 03, 05 stale; `Docs=OK`), #35 (Windows visual-proof baseline), #24 (historical PR #13 commit trailer — bypassed cleanly via `KNOWN_HISTORY_MSG_EXCEPTIONS` in `zero-leak-guard.mjs`).
- **Security audit issues still open:** #75–#80.
