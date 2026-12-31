# QA audit after the merge commit `f4efc68` (PR #120)

Base of the audit: `f4efc68` — the merge of PR #120 into `main`.

This is a cross-audit of the tree **after** the change, not of the change alone: every module the
merge touched was read together with the modules that read it, the whole program flow was walked
through in a browser, and the findings were measured before they were written down.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #127 | A signature image that the vault accepts (webp, gif, bmp, avif) or a corrupt PNG/JPEG makes the **whole kept record** unreadable: `parseKeptSession` returns `null`, the keeper freezes (`src/state/keeper.ts:523-528`), and the unsaved work of every open document is lost. A `.opsession` file the workbench wrote itself is refused with `The session file was refused: record`. | `src/core/keptRecord.ts:131` added `isValidRasterImageDataUrl(value)` to the boundary of a kept record. The validator accepts only png and jpeg, while the write path of the vault (`src/core/signatureVault.ts:12`, `:14-24`) accepts six raster types — write and read disagree. Before the merge the boundary tested the MIME prefix alone, so a record written by the previous release was readable; after the merge the same record is refused. |
| #128 | A field named `__proto__`, `constructor` or `prototype` is refused by the same boundary **for the whole record**, while the audited commit made exactly these names work in the session and in the export (#101). The same freeze and the same loss of unsaved work follow. | `src/core/keptRecord.ts:144` still refuses the names of `DANGEROUS_KEYS` (`src/core/keptParse.ts:44`). The refusal protected a write into a plain object; the target is now `emptyFormValues()` (`src/core/formValues.ts:15-17`), an object that inherits nothing, so the refusal is obsolete for the reason it existed. The batch of the audited commit named the cliff in its own notes and left it open without an issue. |
| #129 | The release notes carry neither the export action filter nor the npm updates of Dependabot nor the worker CSP, and five issues that the commit fixed (#77, #79, #80, #113, #116) are still open. | The `CHANGELOG.md` section `[Unreleased]` was written for the other changes of the batch; the three changes above carried no entry, and nobody closed the issues the commit answered. |
| #71 (comment) | The fix of #71 covers one of the two paths: the `localStorage` write of the constructor no longer fires a storage event, but the `BroadcastChannel` still delivers `vault-sync` into the other tab, and `reload()` (`src/state/signatureVaultStore.ts:1721-1736`) empties the in-RAM vault of that tab. Opening a second tab with the keeping off wipes the RAM-only signatures of the first. | `clear()` ends with `notifyBroadcast()` (`src/state/signatureVaultStore.ts:1963`), the handler of the channel calls `reload()` (`:1776-1781`), and the branch of a tab that may not persist resets the vault to an empty one (`:1733`). The regression test of #71 builds the second store with `listenToStorage: false`, which switches the channel off as well. |
| #74 (comment) | The measurement of the issue is outdated: the hit area of the GitHub link grew from 45 x 27 px to 45 x 35 px (`src/styles/workbench/status.css:51-56`), so it is still under 44 px of height but no longer 37 x 19 px. | The pseudo-element that grows the hit area now reaches 8 px above and below instead of 4 px. |

## What was checked and found sound

- **The export action filter.** `src/pdf/actions.ts:105-118` now lets only `/GoTo` and an
  allowlisted `/URI` survive; every other subtype is stripped. This is the answer to #77 and it is
  proven by the commit's own test in `tests/pdf/actions.test.ts`.
- **The cap on the `/JS` stream.** `src/pdf/formScripts.ts` decodes a stream one filter stage at a
  time and attaches a hard ceiling to `ensureBuffer()` and `readBlock()` before the block is read.
  The ceiling bites: `decodePDFRawStream` of `@cantoo/pdf-lib` is lazy (it returns a `FlateStream`,
  and the inflate happens in `readBlock()`), so the cap is in place before the bytes are made.
- **The values of a form.** Every read, write, drop and rename of a form value goes through
  `ownFormValue()` / `cloneFormValues()` / `emptyFormValues()`; no plain-object assumption of the
  values survives in the runtime path, and no `for..in`, no spread and no `Object.assign` of a
  form-value map was found.
- **The bounds of the drawing layers.** Angles, coordinates, font sizes and stroke widths are
  bounded on the way in and verified on the way out; `Infinity` and `NaN` cannot reach the SVG
  path parsing or the assertions of `pdf-lib`.
- **The layout.** Seven viewports were measured (393x852, 852x393, 390x844, 820x1180, 1180x820,
  1920x1080, 2560x1440): no element of the start screen reaches past the right edge of the
  viewport, the last card of the start screen is reachable by scrolling, and the status bar is a
  row of the grid and never lies over the content. The 23 pictures of the proof carry no clipping
  and no overlap.

## Evidence

| Gate | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | PASS |
| Unit and integration tests | `npm test` | PASS — 248 files, 1915 tests, all green |
| The walk of the buyer | `npm run veto` | PASS — 87 of 87 checks green |
| The proof of the tree | `npm run proof` | PASS — 23 of 23 pictures equal the tree, 0 visible pixels of difference |
| The privacy of the browser | `npm run privacy` | PASS — 14 of 14 checks green |
| Zero-leak | `npm run hygiene` | PASS (`--worktree --history`) |
| Docs and video drift | `npm run docs:check-drift` | `Docs=OK`; videos 01-06 stale (pre-existing; #47 covers video 05, #126 covers all six) |
| The wiki publisher | `node scripts/wiki-publish.mjs --check` | exit 2 — the wiki has no page yet (#117) |
| The wiki publisher | `node scripts/wiki-publish.mjs --dry-run` | exit 1 — the flag is named (#113) |
| The wiki publisher | `node scripts/wiki-publish.mjs --wait=99999` | exit 1 — the wait is bound to an hour |

The findings of #127, #128 and the comment on #71 were measured against the audited tree with
probes that use the fixtures of the repository itself (`tests/core/keep.test.ts`), and the results
are written down in the body of the issue.

## Left open

These were seen, weighed and not filed as issues of their own: they are smaller, they were already
there before the audited commit, and the reader of the issue list would not learn more from a
separate issue than from this list.

- `src/core/signatureVault.ts:746-821` — the write path of the vault (`upsertSignature`) does not
  apply the bounds the read path applies: the colour of the ink, the width of the stroke, the
  length of the text and the number of the strokes are taken as they come, and an image that
  carries no drawable content still creates an entry. This is #109, which the audited commit did
  not touch.
- `src/core/signatureVault.ts:12` — the vault accepts the raster types webp, gif, bmp and avif,
  which the decoder of `src/core/imageDataUrl.ts:14` cannot read. The same disagreement as #127,
  seen from the other side.
- `src/ui/SignatureDialog.tsx:403-404` — the file input of the signature accepts `image/webp` and
  `image/svg+xml`. The upload is re-encoded to PNG (`src/ui/signatureImageClean.ts`), so the image
  the app writes is a valid PNG; the list of accepted types is wider than what the app can keep.
- `src/state/keeper.ts:252-258` — a clearing that was held by another tab in the **vault** is
  reported as a holding of the storage **slot**; the word under the first screen names the wrong
  holder.
- `src/ui/Workbench.tsx:93` — the word of a failed clearing can go while the copy in the browser
  slot is still there, when only the vault was in fault.
- `src/state/keeper.ts:195-202` — a clearing on a keeper that does not run answers `cleared`,
  although the kept work of the slot was never touched.
- `src/state/keeper.ts:237-250` — the flag of the keeper that remembers a failed sweep of the
  vault is not refreshed when the blocked delete settles later; the store itself notices it, the
  keeper does not.
