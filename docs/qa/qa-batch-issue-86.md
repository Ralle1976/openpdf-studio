# QA batch: issue #86

Base of the audit: `7192c12` (the tree of the QA batch of #83).

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #86 | A record that carried a drawing with an opacity outside `0 … 1` was read whole, and the export of the whole file then stopped with an error of the engine. | `parseDrawing` read `opacity` and `strokeWidth` as any finite number; the engine asserts an opacity of `0 … 1` and stops at any other value. |
| #86 (sibling route) | The same record could carry a burned layer with an opacity outside `0 … 1`, and the export stopped at it as well. | `parseBurn` read `opacity` as any finite number, and `drawBurns` handed it to the engine unchecked. |

The engine was asked directly: `drawLine`, `drawEllipse` and `drawSvgPath` all stop at
`opacity must be at least 0 and at most 1`. A crafted `.opsession` file — or a record in the
browser slot, which is read by the same boundary — could therefore keep a document from being
exported at all. Not the mark was lost: the export of the file was.

## What was changed

- `src/core/keptParse.ts` reads a number inside `0 … 1` (`unitInterval`) and a list of at most
  `max` items (`boundedListOf`), beside the parsers the boundary already had.
- `src/core/keptRecord.ts` reads a drawing with an opacity inside `0 … 1` and a positive stroke
  width, and the strokes of a drawing and of a burned layer within `MAX_STROKES` and
  `MAX_STROKE_POINTS`. A value outside them refuses the record whole, as every other value the
  studio does not know does.
- `src/core/color.ts` carries the one `clampOpacity` of the PDF layer; `src/pdf/annotation.ts`
  imports it instead of holding a copy of its own.
- `src/pdf/drawMarkups.ts` draws a mark with the nearest opacity the format takes, and
  `src/pdf/burn.ts` does the same for a burned layer, so that no number of a record can stop an
  export — the rule the annotations already followed.

What the studio writes is untouched: a drawing carries an opacity of `1` and one of the stroke
widths `1`, `2`, `4`, `6`; a burned layer carries `1` or the `0.35` of a watermark. The stroke
width of a burned layer stays as it was: the engine already draws it inside `0.8 … 8`.

The caps bound one layer: the outer bound of a record stays the size of the file it came from,
which the reader of a session file already refuses when the header runs past the end of the file.

## Evidence

Unit and integration tests (`npx vitest run`): 234 files, 1745 tests, all green. The five new
tests fail on the code of the base commit and pass on the fixed code:

- `tests/core/keep.test.ts` — a drawing opacity above `1` or below `0`, a stroke width of `0` or
  below, an ink opacity above `1` or below `0` and strokes beyond the cap are refused; an
  opacity of `0` and of `1`, a width of `1`, the watermark opacity `0.35` and a stroke of the
  cap itself are read.
- `tests/pdf/waveP4Pdf.test.ts` — an export with a line of opacity `5`, an ellipse of opacity
  `-1` and an ink stroke of opacity `5` is written: the content stream of the page carries all
  three marks.
- `tests/pdf/burn.test.ts` — an export with a text layer of opacity `5` and a signature of
  opacity `-1` is written: the text stands on the page, the strokes of the signature are a path,
  and the graphics state of the page carries the opacity `1`.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | PASS |
| Production build | `npm run build` | PASS |
| Unit & config tests | `npx vitest run` | PASS (234 files, 1745 tests) |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS |
| Docs & video drift | `npm run docs:check-drift` | `Docs=OK`; videos 01–05 stale, as they were at the base commit |

No interface changed, so no screenshot was taken for this batch: the two proofs that run a real
browser — the pictures of the proof and the bands of the ribbon — stand in the suite and passed
with it.
