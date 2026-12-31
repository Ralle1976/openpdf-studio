# QA batch: issues #113, #114, #115, #116, #117, #118 and #119

Base of the audit: `8b515f1`.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #113 | `npm run wiki:publish` ignored unknown flags (`--dry-run`, `--force`, `--chek`) and published into the wiki repository. | `command()` in `scripts/wiki-publish.mjs` only checked `--wait`, `--check`, and `--open` without rejecting unrecognized CLI arguments. |
| #114 | A ledger-only wiki difference printed `added: none; changed: none; removed: none`, and an invalid `docs/help-manifest.json` printed a raw JSON syntax error without naming the file. | `mirrorWikiPages()` did not return `ledgerChanged` for the reporter, and `JSON.parse()` in `command()` was not wrapped with a file-named error handler. |
| #115 | AT-H19 link checks missed `blob/<branch>/*.md?query#frag`, reference link definitions, inline HTML `href`, and `<...>` inline destinations, while misreading fenced code blocks and multi-backtick code spans; AT-H19 prose disagreed with tests on non-Markdown `blob/<branch>/` links. | `scripts/wiki-publish/links.mjs` stripped only single-backtick spans, matched only `](target)`, and checked `/\.md(#.*)?$/` without stripping query strings. |
| #116 | `npm run wiki:publish:check` ended with opaque `FAILED — fatal: could not read Username` on machines without stored GitHub credentials when the wiki had no page yet. | `wikiState()` in `scripts/wiki-publish/repository.mjs` mapped only `NOT_FOUND` to `absent` and collapsed GitHub's unauthenticated HTTP 401 challenge into generic `failed`. |
| #117 | `README.md`, `public/hilfe.html`, and `HelpCenterModal.tsx` linked to `.../openpdf-studio/wiki`, which redirects unauthenticated readers to the repository root because the live GitHub Wiki has not yet received its web-UI bootstrap page. | The live wiki repository is created by GitHub only after a signed-in maintainer saves the first page in the web interface (`wiki/_new`). |
| #118 | Every hash anchor in `public/hilfe.html` (`#videos`, `#handbuch`, `#shortcuts`, `#faq`, `#video-01`..`#video-06`) landed underneath the sticky `.topbar` at `top: 0`. | `renderHilfeCss()` in `scripts/sync-wiki.mjs` set no `scroll-padding-top` for `.topbar` across desktop and mobile wrap breakpoints. |
| #119 | On-page AcroForm `.sheet__field` widgets measured 10 × 10 px (checkboxes, radios) and 14 px tall (text, select) on a 393 × 852 phone at fit-width zoom. | `PageFormLayer.tsx` sized the interactive control strictly to the scaled PDF rectangle with no 44 × 44 CSS px touch hit floor. |

## What was changed

- `scripts/wiki-publish.mjs`, `scripts/wiki-publish/repository.mjs`, `scripts/wiki-publish/first-page.mjs`, `scripts/wiki-publish.d.mts`:
  - Added strict CLI flag validation (`parseArgs`) refusing unknown options and positional arguments with exit code `1` before touching git or the desktop (#113).
  - Returned `ledgerChanged` from `mirrorWikiPages()` and printed explicit `.openpdf-pages.json` messages on ledger-only syncs; wrapped manifest JSON parsing to name `docs/help-manifest.json` on syntax or non-object errors (#114).
  - Added a dedicated `auth` state in `wikiState()` / `waitForWiki()` / `publishWiki()` matching git authentication prompt failures across `ls-remote`, `clone`, and `push` (`could not read Username/Password`, `terminal prompts disabled`, `authentication failed`), printing `AUTH REQUIRED` with actionable sign-in guidance and the `/wiki/_new` address (#116).
- `scripts/wiki-publish/links.mjs`:
  - Implemented linear-time CommonMark fenced code block skipping (` ``` ` / `~~~`), multi-backtick code-span blanking (skipping raw HTML tag attributes so backticks inside attributes cannot desync scanning), reference link definitions (single- and multi-line), inline angle-bracket and balanced-parenthesis targets (single- and multi-line), inline HTML `<a href>` / `<area href>` (single- and multi-line), and query/fragment stripping before `.md` path checks; aligned AT-H19 wording in `docs/ACCEPTANCE_TESTS.md`, `CHANGELOG.md`, and `tests/config/wikiPages.test.ts` to `*.md` files under `blob/<branch>/` (#115).
- `docs/help-manifest.json`, `README.md`, `scripts/sync-wiki.mjs`, `src/ui/HelpCenterModal.tsx`, `src/ui/germanWordsTools.ts`, `public/hilfe.html`, `public/hilfe.css`, `docs/help-sync-state.json`:
  - Updated `wikiUrl` to the live 200-OK handbook directory (`https://github.com/Ralle1976/openpdf-studio/tree/main/docs/wiki`), updated `README.md` to link to `docs/wiki/Home.md`, and automatically switch link labels between `Handbuch auf GitHub` / `Handbook on GitHub` and `GitHub Wiki` / `Open GitHub Wiki` once `wikiUrl` points to a bootstrapped `/wiki` (#117).
  - Added responsive `--topbar-offset` (`1080px`, `760px`, `480px`, `380px` breakpoints covering all header wrap transitions without dead zones) and `html { scroll-padding-top: var(--topbar-offset); }` plus `env(safe-area-inset-*)` padding in `renderHilfeCss()`, regenerated via `npm run wiki:sync` (#118).
- `src/core/formHitTarget.ts`, `src/ui/PageFormLayer.tsx`, `src/styles/workbench/canvas.css`, `scripts/visual-proof/form-help-checks.mjs`, `scripts/visual-proof.mjs`:
  - Expanded every interactive `.sheet__field` hit box to at least `44 × 44 CSS px` centered on the widget, with visual edge-gap midpoint clipping so densely stacked or asymmetric widgets never steal an adjacent widget's center or clip inside a PDF visual rectangle, while keeping highlight washes, cleared-checkbox paper masks, and single focus rings locked to the exact PDF widget rectangle via companion `.sheet__fieldvisual` elements (#119).
  - Added real-browser checks (`checkFormFieldsTouch` at `393 × 852` and `checkHilfeAnchors` covering `#videos`, `#handbuch`, `#shortcuts`, `#faq`, and `#video-01`..`#video-06` at `1920 × 1080` and `393 × 852`) to `scripts/visual-proof.mjs` (#118, #119).

## Evidence

- `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm test` (`vitest run`): full suite green (241 test files; 171/171 targeted tests re-verified after cross-review hardening) including new regression tests across:
  - `tests/config/wikiPublishCommand.test.ts` (#113 unknown options, #114 ledger-only & invalid manifest JSON messages, #116 `AUTH REQUIRED` on `ls-remote` and `push`)
  - `tests/config/wikiFirstPage.test.ts` (#116 `wikiState` and `waitForWiki` `auth` handling)
  - `tests/config/wikiPages.test.ts` (#115 query strings, reference definitions, HTML `href`, angle brackets, balanced parentheses, HTML attribute backticks, multi-line links, fenced blocks, multi-backtick spans)
  - `tests/core/formHitTarget.test.ts` and `tests/ui/pageFormLayer.test.tsx` (#119 44 × 44 px expansion + edge-gap midpoint clipping including asymmetric widths/heights)
  - `tests/ui/dialogsMobileShortcutsStatus.test.tsx` (#117 honest handbook links, #118 responsive `scroll-padding-top` without double offset)
  - `tests/config/visualProof.test.ts` (#118 and #119 wired into `scripts/visual-proof.mjs`)
- `npm run hygiene` (`node scripts/zero-leak-guard.mjs --worktree --history`): `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`.
- `npm run veto`: 87 of 87 checks green (including all 4 `on-page-form.mjs` checks).
- `npm run privacy`: 14 of 14 checks green.
- `npm run proof:bands`: pass (all ribbon bands and status bar windows in `en-US` and `de-DE`).
- `npm run proof`: all behavioral and layout assertions passed (including `checkFormFieldsTouch` at `393 × 852`, `checkHilfeAnchors` at `1920 × 1080` and `393 × 852`, and `tests/config/proofPictures.test.ts` determinism across two consecutive runs); 20 of 23 workbench screenshots matched committed Linux baselines with 0 differing pixels while 3 unrelated first-screen baselines (`first-run.png`, `kept-sealed-notice.png`, `kept-sealed-question.png`) were left untouched.
- Live headless Chromium 9-viewport verification (`--mute-audio`, DOM `getBoundingClientRect` + `elementFromPoint` + visual screenshot inspection):
  - `hilfe.html` anchors (`#videos`, `#handbuch`, `#shortcuts`, `#faq`, `#video-01`..`#video-06` — 90/90 checks green):
    - `360 × 800`: `.topbar` bottom `214 px`, target top `280 px`, 0 covered, 0 horizontal overflow.
    - `393 × 852`: `.topbar` bottom `214 px`, target top `228 px`, 0 covered, 0 horizontal overflow.
    - `700 × 900`: `.topbar` bottom `162 px`, target top `180 px`, 0 covered, 0 horizontal overflow.
    - `852 × 393`, `820 × 1180`, `1024 × 768`: `.topbar` bottom `110 px`, target top `126 px`, 0 covered, 0 horizontal overflow.
    - `1180 × 820`, `1920 × 1080`, `2560 × 1440`: `.topbar` bottom `72 px`, target top `88 px` (or lower near page bottom), 0 covered, 0 horizontal overflow.
  - `/?action=open-form-demo` on-page form fields (14 widgets):
    - `1920 × 1080`, `820 × 1180`, `393 × 852`: 0 of 14 fields under `44 × 44 px` (minimum `44 × 44 px`), 0 center misses via `elementFromPoint`, checkbox toggle and crisp PDF-bounded text-field focus verified on `393 × 852`.

## Open item

- **#117 live GitHub Wiki web bootstrap**: GitHub creates `<repository>.wiki.git` only after a signed-in maintainer saves the first page in the web interface (`https://github.com/Ralle1976/openpdf-studio/wiki/_new`, or `npm run wiki:publish -- --open`). Until that manual browser step is completed, all three public links (`README.md`, `public/hilfe.html`, `HelpCenterModal.tsx`) point to live 200-OK handbook targets (`docs/wiki/Home.md` / `tree/main/docs/wiki`) instead of redirecting readers to the repository home. Once the first page exists and `npm run wiki:publish` has pushed all 10 pages, setting `wikiUrl` back to `https://github.com/Ralle1976/openpdf-studio/wiki` automatically restores the `GitHub Wiki` label.
- `node scripts/docs-video-drift.mjs --warn-only` reports `Docs=OK`; the 6 studio walkthrough videos remain marked stale from prior watched-source edits (video re-production is outside this QA batch).
