# Post-Change Cross-Audit (`38baf07`)

- **Scope:** Closed-loop post-change cross-audit of `main` at merge commit `38baf07` (QA batch #66-#67: OCR LF normalization in `.gitattributes` / `tests/config/proofAssets.test.ts` and Tier-2 privacy alignment for `openpdf-studio-export-count` in `scripts/buyer-veto/files.mjs`).
- **Baseline:** `main` at `38baf076a4a30ba9be4722c34bf09fbcae30f4f6`
- **Date:** 2026-12-28
- **Verification Method:** Gate-S deterministic cross-cutting scan (`Select-String` across `src/` for `localStorage`, `sessionStorage`, `indexedDB`, `export-count`, `ASSET_SHA256`), full automated verification suites (`typecheck`, `vitest`, `build`, `veto`, `privacy`, `proof`, `zero-leak-guard`, `check-dco`, `docs:check-drift`), guided headless Chromium E2E workflows (`--mute-audio`) against `<worktree>/dist`, DOM bounding-box / `elementFromPoint` / overflow / touch-target checks across 8 viewport/locale/color-scheme profiles (`1920x1080`, `2560x1440`, `1920x1080 light`, `1180x820`, `820x1180`, `393x852`, `852x393`, `393x852 de-DE`), and direct visual screenshot inspection via `read_file`. (Local OmniParser V2 was not installed on this runner; DOM bounding-box + visual screenshot inspection was used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Unit & config tests | `npm test` | PASS | 233 test files, 1,671 tests passed (0 skipped) |
| Production build | `npm run build` | PASS | Vite bundle built (`v0.23.0 #38baf07`) |
| Buyer-veto E2E | `npm run veto` | PASS | 87/87 checks green (incl. `openpdf-studio-export-count` Keeping OFF & ON) |
| Privacy & CSP probe | `npm run privacy` | PASS | 14/14 checks green, zero off-origin requests |
| Windows visual baseline | `npm run proof` | **FAIL (known #35)** | 23/23 Windows baseline PNGs in `docs/visual-proof/windows/` differ from `main` |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | PASS | `Signed-off-by` verified |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL (known #24)** | Blocked by PR #13 (`2afc755`) commit-message trailer |
| Docs & video drift | `npm run docs:check-drift` | **STALE (see #47)** | `Docs=OK`; Videos 01, 02, 03, 05 `STALE [watched_source_changed]` |

## 2. Gate-S Cross-Cutting Scan & E2E Findings

- **OCR Asset LF Normalization (`.gitattributes`, `tests/config/proofAssets.test.ts`):** `public/ocr/NOTICE.md` and `public/ocr/engine/*.js` are pinned to `text eol=lf` and `public/ocr/lang/*.gz` to `binary`; `proofAssets.test.ts` passes all SHA-256 checks against `NOTICE.md` and `ASSET_SHA256`.
- **Tier-2 Privacy & Export Counter (`src/state/exportCounter.ts`, `src/state/keeper.ts`, `src/state/actions.ts`, `scripts/buyer-veto/files.mjs`):** `nextExportCount()` gates `localStorage` reads/writes behind `KEEP_SETTING_KEY === 'on'` and uses a prototype-free map (`Object.create(null)` + `hasOwnProperty`). `clearExportCounts()` clears both memory and `localStorage` on startup when Keeping is OFF, on `switchOff()`, and on `clearAll()`. Live browser check confirmed seeded stale `openpdf-studio-export-count` and `openpdf-studio-signature-vault` entries are wiped on startup when Keeping is OFF.
- **Guided E2E & Cross-Device Matrix (8 profiles):**
  - `1920x1080` (EN dark & light), `2560x1440` (EN dark), `1180x820` (EN dark), `820x1180` (EN dark), `393x852` (EN & DE dark), `852x393` (EN dark): **0 console/page errors, 0 horizontal overflow, 0 clipped controls, 0 touch targets `< 44 px`**.
  - German locale (`de-DE`), Help Center (4 tabs, 6 video cards), `hilfe.html` (`HTTP 200`), Scanned Invoice OCR demo, Offer Revision Compare demo, and Page 6 -> Page 1 rail navigation all verified green.
  - Visual screenshot inspection (`desktop-fhd-en-empty`, `desktop-fhd-en-loaded`, `tablet-portrait-en-loaded`, `phone-portrait-en-loaded`, `phone-landscape-en-loaded`) confirmed clean alignment and visible `v0.23.0 #38baf07` version badge.

## 3. Issue Status

- **New issues filed:** None — zero new bugs or regressions found in `38baf07`.
- **Pre-existing open issues (tracked):** `#24`, `#35`, `#47`, `#51`, `#52`, `#53`.
