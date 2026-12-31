# QA batch: issue #131

Base of the audit: `ede911b` (the merge of PR #130). The change travels as two
commits: `test(live-smoke)` for the regression test of #76, and `fix(keep)` for
the boundary of the kept record.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #131 | A note of 70 000 characters, the name of a placed field of 5 000 characters and the title of a bookmark of 70 000 characters were written by the keeper. A reload refused the whole record: the notice said the kept work could not be read, the keeping stood as unavailable, and the unsaved work of every open document was lost. | The read boundary of the record (`src/core/keptRecord.ts`) read every text with a parser that fails the record whole past its cap, and the caps of the strokes, of the path of a layer and of the name of a placed field failed the same way. |

## Measured on the base

Every case was written through the real reducer, kept by `keptSession`, sent
through a JSON round trip and read by `parseKeptSession`.

| Written by the studio | Past the cap by | Read on the base |
|---|---|---|
| The body or the author of a note | one character past 65 536 | record refused whole |
| A property of the metadata | same | record refused whole |
| The text or the original text of a text edit | same | record refused whole |
| The text, the subline or the author of a layer | same | record refused whole |
| An option or the default value of a placed field | same | record refused whole |
| The text or the page range of the watermark | same | record refused whole |
| The prefix or the footer of the numbering | same | record refused whole |
| A slot or the page range of the header and footer | same | record refused whole |
| The title of a bookmark, typed and carried by a file | same | record refused whole |
| One stroke of a layer | one point past 20 000 | record refused whole |
| The strokes of a layer | one stroke past 1 000 | record refused whole |
| The path of a layer | one character past 500 000 | record refused whole |
| The name of a placed field, through a direct `doc/field/add` | one character past 4 096 | record refused whole |
| The name of a placed field, through the inspector | 5 000 wanted | read back with 256 characters |
| A form value | one character past 65 536 | record refused whole |

The reach of the issue is a little narrower for the name of a placed field than
the issue says: the inspector cannot write it past its cap. `addField` builds
the name of a fixed base and a number, and `renameField` cuts what a person
types to 256 characters before the record is written. Only a record written
another way carries such a name. The boundary degrades for it all the same.

## What was changed

- `src/core/keptParse.ts`: `freeText(maxLength)` reads a text past its cap as
  empty and fails only a value that is not a text. `boundedString` and
  `boundedListOf`, which failed the record whole, are gone.
- `src/core/keptRecord.ts`: every free text of the record — note, metadata, text
  edit, layer, placed field, watermark, numbering, header and footer — is read
  with it. Four parsers of the record follow the same rule: `strokes` reads a
  stroke past its cap or a count past its cap as no strokes; `svgPath` reads a
  path past its cap as none; `placedFields` drops a field whose name is past its
  cap and keeps the fields beside it; `outlineTitle` reads a title past its cap
  as `Untitled`.
- `src/core/outline.ts`, `src/pdf/outline.ts`: `UNTITLED_BOOKMARK` names the
  title the studio gives a bookmark a file carries without one, and the reader
  of a file's outline uses the same word.
- Tests: `tests/core/keptRecordCaps.test.ts` (31 tests) holds every row of the
  table above to the rule and holds five shapes the studio never writes to the
  refusal; `tests/state/keptLongTextWorkflow.test.ts` (`AT-T64`) goes from the
  PDF and the sheet through the keeper, the record, the session file and the
  restore to the export, and asks the keeper over a slot that already holds such
  a record. The test of #86 in `tests/core/keep.test.ts` that pinned the old
  rule for strokes is rewritten to the new one.
- Docs: `CHANGELOG.md`, `docs/SPEC_WALL.md` §2.13, `AT-T64` in
  `docs/ACCEPTANCE_TESTS.md`, and one sentence in the kept-work paragraph of
  `README.md`.

### Why the value is dropped and not cut

Cutting a text to its cap would make a value the studio never wrote: half a
sentence, a bookmark of 65 536 characters. The rule the record already follows
for what it cannot keep inside its bounds is that the value is lost and the
record stays. Nothing oversized reaches the engine either way.

### What stays as it was

A record of a shape the studio does not write — a text that is a number, strokes
that are not a list, a point that is not a point, a field without a name, a
property that is `null` — is refused whole, and five tests hold it.

## Evidence

- **The tests go red without the fix.** The four parsers of the record were put
  back to failing the record whole for one run: 26 of the 33 tests of the two new
  files failed, and the 7 that passed are the ones that must not depend on the
  fix — the text at its cap, the name cut by the inspector, and the five shapes.
- **The full suite**: `npm test` — 251 files, 1952 tests, all green.
- **Types and build**: `npm run build` (`tsc --noEmit && vite build`) — pass.
- **The public repository**: `npm run hygiene`
  (`node scripts/zero-leak-guard.mjs --worktree --history`) — PASS.
- **The handbook**: `npm run wiki:sync` changes no page of the wiki and no page
  of the help; neither the sentence of the README nor the row of the acceptance
  tests is a source of those pages.
- **The user interface is not changed.** No input, layout or word of the page is
  touched, so there is no new visual proof.

## The siblings measured in the same pass

| Sibling | Finding | What happens here |
|---|---|---|
| #76, the live smoke over a real chunk graph | Closed with PR #120: the smoke has read every bundle the page names for the path of the reader worker since then. The regression test the issue asked for was not added: only a synthetic string stood in the suite. | Added. The discovery stands in `readerWorkerPathOf` (`scripts/live-smoke.mjs`) and four tests hold it (`tests/config/liveSmoke.test.ts`), one over the chunk graph of a real in-memory build. With the discovery narrowed back to the entry bundle, the two tests of the property fail with `could not locate hashed pdf.worker asset path in any bundle.`, on the written-down page and on the real build. The smoke itself was not run against a live target in this pass. |
| #78, an attachment of a page | Reproduced. A page-level file attachment marker travels with a plain export and the report names nothing; with sanitizing on, it is removed and counted. | Not changed. It needs its own decision — to name the loss in the report, or to strip the marker by default. |
| A signature image the vault takes by its type alone, in the export report | A layer with a WebP, GIF, BMP or AVIF image exports without the image and without a word: no form is drawn for it and the report of the losses is empty. | Not changed. On this base such an image is refused by the boundary before it can be exported. The work for #127 to #129 makes it readable, and from there the silent export is reachable: to be fixed once that work is merged. |
| A form value past 65 536 characters | Costs the record on this base and on this branch: `parseFormValues` fails the record whole. | Not changed here. The fix is in the unmerged work for #127 to #129 (`bdccf60`), which edits the same parser; this change leaves that function as it is. |

## Left for later

- **A limit where the text is typed.** The inputs of the inspector take any
  length, so the loss of a text past its cap is silent today. A `maxLength` on
  the note, the bookmark and the fields of the metadata is a change of the page
  and needs a visual proof of its own; it is proposed, not taken.
- **Two files past their size.** `src/core/keptRecord.ts` (471 lines) and
  `tests/core/keep.test.ts` (613 lines) are to be split once the work for #127
  to #129 has merged, because it edits both.
- **Three small conflicts with that work are to be expected** when both reach
  `main`: the top of *Fixed* in the changelog, the row after `AT-T62` in the
  acceptance tests, and the last bullet of §2.13 — both sides wrote a bullet
  there that says the rule in its own words, and they are to be made one.
  Both sides are kept in the first two; the code merges clean.
