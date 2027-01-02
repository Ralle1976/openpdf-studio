# OpenPDF Studio

A **local-first PDF workbench**: a browser-based desk where a document is loaded into
memory, inspected page by page, edited structurally (page order, rotation, markup, ink)
and exported again — without the file ever leaving the machine.

Clean-room implementation, built from the functional specification in
[`docs/SPEC_WALL.md`](docs/SPEC_WALL.md) and the acceptance criteria in
[`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md). The visual system lives in
[`DESIGN.md`](DESIGN.md).

## Live demo

**Try it: <https://openpdf.ralle1976.cloud/>** · **Online Help & Video Guides: <https://openpdf.ralle1976.cloud/hilfe.html>** · **Wiki: <https://github.com/Ralle1976/openpdf-studio/wiki>** — the built bundle of this tree,
served from its own origin. There is nothing to install and nothing to sign up
for: a document opened there is read into the tab, edited there and written
back to the disk of the machine it came from. The host carries the
content-security policy and the worker headers described in
[`SECURITY.md`](SECURITY.md), and `npm run live:smoke -- https://openpdf.ralle1976.cloud/`
asks the target, the way a buyer would, whether it works and whether it
carries the build of this tree. The pages of the workbench, each in a few
words of its own, are mapped in [`docs/wiki/Home.md`](docs/wiki/Home.md),
with 6 studio-voiced walkthrough videos in `Help & Videos` (monitored by
`npm run docs:check-drift`).

## What it does

- **Open** a PDF from disk or by dropping it on the window
- **Inspect** it: continuous page canvas, thumbnail rail, measure strip with the real
  page geometry (`595 × 842 pt · A4`)
- **Select and reorder** pages (single, range, toggle, invert, move as a block, single- and multi-page drag and drop in the rail)
- **Duplicate** a page into a slot of its own, so the copy can be turned and marked up
  without touching the original
- **Rotate** pages in 90° steps and **delete** them (undoable)
- **Crop** a page to the part the written file keeps: `C` arms the tool and a drag
  on the sheet frames the box; every export, extract, split, merge and print
  carries it, the bench veils what the file will not keep, the rail marks the
  page, and *Reset crop* puts the whole sheet back. A crop is a view, not a
  cut — what lies outside it stays in the file, and the redaction is the tool
  that takes content out
- **Mark up** pages: highlight, underline, strikeout, box and sticky notes with 7
  semantic colour presets (`Note`, `Review`, `Approved`, `Info`, `Question`, `Urgent`,
  `Follow-up`), with one quad per text line
- **Flatten ink into the page**: free text, double-bordered framed stamps with
  localized workflow presets (`APPROVED`/`GEPRÜFT`, `AVAILABLE`/`VERFÜGBAR`,
  `DRAFT`/`ENTWURF`, `CONFIDENTIAL`/`VERTRAULICH`, `URGENT`/`EILT`) and optional
  date/reviewer sublines, a slanted word across the page, a drawn or typed signature,
  and redaction boxes that take the text underneath them out of the file for good
- **Edit existing PDF text inline**: select *Edit Text* on *Home* and click any
  text block or table cell to edit wording, font size, bold or italic inline; exported
  pages cut the original glyphs cleanly and draw crisp vector replacements with
  automatic background fill
- **Prove a redaction on a picture page**: a page written as its image is read box by
  box before the file is given out — a word still readable inside a box refuses the
  export and is named, and a page that cannot be shown to be read refuses the export as
  inconclusive; the engine and its language data are files of the app's own origin
- **Export in black only**: the box *Black ink only* bakes text, stamps, watermarks,
  signatures and redactions in the one black, and the written file is read back and
  measured before it is given out; the message after a download counts the annotations
  the file hides
- **Find** in the document: the hits are counted, marked on the page and jumped through
  with `F3`
- **Fill an interactive form**: text fields, checkboxes, radio groups and dropdowns are
  read, filled directly on the rendered sheet or in the inspector, and written into the
  export — flat or still fillable; a flattened form carries a value in Arabic into its
  page, shaped, and a field the document hides stays hidden
- **Author fields on a page & control tab order**: draw a **text field**, **checkbox**,
  **dropdown**, **radio group** or **signature field** onto the page with the drag of
  a hand, configure names, options, defaults and required flags in the panel, and
  reorder the AcroForm **tab order** with 1..N page badges and persisted `/AcroForm` +
  `/Annots` `/Tabs /A` output
- **Compare PDFs**: inspect two PDF revisions side by side, as a pixel difference
  overlay or **word by word** — each page with its similarity, the passages marked as
  added, removed or changed, a chosen passage marked on the sheet, and a diff report
  exported locally as Markdown, JSON or PDF
- **Run the scripts of a form**: the calculation scripts a document carries
  (`AFSimple_Calculate`, `AFNumber_Format`, arithmetic over other fields, …) run as a
  field is filled and once more for the export, in a sandbox of the workbench's own that
  knows a subset of the language and refuses the rest before a statement runs — no
  `eval`; a field that must be filled, a value outside its range or a script that stops
  is named in the *Form rules* group
- **Inspect signatures**: the `/ByteRange` and `/Contents` of every signature are read,
  the digest of the signed bytes is computed and the signature is verified with the key
  of the certificate in the file, through WebCrypto and without a request — reported as
  *intact*, *broken* or *not checked* with its reason, and never as *trusted*
- **Local offline OCR**: recognize text on the pages the workbench shows — a deleted
  page is left out and a word under a redaction box is not read — client-side via
  bundled same-origin `tesseract.js` language packs (`eng` + `deu`) and download or
  open a searchable PDF without uploading any page
- **Examples & Demo Documents**: quick-load multi-page contracts, fillable AcroForm
  certificates, revision pairs and scanned invoices from the start screen or *Templates*
- **Archival PDF/A-1b & PDF/A-2b preflight & export**: check encryption, metadata,
  embedded fonts, transparency and annotations in real time before exporting with
  uncompressed XMP `/Metadata` (`pdfaid:part` / `pdfaid:conformance`), unconditionally
  embedded Noto Sans fonts and flattened forms
- **Number the pages with a Bates stamp**: prefix, start number, digits, place on the
  sheet and an optional footer line, on all pages or on the selection
- **Follow the bookmarks**: the outline of the document is shown as a tree, a bookmark
  jumps to its page
- **Read two pages beside each other**: *Two pages* on *Home* or `Ctrl+2` lays the
  pages out as in an open book, with the first page standing alone as the cover on
  request and a page without a page beside it in the middle; a fit takes the spread,
  the active page stays under the middle, and markup, redaction, form fields and
  corrections land on the page they are drawn on — the left as on the right
- **Merge** pages of several documents and **split** a document into parts; a merge
  carries the header and footer, the file name, the date line and the bookmarks of
  every document the way the export of one document does
- **Watermark** the exported pages: free text, size, opacity, angle, colour and the pages
  that carry the mark — all of them, a range of them, only the even or only the odd ones
- **Write ink beyond the Latin alphabet**: burned words, watermarks, Bates prefixes and
  form values in Cyrillic, Greek, Chinese or Arabic are drawn from faces the export
  embeds — a stamp or a watermark keeps the bold weight it asks for, a typed signature
  keeps its slant, and an Arabic line is shaped and drawn from the right with its marks;
  a sign no carried font has refuses the export and names itself
- **Extract** the pages of a range expression (`1-3, 5, 8-10`, pre-filled from the
  current rail selection) into one file, or **split** the document into one file per
  range
- **Edit the properties** of the document: title, author, subject and keywords are read
  from the file, changed in the inspector and written into the export — and one button
  strips them all
- **Export** the working document, a page range (`1-3, 5`), the selection or a JSON
  markup sidecar
- **Keep** the unsaved work in the browser — opt-in: nothing is stored until the
  switch *Keep unsaved work in this browser* is turned on; a reload then brings
  the documents back as they were, on the page the user was on, with a notice —
  *Discard* closes them again, and *Clear all* closes every document and empties
  the browser at one click
- **Open a sealed file** with the password it asks for, and **keep the work on
  it**: the next start asks for the password of the work instead of calling it
  lost, a refusal keeps it waiting, the notice says where it stands and offers
  *Enter password* and *Discard*, and the session file carries the waiting work
  to another machine — never the password
- **Speak German or English**: the switch in the toolbar turns the words of the
  workbench; the choice is kept in the browser, and the first start speaks the
  language of the browser — English where no language names one

Unsaved work is kept in the browser profile only where the keeping was turned on —
a write to the disk of the user, like the export, and a choice the user makes: a
first visitor of the browser stores nothing, and a record left behind by an older
version is thrown away at the start instead of being brought back. Where the
keeping is on, a reload brings the documents back with their pages, ink, form values
and properties and says so in a notice. One value the studio wrote past its cap — a
text past 65 536 characters, far past what its field is made for — comes back empty
on that reload and costs nothing beside it. The status bar says whether the work is
kept; where the browser cannot keep it, the tab asks before it is left. Kept work
is not a file: export to save. The switch *Keep unsaved work in this browser* — on
the first screen and at the end of the inspector — throws the keeping off again: a
question comes first, nothing is written then, the copy in the profile is discarded,
and a reload loses the unsaved work again. *Clear all* — in the toolbar, where a
document is open or the browser holds a kept copy — closes every document, empties
the browser of the whole session and throws the switch off: after the question, the
first screen says that nothing is kept.

Work kept on a file that opens only with its password waits for it. The record holds
no password, so the next start asks for the word, one sealed file after the other; a
question turned down loses nothing, and the notice names the file whose work is still
kept in this browser. The password that opens the file brings the work back, unsaved
as it was kept; the session file carries the waiting work with its sealed file, and
the machine that reads it asks as this one does.

## The two kinds of ink

| | Annotation | Burned ink |
| :--- | :--- | :--- |
| Stored as | a PDF annotation | page content |
| Editable afterwards | yes | no — it is part of the page |
| Use it for | comments, highlights | notes, stamps, watermarks, signatures, redactions |

A redaction is the strictest case: the words below the box are cut out of the page, so
the text below the box is not covered — it is gone. The page keeps the words beside the
box. Words drawn in a composite font (the CJK scripts among them) are measured the way
their file measures itself, through the CMap and the widths of the font. A page the cut
cannot follow (a picture under the box, a font the walker cannot measure) is written as
an image instead, and the words under the box are gone from that image as well.

Before such a page is given out, a reading in the browser checks the picture box by
box. A word still readable inside a box refuses the export and is named; a page that
cannot be shown to be read anywhere — beside the boxes, or in one look at the whole
page — refuses the export as inconclusive, so no page is written on a guess. The
engine that reads and its language data (English and German) are files of the same
origin as the app: nothing of the page leaves the machine.

A crop is the other trade: it frames the page a reader shows and leaves every word
in the file. The written page carries a smaller crop box — the sheet, its turn and
its words are untouched — so a page that has to lose its content keeps the redaction
as its tool, not the crop.

## The form and the stamp

A document that carries an AcroForm keeps its form in the export: the values the user
entered are written into the fields, so the exported file stays fillable. **Flattening**
is a choice — with it the fields are baked into the pages and can no longer be edited.
The baking goes field by field: the look of every widget is drawn where the widget stood
and the widget itself leaves the page; a value in Arabic, which has no look because its
line is shaped, is drawn as ink from the right edge of its widget; a hidden field leaves
nothing on the page. A value the export cannot bake — one of more lines than one —
stays fillable, and the report of the export says so. On the page of the workbench, a
value the user typed stands in the box of its widget: a value of more lines than one
wraps at the width of the box, a field that names no size of its own sinks the value
until the block fits, and the paper under a value, a tick or a choice is washed with
the accent of the workbench — the wash is the screen's own; the file carries the value,
not the wash.

Fields of the workbench's own sit beside the fields of the source: text fields,
checkboxes, dropdowns, radio groups and signature fields drawn onto a page are written
into the export as fields of the form — fillable, clickable, signable, tab-ordered, and
closed by flattening like the rest. A redaction drawn over a field takes it off the
page, and the losses of the export name it.

A Bates stamp is burned ink like every other mark: prefix, number, place on the sheet.
The numbers run over the stamped pages alone, so a set of pages pulled out of a file is
numbered on its own.

## Engines

| Concern | Engine | License |
| :--- | :--- | :--- |
| Page rendering, text layer | `pdfjs-dist` | Apache-2.0 |
| Structural edit, export, annotations, encryption | `@cantoo/pdf-lib` | MIT |
| Local font delivery | `@fontsource/*` (IBM Plex Sans Variable, IBM Plex Mono; license text in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)) | OFL-1.1 |
| Ink of the export | `@cantoo/fontkit` + Noto Sans Regular, Bold, Italic and SC, and OpenPDF Arabic (vendored in `src/pdf/fonts/`, gzipped in the bundle) | MIT + OFL-1.1 |
| The proof of a picture redaction | `tesseract.js` — LSTM-only cores and the fast language data of English and German, files of the origin under `public/ocr/` (`NOTICE.md` there) | Apache-2.0 |

No PDF byte-level parser is written by this project — the project writes document
models and orchestration, not format internals.

## Quick start

```bash
npm install
npm run dev        # the workbench on http://localhost:5173
npm test           # the acceptance suite
npm run build      # typecheck + production bundle
npm run hygiene    # the zero-leak gate over worktree and history
npm run proof      # the visual proof: the pictures of the tree are the ones of the run
npm run veto       # the walk of the buyer veto against the built bundle
npm run live:smoke -- <address>   # a live target, asked whether it works
npm run wiki:publish   # the pages of docs/wiki into the wiki repository of GitHub
```

`npm run proof` needs a browser of Playwright (`npx playwright install chromium`)
and starts a preview server on a port the system gives it while it runs. It
writes its pictures into a scratch directory and leaves the tree clean;
`npm run proof:commit` renews the pictures of the platform directory
`docs/visual-proof/<linux|windows|macos>/`: a run reads and writes the pictures
of its own platform, because the rasteriser under the browser draws the same
letterforms with a different weight from one operating system to the next.

`npm run live:smoke` needs the same browser and takes the address of a target. It
opens the target the way a buyer does, opens a document in it, writes the document
out and reads it, and names the build the target carries beside the build of this
tree. It changes nothing on the target; `--expect-this-build` makes a target on an
older tree fail the run.

The faces of the export travel gzipped inside the bundle, so the workbench takes a
browser that can unpack a gzip stream in the page: Chrome 80, Firefox 113, Safari
16.4 or newer. An older browser refuses the export with a word about it.

`npm run wiki:publish` writes the pages of `docs/wiki/` into the wiki repository
of the project on GitHub — `<repository>.wiki.git` — so the handbook stands beside
the code, where a reader finds it. GitHub makes that repository with the first
page, and the first page is written in the web interface: a wiki that has none
yet answers a push with "Repository not found", and the run answers that with
the one address that opens the form of the first page. `npm run wiki:publish --
--open` does the rest in one run: the page stands on the clipboard, the form
opens in the browser of the machine, and the run waits until the page is saved
— up to ten minutes, or as long as `--wait=<seconds>` says, up to an hour — and
mirrors every page of the tree by itself from there on. A flag the run does not
know ends it with the code 1. `npm run wiki:publish:check` looks at
the wiki and writes nothing: it ends with the code 1 when the wiki carries
other pages than the tree, and with the code 0 when it carries the same ones.

## Layout

```
src/core     framework-free domain model: ranges, selection, markup geometry, page
             frames, burned ink, forms, Bates numbering, outline, search, zoom
src/pdf      the engines: loading and error mapping, export, rendering, form read and
             write, sidecar, raster
src/state    the session: reducer, commands, selectors, delivery
src/ui       the workbench: toolbar, rail, canvas, overlay, inspector, panels, dialogs
tests        the acceptance suite, one file per area
scripts      the zero-leak gate, the visual proof, the walk of the buyer veto, the
             smoke of a live target and the publisher of the wiki
```

The core layer knows neither a canvas nor a PDF file, so it is unit-testable without a
DOM.

## Verification

| Gate | Command |
| :--- | :--- |
| Types | `npm run typecheck` |
| Tests | `npm test` |
| Build | `npm run build` |
| Hygiene | `npm run hygiene` |
| Visual proof | `npm run proof` |
| Buyer veto | `npm run veto` |
| Privacy | `npm run privacy` |
| Live smoke | `npm run live:smoke -- <address>` |
| Wiki sync | `npm run wiki:publish:check` |

The visual proof builds the bundle, serves it with `vite preview`, measures the first
screen at the desk and on a phone, opens a generated document in the workbench, places a
signature and a note on the page, reloads the page and compares what comes back with
what stood there, throws the switch of the keeping and finds the copy gone from the
browser, and writes twenty-three screenshots into
[`docs/visual-proof/`](docs/visual-proof/): the first screen, the workbench as a document
opens it, the desk at 1440 px, half of a wide screen, a tablet in portrait, a phone at
390 px, the extract dialog, the watermark, the properties, the fields of the form, a
refused file, the work a reload brings back, and the work kept on a sealed file — its
question and its notice at the desk, in a laptop window, in a small landscape window and
on a phone — and the report of a sealed export at the desk and on a phone. Before a
shot the layout is measured; what the pictures showed is in [`docs/VISUAL_PROOF.md`](docs/VISUAL_PROOF.md).

The zero-leak gate runs in CI on every push and every pull request, the dependencies are
audited after the install, and CodeQL reads the code on every push, every pull request
and every week.

The acceptance ledger lives in [`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md) and the release gates in [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md).

## Releasing

[`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md) names the gates that
run before a version is tagged, the steps of the release and the limits that
are known and accepted. [`CHANGELOG.md`](CHANGELOG.md) records what each
version added.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for DCO sign-off (`git commit -s`), issue-first
workflow, and verification gates.

## Roadmap

[ROADMAP.md](ROADMAP.md) lists what is shipped, what is a candidate for the next version
and what is deliberately out of scope. It carries no dates.

## Security

See [SECURITY.md](SECURITY.md) for the trust boundary, the supported versions and
vulnerability reporting instructions.

## License

MIT — see [LICENSE](LICENSE).
