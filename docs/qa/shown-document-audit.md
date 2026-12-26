# QA Batch Audit — The Document as it is Shown (#37–#41)

- **Scope:** Fix and verification of #37 (OCR read deleted pages and covered words), #38 (merge dropped the header and footer, the file name, the date and the bookmarks), #39 (Video academy German on an English page, drifted sheet of the online help, folded sections `36 px`), #40 (jump to page 1 came to nothing) and #41 (safe area lost under the header in a short window, version badge hidden) — with a Gate-S pass over the sibling routes of each cause.
- **Baseline:** `main` at merge commit `fdba53d` (PR #42). The batch is one branch; its PR was not open when this was written.
- **Date:** 2026-12-26
- **Verification Method:** New unit and integration tests beside the existing suites, each shown to be red on the unchanged source of the baseline (§3); a guided walk in a real browser (`scripts/shown-document-proof.mjs`, headless Chromium with `--mute-audio`) that runs one piece of work from end to end and reads every written file back with pdf.js and the library of the workbench; DOM bounding-box and `elementFromPoint` reads in fifteen windows; direct visual inspection of every picture the walk and the tree proof take (desktop, phone standing up, phone lying on its side); the buyer veto walk (`scripts/buyer-veto.mjs`) on this tree and, from a plain export of the baseline commit, on the baseline; an independent read of the whole diff by a second model through calibrated yes/no gates (§3), and a second read of the same diff against the five issues with a fresh brief (§3b). Local OmniParser V2 was not installed on this runner; DOM bounding-box and visual screenshot inspection was used instead.

## 1. Automated Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | Vite bundle built; `hilfe.html` of the sync travels with it |
| Unit & config tests | `npm test` | PASS | 230 test files, 1,638 tests passed (incl. the guided walk, `bandsProof` & `proofPictures`) |
| Guided workflow walk | `node scripts/shown-document-proof.mjs` | PASS | 9/9 checks green: files, merge, OCR, jump, version, lines of the help |
| Buyer veto walk | `npm run veto` | **85/86** | The one red check is red at the baseline too (there: 84/86) — see §5 |
| Privacy & CSP probe | `npm run privacy` | PASS | 14/14 checks green, zero off-origin requests |
| Bands of the ribbon and the bar | `npm run proof:bands` | PASS | Nothing leaves the bar at 6 windows in both tongues |
| Linux visual baseline | `npm run proof` | PASS | 23/23 Linux baseline PNGs match; four renewed on purpose for #41 (§6) |
| DCO verification | `node scripts/check-dco.mjs --range HEAD~1..HEAD` | PASS | `Signed-off-by` verified on the commit of the batch |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | Working tree clean |
| Zero-leak (full history) | `npm run hygiene` | **FAIL (known #24)** | Blocked by PR #13 (`2afc755`) commit-message trailer; not touched here |
| Docs & video drift | `npm run docs:check-drift` | **Docs OK, videos STALE** | `Docs=OK`; videos 01/02 stale before this batch, 03/05 newly stale (§6) |

The second read of the whole diff (§3b) found two defects of the batch itself; both were mended before the commit, and the walk was run again afterwards.

## 2. Fix Verification Matrix

Every fix was re-tested in the built bundle. The column "Before" quotes the measurement of the audit that filed the issue (`docs/qa/reverify-pr36-audit.md`).

| Issue | Area | Result | Fix | Live Measurement / Evidence |
| :--- | :--- | :--- | :--- | :--- |
| #37 | OCR (`src/state/ocr.ts`, `src/ui/OcrDialog.tsx`, `src/pdf/ocr/recognizePage.ts`) | **PASS** | The pages are written first the way an export writes them — without the deleted ones, with the redactions burned in — and the reader opens the written file. The searchable file is built on the same bytes, and its invisible text follows the words of a page that stands turned or cut. | Walk: page 3 deleted, a word of page 2 covered by a redaction box drawn with the pointer. The OCR reports `2 of 2 pages processed`; its text area and the searchable PDF carry `SHOWNONE` and `SHOWNTWO` and neither `COVEREDWORD` nor `DELETEDTHREE`. Before: `"2 of 2 pages processed"` on a document with a deleted page, and both `SECRET_REDACT_ME` and `DELETED_PAGE_SECRET_888` in the output. Tests: `tests/state/ocr.test.ts`, `tests/ui/ocrDialog.test.tsx`, `tests/pdf/ocrTextLayer.test.ts`. |
| #38 | Merge (`src/state/delivery.ts`, `src/pdf/writeOutlines.ts`, `src/pdf/export.ts`) | **PASS** | The marks a written file carries are assembled in one place (`fileOptionsOf`) for the export and the merge; the merge names its file, passes the header and footer and the date, and maps the bookmarks of every document onto the pages of the file (`fileOutlines`). | Walk: a bookmark `FIRSTMARK` and a header `HEADERSENTINEL` are set, then the document is merged with a second one. The merge has 4 pages, the header stands on each, and the outline is one item that opens the page its document begins with. Before: the single export contained `"MERGE_HF_SENTINEL"` (`1 of 1`), the merge `"no hits"`. Test: `tests/state/mergeSettings.test.ts`. |
| #39 | Help (`src/ui/VideoGuidesTab.tsx`, `docs/help-manifest.json`, `scripts/sync-wiki.mjs`) | **PASS** | Category, length and summary of a video come from fields of the manifest by locale; the English page says that the narration is German. The sheet of the online help is written by the sync again (`summary` `min-height: 44px`). | Built bundle, English session: `All videos`, `1. Start & pages`, `about 50 sec`, English summaries; not one German title, category, length or summary of the six videos is on the page, and an opened narration says `The narration is in German.` German session: the other way round, no English word, no note. `hilfe.html`: six `<summary>` at `44 px` (before `36 px`), six pills at least `119 × 44 px`, no horizontal overflow at `1440x900`, `390x844` and `852x393`. `docs:check-drift`: `Docs=OK`. |
| #40 | Navigation (`src/ui/useActivePage.ts`, `src/ui/usePageNavigation.ts`, `src/state/selectors.ts`, `src/core/scroll.ts`) | **PASS** | The canvas scrolls its own port (`portEl.scrollTo`) — the first page to `0`, any other under the middle — and writes nothing to a scroll position after the call. `positionOfSource` skips deleted slots; a bookmark goes through `goTo`. A page the pointer worked on while it was the active one is jumped to again: the mark "in view" no longer outlives the click. | Walk: canvas `1582 px → 0 px` at the desk (bar reads `Page 1 / 3`) and `2706 px → 0 px` on the phone (bar reads `Page 1 / 6`); the workbench stands where it stood (`436 px` on the phone). The buyer veto check *a hit of the find does not hold the user on its page*, red at the baseline, is green. Before: `scrollTop = 5623` after a click on Page 1, snapped to `Page 5 / 6`; the search wrap from `3 of 3` to `1 of 3` stayed on `Page 6 / 6`. |
| #41 | Layout (`src/styles/workbench/narrow.css`, `src/styles/workbench/status.css`) | **PASS** | Both late rules for `.toolbar__header` pad with `max(…, env(safe-area-inset-*))`. The rule that hid `.status__version` under `1024 px` is gone; where the zones stack, a bar with a document, a warning or an export hides it instead. | Walk: the badge is read by its box and hit by `elementFromPoint` in nine windows — `852x393`, `393x852`, `820x1180`, `1180x820`, `1920x1080`, `2560x1440` on the first screen and `800x600`, `1024x768`, `1180x820` with a document — and hidden on purpose in the stacked bar of a phone with a document. Before: no version at all at `852x393` and under `1024 px`. |

## 3. Red Without the Fix

A test that stays green when its fix is taken out proves nothing. The test files of the batch were laid over the unchanged source of the baseline commit `fdba53d`, and the walk was run against the same source:

| What ran on the baseline | Result | What it means |
| :--- | :--- | :--- |
| The nine test files of the batch, in `vitest` | **16 failed, 50 passed** of 66 — all nine files red | All eleven tests added to existing files fail there, so do the three reworked ones in `canvasScroll` and `bookView` and two of the merge; `tests/state/ocr.test.ts` and `tests/ui/ocrDialog.test.tsx` do not even load, because the module they read does not exist. |
| The guided walk | **3 of 9 checks green**, exit 1 | The three green checks prepare the work: a page deleted and a word covered, the export of one document, a bookmark and a header set. All six checks that guard a fix fail — the merge, the OCR, the jump at the desk and on the phone, the version in the bar, the lines of the help. The walk prints no line of its summary. |

Two tests pass on the baseline by design, as guards of what the fixes must not break: the export of one document leaves the deleted page and the covered word out (the OCR relies on that export now), and a sanitized file carries no bookmark.

The independent read of the whole diff by a second model went through fourteen calibrated gates. A high value is good in the first group and bad in the second:

| Gate | Value | |
| :--- | :--- | :--- |
| The OCR reads the pages that are shown, and builds the searchable file on the same bytes | 0.999 | green |
| The merge carries the marks of the export through one builder | 0.996 | green |
| Every outline destination is a page of the file, or `null` | 0.983 | green |
| The jump scrolls the port only and writes nothing after it | 0.993 | green |
| The stale in-view mark is removed | 0.996 | green |
| The safe area stays in the late rules; only the width rule for the version goes | 0.995 | green |
| The lines of the help reach the height of a finger | 0.994 | green |
| The words of a video follow the locale | 0.997 | green |
| A behavioural test for each fix | 0.997 | green |
| A regression is introduced | 0.079 | green |
| Privacy or security is weakened | 0.037 | green |
| A leak stands in the diff | 0.010 | green |
| AI slop stands in the added code | 0.048 | green |
| A test or a check that cannot fail | 0.712 | **not green** |

The last gate was earned. The walk printed the line about the three files whatever its checks had found, and the wrapper test asserted on that line. Every line of the summary is printed now only for a check that ran to its end — against the baseline source the walk prints none. The corrected diff was read a second time, and that read is §3b.

## 3b. The Second Read of the Diff

The diff was read again by a second model, with the five issues and their stated expected behaviour as the only brief: find what is still broken, not what was done. It ran the suite, the typecheck, the drift gate and the sync of the wiki against a scratch copy, and it measured the frames of a page in pdf.js against the user space of pdf-lib. Six findings came back.

| # | Finding | Where | Handled |
| :--- | :--- | :--- | :--- |
| 1 | **The invisible text of a searchable file missed the words of a page that stands turned or cut.** The OCR now reads the written file, and that file carries the turn and the cut of the page; the text layer was drawn in the frame of the picture, not in the frame of the page. | `src/pdf/ocr/recognizePage.ts` | **Fixed in this batch.** The words are carried into the frame of the page by the conversion the workbench already has (`src/core/frame.ts`), and the line of a word is found by the new `src/core/textFrame.ts`. Tests: `tests/core/textFrame.test.ts`, `tests/pdf/ocrTextLayer.test.ts`. |
| 2 | **The find panel reads the pages of the source**, so a word under a redaction box is still found and counted. The third route out of the source, next to the thumbnail of the rail and the word comparison. | `src/state/actions.ts:468` | **Open** — §5. The fix is not a one-liner: the panel would have to read the written document, and a search would then cost an export. |
| 3 | **The drift gate still ends red**: videos 03 and 05 watch files this batch touches, so four videos are stale. | `scripts/docs-video-drift.mjs` | **Documented** — §6. The toolchain to re-record a video (ffmpeg, PyAV, the Gemini key) is not on this runner. |
| 4 | **The name of the merged file never reaches its own header**: `exportSettings` always names the active document, so the fallback of the merge is unreachable. | `src/state/delivery.ts:415` | **Kept** — the issue #38 asks for exactly this call, and the export of one document has the same shape. |
| 5 | **`nearestScrollLeft` contradicted its own wording** for a page wider than the port that hangs over both edges. | `src/core/scroll.ts` | **Fixed in this batch.** The condition now says what the comment says, and the case has a test. |
| 6 | **A focus request of the form layer scrolls every ancestor** — the class of defect #40 removed from the canvas. | `src/ui/PageFormLayer.tsx:88` | **Open** — §5. Not touched by this batch. |

The read confirmed the four causes of §4 and found nothing new in the merge arithmetic, in the offset of a merged bookmark, in the resolution of a bookmark destination, in the page of an active slot, or in the writers that assemble the options of a file. The walk was run again after the two fixes of this section: 9 of 9 checks green.

## 4. Common Causes (Gate S)

The five issues come from four causes. Each fix removes the cause and not only the symptom:

1. **Outputs that bypass the live document** (#37, #38). The OCR read the file as it was opened, and the merge assembled its options by hand. Both go through the one writer an export uses now, so a page that is not shown cannot come back in a file, and a mark an export carries reaches the merge.
2. **Fields without a language** (#39). The manifest named the category, the length and the summary of a video in German alone. A page in English has the words of its own, and the transcript says what language it speaks.
3. **A scroll that does not know its port, and a mark that outlives its cause** (#40). `scrollIntoView` scrolls every ancestor — on a stacked layout that takes the workbench along — and the write to `scrollTop` right after the call cut the smooth scroll off. On the walk a second cause came to light: the in-view mark of the active page survived a click of the pointer and swallowed the next jump to that page.
4. **Late overrides that leave the safe area out** (#41). A media query for short windows declared the padding of the header again without `env()`.

## 5. Sibling Findings

| Finding | Suggested Key | Severity | Area | Confirmed Measurement / Repro | Handled |
| :--- | :--- | :--- | :--- | :--- | :--- |
| The thumbnail of the rail paints the page of the source: a word under a redaction box stays to be read there, at the size of the rail | `qa-key:rail:thumbnail-shows-word-under-redaction` | Medium | `src/ui/Thumbnail.tsx` (used by `src/ui/PageRail.tsx`) | Picture `desk-covered.png` of the walk; an independent image gate confirms the word (`0.9987`). The sheet covers it and every written file leaves it out. | **Open** — a decision of design: the rail says by a badge what was done to a page. Recommend an issue. |
| The lines of the help of the workbench that open a narration and an answer were shorter than a finger | sibling of #39 | Medium | `src/styles/panels/helpCenter.css` | `25.8 px` (narration) and the height of one line of text (question) at the desk, on the phone and on its side; the rule stood unchanged since the first release. | **Fixed in this batch**: `min-height: var(--target)`; now `44 px` at the least in six combinations of language and window. Measured by the walk (`scripts/shown-document/help.mjs`) and proven to fail on the sheet of the baseline (`the line of a narration is 25.8125 px tall at 1440x900`). |
| The walk of the buyer veto demands that the export counter survives a reload — which needs keeping turned on since #27 | `qa-key:veto:export-counter-after-reload-expects-persistence` | Low | `scripts/buyer-veto/files.mjs` (`counter`), `src/state/exportCounter.ts` | Buyer veto `85 of 86`; red: *the counter of the export survives a reload of the page* — the second export is named `report-edited.pdf`. The same check is red at the baseline (`84 of 86`). Since PR #36 the count lives in the profile of the browser only when keeping is on; the walk has not been told. | **Open** — not a defect of the workbench but of the gate: either the walk turns keeping on for this check, or the check goes. Not changed here; it is a decision about the gate. |
| The word comparison reads the pages of the raw viewers over the full count of pages | `qa-key:compare:word-diff-reads-raw-viewers` | Low | `src/ui/TextDiffView.tsx:55` | `comparePdfWords(leftDoc.viewer, leftDoc.pageCount, …)`: a deleted page is compared, and a covered word is read. Read in the Gate-S pass; not measured. | **Open** — sibling of #37. Recommend an issue. |
| A focus request of the form layer scrolls every ancestor | `qa-key:forms:focus-scroll-scrolls-ancestors` | Low | `src/ui/PageFormLayer.tsx:88` | `scrollIntoView({ block: 'center', inline: 'nearest' })` on a field that asks for the focus; on a stacked layout it takes the workbench along. Read in the Gate-S pass; not measured. | **Open** — sibling of #40. Recommend an issue. |
| The find panel reads the pages of the source, so a word under a redaction box is still found | `qa-key:search:find-reads-raw-viewer` | **High** | `src/state/actions.ts:468` | `pageText(doc.viewer, doc.pageCount)` reads the text layer of the opened file; the filter below it drops the deleted pages, not the redacted ones. A covered word is matched: the count in the find panel and in the toolbar ("3 of 12"), the hit rectangle drawn over the black box, and *Redact all hits* reveal that the word is there. Read in the Gate-S pass of this batch; not measured in a browser. | **Open** — the third route out of the source, next to the thumbnail of the rail and the word comparison. The fix is not a one-liner: the panel would have to read the written document, and a search would then cost an export. Recommend an issue of its own. |

## 6. Known Limits & Observations

- **Buyer veto.** `npm run veto` is a gate of its own and not part of the suite. On this tree `85 of 86`; at the baseline `84 of 86` — the second red check there is the #40 symptom, which this batch mends.
- **Videos.** `npm run docs:check-drift` reports `Docs=OK`. Videos 01 and 02 were stale before this batch; 03 (`src/pdf/writeOutlines.ts`) and 05 (`src/ui/OcrDialog.tsx`) became stale because this batch touches the files they watch. The narration of all four stays true — nothing said in them changed — and nothing was stamped: they need a re-voicing on a runner that has the video toolchain (ffmpeg, PyAV and the Gemini key are not on this one).
- **Pictures of the tree.** Four Linux baseline pictures were renewed with `npm run proof:commit` for #41: `first-run-phone.png`, `kept-sealed-notice-phone.png`, `kept-sealed-question-phone.png` (the version stands left of `GitHub` in the bar) and `half-window-workbench.png` (the badge `v… #…` added; the privacy note gives way by the designed order of yielding, `src/ui/useStatusBarYield.ts`). A fifth picture the run overwrote differed by rasterization noise alone and was reset. The Windows pictures of these four are stale until renewed on a Windows runner (#35).
- **Walk in the suite.** The guided walk runs in `npm test` and in CI and takes about 40 s beside the rest (fifteen windows, an OCR of two pages).
- **Sizes.** `src/pdf/export.ts` (736 lines) and `src/styles/workbench/narrow.css` (511 lines) were over the limit of 500 lines before this batch; the batch leaves the first six lines shorter and the second four lines longer. Splitting them is a change of its own.
- **Bar.** The denominator of the bar counts deleted pages (`Page 1 / 3` with page 3 deleted) — as before this batch.
- **Help pictures.** The ring in a player of the help pictures is the browser's own sign in the first moment after the help opens: six seconds later it is gone, every player waits with `preload="none"`, and no video was asked for.
- **Pre-existing open issues.** #24 (history) and #35 (Windows baseline) are unchanged.
