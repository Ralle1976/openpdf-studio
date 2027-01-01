# QA batch: issues #154, #155 and #156

The three issues were audited apart from each other and reproduced together on the
tree of the merge of PR #157. They share one cause: **a value was taken as it
looked**. A stroke counted as ink because there was a stroke, a raster was drawn
at its size because it was an image, and the losses the batch before this one
implemented were not held by a single case. The sign is the same in all three:
the workbench and the report say one thing, the file carries another, or nothing
says anything at all.

| Issue | Finding | Root cause |
|---|---|---|
| #154 | A signature layer whose strokes are empty lines (`strokes: [[]]`) draws nothing in the file, and the report of the export does not name it. | `drawsInk`, `drawBurns`, the sheet and the gate of the alphabets asked whether the list of strokes had an entry, not whether a stroke carried a point (`src/pdf/burn.ts`, `src/ui/BurnShape.tsx`, `src/pdf/unicodeGate.ts`). |
| #155 | A raster of a type the file does not know was drawn into a canvas of the size of the raster, with no budget for the pixels and none for the PNG: 45.6 MB and 1.1 s for a noisy WebP of 4096 to a side, 1.07 GB for one of 16 383. | `drawnAsPng` took the size of the raster as the size of the canvas and handed the PNG of it on, however long it was (`src/pdf/burnImage.ts`). |
| #156 | Thirteen changes of the batch of #140 to #143 can be taken back without a case turning red. | The cases of that batch asserted what came back, not what was said to be lost; the QA report of the batch said the entry of the tab order was held by a case, and it was not. |

## What was changed

### A stroke counts only when it carries a point (#154)

- `src/core/burn.ts`: `strokesCarryInk` says whether the strokes of a layer carry a
  point. It is the one place that asks.
- `src/pdf/burn.ts`: `drawsInk` and `drawBurns` ask it. A layer whose strokes are
  empty lines is a layer without strokes: it draws its text, as such a layer does,
  and without a text it draws nothing and is named.
- `src/pdf/unicodeGate.ts`, `src/ui/BurnShape.tsx`, `src/core/burnTransform.ts`: the
  gate of the alphabets, the sheet and the resize of a layer ask it too. The resize
  scaled the font of a layer without strokes and left the font of one with empty
  lines as it was — the sheet drew the text at one size and the export at another
  after a resize.

### A raster the export writes again stays inside the budget (#155)

- `src/pdf/burnImage.ts`: `drawnAsPng` draws the raster on a canvas no larger than
  the upload would have kept it — no side longer than 1 200 pixels
  (`MAX_SIGNATURE_RASTER_DIM`) — and hands on a PNG that the vault can keep; a PNG
  that stays over the cap after four steps of shrinking is not handed out, and the
  export names the image.
- `src/pdf/canvasPng.ts`: the canvas of the browser and the bounded PNG of it, in one
  place for the upload and the export. `src/ui/signatureImageClean.ts` uses it; its
  rule is the same as before.
- `src/core/imageDataUrl.ts`: `MAX_SIGNATURE_RASTER_DIM` lives here, where the
  upload and the export both reach it, and `pngSizeOf` reads the size a PNG names
  in its header.
- `src/pdf/burnImage.ts`: a PNG of the file past the budget is written again inside
  it before the engine reads a pixel. The engine decodes a PNG on its own — see the
  evidence. A JPEG it copies without a look into it, and that stands as it is.

### Thirteen loss paths without a case (#156)

- `tests/core/keptBoundary.test.ts`: six paths of the boundary — the entry of the
  tab order, an image past the cap of the vault, a form value past its cap, a placed
  field past its cap, the path of a layer past its cap, and the colour of the header
  and the footer read as a text. Each case asserts what was dropped beside what came
  back.
- `tests/state/sessionFileDropped.test.tsx` (AT-T71): one walk opens a session file
  whose record holds a layer of 1 001 strokes, through the action of the session and
  the real reducer. The word reaches the notice, the notice says it, the layer stands
  without its ink, and the export names it. The walk holds the three places that
  carry the loss — the reader of the file, the opening of the file, the action — and
  a case beside it holds the notice that stands for a loss alone.
- `tests/pdf/signatureInk.test.ts` (AT-T69): the cases of the empty lines, the dot
  and the circle of a quick mark, and a text of nothing but blanks.
- `tests/pdf/signatureImageTypes.test.ts`: an image the engine refuses is named.
- `docs/qa/qa-batch-issues-140-141-142-143.md`: the sentence that said the entry of
  the tab order was held by a case says what is true.

## What the review of the batch found and changed

- **A PNG of the file took the other way, straight into the engine.** The budget of
  the issue was placed around the conversion of a raster, where the canvas is. A PNG
  the file knows does not pass a canvas at all: the engine decodes it, pixel by
  pixel, on the main thread. The boundary caps the data URL at five million
  characters and each side at a million pixels, and a solid PNG of 16 383 to a side
  is 783 KB. Measured on the engine of the studio: 6.4 s and 2.9 GB, against 0.44 s
  and 264 MiB for one of 4 096. The size is read from the header now, before a pixel
  is, and such a PNG is written again inside the budget like a raster of another
  type. A JPEG is left alone on purpose: the engine copies it as it is, and a reader
  decodes it — the export does not.
- **The resize of a layer asked the old question.** The comment of the predicate says
  every place that asks whether a layer has ink asks here; the resize asked
  `strokes.length === 0`. It asks the predicate now, with a case.
- **Two places were looked at and left alone.** The vault drops a stroke without a
  point when it reads a signature (`normalizeStrokes`), so no saved signature
  carries an empty line. The plan of the bake asks `strokes.length === 0` too
  (`strokeLinesOf`), but it filters every line through the crop afterwards, and an
  empty line does not survive that either way: the result is the same.
- **The cases of AT-T69 moved into a file of their own.** The first draft put them
  under the cases of the raster types; `signatureImageTypes.test.ts` is about what
  the file knows, `signatureInk.test.ts` is about what carries ink. The first stands
  at 324 lines either way — over the signal of the file-size rule, under its block.

## What the plan reflection changed

The batch was reflected on before it was written (four lenses: expert, blind spots,
three distances, devil's advocate). Three things came out of it:

- **The expert lens found the follower of #154.** The predicate is the fix only if
  every place that asks uses it. The resize was found by grepping every caller of
  the old question.
- **The blind-spot scan found the PNG that never meets a canvas.** The first draft
  bounded the conversion and stopped. The scan asked what else decodes a raster at
  the export, and the answer was the engine itself — measured, then fixed.
- **The devil's advocate named the trade-off and the batch accepted it.** A clean
  PNG of 2 000 pixels is scaled down now where the engine embedded it whole before.
  The budget is the budget of the upload: an image the studio cleaned is never
  larger, so the case is one of a record written by another tool. And the browser
  decodes a raster of any size once, in full, before it is scaled — as the upload
  does. Both are said in the wall.

## Evidence

- **#154**: `tests/pdf/signatureInk.test.ts` (AT-T69) exports a layer with empty
  strokes and no text: the page has no XObject and the report names
  `signatures-without-ink`; with a text the text is on the page and nothing is
  named. `tests/ui/burnShapeInk.test.tsx` shows the same on the sheet,
  `tests/pdf/unicode.test.ts` at the gate of the alphabets, and
  `tests/core/burnTransform.test.ts` at the resize.
- **#155**: `tests/pdf/signatureImageBudget.test.ts` (AT-T70) runs the export
  against a browser that answers: a raster of 16 383 to a side is drawn on a canvas
  of 1 200, a banner of 4000 by 1000 on one of 1 200 by 300, a raster inside the
  budget on one of its own size; a PNG that stays over the cap is not handed to the
  engine and the image is named; a PNG of the file with a header of 16 383 to a side
  is handed to the engine at 1 200 pixels, as the browser drew it; the same PNG
  without a browser stands as it is, and a JPEG of that header is copied without a
  canvas. The engine, measured on a solid PNG: 4 096 to a side, 49 KB, 444 ms and
  264 MiB; 16 383 to a side, 783 KB, 6 369 ms and 2.8 GiB.
- **#156**: the walk of AT-T71, and the mutation table below.

Every change of the batch was mutated one after the other on the tree of the batch,
and the case that holds each one failed; the file was restored after each.

| Mutation | The case that failed |
|---|---|
| the entry of the tab order dropped without the word | names the entry of the tab order it leaves out |
| the reader of the session file hands on no drops | AT-T71, the walk |
| the opening of the session file hands on no drops | AT-T71, the walk |
| the action of the opening hands on no drops | AT-T71, the walk |
| the notice that stands for a loss alone does not stand | keeps a notice that names nothing but a loss |
| an image past the cap dropped without the word | names the image of a layer past the cap |
| a form value past the cap dropped without the word | names the value of a form field past its cap |
| a placed field past the cap dropped without the word | names a placed field whose name is past its cap |
| the path of a layer read without its channel | names the path of a layer past its cap |
| the colour of the header and the footer read as a text | the colour of the header and the footer, in the shape of a value the studio does not write |
| the engine refuses an image and nothing is named | is named in the report, and the file is written without it |
| the dot and the circle of `drawsInk` taken away | a quick mark of a dot / of a circle draws its ink |
| the text of `drawsInk` read without the trim | a text of nothing but blanks carries no ink and is named |
| `drawsInk` asks the length of the strokes again | draws nothing in the file and is named |
| `drawBurns` asks the length of the strokes again | draws its text, as a layer without strokes does |
| the sheet asks the length of the strokes again | shows the text of the layer, and no path |
| the gate of the alphabets asks the length again | AT-T69 asks for the words of a signature layer |
| the resize asks the length again | scales the font of a signature layer whose strokes are empty lines |
| the raster drawn at its own size | the three cases of the canvas, and the black ink |
| the PNG handed on unbounded | hands the original image back; shrinks a quarter at a time |
| a PNG past the budget handed to the engine as it is | writes a PNG past the budget again inside it |

The gates, run on the tree this commit stands on:

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Lint | `npm run lint` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npm test` | PASS (262 files; 2043 of 2043 tests passed, none failed) |
| Zero-leak hygiene (worktree and history) | `npm run hygiene` | PASS |
| Buyer veto E2E walk | `npm run veto` | PASS (88 of 88 checks green) |
| Privacy probe (offline & storage) | `npm run privacy` | PASS (14 of 14 checks green) |
| Visual proof | `npm run proof` | PASS — the pictures of the tree are the ones of this run; the batch changes no style and no layout, and what the sheet draws for a layer of empty strokes is the text the export writes |

## Left open

- The browser decodes a raster once, in full, before it is scaled to the budget — as
  the upload does. The boundary caps the characters of a data URL and a side of a
  million pixels, not the pixels of a raster of another type: a file of 16 383 to a
  side costs its decoded size for the moment of the drawing.
- A JPEG past the budget is copied into the file as it is. The export does not
  decode it; a reader does. The budget of the issue is the budget of the export.
- `src/pdf/bakePlan.ts` asks `strokes.length === 0` where the predicate would say
  the same thing after the crop; it is left as it is because no result differs.
- `tests/pdf/signatureImageTypes.test.ts` stands at 324 lines, over the signal of
  the file-size rule.
- The workbench does not stop a stroke at the cap, as the report of the batch before
  this one says: the user is told after the reload.
