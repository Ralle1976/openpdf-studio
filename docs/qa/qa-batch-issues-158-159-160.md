# QA batch: issues #158, #159 and #160

The three issues were reproduced together on the tree of the merge of PR #157
(`3ef2810`). Two share one root — **the branch of the image of a signature layer is
assumed to succeed, and no code asks whether it did** — and the third is the evidence
of the batch before this one. The sign of the first two is the same: the file carries
something the report does not say — a word drawn as `?`, or a picture in its colours
under the black ink.

| Issue | Finding | Root cause |
|---|---|---|
| #158 | A signature layer with an image and with words: the image is not in the file (a WebP no browser can draw), the drawing falls through to the words, and a sign outside WinAnsi (`张伟`) lands as `?` — `<3F3F> Tj`. The report names `signature-images` only. | The gate of the ink (`src/pdf/unicodeGate.ts`) left the words of every signature layer that carried an image out, as if the image was in the file; `drawBurns` (`src/pdf/burn.ts`) draws the words when nothing before them stands. |
| #159 | Under `blackInkOnly` a picture that cannot be turned black is written **in its colours**, and the proof of the bake has no region kind for a picture. | `convertImageToBlackInk` (`src/pdf/burnImage.ts`) answered the coloured original on every failure path, and a `BakeRegion` (`src/pdf/bakePlan.ts`) knew rects and strokes only. |
| #160 | The evidence table of the batch for #140–#143 reads "2015 of 2015 tests passed"; 29 of them are skipped cases that need a Linux node. | The row counted the cases of the suite and not the ones that ran. |

## What was changed

### The words of a signature are asked about whenever its picture is not in the file (#158)

- `src/pdf/burn.ts`: `drawsWords` is the one rule of whether a layer draws its words in
  the file. The export draws a signature from its image, from the dot or the circle of a
  quick mark, from its strokes or from its text — in that order — and the words are
  reached when nothing before them stands: a signature whose image is not in the file
  draws its words.
- `src/pdf/unicodeGate.ts`: the gate reads `drawsWords` for every layer, with the images
  the file carries, instead of its own rule that left the text of every layer with an
  image out. A sign no carried face draws refuses the export by name, as it does for
  every other word.
- `src/pdf/export.ts`: `embedSignatureImages` runs right after the document is created —
  before the gate — and hands the page loop the same three results: the images, the ones
  that were lost, and the data URL the file carries of each. The loop embeds nothing of
  its own any more.

### A signature picture under the black ink is black, or it is not in the file (#159)

- `src/pdf/burnImage.ts`: `convertImageToBlackInk` and `convertImageToPng` answer `null`
  when they could not draw — every failure path of `drawnAsPng`, and no longer a return
  of the original. `embedBurnImages` leaves a picture it could not turn black out and
  names it (`signature-images`): under black-ink-only the file never carries a picture
  in its colours. `embedSignatureImages` hands the export the images, the lost ones and
  the data URLs the file carries (`written`), and takes the signal of the export, which
  is honoured between two pictures.
- `src/pdf/bakePlan.ts`: a `BakeRegion` carries `pictures` — the data URLs the file
  carries of the signature pictures of its page, each once, and only the ones the file
  carries.
- `src/pdf/inkVerify.ts`: the proof reads every picture back by its pixels
  (`sampleBakePicture`) before it renders the page. One coloured pixel the picture shows
  refuses the export and names its place; a picture it cannot decode is refused too.
  The picture is read from the bytes the file carries of it and not from the render of
  the page: a transparent picture takes the colour of the page beneath it, and a render
  cannot tell the ink of the picture from the page. What a picture "shows" is bounded
  by the floor of the conversion (`BLACK_INK_ALPHA_FLOOR`), and what is "black" by the
  exact tolerance of the bake.

### The evidence table counts the skipped cases as skipped (#160)

- `docs/qa/qa-batch-issues-140-141-142-143.md`: the row of the suite reads "1986 of
  2015 tests passed, 29 skipped as Linux-only, none failed", and a paragraph under the
  table names the cases — `describe.skipIf(!linux)` in `tests/config/wiki*.test.ts` —
  and the node they were skipped on. The paragraph of that batch that promised the proof
  of the bake would refuse a picture no browser could decode is corrected as well: it
  was not so, and this batch mends it.

## What the plan reflection changed

The batch was reflected on before it was written (four lenses: expert, blind spots,
three distances, devil's advocate). Four things came out of it:

- **The gate asks the drawing, not a second copy of its rule.** The first draft
  extended the condition of the gate by hand. The expert lens: two copies of the rule of
  the drawing drift apart — that is the finding of this batch, not its fix. `drawsWords`
  stands beside `drawsInk` in `src/pdf/burn.ts`, and the gate reads it.
- **The images are in the file before the gate runs.** The blind-spot scan: the gate
  ran before the page loop, and the loop embedded the images — the gate could not know
  which pictures the file carries. `embedSignatureImages` was moved ahead of the gate.
  The order was read before it was changed: `inkInBlack` changes a colour only, PDF/A-1B
  changes an opacity only, and no layer of Bates, watermark, header or footer is a
  signature — the moved embedding changes nothing for any of them.
- **The picture is read by its pixels, not sampled in the render.** The view from
  afar: the proof samples the render of the page for fills and strokes, and a picture
  cannot be sampled that way — a transparent signature picture takes the colour of the
  page beneath it. The bytes the file carries are decoded and read by the helper that
  reads every raster. The sampler is pure and measured by the suite; the part of the
  proof that renders the written file stays in the browser, as before.
- **A picture that cannot be turned black is left out and named, not refused.** The
  devil's advocate asked whether the export should refuse instead. A browser that cannot
  decode a raster on demand is the test browser of the suite and no browser the studio
  names; the user asked for black ink, and a picture that does not travel is the loss the
  report already names (#140). Refusing would hold every export up for a signature that
  could not travel anyway. The proof stays as the second line: it reads what the file
  carries, whoever wrote it.

## Evidence

- **#158**: `tests/pdf/signatureImageTypes.test.ts` (AT-T69) exports a signature with
  the words `张伟` and a WebP image, without a browser: the file carries no image, the
  report names `signature-images` and not `signatures-without-ink`, and the content
  stream carries `<00010002> Tj` from the Chinese face — never `<3F3F>`. With a browser
  the picture draws, the words do not, and no Chinese face travels. The words `文件 龘`
  refuse the export with `龘` named. Before the fix the same export wrote `<3F3F> Tj`.
- **#159**: the same file (AT-T70) exports under black-ink-only without a browser: no
  XObject in the file, `signature-images` named, and the proof of the bake is handed no
  picture. With the browser double the picture is in the file and the proof is handed
  the picture the file carries. `tests/pdf/inkVerify.test.ts` (AT-L05) reads a picture
  back and refuses one blue pixel by its place; `tests/pdf/blackBake.test.ts` (AT-L05)
  holds the plan — each picture once, and only the one the file carries. Before the fix
  the file carried the coloured picture, the report named nothing, and the region of the
  proof had no picture at all.
- **#160**: the suite on the tree before this batch read 1985 passed, 1 failed and 29
  skipped of 2015 — the one failure was the proof of the book view under the load of the
  full suite, green in the run alone. The suite on the tree of this batch reads 1993
  passed and 29 skipped of 2022: the seven new cases, and nothing else moved.

Every new case fails without its fix and passes with it. The four rules of the batch
were mutated one after the other on the tree of the batch, and the cases that hold each
of them failed in every case:

| Mutation | The cases that failed |
|---|---|
| the gate leaves the text of every layer with an image out again — the old rule of #158 | "are drawn with a carried face … never as ?", "refuse the export by name when no carried face can draw them" |
| a failed conversion answers the original picture again — the old rule of #159 | "is left out and named when it cannot be turned black, and the proof is handed no picture" |
| the regions hand the proof no picture | "is in the file in black, and the proof is handed the picture the file carries"; AT-L05 of `tests/pdf/blackBake.test.ts` |
| the read-back never refuses | AT-L05 of `tests/pdf/inkVerify.test.ts` |

The gates, run on the tree this commit stands on:

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npm test` | PASS (258 files; 1993 of 2022 tests passed, 29 skipped as Linux-only, none failed) |
| Zero-leak hygiene (worktree and history) | `npm run hygiene` | PASS |
| Buyer veto E2E walk | `npm run veto` | PASS (88 of 88 checks green) |
| Privacy probe (offline & storage) | `npm run privacy` | PASS (14 of 14 checks green) |
| Visual proof | `npm run proof` | **not green on a Windows node, for a reason that is not this batch's** — see below |

The visual proof was run on a Windows node and says that all 23 pictures differ from the
Windows pictures of the tree. The tree before this batch and the tree of it were then
shot on the same node, side by side: **the two draw the same 23 pictures — no pixel
between them differs.** The Windows pictures of the tree were last renewed on
2026-12-22, before the ribbon and the status bar changed; the Linux pictures were
renewed on 2026-12-29. The batch touches no file of the interface and does not renew
them.

## Left open

- `src/pdf/export.ts` stands at 774 lines — over the block of the file-size rule before
  this batch (780 then). The embedding of the images moved out of the page loop and the
  file is two lines shorter; splitting the export is a change of its own.
- The part of the proof that renders the written file (`verifyWrittenBake`) runs in a
  browser only and is not measured by the suite; the sampler of a picture it calls is.
- The signal of the export is honoured between two pictures, not inside the decode of
  one.
- `tests/config/bookViewProof.test.ts` (AT-Y10) was red once in the full suite on a
  loaded node before this batch, and green in the run alone and in the run of this
  batch. The batch does not touch it.
- The Windows pictures of the visual proof are older than the interface. A run of
  `npm run proof:commit` on a Windows node, with the pictures read before they are
  renewed, is a change of its own — 23 pictures, and none of them is this batch's.
