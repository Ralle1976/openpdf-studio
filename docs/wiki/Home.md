# OpenPDF Studio — the wiki home

OpenPDF Studio is a **local-first PDF workbench**: a browser-based desk where
a document is loaded into memory, inspected page by page, edited structurally
(page order, rotation, markup, ink) and exported again — without the file
ever leaving the machine. It is a clean-room implementation: the functional
specification in [`SPEC_WALL.md`](../SPEC_WALL.md) is the only permitted
input, and every behaviour is held by a named criterion in
[`ACCEPTANCE_TESTS.md`](../ACCEPTANCE_TESTS.md).

**Live demo: <https://openpdf.ralle1976.cloud/>** — the built bundle of the
tree, served from its own origin. Nothing is installed, nothing is uploaded
and nothing is asked of a host but the page's own: the demo carries the
content-security policy and the worker headers described in
[`SECURITY.md`](../../SECURITY.md), and `npm run live:smoke -- https://openpdf.ralle1976.cloud/`
re-reads the target the way a buyer does before a version is named done.

## The desk, page by page

- **Open** a PDF from disk or by dropping it on the window; a refused file is
  named, not guessed at.
- **Inspect** it: a continuous page canvas, a thumbnail rail, a measure strip
  with the real page geometry (`595 × 842 pt · A4`), the outline of the
  document as a tree, and a find that counts its hits, marks them on the page
  and jumps through them with `F3`.
- **Reorder the pages**: select single pages or ranges, move them as a block,
  drag and drop single or multi-selected pages in the rail, duplicate one into
  a slot of its own, rotate in 90° steps, delete with an undo.
- **Crop** a page to the part the written file keeps (`C` arms the crop tool). A
  crop is a view, not a cut — what lies outside it stays in the file; the tool
  that takes content out is the redaction.
- **Merge** the pages of several documents, **split** one into parts, and
  **extract** a range expression (`1-3, 5, 8-10`, pre-filled from the current
  selection) into its own file.

## The ink of the workbench

- **Markup** that stays editable: highlight, underline, strikeout, box and
  sticky notes with 7 semantic colour presets (`Note`, `Review`, `Approved`,
  `Info`, `Question`, `Urgent`, `Follow-up`), one quad per text line.
- **Burned ink** that becomes page content: free text, a double-bordered framed
  stamp with localized presets (`APPROVED`/`GEPRÜFT`, `AVAILABLE`/`VERFÜGBAR`,
  `DRAFT`/`ENTWURF`, `CONFIDENTIAL`/`VERTRAULICH`, `URGENT`/`EILT`) and optional
  date/reviewer subline, a slanted word across the page, a drawn or typed
  signature, and redaction boxes that take the text underneath them out of the
  file for good.
- A **Bates stamp** with prefix, start number, digits, place on the sheet and
  an optional footer line, over all pages or the selection — the numbers run
  over the stamped pages alone.
- A **watermark** with size, opacity, angle, colour and the pages that carry
  it — all of them, a range, the even or the odd ones.
- Words beyond the Latin alphabet travel with the export: Cyrillic, Greek,
  Chinese and Arabic are drawn from faces the file embeds; an Arabic line is
  shaped and drawn from the right, and a sign no carried font has refuses the
  export and names itself.

## Forms and fields

- **Fill an interactive form**: text fields, checkboxes and dropdowns are
  read, changed and written into the export — flat or still fillable.
- **Flattening is a choice**: with it the fields are baked into the pages and
  can no longer be edited; a value the bake cannot carry honestly stays
  fillable and the report says so.
- **Author fields on a page & reorder tab sequence**: text fields, checkboxes,
  dropdowns, radio groups and signature fields drawn onto a page with the drag
  of a hand stand beside the fields of the source and stay interactive in the
  export; reorder field **tab order** with live 1..N page badges and persisted
  `/AcroForm` + `/Annots` `/Tabs /A` output.
- **Archival PDF/A-1b & PDF/A-2b preflight & export**: run a live 5-point
  preflight check (encryption, metadata/title, embedded fonts, transparency,
  annotations) and export with embedded Noto Sans fonts, XMP `/Metadata`,
  flattened forms and no encryption.
- **Edit existing PDF text inline**: select *Edit Text* on *Home* and click
  any text block to edit wording, size, bold or italic inline; exported pages
  cut original glyphs cleanly and draw crisp vector replacements.
- **Compare PDFs**: inspect two PDF revisions side by side or with a pixel
  difference overlay and clickable per-page diff list.
- **Local OCR**: recognize scanned pages client-side via bundled same-origin
  language packs and export a searchable PDF without network uploads.
- **Examples & Demo Documents**: quick-load 4-page contracts, fillable
  AcroForm certificates, revision pairs and scanned invoices on launch or from
  *Templates*.

## The proofs an export owes

The export refuses rather than write what the user asked to have gone. Four
proofs stand between the click and the file:

1. **The rest-text proof** — the words cut from the page are counted in the
   written file; nothing of the box's text is left in the text layer.
2. **The proof of the picture** — a page the cut cannot follow (a scan, a
   picture under the box, a font the walker cannot measure) is written as its
   picture, and that picture is read box by box before the file is given out:
   a word still readable inside a box refuses the export and names itself, a
   page that cannot be shown to be read refuses the export as inconclusive,
   and the reading happens with no request beyond the page's own origin. The
   engine and its language data (English and German) are files of the same
   origin as the app.
3. **The bake that carries only black** — the box *Black ink only* bakes
   text, stamps, watermarks, signatures and redactions in the one black, and
   the written file is rendered back and measured before it is given out.
4. **The count of what a file hides** — the message after a download says how
   many annotations of the file carry a flag that kept them off the screen,
   and an export asked to strip what is hidden writes a file that carries
   none of them.

## The keeping of unsaved work

- **Opt-in by default**: nothing is stored until the switch *Keep unsaved
  work in this browser* is turned on; a first visitor of the browser stores
  nothing, and a record an older version left behind is thrown away at the
  start instead of being brought back.
- **Where the keeping is on**, a reload brings the documents back as they
  were, on the page the user was on, with a notice; *Discard* closes them
  again.
- **A sealed file waits for its password**: the next start asks for it
  instead of calling the work lost; the session file carries the waiting work
  to another machine — never the password.
- ***Clear all*** closes every document, empties the browser of the whole
  session and throws the switch off, after a question.
- Kept work is not a file: export to save.

## The words of the desk

The switch in the toolbar speaks German or English; the choice is kept in
the browser, and the first start speaks the language of the browser —
English where no language names one.

## What an export cancels — and what still owes a hand

The export run carries a cancel handle: pulling it ends the export — the
proof of the pixels, the verify of the bake and the writing of the bytes end
with it, a run that is pulled leaves nothing in the session, and a run that
ends while a younger one holds the handle leaves the handle alone. The
handle is proved at the state level (`AT-V09`); a control of the panel that
pulls it is still owed, so a user's hand has not reached the cancel yet, and
while an export writes there is no meter of its progress in the panel — the
message after the download names what was written. Both are candidates of
the next wave, not promises of this one.

## The engines

No PDF byte-level parser is written by this project. The workbench builds on
`pdfjs-dist` (rendering, text layer), `@cantoo/pdf-lib` (structural edit,
export, encryption), `@fontsource/*` faces and `tesseract.js` for the proof
of a picture redaction. The table with the licences stands in
[`README.md`](../../README.md); the trust boundary and the reporting path stand
in [`SECURITY.md`](../../SECURITY.md), contributing in
[`CONTRIBUTING.md`](../../CONTRIBUTING.md).

## Running it yourself

```bash
npm install
npm run dev        # the workbench on http://localhost:5173
npm test           # the acceptance suite
npm run build      # typecheck + production bundle
npm run hygiene    # the zero-leak gate over worktree and history
```

The full list of gates and what each of them proves stands in
[`CONTRIBUTING.md`](../../CONTRIBUTING.md); the report of the last run of every
gate stands in [`QA_GATE.md`](../QA_GATE.md), the pictures of the workbench
in [`VISUAL_PROOF.md`](../VISUAL_PROOF.md) and [`visual-proof/`](../visual-proof/).

## Where the words live

| Page | What it holds |
| :--- | :--- |
| [`../README.md`](../../README.md) | What the workbench does, engines, quick start |
| [`../SECURITY.md`](../../SECURITY.md) | The trust boundary, the policy, the demo host, reporting |
| [`../CONTRIBUTING.md`](../../CONTRIBUTING.md) | The rules of a change, the gates, the hygiene gate |
| [`../SPEC_WALL.md`](../SPEC_WALL.md) | The functional specification the code is held to |
| [`../ACCEPTANCE_TESTS.md`](../ACCEPTANCE_TESTS.md) | Every criterion, named and mechanical |
| [`../DESIGN.md`](../../DESIGN.md) | The visual system of the workbench |
| [`../RELEASE_CHECKLIST.md`](../RELEASE_CHECKLIST.md) | The steps of a release |
| [`../ROADMAP.md`](../../ROADMAP.md) | Shipped, candidate, out of scope |
| [`../CHANGELOG.md`](../../CHANGELOG.md) | What each version added |
| [`../VISUAL_PROOF.md`](../VISUAL_PROOF.md) | What the pictures showed |
| [`../LICENSE`](../../LICENSE) | MIT |
