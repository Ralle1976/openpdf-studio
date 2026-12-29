# QA batch: issues #83, #84 and #85

Base of the audit: `ee91ae1`.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #83 | Vector drawings and calibrated measurements were lost on a reload with the keeping on and on the import of a `.opsession` file, while inline text edits survived. | `parseEntry` declared neither `drawings` nor `measurements`, so the boundary dropped both as undeclared properties; `fits()` did not check their ids. |
| #84 | The last preset of the *Measurement scale* selector could not be selected. | Two presets shared the value `100:m`, so the controlled select matched the first of them. |
| #85 | The `MP4 direkt öffnen` links of the online help measured 102.5 x 20.3 px. | The generator wrote a bare inline anchor; the stylesheet gave a touch target only to `.btn`, `.pill` and `summary`. |

## What was changed

- `src/core/keptRecord.ts` reads the `drawings` and the `measurements` of a page (`parseDrawing`: id, kind, start, end, strokes, colour, stroke width, opacity; `parseMeasurement`: id, start, end, unit, positive scale ratio, colour). A record of an older version stays readable; a value of a shape the studio does not know refuses the record whole, as every other field does.
- `src/core/keptParse.ts` holds the parser toolkit the boundary is built from, so the module of the record stays inside its size.
- `src/state/keepRecord.ts` checks the ids of the drawings and of the measurements of a document for uniqueness.
- `src/core/measure.ts` carries one preset for the scale 1:100 in metres, named `1 cm = 1 m (1:100)`.
- `scripts/sync-wiki.mjs` styles `.video-foot a` with a touch target of 44 px; `public/hilfe.css` and the drift stamp are written by the generator.

## Evidence

Unit and integration tests (`npx vitest run`): 234 files, 1740 tests, all green. The eight new tests fail on the code of the base commit and pass on the fixed code:

- `tests/core/keep.test.ts` — round trip of both fields, a record of an older version without them, and eleven malformed shapes that are refused.
- `tests/state/keepRecord.test.ts` — work with a duplicate drawing id or a duplicate measurement id is refused; work with both comes back.
- `tests/core/sessionFile.test.ts` and `tests/state/sessionFile.test.ts` — both fields travel through the envelope of a session file and come back with the document.
- `tests/state/keptSessionPersistence.test.ts` — both fields survive the record the keeper writes and the reload that reads it back.
- `tests/ui/toolbarBatchFixes.test.tsx` — every option of the selector has a value of its own and shows its own label while its scale stands.
- `tests/ui/dialogsMobileShortcutsStatus.test.tsx` — the video links of the online help carry a touch target of 44 px.

Browser walk against the built bundle (headless Chromium, audio muted):

| Step | Measured |
|---|---|
| After drawing a line, an arrow, an ellipse, freehand ink and a measurement | 2 lines, 1 ellipse, 1 ink stroke, 1 measurement painted; 4 drawings and 1 measurement in the record of the browser |
| Status while keeping | *Kept in this browser* |
| After a reload of the page | 2 lines, 1 ellipse, 1 ink stroke, 1 measurement painted; notice *Brought back the unsaved work on quarterly-report.pdf.* |
| *Measurement scale* selector | 5 options, 5 distinct values, the last one stays selected and reads `1 cm = 1 m (1:100)` |
| `hilfe.html` at 1920 x 1080 and 393 x 852 | 12 links of the video footers at 44 px of height, every one reachable at its centre, no horizontal overflow |

The screenshots of the walk were checked by a second model for bounding boxes, clipping and overlaps: no clipping, no overlap, no layout defect. A DOM check (`getBoundingClientRect` and `elementFromPoint`) carries the numbers above.

## Open item

`npm run docs:check-drift` reports `Docs=OK` and the videos 01, 02, 03 and 05 as stale; they were stale at the base commit as well. Video 04 (*Zeichenwerkzeuge, kalibriertes Messen & PDF-Vergleich*) watches `src/core/measure.ts` and is stale since this fix, because the selector of the scale it shows has one preset less. Re-producing it needs the video pipeline of the studio and is not part of this batch.
