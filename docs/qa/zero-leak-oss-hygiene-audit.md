# QA Module Audit: Open-Source Zero-Leak-Gate, DCO & Tests

- **Scope:** `zero-leak-oss-hygiene` (`scripts/zero-leak-guard.mjs`, `.githooks/*`, `.github/workflows/*`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/RELEASE_CHECKLIST.md`, `tests/config/*`, full Vitest suite, privacy & drift gates)
- **Baseline:** `main` at commit `10b00a0` (following PR #25 and PR #17 `8a237dd`)
- **Date:** 2026-12-25
- **Verification Method:** Static cross-cutting audit of hooks, workflows, governance docs, and config tests; automated gate execution (`typecheck`, `build`, `vitest`, `zero-leak-guard`, `privacy`, `docs:check-drift`, `npm audit`); and DCO / git history inspection. No product code was patched during this audit run.

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite production bundle built cleanly |
| Config & hygiene tests | `npx vitest run tests/config/zeroLeakGuard.test.ts tests/config/acceptanceCoverage.test.ts tests/config/docsDrift.test.ts tests/config/privacyPolicy.test.ts tests/config/browserGlobals.test.ts tests/config/searchEngineFiles.test.ts` | PASS | 6 test files, 20 tests passed |
| Unit & integration suite | `npx vitest run --reporter=dot` | 215 / 216 PASS | 1,574 / 1,575 tests passed; `tests/config/proofPictures.test.ts` timed out on `checkClearAll` while a concurrent `npm run proof` build was running |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL** | Blocked by PR #13 (`2afc755`) commit-message trailer (`private-host-name` + `ai-coauthor`), tracked in #24 |
| Privacy & CSP probe | `npm run privacy` | PASS | 14 / 14 checks green, zero external requests |
| Visual proof gate | `npm run proof` | **FAIL** | 20 / 23 Windows baseline PNGs in `docs/visual-proof/windows/` differ from `main` (see #35) |
| Docs & video drift guard | `npm run docs:check-drift` | PASS | `Docs=OK`, Videos 01–06 `OK` |
| Dependency audit | `npm audit` | PASS | 0 vulnerabilities |
| Native GitHub Wiki | `git ls-remote .../openpdf-studio.wiki.git HEAD` | **NOT INIT** | Remote wiki repository not yet initialized (`Repository not found`) |

## 2. Open-Source Hygiene, DCO & Governance Findings

### Existing Open Issue Re-Verified
- **#24 (`qa-key:hygiene:zero-leak-history-blocked-by-pr13-coauthor`):** Reproduced on `10b00a0`. `npm run hygiene` (`--worktree --history`) exits with code `1` due to `git-log-messages:48` in commit `2afc755` (`private-host-name` and `ai-coauthor`). `node scripts/zero-leak-guard.mjs --worktree` passes cleanly.

### New Issues Created

| Issue | Key | Severity | Area | Confirmed Finding / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #33 | `qa-key:hygiene:dco-signoff-unenforced-in-hooks-and-ci` | High | DCO Enforcement (`.githooks/commit-msg`, `.github/workflows/ci.yml`, `.github/workflows/zero-leak-hygiene.yml`) | `CONTRIBUTING.md` and `docs/RELEASE_CHECKLIST.md` §3 require `Signed-off-by:` on every commit, but neither `.githooks/commit-msg` nor any GitHub Actions workflow checks for `Signed-off-by:`. Non-merge commits `24b1281` and `48b7d37` (plus merge commits `b4c6103`, `b05ec80`, `de7ae97`) landed on `main` without a DCO sign-off trailer. |
| #34 | `qa-key:docs:security-supported-version-stale-022-vs-023` | Medium | Release & Security Docs (`SECURITY.md`, `docs/RELEASE_CHECKLIST.md`, `tests/config/`) | `package.json` and `ROADMAP.md` are at `0.23.0`, whereas `SECURITY.md` (§ *Supported versions*) still lists `0.22.x | yes` and `< 0.22 | no`, with no automated parity test in `tests/config/`. Additionally, `docs/RELEASE_CHECKLIST.md` §3 references `.mailmap` and `docs/BRANCH_CONSOLIDATION.md`, neither of which exists in the repository, and the native GitHub Wiki is not yet initialized. |
| #35 | `qa-key:tests:visual-proof-windows-baseline-stale` | Medium | Visual-Proof Baseline (`npm run proof`, `docs/visual-proof/windows/`) | `npm run proof` (`AT-H06` / G5) exits with code `1` on Windows because 20 of 23 baseline PNGs in `docs/visual-proof/windows/` differ from the current `main` bundle (`10b00a0`). |

## 3. Clean Controls Verified

- **Acceptance traceability (`AT-*`):** `tests/config/acceptanceCoverage.test.ts` verified 100% bidirectional mapping between `docs/ACCEPTANCE_TESTS.md` and `tests/`.
- **No skipped or todo tests:** Static scan across `tests/` found zero `.skip`, `.todo`, `xit`, or `xdescribe` calls.
- **Browser globals & CSP:** `tests/config/browserGlobals.test.ts` and `tests/config/privacyPolicy.test.ts` confirmed zero Node globals in `src/` and strict `'self'` / `'wasm-unsafe-eval'` CSP without `unsafe-eval` or `unsafe-inline`.
- **SEO & crawler parity:** `tests/config/searchEngineFiles.test.ts` confirmed canonical URL, Open Graph, JSON-LD, `robots.txt`, and `sitemap.xml` consistency.
