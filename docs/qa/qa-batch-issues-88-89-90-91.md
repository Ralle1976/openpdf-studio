# QA batch: issues #88, #89, #90 and #91

Base of the audit: `cc7f316` (the tree of the QA batch of #86).

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #88 | A kept record carrying a burned layer or a text edit whose `angle` sits above `Number.MAX_VALUE / Math.PI` (e.g. `1e308` or `-1e308`) stopped the export of the whole file with `options.x must be of type number or n, but was actually of type NaN`. Typing `1e308` into the Angle field in `BurnList` also placed it directly into the live session. | `parseBurn` and `parseTextEdit` read `angle` as any finite number; `rotateVector` multiplied `degrees * Math.PI` before reducing modulo 360 (overflowing to `Infinity` -> `Math.cos(Infinity) = NaN`); `BurnList` used an unclamped `<input type="number">`. |
| #89 | A kept record carrying a signature layer whose `imageDataUrl` decoded from base64 but was not a valid PNG or JPEG (`data:image/png;base64,iVBORw0KGgo=`, `data:image/jpeg;base64,AAAA`) stopped the export of the whole file (`invalid zlib data`, `SOI not found in JPEG`), whereas non-base64 (`####`) was silently dropped. | `keptRecord` checked only the `data:image/...` prefix, control characters, and length; `embedBurnImages` called `output.embedPng` / `output.embedJpg` without guarding against corrupt image bytes. |
| #90 | A burned layer whose `rect` corners summed to `Infinity` (`x: 1e308, width: 1e308`), whose `strokes` sat near `Number.MAX_VALUE`, or whose `fontSize` sat at `1e308` stopped the export of the whole file with unhandled `TypeError`s. Sibling paths in drawings/measurements (`drawVectorMarkups`), Bates (`normalizeBates`), placed fields, and text edits carried the same overflow risk. | `parsePoint`, `parseRect`, `parseQuad`, and `fontSize` accepted any finite double; `isFiniteBurn` did not check corner sums or typography bounds; `burnShapes` wrote `Infinity.toFixed(3)` into SVG paths. |
| #91 | `npm run proof` failed on Linux on 3 of 23 baseline pictures (`first-run.png`: 5622 px, `kept-sealed-notice.png`: 5622 px, `kept-sealed-question.png`: 4019 px) while all layout checks were green. | `src/ui/KeepSwitch.tsx` copy was updated in `062cb9d` to name saved signatures, while `docs/visual-proof/linux/` baselines had last been written in `015328a`. |

## What was changed

- **Core geometry & image validation**:
  - `src/core/frame.ts`: added `foldAngle(degrees)` to fold any finite degree angle into `(-360, 360)` and used it inside `rotateVector` so degree-to-radian conversion can never overflow to `Infinity`/`NaN`.
  - `src/core/imageDataUrl.ts`: pure, offline base64 PNG/JPEG decoder and container validator (`decodeBase64ImageDataUrl`, `isValidPngBytes`, `isValidJpegBytes`, `isValidRasterImageDataUrl`) verifying PNG `IHDR`/chunk framing/zlib header/`IEND` and JPEG `SOI`/`SOF`/`SOS` markers.
  - `src/core/keptParse.ts` & `src/core/keptRecord.ts`: added `boundedNumber`, `positiveBounded`, `coordinate` (`±1_000_000`), `angleDegrees` (`-360 … 360`), and `fontSizeNumber` (`> 0` and `<= 1_000`); bounded `strokeWidth`, `aspectRatio`, and `scaleRatio`; validated `imageDataUrl` payloads at the boundary while preserving oversized-URL drop behaviour (`> MAX_IMAGE_DATA_URL_LENGTH`).
  - `src/core/bates.ts`: capped `fontSize` and `footerSize` in `normalizeBates` to `4 … 200`.
- **PDF export defense-in-depth**:
  - `src/pdf/burnImage.ts`: shared `decodeBase64ImageDataUrl` and guarded `output.embedPng` / `output.embedJpg` inside `embedBurnImages` so a corrupt image skips cleanly rather than aborting export.
  - `src/pdf/burn.ts`, `src/pdf/burnShapes.ts`, `src/pdf/textEdits.ts`, `src/pdf/shapedInk.ts`, `src/pdf/drawMarkups.ts`, `src/pdf/redactBoxes.ts`, `src/pdf/formCreate.ts`, `src/pdf/annotation.ts`: folded angles before `pdf-lib` rotation/text calls and verified corner sums, spans, mapped points, and typography sizes remain finite before emitting PDF operators or SVG paths.
- **UI input clamping**:
  - `src/ui/BurnList.tsx` & `src/ui/BurnTools.tsx`: replaced raw `<input type="number">` fields with `NumberField` (`6 … 144` pt for font size, `-180 … 180` deg for angle, keyed by layer ID in `BurnList`) so out-of-range typed values like `1e308` clamp cleanly at the UI boundary.
- **Linux visual-proof baselines**:
  - Visually inspected old and new renders of `first-run.png`, `kept-sealed-notice.png`, and `kept-sealed-question.png` confirming the updated `KeepSwitch` wording renders cleanly with zero clipping or overlap, then renewed `docs/visual-proof/linux/` via `npm run proof:commit` (only those 3 files changed; the other 20 PNGs remained byte-identical).

## Evidence

All new tests failed against base commit `cc7f316` with the exact reported error signatures and pass after the fixes:

- `tests/core/keep.test.ts`: refuses out-of-range angles (`1e308`, `-1e308`, `6e307`, `±361`), invalid PNG/JPEG/non-base64 `imageDataUrl` values (`iVBORw0KGgo=`, `AAAA`, `####`, truncated APP0, zero-width IHDR), and overflowing `rect`/`strokes`/`fontSize`/`strokeWidth` on burned layers and text edits while accepting valid values.
- `tests/core/imageDataUrl.test.ts`: verifies valid PNG/JPEG acceptance and rejection of truncated chunks, invalid zlib checksums, and JPEG `SOF` without `SOS` scan payloads.
- `tests/core/frame.test.ts` & `tests/core/bates.test.ts`: verifies `foldAngle`/`rotateVector` at `1e308` and `normalizeBates` upper-bound clamping.
- `tests/pdf/burn.test.ts`: direct `exportPdf` tests for extreme angles on `text`/`stamp`/`watermark`/`signature` and `textEdit` (0° and 90°) and overflowing `redaction`/`dot`/`circle`/`watermark`/`strokes` layers confirming zero `NaN`/`Infinity` in content streams and intact export of healthy sibling layers.
- `tests/pdf/burnImage.test.ts`: direct `exportPdf` test confirming corrupt PNG/JPEG `imageDataUrl` payloads do not stop export.
- `tests/pdf/waveP4Pdf.test.ts`: direct `exportPdf` sibling test confirming overflowing drawing/measurement coordinates skip cleanly while valid marks export.
- `tests/ui/wave2Ui.test.tsx`: verifies typing `1e308` / `-1e308` into `BurnList` Angle and Size fields clamps cleanly to `180`, `-180`, and `144`.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npx vitest run` | PASS (235 files, 1756 tests) |
| Visual proof (Linux) | `npm run proof` | PASS (0 differing px across all 23 pictures) |
| Buyer veto E2E walk | `npm run veto` | PASS (87 of 87 checks green) |
| Privacy probe (offline & storage) | `npm run privacy` | PASS (14 of 14 checks green) |
| Zero-leak hygiene (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS |
| Docs & video drift | `npm run docs:check-drift -- --warn-only` | `Docs=OK`; videos 01–05 stale (unchanged from base commit) |
