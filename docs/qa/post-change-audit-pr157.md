# Post-change cross-audit: the QA batch for #140-#143 (PR #157)

The audited tree is the merge commit `3ef2810` — "Merge the QA batch for #140-#143
(#157)" — and the change under audit is the commit behind it, `d1c7075` ("QA batch
#140-#143 — the signature in the file, the cap that bounds the read, the word of
the loss").

The batch closed four issues of the kept record and the export: a signature image
of a raster type the PDF format does not know was missing from the written file
(#140), the cap of the strokes was checked after the points were parsed (#141), the
ink a layer lost at the reload was not named (#142), and the title of a bookmark
was not trimmed in the kept record (#143).

The audit ran the five steps of the closed loop over the whole tree, not over the
four issues. Two independent passes — one over the export path and one over the
boundary of the kept record — read the change against its neighbours, and every
finding of them was reproduced at runtime before it was written down.

## The gates

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npm test` | PASS — 258 files, 1986 passed, 29 skipped (the cases that need a Linux node), none failed |
| Buyer veto E2E walk | `npm run veto` | PASS — 88 of 88 checks green |
| Privacy probe (offline & storage) | `npm run privacy` | PASS — 14 of 14 checks green |
| Bands proof (ribbon & status bar, both tongues, three heights) | `npm run proof:bands` | PASS |
| Visual proof | `npm run proof` | the pictures of the tree are **not** the ones of this run — see "The interface" below |

## What the audit found

### Three new issues

| Issue | Finding |
| --- | --- |
| [#158](https://github.com/Ralle1976/openpdf-studio/issues/158) | A signature whose image is lost is written as its **text** — and the text is written with a standard font, because the gate of the ink skipped it: a name outside WinAnsi lands in the file as `??`. The report names the image, not the words it wrote in its place. |
| [#159](https://github.com/Ralle1976/openpdf-studio/issues/159) | The export with the black ink writes a signature **image** in its own colours. The proof of the bake samples the fills of the redactions and the strokes of the signatures — there is no region for a picture — and no loss is named. The promise of the batch ("the proof of the bake refuses the export and says so") does not hold for the images. |
| [#160](https://github.com/Ralle1976/openpdf-studio/issues/160) | The evidence table of the batch reads "2015 of 2015 tests passed"; 29 of them are skipped on a Windows node. The previous batch wrote the same gate the honest way ("1957 of 1986 tests passed, 29 skipped as Linux-only"). |

### Four findings that were already on the list

The batch's own gaps were found by the audit as well; they are already issues and
were not opened a second time.

| Issue | Finding |
| --- | --- |
| [#154](https://github.com/Ralle1976/openpdf-studio/issues/154) | A signature layer whose strokes are empty polylines (`strokes: [[]]`) draws nothing into the file, and `drawsInk` counts the stroke — so the loss `signatures-without-ink` does not fire. Reproduced here: `losses = []`, and the content stream of the written page carries no operator of the signature at all. |
| [#155](https://github.com/Ralle1976/openpdf-studio/issues/155) | The conversion of a raster into a PNG has no pixel budget. |
| [#156](https://github.com/Ralle1976/openpdf-studio/issues/156) | Thirteen paths of the batch can be taken out without one case of the suite going red. |
| [#35](https://github.com/Ralle1976/openpdf-studio/issues/35) | The Windows baseline of the visual proof is stale — the reason the run above differs from the tree. |

## What was proved clean

The negative results are as much a part of the audit as the findings.

- **The interface is untouched by the change.** The visual proof was run twice on
  the same machine: once on the audited tree and once on the tree before the
  batch. All 23 pictures are **pixel-identical** between the two runs — 0 of 23
  differ. The difference against the pictures of the tree is the machine, not the
  change: the base commit produces exactly the same difference counts, and that
  is what [#35](https://github.com/Ralle1976/openpdf-studio/issues/35) is about.
  The pictures of the tree were not renewed, and no picture of `docs/visual-proof/`
  was touched.
- **The loss kinds of the export are complete and ordered.** `signature-images`
  and `signatures-without-ink` stand in the fixed order of
  `EXPORT_LOSSES`, have a word in English and in German, and reach the user
  through the report of the export.
- **The channel of the drops is carried through every way of reading a record.**
  The slot of the browser and the session file both read the record with
  `readKeptSession`, both hand the kinds of the drops on to the notice, and the
  notice names them in the words of `src/core/keep.ts`. The wrappers of the
  parsers — `optional`, `nullable`, `listOf`, `read` — pass the channel on.
- **An ordinary record names no drop.** The reload of the visual proof opens the
  document again with the work the browser kept, and the notice over the page
  reads "Brought back the unsaved work on quarterly-report.pdf." — without a
  sentence about the ink, the image or a text. A record that lost nothing says
  nothing, which is what the new sentences have to keep true.
- **The cap of the strokes bounds the read, not only the result.** The length of a
  stroke and the number of the strokes are looked at before a single point is
  read; the layer keeps its place without its strokes and the record is not
  refused.
- **The title of a bookmark is trimmed as the reader of a file trims it** — a
  title of nothing but spaces is `Untitled` on both sides.

## The layout pass

The screenshots of the run were read, and the local OmniParser V2 (DirectML) was
asked for the boxes of the elements and of the words of the desktop and of the
phone:

| Picture | Size | Elements | Words | Words at the frame | Words over each other |
| --- | --- | --- | --- | --- | --- |
| `desktop-workbench.png` | 1440 x 900 | 75 | 72 | 0 | 0 |
| `mobile-workbench.png` | 390 x 844 | 36 | 18 | 0 | 0 |
| `first-run-phone.png` | 390 x 844 | 20 | 31 | 0 | 0 |

Four boxes of the elements of the desktop picture touch the upper frame by one or
two points — the row of the toolbar; the picture shows nothing cut off, and the
boxes are the same before and after the change.

**One axis of the audit does not exist for this product:** the studio has a single
surface family, a dark graphite one (`src/styles/theme.css`, `color-scheme: dark`;
`DESIGN.md`: "dark matte graphite (the page is the light source in the room)"). No
light theme and no switch for one exist, so there was no light pass to run. The
language, on the other hand, is a switch in the toolbar, and both tongues were
walked (the bands proof and the buyer veto).

## Notes for the next run

- The suite's summary separates "passed" and "skipped"; the evidence table of a
  batch should take the numbers from it ([#160](https://github.com/Ralle1976/openpdf-studio/issues/160)).
- The pictures of the tree of a platform are the pictures of one machine. A run on
  another Windows machine differs from them, and the gate cannot tell the two
  apart ([#35](https://github.com/Ralle1976/openpdf-studio/issues/35)). Comparing
  the run with the tree **before** the change is what tells the machine from the
  change — the method this audit used.
- The proof of the bake knows two kinds of place: the fill of a redaction and the
  stroke of a signature. A picture of a signature is not one of them
  ([#159](https://github.com/Ralle1976/openpdf-studio/issues/159)).
- The gate of the ink decides from the layer what the export will draw, and the
  export decides from the file what it could write. Where the two disagree, the
  words of a signature are drawn with a font that cannot draw them
  ([#158](https://github.com/Ralle1976/openpdf-studio/issues/158)).
- `src/state/keeper.ts` reads the record of the slot twice in the path of "Clear
  all" — once for the question whether the record is still readable, once for the
  work it carries. The double read is older than the batch and the batch did not
  bring it; it is named here because the batch touched the same lines, and a
  record whose lists are not capped (#144) is parsed twice over.
- A path that is past its cap is named as a "text" in the notice, though a path
  is no text (`src/core/keptRecord.ts`, `svgPath`). The value is lost as it
  should be; only the word over it is off.
