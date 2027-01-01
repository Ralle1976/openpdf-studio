# QA batch: post-change cross-audit of PR #138

Base of the audit: `main` at merge commit `eece4c1` (PR #138). The audited
change is the kept-record boundary of #127, #128, #129 and #131, the regression
test of #76 and the discovery of the reader worker in the live smoke.

## What was audited

| Stage | What was done |
| --- | --- |
| 1. Vor-Triage and cross-section | The whole diff of the merge, then every sibling reader and writer of the record: `keptParse` → `keptRecord` → `state/keepRecord` → `keeper` → `keepWrite` → `sessionFile` → `export` → `formCalc`/`acroform` → `signatureVault` → `outline` → `live-smoke`. |
| 2. Guided workflow walk | The built bundle driven through the whole program: switch on, work, reload, brought back, change, export — at the desk, on the phone standing up and lying on its side, on the tablet, at FHD and QHD, in dark and in a forced light scheme, and with a record of another version in the slot. |
| 3. Pictures | Every picture of the walk looked at by eye, and read with OmniParser V2 on DirectML: bounding boxes, overlaps, clipping and order. |
| 4. Documentation and issues | The spec wall §2.13, the acceptance tests `AT-T63`/`AT-T64`, the changelog and the README against the code; four issues filed. |
| 5. No blind patches | Nothing of the product was changed in this pass. |

## The four findings

| Issue | Severity | Finding | Root cause |
| --- | --- | --- | --- |
| #140 | High | A signature image the vault keeps (WebP, GIF, BMP, AVIF) is drawn in the workbench and **silently missing from the exported file**. The export names nothing: the space-usage audit of the export panel reads `Images (0)`. | `src/pdf/burnImage.ts:26` and `:107` — the embedder knows PNG and JPEG only (`src/core/imageDataUrl.ts:14`) and skips every other type with `continue`; `src/core/exportLoss.ts:15` has no kind of loss for an image that could not be embedded. |
| #141 | Medium | The cap of the strokes does not bound the work any more: a stroke of a million points is parsed point by point (553 ms, 153 MB) and the strokes are thrown away afterwards. | `src/core/keptRecord.ts:152` — the length is noticed after `listOf(parsePoint)` has read every point. The parser of the base commit (`src/core/keptParse.ts:158`) refused before it parsed. |
| #142 | Medium | The studio's own ink is lost on the reload without a word: the Sign panel lists the signature, the page draws nothing, the notice says the work came back, the export names nothing. | `src/core/keptRecord.ts:152` reads a stroke past `MAX_STROKE_POINTS` or a layer past `MAX_STROKES` as no strokes; the layer itself stays in the list of the layers of the page. |
| #143 | Low | The reader of the kept record does not trim the title of a bookmark, the reader of a file does: a title of spaces is `Untitled` in one and three spaces in the other. | `src/core/keptRecord.ts:344` uses the text as it is; `src/pdf/outline.ts:41` trims it first. |

### #140 — the deferred fix of the batch that merged here

`docs/qa/qa-batch-issue-131.md:103` named this finding before the merge and put
it aside for later:

> A layer with a WebP, GIF, BMP or AVIF image exports without the image and
> without a word: no form is drawn for it and the report of the losses is
> empty. […] The work for #127 to #129 makes it readable, and from there the
> silent export is reachable: to be fixed once that work is merged.

PR #138 is that merge. The deferred fix was not carried out with it, so the
silent export is reachable today. `docs/qa/qa-batch-issues-127-128-129.md:100`
had left the same question open: "whether the export report names such an
image is not measured here."

The suite does not notice: `tests/state/keptBoundaryWorkflow.test.ts:106`
walks a WebP, a truncated PNG and a corrupt JPEG through the export and asks
only whether the export *passes* (`expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(1)`).
The page count says nothing about the image inside the page.

## What was measured

### The boundary and the export, in one run

| Work the studio wrote | Read on this tree | The export |
| --- | --- | --- |
| a WebP signature image | read, the layer keeps its image | **no image in the file, no loss named** |
| the same layer with a PNG | read | the image is in the file |
| a form value named `__proto__`, `constructor`, `toString` | read, the values are their own object without a prototype | every value is written into its field |
| a note of 70 000 characters | read as empty | — |
| the title of a bookmark of 70 000 characters | read as `Untitled` | — |
| a layer with 1 001 strokes | read with 0 strokes | no ink, no loss named |
| a placed field whose name is past 4 096 characters | dropped, the fields beside it stay | — |
| a PNG that does not decode | the image is dropped, the layer stays | no image, no loss named |

### The built bundle, end to end

The record is written into the slot of the built application, the tab is
reloaded, the work comes back, a change is made and the document is exported.

| Export | Bytes | XObjects per page |
| --- | --- | --- |
| a page with a WebP **and** a PNG signature | 8 828 | `[1,0,0,0,0,0]` — the PNG only |
| the control, the same page without a signature image | 7 027 | `[0,0,0,0,0,0]` |

The WebP adds nothing to the file. The export panel of that run reads
`Images (0)`.

The Sign panel after the reload reads **"Signature p. 1 Signature p. 1"** — the
layer of 1 001 strokes and the small one are both listed — and the overlay of
the sheet draws **one** `<path class="burn--signature">`: the small one. The
notice over the page reads "Brought back the unsaved work on
`quarterly-report.pdf`".

### The cap of the strokes against the work it costs

| Stroke | Read | Time | Heap | Before the merge |
| --- | --- | --- | --- | --- |
| 20 001 points (one past the cap) | yes | 18 ms | +1.5 MB | refused in constant time |
| 1 001 strokes (one past the cap) | yes | 3 ms | — | refused in constant time |
| 1 000 000 points | yes | **553 ms** | **153 MB** (RSS 381 MB) | refused in constant time |

### The form value named `__proto__`

Checked inside the browser, because the transport of the walk drops an own
`__proto__` key on the way out of the page and would have looked like a loss:

| Step | Own names |
| --- | --- |
| the values of the studio (`Object.create(null)`) | `__proto__`, `constructor`, `toString` |
| `JSON.stringify` → `JSON.parse` | `__proto__`, `constructor`, `toString` |
| `structuredClone` | `__proto__`, `constructor`, `toString` |
| the slot of the browser (IndexedDB) | `__proto__`, `constructor`, `toString` |

The value of `__proto__` survives the whole way. The readers of the values are
prototype-safe (`src/core/formValues.ts`, `src/core/formCalc.ts:279` uses
`Object.defineProperty`). **No finding.**

### The layout, at six windows

The notice over the page and its two buttons were read at
`393 × 852`, `852 × 393`, `820 × 1180`, `1180 × 820`, `1920 × 1080` and
`2560 × 1440`:

| Window | The box of the notice | The buttons | Overflow |
| --- | --- | --- | --- |
| phone, standing | 12…381, 711…804 | 64 × 44 and 44 × 44 | 0 |
| phone, lying | 12…840, 252…345 | 64 × 44 and 44 × 44 | 0 |
| tablet, standing | 12…808, 1039…1132 | 64 × 44 and 44 × 44 | 0 |
| tablet, lying | 361…819, 710…772 | 64 × 44 and 44 × 44 | 0 |
| FHD | 731…1189, 970…1032 | 64 × 44 and 44 × 44 | 0 |
| QHD | 1051…1509, 1330…1392 | 64 × 44 and 44 × 44 | 0 |

No button under 44 px, no box off the window, no horizontal overflow anywhere.
The app is dark only: the body stays `rgb(30, 35, 43)` under a forced light
scheme. A record of another version in the slot is left as it is and the notice
names it: "The work kept from the last session could not be read. It was left
as it is." Throwing the switch off sweeps the slot (no keys left) and the next
start comes back empty.

### OmniParser V2 on the pictures of the walk

OmniParser V2 was run locally on DirectML over the pictures of the walk:

| Picture | Boxes | Texts | Out of frame | Overlaps above 0.45 IoU |
| --- | --- | --- | --- | --- |
| the phone standing | 37 | 19 | 0 | 1 (the same button twice) |
| the phone lying | 28 | 19 | 0 | 0 |
| the desk, restored | 78 | 77 | 0 | 4 (all of them the same button twice) |
| the desk, the export panel | 71 | 72 | 0 | 2 (the same button twice) |

No box leaves the frame, and every overlap above the threshold is the detector
firing twice on one button — no two elements of the page cover each other.

### The documentation against the code

| What the tree says | What the code does |
| --- | --- |
| `docs/SPEC_WALL.md` §2.13 — a value past its cap costs the value and never the record | as written |
| `docs/SPEC_WALL.md` §2.13 — "The signature image of a layer is of a raster type the vault takes […] The export embeds PNG and JPEG only." | as written, and nothing names the image that stays out (#140) |
| `docs/ACCEPTANCE_TESTS.md` `AT-T63` — the work comes back and the notice does not say the record cannot be read | as written; nothing asks whether the exported file carries the image |
| `docs/ACCEPTANCE_TESTS.md` `AT-T64` — the texts are empty, the bookmark is `Untitled`, the layer keeps its place without its strokes | as written; the notice says nothing about the loss (#142) |
| `README.md` — "One value the studio wrote past its cap […] comes back empty on that reload and costs nothing beside it." | as written for a text; the ink, the bookmark and the field are not named |
| `CHANGELOG.md` — the entries of #127, #128 and #131 | honest about the rule; silent about the loss |

## The gates of the tree

| Check | Command | Result |
| --- | --- | --- |
| Types and build | `npm run build` | PASS (`tsc --noEmit` and `vite build`) |
| Unit and config tests | `npm test` | PASS — 255 files, 1 944 passed, 28 skipped |
| Buyer veto walk | `npm run veto` | PASS — 87 of 87 |
| Privacy and CSP probe | `npm run privacy` | PASS — 14 of 14 |
| Docs and video drift | `npm run docs:check-drift` | PASS — `Docs=OK`, all six videos OK |
| Zero-leak (worktree and history) | `npm run hygiene` | PASS |
| Visual baseline | `npm run proof` | The pictures of the tree are the Linux ones; on this Windows node every one of the 23 differs (known #35). The tree was not touched: the run writes into a directory of its own and no baseline was renewed. |

## What was not changed

Nothing of the product. This is an audit: the four findings are filed as
issues (#140, #141, #142, #143) and are left to the work that fixes them. The
probe of the audit and the driver of the walk were removed before the commit.
