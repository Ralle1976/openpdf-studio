# Roadmap

- **Wave P4 (v0.21.0 — Shipped)**: Organize Pro, 6-slot Header/Footer, Bookmark Outlines Editor, Drawing & Calibrated Measurement, Export Suite + Cancel.
- **Wave P5 (v0.21.0 — Shipped)**: Living Help Center, Standalone `/hilfe.html`, Multi-Page GitHub Wiki, 6 Orus Studio-Voiced DE Videos & Automated Drift Guard.
- **Wave P6 (v0.22.0 — Shipped)**: AcroForm calculation & validation scripts in a sandbox of the workbench's own, word-by-word text compare with a local diff report, and the inspection of PKCS#7 / X.509 signatures with WebCrypto.
- **Wave P7 (v0.23.0 — Shipped)**: The book view — two pages beside each other, the first page alone on request, a fit that takes every spread of the document, `Ctrl+2`.

OpenPDF Studio is a local-first PDF workbench. This file states what is in the
tree, what is a candidate for the next version and what is deliberately out of
scope.

There are no dates here. A version is done when its acceptance criteria in
[`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md) are green — not when a
calendar says so. Nothing on this page is a promise.

## Shipped

| Version | What it added |
| :--- | :--- |
| v0.1 | The workbench: open a PDF, inspect it page by page, select and reorder pages, rotate, duplicate and delete them, undo and redo, export the document, a page range, the selection or the markup sidecar, merge several documents and split one |
| v0.2 | Markup and burned ink: annotations, free text, a framed stamp, a watermark, a drawn or typed signature, redaction boxes that remove the text under them, and search with a hit count and `F3` |
| v0.3 | Interactive forms (read, fill, flatten), Bates numbering, and the outline of a document with a jump to the page |
| v0.4 | The watermark settings (text, size, opacity, angle, colour, page scope), extraction and splitting by a range expression, and the properties of a document |
| v0.5 | Kept work: a document that carries a change is kept in the browser profile and brought back by a reload, on the page the user was on, with a notice; the status bar says whether the work is kept, and the tab asks before unsaved work would be lost |
| v0.6 | The switch of the keeping: *Keep unsaved work in this browser*, on the first screen and at the end of the inspector. Off, nothing is written and the copy in the profile is discarded; the switch outlives a reload and every tab of the origin follows it |
| v0.7 | The language of the workbench: English or German at a switch in the toolbar, kept in the browser, spoken from the first start — beside the cut of the redaction, which takes the words under the box out of the page, and the ink of a foreign alphabet the export draws |
| v0.8 | The fields the workbench authors: a radio group and a signature field drawn onto a page with the drag of a hand — named, laid out and valued in the panel of the form, written into the export as a form the reader can click |
| v0.9 | The faces of the foreign alphabet: a bold face of Noto Sans beside the regular one, so a stamp or a watermark in Cyrillic or Greek keeps the weight it asks for — and both faces cut to the signs the wall promises, refusing the signs outside the cut |
| v0.10 | The faces beyond the Latin cut: an oblique face of Noto Sans beside the two, so a typed signature in a foreign alphabet keeps its slant, and the face of the Chinese alphabet, so a stamp, a watermark, a signature and a value of a form can be written in Chinese — the hanzi of the first level of GB2312, cut to a subset, with the Latin cut beside them. A line of two alphabets is drawn in runs, each with the face of its alphabet |
| v0.11 | The alphabet whose letters join: an Arabic line of ink — a text, a stamp, a watermark, a typed signature — is shaped and drawn glyph by glyph, from the right, with its marks; the file names the shaped glyphs by the letters they stand for, so the words stand in the file the engine reads, and the typed line stands as the actual text of the drawing. A line of two alphabets is drawn with the one face that carries both, and a value of the form in Arabic keeps its text and asks the reader to draw it |
| v0.12 | The form baked field by field: a flattened form carries a value in Arabic, shaped and cut off at its widget, a page names no widget it gave up, a hidden field stays hidden, and a value the export cannot bake stays fillable and is named. The faces of the export travel gzipped inside the bundle — the entry bundle a third smaller — and `npm run live:smoke` asks a live target whether it works |
| v0.13 | The password of a file: an export can be sealed with a password, and a sealed file asks on the screen instead of being refused — a password that does not open the file is said and asked again, the files that wait behind the question follow when it is answered and are opened anyway when it is turned down. Beside it: the value the user typed into a field stands on the page the widget stands on, the redaction is proven on every path that writes a file, and a radio group reads the option every widget of it stands for out of the look of the widget |
| v0.14 | The choice of a radio group travels into the export: the group is written into the form of the exported file with every widget at the place of its source, the word its look spoke as the on state and the choice of the user as the chosen one — a reader reads the choice back, a flattened form bakes the dot of the chosen option, the panel offers the words of the group as a choice, and the report names the choice only when it does not travel |
| v0.15 | The value the page wraps: a typed value of more lines than one breaks at the width of its box — where a word ends, inside a word that is wider — a field that names no size of its own sinks the value until the block of its lines fits, and the paper under a value, a tick or a choice carries the wash of the accent while the box holds it; the file carries the value, not the wash |
| v0.16 | The words that stay while the pictures shrink: from Low up, the panel asks *Keep the words*, and on it the export writes the pictures the pages carry again, smaller, while the pages stay pages — the words stay findable and copyable. A picture the walk cannot write honestly — masked, decoded in the file, behind a predictor, carried by two filters, a fax, a colour space the codec cannot read, a stamp, one that would not grow smaller — stays as it is, and the file never grows by the writing of a picture |
| v0.17 | The three flags that keep a widget off the screen: a box the file marks Invisible, Hidden or NoView is hidden to the workbench — the page writes no typed value into it, the flattening draws nothing for it — and the export keeps the flag that hid it, so a box the document kept off the screen does not come back visible |
| v0.18 | The session that carries the work to another machine: the inspector carries *Save the session* beside the switch of the keeping, and it writes the record of the unsaved work and the file of every document of the record into one envelope named `report-session.opsession`. While no document carries a change, nothing is written. A session file opened on any machine brings the documents back with their work, the active document in front, the settings of the export back with them; a document whose file does not come back whole is lost work, named. The word a file speaks decides over its kind, not its name: a session among the files of a drop brings the work back and the documents around it open as documents, and a file that is too short, another word or version, a lying header, a record of another shape, keys named twice or bytes past the end is refused before any engine sees a byte of it |
| v0.19 | The crop of a page: `C` arms the crop tool, and a drag on a sheet keeps the rectangle it draws — narrowed to the sheet, ignored below 12 pt or over the whole sheet. Every path that writes a PDF carries the box as the crop box, in the user space of the source or in the frame of a page written as its picture; a turned page keeps its turn. A crop is a view, not a cut: the words and the content outside the box stay in the file, the panel says so, and the redaction is the tool that takes content out. The slot carries its crop through undo, redo, a duplicate and the kept record; the bench veils the part the file does not keep, the rail marks the page, and *Reset crop* puts the whole sheet back |
| v0.20 | The work that waits for its password, plus Wave 1 & Wave 2 desktop workbench polish: tabbed Acrobat-style ribbon, inline PDF text editing (*Edit Text*), expanded AcroForm builder (text fields, checkboxes, dropdowns, radio groups, signature fields) with live on-page filling and custom tab order with 1..N badges, visual PDF comparison (*Compare PDFs*), client-side local OCR with searchable PDF export, multi-page demo templates, multi-page thumbnail drag, pre-filled extraction from selection, sticky note colour presets, double-bordered localized stamp presets with date sublines, and PDF/A-1b / PDF/A-2b preflight & XMP archival export |
| v0.21.0 | Wave P4 & P5: Organize Pro, the six-slot header and footer, the bookmark editor, drawing and calibrated measuring, the export suite with cancellation; the living help centre, `/hilfe.html`, the wiki and the video academy with its drift guard |
| v0.22.0 | Forms that calculate: the calculation and validation scripts of a document run in a sandbox of the workbench's own — a subset of the language, read by a parser of its own, stopped at a budget of steps, of depth and of size — and the *Form rules* group names a field that must be filled, a value out of its range, a script that stops and a circle of fields. The compare of two PDFs gains a third way, *Word by word*: every page with its similarity, its passages added, removed or changed, one marked on the sheet, and a report of them as Markdown, JSON or PDF. And the signatures of a document are inspected: the byte range, the digest of the signed bytes, the signature over the signed attributes, the certificates and a time stamp, each *intact*, *broken* or *not checked* with its reason — never *trusted* |
| v0.23.0 | The book view: the pages lie two beside each other as in an open book or one under the other — *Two pages* in the ribbon or `Ctrl+2` — with the first page standing alone on request and a page without a page beside it standing in the middle. A fit takes every spread of the document, whichever page is active: the widest gives the width — both widths with the gap between them — and the tallest page the height, so that no spread makes the canvas scroll sideways. The way of lying and the zoom that fits it are set in one step, and the active page is brought back under the middle. Markup, redaction, form fields and corrections stay on their page, on the left as on the right; a page marked deleted takes no place in a pair |

## Candidates

Every candidate below needs a clean-room specification of its own before it
becomes work. The list is the gap between what the workbench does today and
what the specification names as out of scope — it is not a schedule.

| Candidate | Why it is a candidate | What it would cost |
| :--- | :--- | :--- |
| Print or export to another page format | The export writes PDF, PNG, and JPG only | A layout engine, which is a project of its own |
| The pixel proof of a picture redaction | shipped (`tesseract.js` worker + same-origin `eng`/`deu` data) | Maintained in `src/pdf/ocrVerify.ts` |
| The black-ink-only bake | Blueprint §3: shipped (`Black ink only` + read-back verification) | Maintained in `src/pdf/inkVerify.ts` |
| The hidden-information report or strip | Blueprint §4: shipped (hidden annotation counter + `Sanitize document on export`) | Maintained in `src/pdf/sanitize.ts` & `src/pdf/hiddenFlags.ts` |
| A multi-page side-by-side book view | shipped (Wave P7: two pages beside each other, the cover alone, `Ctrl+2`) | Maintained in `src/core/spread.ts` & `src/ui/ToolbarLayoutGroup.tsx` |

## Not planned

These are the explicit non-goals of the specification. They are listed so that
a pull request that adds them can be discussed on its merits rather than on
whether it is wanted.

| Not planned | Reason |
| :--- | :--- |
| A verdict of trust over a signature, or signing with a certificate | The inspection of a signature (v0.22.0) compares bytes and verifies with the keys the file carries; it asks no trust list and no revocation list and never calls a signer trusted. The workbench writes drawn/typed signatures and signature form fields, not cryptographic PKI certificates |
| Reflowing text | Inline text edits modify targeted runs in place without full-document paragraph reflow |
| Editing XFA forms | Dynamic XFA XML forms remain out of scope; standard AcroForms and PDF/A-1b / PDF/A-2b export are supported |
| Editing the page tree of a tagged PDF | The page order is edited, the tree is not |
| Cloud sync, accounts, real-time collaboration | The document never leaves the machine |
| Batch processing a folder unattended | The workbench is a desk, not a pipeline |

## How a version is made

1. An issue describes the behaviour, in the words of the specification.
2. A pull request implements it and names the issue.
3. The gates in [`CONTRIBUTING.md`](CONTRIBUTING.md) are green.
4. The acceptance criteria in [`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md)
   carry the ID of the new behaviour in the name of the test that proves it.
5. The version is raised in `package.json`, and this table gains a row.
