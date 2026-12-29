# QA re-verify audit: PR #87 (merge commit `cc7f316`)

Base of the audit: `main` at `cc7f3160110cd202ebbea75cac14b29edbbaa589`, the merge
commit of PR #87 — "fix(keep): keep an opacity outside 0…1 from stopping an
export (Fixes #86)". The tree before it, `7192c12` (PR batch #83/#84/#85), was
read with it, because both touch the boundary of a kept record.

## What was audited

| Stage | What was done |
|---|---|
| 1. Cross-section | The boundary of a kept record (`keptParse`, `keptRecord`), every neighbour that reads it (`sessionFile`, `keepRecord`, `keeper`, `keepWrite`, `keepRestore`), and every route from a record into the PDF layer (`burn`, `drawMarkups`, `annotation`, `textEdits`, `watermark`, `bates`, `drawHeaderFooter`, `bakePlan`). |
| 2. Guided E2E | `npx vitest run` (234 files, 1745 tests) and `npm run proof` — the whole workflow in a real browser: first screen, a document opened through the drop area, a signature and a note placed, a reload that brings the unsaved work back, and the work kept on a sealed file. |
| 3. Visual | The pictures of the run were compared with the committed baselines pixel by pixel, the bounding boxes of the differences were mapped onto the DOM of the built bundle, and the layout was measured over six viewports (1920×1080, 2560×1440, 820×1180, 1180×820, 393×852, 852×393): horizontal overflow, touch targets, occlusion and overlap. |
| 4. Documentation | Every confirmed finding stands as an issue; nothing was patched in this run. |
| 5. Gates | Typecheck, production build, unit and integration tests, zero-leak. |

## Findings

| Issue | Finding | Root cause |
|---|---|---|
| #88 | A record whose burned layer or text edit carries an `angle` above `Number.MAX_VALUE / Math.PI` stops the export of the whole file. Reachable from the interface: the angle field of a flattened layer does not clamp a typed value. | `parseBurn` / `parseTextEdit` read `angle` as any finite number; `rotateVector` overflows the radians to `Infinity` and `Math.cos`/`Math.sin` give `NaN`; `drawText` throws. |
| #89 | A signature `imageDataUrl` whose base64 decodes but is no PNG or JPEG stops the export of the whole file. | The boundary checks the prefix and the length only; `parseImageDataUrl` checks the alphabet only; `embedBurnImages` hands the bytes to the engine inside the loop over the pages. |
| #90 | A burned layer whose rect, strokes or font size sit near `Number.MAX_VALUE` still stops the export — for a redaction box with an unhandled `TypeError`. | `toFixed` writes `Infinity` into the SVG path and the path parser of the engine fails; a watermark font size of `1e308` makes `centredBaseline` yield a `NaN` y. |
| #91 | `npm run proof` is red on Linux: 3 of 23 pictures differ from `docs/visual-proof/linux`. | `src/ui/KeepSwitch.tsx` changed in `062cb9d`, after the baselines were written in `015328a`; the differing band is exactly the KeepSwitch. |

All four are the class of #86: a value that came out of a record reaches the
engine unchecked and costs the export of the file. #86 bounded the opacity of a
drawing and of a burned layer; the angle, the image payload and the magnitudes
of a layer were left as they were.

## What the boundary of #86 did well

- A drawing and a burned layer are read with an opacity inside `0 … 1` and a
  drawing with a positive stroke width; the strokes of a layer are read within
  `MAX_STROKES` and `MAX_STROKE_POINTS`.
- The one `clampOpacity` of the PDF layer lives in `core/color.ts`; `annotation`,
  `drawMarkups` and `burn` all import it, and the annotation of a markup was
  already clamped before this batch.
- The caps are counted, not guessed: a stroke of exactly `MAX_STROKE_POINTS` is
  still read, one point more refuses the record.
- The self-consistency of the write path holds for what the interface can
  produce: the stroke width comes from a select of `1, 2, 4, 6` pt, the scale of
  a measurement from a select of five presets, and an ink drawing is one mark
  with one polyline per drag.

## The neighbours that were read and found sound

| Route | Why it is sound |
|---|---|
| `parseMarkup.opacity` | Still read as any finite number, but `buildAnnotation` clamps it — the annotations followed the rule before this batch. |
| `parseExport` | `normalizeWatermark`, `normalizeBates` and `normalizeHeaderFooter` bound the sizes and the opacity of the export settings. |
| `isFiniteBurn` | Keeps a layer with a non-finite number out of the page and lets the export report it; `1e308` is finite, which is where #88, #90 and #91 start. |
| `textEdits` | `fontSize`, `color` and `bgColor` are finite and clamped by `parseHexColor`; only the angle is unbounded (#88). |
| `signatureVault` | The pen width of a saved signature is bounded to `0.8 … 8` before it reaches a layer. |

## Evidence

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | PASS |
| Production build | `npm run build` | PASS |
| Unit & integration tests | `npx vitest run` | PASS (234 files, 1745 tests) |
| Visual proof (real browser) | `npm run proof` | Layout measurements green; 3 of 23 pictures differ from the baselines (#91) |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS |

The findings were reproduced by reading the boundary and asking the engine
directly, the way the batch of #86 did: a record is built, `parseKeptSession`
reads it, and the values it returns are handed to `exportPdf`. A record that the
boundary accepts and the engine refuses is the finding; the probes were removed
after the run and are not part of the tree.

## The stage of the interface

- No horizontal overflow at 1920×1080, 2560×1440, 820×1180, 1180×820, 393×852 and 852×393.
- The online help carries 19 links at 393 px; none is under 44 px, and the page does not scroll sideways. That is the fix of #85, verified in the built bundle.
- The scale selector of the comment ribbon gives every preset a value of its own (#84); the component tests of the tab cover it.
- The GitHub link of the status bar measures 38×19 px at every viewport — that is the open issue #74, not a new finding.
- The workbench is dark by design (`color-scheme: dark` in `theme.css`); there is no light theme to verify.

## Notes

- The audit changed no product code. The four issues are the deliverable; each
  carries its cause, its reproduction and its cross-references.
- The probes of the audit wrote nothing into the tree; `git status` was clean
  before and after them.
