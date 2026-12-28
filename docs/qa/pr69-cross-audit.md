# QA Cross-Audit: PR #69 (Signature Vault Multi-Tab Sync, Form-Script Budgets)

- **Scope:** Post-change cross-audit of the whole workflow after PR #69: signature vault and
  Keeping (single tab, two tabs, broken storage), form-script sandbox (calculations, formats,
  limits, EN and DE), toolbar and dialogs on Desktop / Tablet / Smartphone.
- **Baseline:** `main` at merge commit `35d29c8` (PR #69), run side by side with the pre-merge
  stand `38baf07` (two built bundles of `<worktree>/dist` and the pre-merge tree).
- **Date:** 2026-12-28
- **Verification Method:** Static cross-cutting read of the changed code and its callers, repo
  gates, module-level scenarios against the store (scratch tests, removed afterwards), guided
  E2E workflows in headless Chromium (`--mute-audio`) on both bundles, DOM bounding-box /
  `elementFromPoint` / overflow measurements, and direct inspection of the screenshots. A second
  model family reviewed the key screenshots and the call chain of #71 (section 4). (Local
  OmniParser V2 was not installed on this runner; DOM measurement and screenshot inspection
  were used instead.)

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite bundle built cleanly |
| Unit & config tests | `npx vitest run` | PASS | 1,723 tests |
| Veto | `npm run veto` | PASS | 87 of 87 checks green |
| Privacy & CSP probe | `npm run privacy` | PASS | 14 of 14 checks green, zero uploads |
| Zero-leak (worktree + full history) | `npm run hygiene` | PASS | `--worktree --history`; #24 no longer reproduces |
| Doc drift | `npm run docs:check-drift` | FAIL (pre-existing) | Videos 01/02/03/05 STALE, identical at `38baf07`; see #47 |

## 2. Findings (New Issues Created)

Every finding was reproduced live in Chromium against the built bundle and measured in the
DOM. No product code was patched during this audit run; each issue carries a fix direction
for the follow-up.

| Issue | Key | Severity | Area | Confirmed Measurement / Repro |
| :--- | :--- | :--- | :--- | :--- |
| #71 | `qa-key:vault:second-tab-wipes-ram-signatures-keeping-off` | High | `src/state/signatureVaultStore.ts`, `src/state/keeper.ts` | Keeping OFF, a RAM-only saved signature in tab 1: chip `1` before a second tab opens, `0` after it, the strip of saved signatures is empty. Pre-merge bundle: `1` -> `1`. Regression of PR #69. |
| #72 | `qa-key:vault:persist-error-never-shown-when-idb-fails` | High | `src/state/signatureVaultStore.ts` | Keeping ON, `indexedDB.open()` fails permanently: chip `1` after the save, `0` after the reload, no localStorage vault key, no hint in the page. Pre-merge bundle: vault key present, chip `1` after the reload. `getPersistError()` has no consumer. |
| #73 | `qa-key:ui:saved-signatures-popover-overflows-phone-width` | Medium | `src/styles/workbench/toolbar.css`, `src/ui/ToolbarSignOps.tsx` | 393x852: popover from x 158 to 498 (105 px beyond the viewport), delete button at [438, 274, 482, 318], outside the viewport; `scrollWidth` 393. Pre-existing; the merge changed no layout. |
| #74 | `qa-key:ui:status-bar-github-link-under-44px` | Low | `src/ui/StatusBar.tsx`, `src/styles/workbench/status.css` | The repository link of the status bar measures 37x19 px at all six viewports. Pre-existing. |

### Cause in one line each

- **#71:** Tab 2 starts with Keeping OFF and calls `signatureVaultStore.clear()`
  (`src/state/keeper.ts:94-99`). `clear()` broadcasts `vault-sync` on both of its paths
  (`src/state/signatureVaultStore.ts:1866-1868` and `:1875`, helper at `:1010-1017`), whether
  or not it removed anything. Tab 1's `channel.onmessage` (`:1702-1708`) checks only `disposed`
  and the message type and calls `reload()`, whose off-mode branch (`:1647-1662`) replaces the
  state with an empty vault. Nothing was persisted in tab 1, so its RAM entries are gone. (The
  `storage` listener at `:1672-1683` reaches the same branch when Keeping is turned OFF in
  another tab; that wipe is intended.)
- **#72:** The read-error path of `hydrateFromIndexedDb` (`:1259-1268`) fails closed by design
  (`:12`, test at `tests/state/signatureVaultStore.test.ts:2113`) and keeps the save in RAM,
  but `persistError` never reaches the user: all hits under `src/` are inside the store.
- **#73:** `.toolbar__popover` is anchored with `left: 0` (`src/styles/workbench/toolbar.css:366`)
  to a wrapper that sits at x = 158 on a phone; `width: min(340px, 90vw)` limits the width,
  nothing clamps the right edge.
- **#74:** The anchor `.status__link` (`src/styles/workbench/status.css:41`) has no minimum size.

## 3. Live E2E Results

Vault and Keeping, built bundle of `35d29c8` against `38baf07`. No page errors in any
scenario.

| Scenario | `35d29c8` | `38baf07` |
| :--- | :--- | :--- |
| V1 Keeping ON: save, reload | chip `1` -> `1` | chip `1` -> `1` |
| V1 Keeping turned OFF after a save | chip `0` after reload, vault key and vault database gone | same |
| V2 Keeping OFF, second tab opens (chip in tab 1) | **`1` -> `0`** (#71) | `1` -> `1` |
| V3 IndexedDB `open()` broken, Keeping ON (chip after reload) | **`0`**, no vault key, no hint (#72) | `1`, vault key present |
| V4 localStorage over quota: IndexedDB fallback | chip `1`, restored after the reload; Delete-All removes the vault database and it stays removed | not run |
| V5 corrupt vault JSON | starts empty (`0`), the next save heals it (`1` after reload) | not run |
| V6 two tabs, Keeping ON | save in A seen in B (`1`); delete in B empties A (`0`); two saves in A seen in B (`2`); Delete-All in B empties A and both stores | not run |

Form-script sandbox, built bundle of `35d29c8`, fixture document with code-built field
scripts, EN and DE with the same results:

- Calculations and formats: `total` = 300 (100 x 3), `gross` = `357.00 EUR` (calculated and
  formatted), `money` = `100 and 00012.50` (`util.printf("%08.2f", 12.5)`). Typing 200 into the
  price gives `600` and `714.00 EUR`.
- Runaway loop (100,000 iterations): the field is not run, hint "The script of this field did
  not run: the run took more than 50000 steps." / "Das Skript dieses Feldes lief nicht: Der
  Lauf brauchte mehr als 50000 Schritte."
- Recursion of depth 40: "The script of this field did not run: the calls nest deeper than 24."
  / "Die Aufrufe sind tiefer als 24 Ebenen verschachtelt."
- `eval()`: refused at parse time, `"eval" is neither declared nor a root of the sandbox.` /
  „„eval“ ist weder deklariert noch ein Objekt, das die Sandbox anbietet."
- Validation with a 1,500-character alert: the field is marked invalid and the alert is cut to
  500 characters with an ellipsis (hint 532 characters EN, 537 DE).
- None of these runs opened an `alert()` dialog or raised a page error.
- German panel: no English sentence left; the English run of the same panel is the control.
- Document budget (12 fields, 3,000 iterations each): every single run stays under its limit,
  the budget of the whole form stops the rest. "The script of this field did not run: the form
  took more than 250000 steps." is shown for all 12 fields and no field keeps a value, at CPU
  throttle 1x and 6x. What the stopped form costs on a slow device is in section 5.

Layout, viewports 393x852, 852x393, 820x1180, 1180x820, 1920x1080, 2560x1440, each with the
start screen, the signature dialog, Fill & Sign, the vault popover and the form rules (30
screenshots):

- Zero page errors. `scrollWidth` equals the viewport width in every screenshot: no page
  scrolls sideways.
- Touch targets, measured at the four touch viewports: every visible button, tab and switch is
  at least 44 px in both directions, the place and delete buttons of the signature strip
  included (54x44 and 44x44). The checkboxes of the export options are 13x13 px inside label
  rows of full width and 44 px height. The one exception is the link of #74.
- The only controls that leave the viewport sideways are in the popover of #73 at 393x852
  ("Place saved QA Sig" up to x = 432, "Delete saved QA Sig" from 438 to 482). At the other
  five viewports no control leaves the viewport sideways.
- 393x852 stacks sheet, thumbnail rail and inspector; the toolbar tabs and icon buttons stay in
  view and the content of the inspector is reached by scrolling. 852x393 shows the complete
  ribbon above a sheet of about 95 px; the inspector follows below.

## 4. Cross-Family Counter-Audit

Screenshots, reviewed by a second vision model as yes/no scores from 0 to 1. The polarity was
checked with negated control questions before the scores were read.

- **#73**, popover cut off at the right edge (393x852): 0.975. Negated control, popover
  completely inside the viewport: 0.014. Agrees with the measurement.
- **#72**, a storage warning visible in the page after the save with a broken IndexedDB: 0.038.
  Agrees: there is no hint.
- **#71**, count chip present: 0.980 to 0.998 for every phrasing, the negated ones included. The
  model does not resolve the chip; its scores are not usable as evidence here. #71 rests on the
  DOM counts and on the direct inspection of the screenshots (chip `1` and the strip entry
  before, neither after).
- **852x393, signature dialog:** primary action "Place the signature" visible 0.033, a control
  cut off 0.838. Matches the scrollable sheet of section 5.
- **German form rules panel:** raw placeholder 0.069 and clipped line 0.235 (both "no"). English
  UI text 0.351, not usable because the fixture document itself is English.

Code chain of #71, reviewed by a second reasoning model on verbatim excerpts of
`src/state/keeper.ts:94-99` and `src/state/signatureVaultStore.ts` at `:1647-1662`, `:1702-1708`
and `:1010-1017`: confirmed, tab 1 ends with an empty vault, and the only guards are `disposed`
and the message type. The reviewer marked every fact that is not in the excerpts as unverified;
those facts are covered by the full read of the store and by the reproductions in section 3.

Not possible on this runner: a whole-file sweep for further regressions by a second model
family (the code-analysis tool returned no content twice, at low and at minimal effort; the
DeepSeek worker failed on the model request twice; the MiniMax workers are not registered
here). Coverage for further regressions comes from the module scenarios and the E2E runs above.

## 5. Observations Without Issue

- **Landscape phone 852x393, signature dialog:** the sheet scrolls (panel client height 328,
  scroll height 582); the primary action sits below the fold and is reachable by scrolling. A
  sticky action bar would be an improvement; pre-existing, not a defect.
- **Dark only:** `color-scheme` is fixed to dark (`src/styles/theme.css:9`); an emulated light
  preference changes nothing. There is no light variant to test at this stand.
- **A valid but heavy form** loses every calculated value once the budget of the whole form is
  spent; the hint stands on each field. On a 6x throttled CPU the budget of 250,000 steps
  blocked the main thread for up to 541 ms while the document opened (82 ms at 1x). Timed-out
  results of `resolveForm` are not cached (`src/core/formCalc.ts:122`), so its three call sites
  (`src/ui/PageSheet.tsx:166`, `src/ui/DocumentPanels.tsx:100`,
  `src/state/selectors.ts:208`) run the stopped form again: no long task on later tab switches
  at 1x, two of 53 ms and 55 ms at 6x. Within the budget PR #69 chose; not filed.
- **`src/state/signatureVaultStore.ts`** has grown to about 1,900 lines, and three reviews
  (#68, #70, this audit) found independent defects in it on the same day. Splitting the
  IndexedDB access, the merge logic and the public store would make it testable.

## 6. Existing Open Issue Re-Verification

- **#70** (vault: `open()` hangs behind a pending delete; stale creates undo `clear()`): not
  re-verified here. Its first item asks for the same visible `persistError` as #72, a failed
  IndexedDB that leaves the page silent, reached through a blocked delete instead of a failing
  `open()`. Cross-referenced from #71 and #72.
- **#68** (vault: deleted signature resurrects under full quota): not re-verified. V6 showed no
  resurrection, but V6 is not the fuzz scenario of #68.
- **#47** (`qa-key:docs:video-05-stale-after-the-shown-document-change`): still present.
  `npm run docs:check-drift` exits 1 with videos 01/02/03/05 STALE, identical at `38baf07`, so
  not a regression of PR #69.
- **#35** (`qa-key:tests:visual-proof-windows-baseline-stale`): Windows only; this runner is
  Linux, not re-verifiable here.
- **#24** (`qa-key:hygiene:zero-leak-history-blocked-by-pr13-coauthor`): no longer reproduces.
  `npm run hygiene` (`--worktree --history`) passes at `35d29c8`.

## 7. Artifacts

Screenshots, the A/B harness and its result files were kept as scratch outside the committed
tree. The screenshots of the findings show: #71 the "Saved signatures" button with count `1`
and the strip entry "RAM Sig" before, without both after the second tab opened; #72 the
workbench right after the save with chip `1` and no notice; #73 the popover cut at the right
edge of the 393 px viewport; #74 the status bar with the link at its right end.
