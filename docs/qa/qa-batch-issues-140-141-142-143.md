# QA batch: issues #140, #141, #142 and #143

The four issues were audited apart from each other and reproduced together on the tree
of the merge of PR #138. They share one boundary — the reader of a kept record — and
one consequence: **a value the studio could not keep was dropped without a word**. The
sign of that is the same in all four: the workbench shows something the file does not
carry, and nothing says so.

| Issue | Finding | Root cause |
|---|---|---|
| #140 | A signature image the vault keeps by its raster type alone (WebP, GIF, BMP, AVIF) is drawn in the workbench and is **not** in the exported file. The report of the losses names nothing. | The export embeds PNG and JPEG only (`src/pdf/burnImage.ts`), and the kinds of loss had no kind for an image that could not be embedded (`src/core/exportLoss.ts`). |
| #141 | The cap of the strokes is checked **after** the points are parsed: a stroke of a million points is read point by point into memory and thrown away afterwards. | The parser of the strokes parsed first and dropped afterwards, against the rule the other parsers of the boundary follow (`placedFields` looks at the name before it parses the field). |
| #142 | After a reload the Sign panel lists a signature that draws nothing: the strokes of a layer past a cap are dropped, and neither the notice nor the report of the export says so. | The boundary could only say *that* a value was dropped, never *what* it dropped. |
| #143 | The reader of a file trims the title of a bookmark, the reader of the kept record does not: a title of nothing but spaces stays three spaces. | The fallback of the title answered a title that is empty, but not a title that holds nothing but spaces. |

## What was changed

### A signature the vault keeps is in the file, or the export says so (#140)

- `src/pdf/burnImage.ts`: `drawnAsPng` is the one place that draws a raster into a
  canvas; `convertImageToPng` writes a raster of a type the file does not know again as
  a PNG, with the same pixels and the same transparency. `convertImageToBlackInk` uses
  the same helper and keeps its rule. The image is decoded on demand (`decode()`): a
  browser that cannot say when the raster is ready would keep the export waiting for
  it — and the test browser of the suite is such a browser.
- `src/pdf/burnImage.ts`: `embedBurnImages` tries a raster it cannot embed as it is
  again as a PNG, and collects the images it could not embed instead of skipping them
  in silence.
- `src/pdf/burn.ts`: `drawsInk` says whether a layer draws something in the file — the
  image, the quick mark, the strokes or the text, in the order the export draws them.
- `src/core/exportLoss.ts`: two kinds of loss — `signature-images` and
  `signatures-without-ink` — with a word each, in English and in German
  (`src/ui/words.ts`).
- `src/pdf/export.ts`: the export names both.

### The cap of the strokes bounds the read, not only the result (#141)

- `src/core/keptRecord.ts`: the parser of the strokes looks at the shape of every
  stroke, then at the caps, and reads the points only after that. The layer keeps its
  place without its strokes, as before; the points of a stroke past the cap are not
  read at all.

### The ink that did not come back is named (#142)

- `src/core/keptParse.ts`: a parser may tell the reader of the record what it could
  not keep. The channel is a parameter of the parser, so it is passed on by `read`,
  `listOf`, `optional` and `nullable` — a parser that forgets it would lose the word.
- `src/core/keptRecord.ts`: the strokes, the image of a layer and the texts of the
  record name what they drop. `readKeptSession` reads a record and says what it could
  not keep; `parseKeptSession` is the same read without the word.
- `src/core/keep.ts`: the notice carries the drops, and the words of the notice name
  them — the ink of a layer, the image of a layer, a text.
- `src/state/keeper.ts`, `src/state/keepRestore.ts`, `src/state/keepReducer.ts`,
  `src/state/sessionFile.ts`, `src/state/openingActions.ts`: the drops travel from the
  record to the notice, over the slot of the browser and over a session file alike.

### The title of a bookmark is trimmed as the reader of a file trims it (#143)

- `src/core/keptRecord.ts`: the title of a bookmark is trimmed, and a title of nothing
  but spaces is `Untitled` — the word of `src/core/outline.ts`, used the same way in
  both readers.

### A case of the suite that was red for a reason of its own

- `tests/pdf/burnImage.test.ts`: the case of the audit footer asks that two exports of
  the same file carry the same digest. It opened the file the way pdf-lib opens a file
  by default — with `updateMetadata` on — so the file carried the second it was opened
  in, and two exports that straddle a second carried two digests. The studio opens
  every file with `updateMetadata: false` (`src/pdf/document.ts`); the case now opens
  it the same way, and the digest of a file does not depend on the moment it was read.
  The case was red in the run of the suite on a loaded machine and green in the runs
  alone; it is green in both now.

## What the review of the batch found and changed

The batch was reviewed against its own claims before it was committed. The review found
four defects and two notes; all four defects are mended here, each with a case that
fails without the fix.

- **The colour of the export settings was read with a weaker rule** (`src/core/keptExport.ts`).
  The parsers of the numbering, of the watermark and of the header and the footer moved
  out of the reader of the record — and their colour came along as a text instead of as
  a name. A record whose colour is empty or holds a control character was refused whole
  before and was accepted after: a shape the studio does not write slipped through the
  boundary. The colour is read as a name again.
- **`drawsInk` did not mirror `drawBurns`** (`src/pdf/burn.ts`). The export draws the dot
  and the circle of a quick mark; the other quick marks are drawn as their text. A layer
  with the quick mark of a date and no text drew nothing in the file, and the loss of
  such a layer did not fire. A layer whose numbers are not all numbers is left out by
  the export as well, and drew nothing without being named. Both are named now.
- **A canvas that refused its bytes held the whole export up** (`src/pdf/burnImage.ts`).
  The conversion of a raster is drawn in a try block now: a canvas that throws stands
  the image as it is, the export is written, and the image is named as lost.
- **An entry of the tab order was dropped without a word** (`src/core/keptRecord.ts`). It
  is named like the other texts of the record now.
- **The trade-off of #141 is named in the wall** (`docs/SPEC_WALL.md` §2.13): the points
  of a stroke past its cap are not read at all, so a point that is not a point among
  them cannot refuse the record. The rule of the cap wins over the rule of the shape —
  that is what bounding the work means.
- **The black-ink bake needs a browser that decodes an image on demand.** The raster is
  decoded with `decode()` now, and not with the events of the image: a browser that
  cannot say when the raster is ready would keep the export waiting for it, and the
  test browser of the suite is such a browser. Every browser the studio names decodes
  on demand (Chrome 64, Firefox 63, Safari 11.1). This batch promised that a browser
  which cannot decode the raster would be refused by the proof of the bake; it was
  not so — the picture was written in its colours and the proof had no place to look
  at it (#159). The batch for #158–#160 mended it: such a picture is left out and
  named now, and the proof reads every picture the file carries back in black.

## What the plan reflection changed

The batch was reflected on before it was written (four lenses: expert, blind spots,
three distances, devil's advocate). Three things came out of it:

- **The loss was named in two places, not one.** The notice after a reload and the
  report of the export answer two different questions: what did not come back, and what
  does not travel into the file. The expert lens asked whether one word could serve
  both — it cannot: the ink that was lost at the reload is not the image that is lost
  at the export.
- **The blind-spot scan found the channel that forgets itself.** The first draft passed
  the drops as a parameter of the parser, and the wrappers `optional` and `nullable`
  did not pass it on. The image of a layer that does not decode was dropped silently
  again — the case caught it. The wrappers carry it now, and the case holds it.
- **The 3D view moved the settings of the export out of the reader of the record.**
  `src/core/keptRecord.ts` stood at 481 lines and the block of the file-size rule is at
  500: the parsers of the export settings moved into `src/core/keptExport.ts`, a
  responsibility of their own.

## Evidence

- **#141**: a record with one stroke of a million points, read on this tree with the
  parser that parses first and with the parser that looks at the cap first: 695 ms and
  +85.8 MB of heap for the old way, 0 ms and 0.0 MB for the new one — the same result
  in both: the strokes are dropped and the layer stays. The case of
  `tests/core/keptBoundary.test.ts` (AT-T66) holds it without a measurement: the points
  of the stroke count how often they are read, and the count is 0.
- **#142**: the case of `tests/state/keptBoundaryWorkflow.test.ts` (AT-T65) walks the
  whole way: a record in the slot of the browser with a signature image of a raster
  type the vault takes and a layer of 1 001 strokes → the keeper reads the slot → the
  notice names the ink that was not kept → the layer keeps its place without its
  strokes → the export writes the page and names the signature image that is not in
  the file.
- **#140**: `tests/pdf/signatureImageTypes.test.ts` (AT-T68) exports a WebP signature
  twice: with a browser that can draw the raster the image is in the file as an XObject
  and the report names nothing; without one the file carries no image and the report
  names both kinds of loss. The PNG of the same layer is the control.
- **#143**: `tests/core/keptBoundary.test.ts` (AT-T67) reads a title of spaces, one
  with spaces around it and one without: `Untitled`, `Chapter`, `Chapter`.

Every new case fails without its fix and passes with it. The four defects of the review
were mutated one after the other on the tree of the batch, and the case that holds each
of them failed in every case:

| Mutation | The case that failed |
|---|---|
| the colour of the export settings read as a text again | the two cases of the shape of a value the studio does not write |
| the quick mark of `drawsInk` read as any quick mark | the case of the quick mark that draws nothing |
| the layer of `drawsInk` without the rule of the numbers | the case of the layer whose numbers are not all numbers |
| the try block of the canvas conversion taken away | the case of the canvas that refuses its bytes |

The gates, run on the tree this commit stands on:

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npm test` | PASS (258 files; 1986 of 2015 tests passed, 29 skipped as Linux-only, none failed) |
| Zero-leak hygiene (worktree and history) | `npm run hygiene` | PASS |
| Buyer veto E2E walk | `npm run veto` | PASS (88 of 88 checks green) |
| Privacy probe (offline & storage) | `npm run privacy` | PASS (14 of 14 checks green) |
| Visual proof | `npm run proof` | PASS — the pictures of the tree are the ones of this run; the batch touches no file of the interface, no style and no picture |

The row of the suite was corrected in the batch for #158–#160 (#160): it read
"2015 of 2015 tests passed", and 29 of the 2015 are the cases of the wiki publishing
that need a Linux node (`describe.skipIf(!linux)` in `tests/config/wiki*.test.ts`) —
they are skipped on the Windows node the batch was measured on, and they did not
run. A second run on the same tree, on a Windows node, read 1985 passed, 1 failed
and 29 skipped; the one failure was the proof of the book view in a real browser
under the load of the full suite, and it was green in the run alone.

## Left open

- `src/pdf/export.ts` stands at 780 lines and `src/state/keeper.ts` at 530 — both over
  the block of the file-size rule before this batch. Splitting the export is a change
  of its own: the function writes a file in one pass and every part of it is asked for
  by the next. The batch adds to both files and does not make them worse.
- The boundary names the ink, the image and the text. A value that is dropped for
  another reason — the bookmarks below the depth of the tree — is not named; the kinds
  of the boundary are a list that can grow.
- The workbench does not stop a stroke at the cap: the pen collects the points of a
  stroke as they come, and a layer of a thousand strokes or a stroke of twenty
  thousand points is written to the record and dropped by the boundary. The user is
  told after the reload; the studio could also stop the stroke where the value is
  made. That is a change of the pen and of the panels that name the cap, and it is
  not in this batch.
- The image of a raster type the file does not know is written again as a PNG where
  the browser can draw it. A browser that cannot decode the raster on demand — no
  `decode()` — names the loss instead. The vault cleans every uploaded image into a
  PNG anyway, so the case is one of a record written by another tool.
