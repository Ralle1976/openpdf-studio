# SPEC_WALL — OpenPDF Studio

> **Wall notice.** This document is the *only* permitted input across the clean-room wall.
> It describes **what the product does**, never how a reference implementation does it.
> No proprietary source, decompiled output, binary, trademark, brand name, icon set or
> copy string from any third-party product may be referenced here or in derived work.

## 1. Product definition

OpenPDF Studio is a **local-first PDF workbench**: a browser-based desk where a document
is loaded into memory, inspected page by page, edited structurally (page order, rotation,
markup) and exported again — without the file ever leaving the machine.

The product is a *workbench*, not a viewer: the single organising idea is a
**three-column working surface** (page rail → canvas → inspector) where every action has a
visible place, a keyboard shortcut, and an undoable state change.

### 1.1 Scope (v0.6)

| In scope | Out of scope (explicit non-goals) |
| :--- | :--- |
| Open a PDF from disk or drag-and-drop | Editing text content inside the content stream |
| Render pages to a canvas (multi-page, continuous) | OCR of a scanned page (a page without a text layer stays a picture; the engine of §2.6 reads a picture only to refuse an export and gives no page a text layer) |
| **Select, highlight and copy the text of a page; open the links of a page** | |
| Page thumbnail rail with page navigation | Trusting a signer, or asking a revocation list or an OCSP responder (§11.3) |
| Select pages (single, range, add/remove, invert) | Creating forms from scratch |
| Reorder pages by drag and by button | Reflowing text |
| Duplicate pages as independent page slots | Editing PDF/A, XFA or encryption parameters |
| Rotate pages in 90° steps | Cloud sync / accounts |
| **Crop a page to the part the written file keeps** | Batch processing a folder unattended |
| Mark up: highlight, underline, strikeout, box, sticky note | Batch processing a folder unattended |
| **Flatten ink into the page: free text, stamp, slanted text, signature** | Real-time collaboration |
| **Redaction boxes that take the text below them out of the file** | Editing the page tree of a tagged PDF |
| **Find in the document, count the hits, jump between them** | Cross-document reordering without the queue |
| Merge pages from several documents into one output | Changing the flags of a field beyond its value |
| Split a document into page-range groups | |
| Export a page range of the working document | |
| Export the working document back to `.pdf` | |
| Export the annotation sidecar as `.json` | |
| **Read an interactive form and fill its fields** | |
| **Flatten the form into the pages on export** | |
| **Stamp the pages with a Bates number** | |
| **Show the outline of a document and jump to a bookmark** | |
| **Watermark the exported pages** | |
| **Extract pages by a range expression** | |
| **Split a document into one file per page range** | |
| **Read, change and strip the properties of a document** | |
| **Keep the unsaved work in the browser and bring it back after a reload** | |
| **Keep the work on a sealed file: it waits for the password and comes back with it** | |
| **Turn the keeping off, and discard what it kept** | |
| **Print the working document** | |
| **Make an export smaller with a compression preset** | |
| **Export the pages as PNG or JPG pictures** | |
| **Build a document: a sample, a blank sheet, or images as pages** | |
| **Draw the ink of the workbench in the Chinese alphabet** | |
| **Prove a page that was written as its picture: a word still readable inside a redaction box refuses the export** | |
| **Bake every ink in black only, measured on the written file** | |
| **Say how many hidden annotations an export carries** | |
| **Calculate and validate the fields of a form by the scripts it carries, inside a sandbox (§11)** | |
| **Compare the words of two documents page by page and export the diff report (§11)** | |
| **Inspect the signatures of a document: byte range, digest, certificate, time stamp (§11)** | |

### 1.2 Engines (OSS reuse, never hand-rolled parsers)

| Concern | Engine | License |
| :--- | :--- | :--- |
| Page rendering, text layer extraction | `pdfjs-dist` | Apache-2.0 |
| Structural edit: merge / split / rotate / page order / annotations | `pdf-lib` | MIT |
| Local font delivery | `@fontsource/*` | OFL-1.1 |
| Reading a picture for the proof of a redaction (§2.6) | `tesseract.js` — its worker, its core and its language data as files of the origin | Apache-2.0 |
| The digest and the verification of a CMS signature (§11) | `WebCrypto` of the browser; the DER bytes of the certificate and of the signature are read by the workbench's own reader (`src/pdf/der.ts`, `src/pdf/cmsRead.ts`) — no library is added for it | part of the platform |

No PDF byte-level parser is written by this project. The project writes *document models*
and *orchestration*, not format internals. The script a form carries is not handed to an
engine either: a stated subset of JavaScript runs in the sandbox of §11.1 and nothing
else runs.

## 2. Domain model

### 2.1 Document

```
Document
  id            string        stable in-session handle
  name          string        original file name (display only)
  sizeBytes     number
  pageCount     number
  pages         Page[]        ordered, index === page number (0-based)
  dirty         boolean       unsaved markup or structural edits exist
```

### 2.2 Page

```
Page
  slotId         string        unique handle of the page slot
  index          number        0-based position of the page inside its Document
  number         number        1-based label shown to the user
  sourceIndex    number        0-based index of the page inside the source file
  rotation       0 | 90 | 180 | 270    accumulated clockwise rotation
  deleted        boolean       marked for removal, still listed until applied
  markups        Markup[]
  burns          BurnLayer[]
```

A page's `number` is its **original** number in the source file and never changes when the
page is reordered — reordering changes `index`, not `number`. This keeps merge/split
bookmarks meaningful.

The **page slot** is the unit of work: a duplicated page is a second slot that points at the
same page of the source file. A slot carries its own rotation, its own markups and its own
burned ink, so a duplicate can be changed without touching its original.

### 2.3 Markup

```
Markup
  id            string
  kind          'highlight' | 'underline' | 'strikeout' | 'box' | 'note'
  pageIndex     number
  rect          Rect          in PDF user space of the *rendered* page
  color         string        #rrggbb, palette token
  opacity       number        0..1, default 1
  text          string        note body (kind = 'note')
  author        string        attribution shown in the note bubble
  quads         Quad[]        computed from the text layer when available
```

`Rect` = `{ x, y, width, height }` in **PDF user space** of the page: points, origin
bottom-left, y pointing up. This is the space the PDF format itself uses, so an export
never has to guess. The canvas converts to screen space through the pdf.js viewport when
it draws the overlay.

`Quad` = `{ x1, y1, x2, y2 }` — the corners of one text line segment, in the same
top-left-origin space.

### 2.4 Page selection

```
PageSelection
  docId         string
  indexes       number[]      sorted, ascending, unique
```

A selection always belongs to exactly one document. Multi-document work is expressed by
the **merge queue** (see §4.4), not by a cross-document selection.

### 2.5 Merge queue

```
MergeQueue
  entries       MergeEntry[]
MergeEntry
  docId         string
  pageIndexes   number[]      pages taken from that document, in output order
```

### 2.6 Burned ink

```
BurnLayer
  id            string
  kind          'text' | 'stamp' | 'watermark' | 'signature' | 'redaction'
  pageId        string        the page slot the layer belongs to
  rect          Rect          in PDF user space of the page
  text          string        body of a text, stamp, watermark or typed signature
  color         string        #rrggbb
  fontSize      number        in points
  opacity       number        0..1
  angle         number        direction of the text in user space, degrees counter-clockwise
  strokes       Point[][]     handwritten strokes in user space, one polyline per pen stroke
  author        string        attribution of a signature
```

A burned layer is **ink**: it becomes part of the page and cannot be switched off in a
reader. Its geometry lives in PDF user space, so a page that is turned afterwards carries
its ink with it, the way ink on paper behaves.

A **redaction** is a burned layer of its own kind. A redaction that only paints a box over
the text is a hiding place, not a redaction — the text would still be in the file. A page
that carries a redaction therefore **loses the words under its box** on export: they are
cut out of the content stream of the page, and the page stays a page with the rest of its
words. What lies under the box is gone from the file, and what stands beside it is still
there — with one limit measured by the P2 Stage-2 review: the cut takes a whole string
when any of it touches the box, and half an em past a string besides, so a word that
shares a string with the redacted words, or stands closer than that to the box, goes
with them (default permission policy in [`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md)). The two producer patterns were open gaps (veto C14/C15): a
line written as consecutive `Tj`/`TJ` runs, and a form XObject that shows text with the
caller's `Tf`, are measured at the wrong origin, and a word could survive under the box
while the cut reports success. `AT-P2-B19`/`B20` closed them: both rows stand proven in
the ledger (`docs/ACCEPTANCE_TESTS.md`), and the blueprint's runtime read-back (B1) is what
stands over them. The rule holds on **every path that writes a file** — the export of the document, of
a selection, of a range, the extract, the split, the merge and an export with the form
flattened (`AT-X70`) — and the test that proves it reads the text layer of each written
page back with the engine of the reader.

A page the cut cannot follow — a picture under the box, a Type 0 font whose CMap the
walker does not carry or that writes down the page instead of along it — falls back to the
picture of the page: it is rendered to an image with the boxes painted into it, and the
image replaces the page content. What is left is a picture; there is no text underneath it
any more. The box is painted **at whole pixels**: a rectangle painted at the fraction of a
pixel covers its edges only in part, and the page shows through the rest of the pixel —
readable again under contrast. The sides of the box step out to the pixels they touch, so
nothing under the box shows (`AT-X92`), and the gate reads the pixels of the written file
back: every pixel under the box is the ink of the box, and the ink beside the box is the
page still (`AT-X93`).

A **composite font** is measured where its file measures itself: the CMap of the font cuts
the bytes of a string into codes, the codes are named to CIDs, and the widths of those
CIDs are read from the /W array of the descendant font, with the /DW of the font for the
codes it does not name. The named CMap Identity-H is carried; an embedded CMap is read
from its codespaces, its CID ranges and characters, and its /UseCMap. A byte run no
codespace names, a /W the walker cannot read, a named CMap the file does not carry and
vertical writing are refused to the picture. An encoding that renames glyphs through
/Differences is measured by the widths of the file when it names a /Widths array, and by
the widest glyph of the font for the renamed codes when only the metrics of a standard
font stand behind it; a renaming whose widths nothing describes is refused.

The **ink of the workbench itself** is drawn with the standard fonts of the format, whose
encoding carries the Latin alphabet and a handful of its marks. Ink that reaches past
that wall — Cyrillic, Greek — is drawn with **Noto Sans**, which the export embeds as a
subset, so the file only carries the glyphs it really draws: a burned word, a watermark,
a Bates prefix and the value of a field of the form are all asked. The carried faces are
cut to the signs the workbench promises — the Latin alphabet and its extensions,
monotonic Greek, Cyrillic with its combining marks, and the punctuation, currency and
letterlike signs beside them; IPA, polytonic Greek, Latin Extended Additional and the
historic Cyrillic ranges lie outside the promise, and a sign there refuses the export
with the sign named, the way a sign of an alphabet no face carries does. A regular and a
**bold** face travel beside each other, and a stamp or a watermark in a foreign alphabet
is drawn by the face of its weight; a sign only the regular face carries draws with the
regular face. A sign neither the standard fonts nor the carried faces accept refuses the
export before anything is written, and the export names the sign and its place in
Unicode — a file that silently draws an empty box where a word was written would lie
about what it carries.

Beside the two faces of the Latin alphabet a third travels now: the **oblique** face, so
a typed signature in a foreign alphabet keeps the slant it asks for. An alphabet that
carries one face alone — the Chinese — draws with it whatever weight is asked of it: the
weight yields to the word, never the word to a hole.

The **Chinese alphabet** has a face of its own, **Noto Sans SC**, cut to the 3,755 hanzi
of the first level of GB2312 — the characters that carry almost every word of a modern
Chinese text — beside the punctuation and the fullwidth forms of the Chinese blocks.
The face carries the Latin cut beside them, so a value of a form that mixes a Chinese
word with a number is drawn with one face. The kana, the hangul and the hanzi outside
the first level lie outside the promise: a sign there refuses the export with the sign
named, the way a sign of the Latin cut does.

The **Arabic alphabet** has a face of its own, **OpenPDF Arabic** — the cut of IBM Plex
Sans Arabic under the name the workbench gives it, for the licence of the face keeps the
name "Plex" to its maker. Its letters join their neighbours, so no run of glyphs of the
format draws them: the export shapes a line first, glyph by glyph, and sets every glyph
where the shaping says. The line runs from the right where its first letter belongs to
the alphabet, a number keeps the order of its digits, and a bracket opens towards what it
holds. The text of the file names the shaped glyphs by the letters they stand for — a
glyph of two letters names them in the order they are read — and the typed line, marks
included, stands as the **actual text** of the drawing, so a reader that honours it
copies the word as it was written (`AT-X58` … `AT-X60`). A mark names its own sign; a
reader speaks the marks of a word in their canonical order, not in the order a hand typed
them.

The face travels whole, because the engine of the export cannot cut a cut of it — a file
written from such a cut draws nothing at all — and the export cuts the whole face to the
glyphs it draws, so a written file stays small. Its Latin signs travel beside the Arabic
ones, so a line of the two alphabets is drawn with one face (`AT-X59`). The value of a
form whose line joins is left to the reader (`AT-X61`): the look of a widget is one run
of glyphs, and a shaped line is not one run — the value keeps its text and the form asks
the reader to draw it. Under flattening the workbench draws the line itself, shaped,
where the widget stood (§4.13, `AT-X62`).

The carried faces are the better part of what the workbench ships, and a font gzips to a
little over half of itself. So they travel **gzipped, in a chunk of their own**: the build
packs every face into that chunk as a data URL of its gzipped bytes, the page does not name
the chunk at its load, and the browser unpacks a face when the export first asks for it
(`src/pdf/packed.ts`). The entry bundle went from 3.72 MB to 2.31 MB when the faces were
packed, and from 2.82 MB to 0.97 MB — from 1.69 MB to 0.30 MB gzipped — when they moved
into their own chunk: on a phone on a line of 1.6 Mbit/s with a processor four times slower,
the first screen went from 12.5 s to 5.5 s (`AT-U157`). No request leaves the tab
(`AT-U06`). A browser without the unpacker, a face that arrived damaged, or a chunk of the
faces that did not arrive — the line went away, or the site was built anew while the tab
stood open — refuses the export with a word about what mends it: a file written without
its face would draw a hole where a word stood (`AT-X68`, `AT-X69`). The browsers that can unpack are named in
§8.

A line of ink is drawn with **one** face: the standard font of the weight, when it
carries every sign of the line, and otherwise a carried face that carries every sign of
it — the families the signs ask for are tried in the order the signs stand, and the face
of the weight that alphabet carries is taken. A line of two alphabets keeps one typeface
and stays one text in the file. A line no carried face carries refuses the export with
the sign named, the way a sign of the Latin cut does.

What lies under the box goes with it in every form: an annotation of the source under the
box is removed, a markup of the workbench under the box is not written, and the value of a
field of the form whose widget lies under the box is not written either. The field keeps
its place and stands empty.

Five things this paragraph promises that the file did not keep (veto C6 and C21 of the P2
blueprint review): the words of a note survive through a popup or a reply outside the box,
a choice field keeps its list of options, a thumbnail or private data of the page travels
with a redacted page, a hidden layer is shown in the written file, and a field's own
name is not cleared with its value. Four of them are closed: the P2 blueprint's rows
`AT-P2-B10`–`B13` and `B14` stand proven in the ledger (`docs/ACCEPTANCE_TESTS.md`), and
`AT-P2-B11` decides the name.

A font whose widths name a number below zero is not measured: in the `/W` array or the
default width `/DW` of a composite font, or in the `/Widths` of a simple font. A glyph that
steps back moves the line away from where the band of its run lies, and a cut that measured
it would leave the word beside the box. A page with a box over the words of such a font is
written as its picture, the way a page with a pattern is (`AT-T80`, `AT-T81`); a width of
zero is the width it is.

A form that is drawn with a matrix of its own is measured where the page shows it, so the
words of a form stand where the box can reach them. A page whose resources carry a
**pattern** that draws words is refused: the walk does not follow a pattern, and the
picture of the page hides the words it would have left behind. The resources of a form
are read as resources of the page, and a pattern that travels another way — inside the
graphics state of a stroke, in a form or a pattern of its own — is refused all the same
(`AT-X105`). A page that draws **one form more than once** is refused as soon as a box
touches the words of the form: the words of a form are one stream for every drawing, and
a cut per drawing would leave the word of the first drawing under its box, or take the
word of a drawing the box does not cover (`AT-X104`).

The picture is all the exported page is. The page is made anew and takes nothing from the
page it was made of — not its content, not its fonts, not its links and notes, not its form
fields. What was a link or a field on that page is pixels now.

A page too large for the canvas of the browser is rendered with fewer pixels, in the same
proportions. The sheet it stands for keeps its size in points; only the picture gets
smaller, so that a redaction of a very large page still works and does not take the tab
down with it.

**The proof of the picture.** A page that is written as its picture is read before the file
is given out. The picture the page is made of is read — the same pixels the written page
carries, at the scale the canvas granted — and an engine on the origin of the workbench
(`tesseract.js`, §1.2) reads every box alone. A word it believes inside a box refuses the
export and names the word (`AT-V03`). That the engine reads this page at all is shown by
what it reads **beside** the boxes: a word outside every box in the band around one box is
enough, and a page where no band reads gets one look at the whole page. A page that cannot
be shown to be read anywhere is **inconclusive** and is refused all the same — never waved
through (`AT-V02`). A page may take twenty seconds, the start of the engine thirty; what
overruns is refused by name (`AT-V06`, `AT-V08`). An engine that does not start, or language
data that did not arrive whole, refuses the export by name, and so does an export that has
no proof to run (`AT-V04`). A cancel ends the proof, its engine and the export, and nothing
is written (`AT-V09`). The message after the download names every page that was read back,
and at what scale (`AT-V01`, `AT-V07`). The reading gives the page no text layer: it stays a
picture (§1.1).

**Black ink only.** An export can be asked to bake every layer in the one black: text,
stamp, watermark and signature are written `#000000`, and a redaction is black by
definition. A layer the user asked for translucent stays translucent — in black — and the
message after the download says how many (`AT-L02`). Before the file is given out the
**written** file is rendered back and measured (`AT-L01`): the interior of every redaction
fill — eight points inside its edge, a sample every six points — and every stroke of an
opaque signature must be black, with the tolerance of a JPEG where the page was written as
a JPEG picture (`AT-L03`) and nearly none where the page stayed a page. A fill that did not
survive the crop or the edge band is refused by name and never skipped. Text, stamps and
watermarks are made black and are not measured. Without a verifier the option refuses
(`AT-L04`).

**What the file hides.** An export counts the annotations that the flags of §2.7 keep off
the screen — Invisible, Hidden, NoView — in the file it wrote, and the message after the
download says how many (`AT-G01`). They are not removed: the file says what the source
said. A caller of the export can ask for the strip (`AT-G02`), and a hidden signature field
is stripped without anything being signed (`AT-G03`); the panel of the workbench offers no
switch for it — whether it does is the owner's decision.

### 2.7 Interactive form

```
FormField
  name          string          the fully qualified name of the field
  kind          'text' | 'checkbox' | 'dropdown' | 'optionlist' | 'radio' | 'button' | 'signature'
  value         string          the value the document carries
  options       string[]        the options of a choice field
  readOnly      boolean
  required      boolean
  multiline     boolean
  maxLength     number | null
  fontSize      number | null   the size of the default appearance
  script        FormScripts?    the scripts the field carries (§11); left out when it carries none
  widgets       FormWidget[]
FormScripts
  calculate     string          /AA/C
  validate      string          /AA/V
  format        string          /AA/F
  keystroke     string          /AA/K, read and never run
FormWidget
  pageIndex     number          the source page, -1 when it cannot be resolved
  rect          Rect            in PDF user space of the page
  annotIndex    number          the place of the widget in the annotations of its page
  hidden        boolean         the document keeps the widget off the screen — Invisible, Hidden or NoView
  hideFlags     number?         the hiding flags the file wrote: 1 Invisible, 2 Hidden, 32 NoView; left out when the widget hides nothing
  tint          {r,g,b}?        the background the mark names (/MK /BG); left out when the file names none
FormValues
  <field name>  string          the values the user entered
```

The values the user enters live in the document, not in the field: the field carries what
the file says, the document carries what the user changed. A field the user has not
touched therefore shows the value of the document.

### 2.8 Bates numbering

```
BatesConfig
  prefix        string          the text in front of the number
  start         number          the number of the first stamped page
  digits        number          how many digits the number has
  position      'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'
  footer        string          a second line below the number
  fontSize      number
  footerSize    number
  color         string          #rrggbb
```

The numbers run over the **stamped** pages in the order of the export, so a set of pages
pulled out of a file is numbered on its own.

### 2.9 Outline

```
OutlineEntry
  id            string          a handle of the session
  title         string
  pageIndex     number | null   the source page the bookmark points at
  children      OutlineEntry[]
```

A bookmark whose destination cannot be resolved stays visible, but it points nowhere and
cannot be opened.

### 2.10 Watermark (v0.4)

```
WatermarkConfig
  text          string          the words of the mark
  fontSize      number          in points
  opacity       number          0..1
  angle         number          degrees counter-clockwise, as the reader sees it
  color         string          #rrggbb
  scope         'all' | 'range' | 'even' | 'odd'
  range         string          the pages of the 'range' scope, as a range expression
```

The watermark belongs to the **export**, not to a page: it covers the pages of the file
that is written, not the pages of the source it was cut from. The page numbers of the
`even` and `odd` scopes therefore count the pages of the output.

### 2.11 Page interval (v0.4)

```
PageInterval
  from          number          1-based, inclusive
  to            number          1-based, inclusive
```

A range expression names a list of pages; read as intervals it names a list of *stretches*
of pages. `1-3, 5, 8-10` is one interval per item of the expression. The pages between two
intervals belong to no interval and are left out of the result.

### 2.12 Properties (v0.4)

```
PdfMetadata
  title         string
  author        string
  subject       string
  keywords      string
  creator       string          the program that made the file
  producer      string          the program that wrote the file last
```

The four properties at the top are read from the file, changed in the inspector and written
into the export. The two at the bottom are read-only: they name the tools that touched the
file and are carried over unchanged. A property without a value is left out of the file
instead of being written as an empty string.

### 2.13 Kept session (v0.5)

A **kept session** is what the workbench writes into the browser so that a reload
does not cost the work. It is a record of version 1:

```
{
  "version": 1,
  "savedAt": <milliseconds since the epoch>,
  "active": <index into "documents", or null>,
  "export": { "bates": {…}, "batesEnabled", "batesScope", "flattenForms",
              "watermark": {…}, "watermarkEnabled" },
  "documents": [
    {
      "name": "<file name>", "sizeBytes": <bytes>, "file": "<key of the stored file>",
      "active": <position in "order">,
      "order": [ PageEntry ], "formValues": {…}, "metadata": {…}, "stripMetadata": false
    }
  ]
}
```

- `documents` holds the **changed** documents only, in load order. A document that
  equals the state it was opened in is not in it.
- Work kept on a file that opens with its password and no other way **waits** for it
  (§4.22) instead of being lost: its entries stand in `documents` behind the changed
  ones, in every record, until the work comes back or is thrown away. None of them is
  the active document, and none holds the password.
- Next to the record the browser holds the **original file** of every document in
  it, under the key that `file` names. The file is written once, when the document
  first carries a change, and before the record names it; the record is rewritten on
  every change.
- Not part of a kept session: the undo stacks, the selection, the zoom, the panels,
  the armed tool, the merge queue, the search and a signature that waits to be placed.
- A record of another version than the one the studio writes is not read.
- What the studio itself wrote but cannot keep inside its bounds costs that value
  or image and never the record: a form value past 65 536 characters or named with
  a control character, an entry of the tab order of that kind, an image past its
  cap, and a PNG or JPEG that does not decode. Every other value, layer and
  document of the record is brought back. A form value named like a member of
  `Object.prototype` — `__proto__`, `constructor`, `prototype` — is a value like
  any other: the values are kept as their own object without a prototype.
- The signature image of a layer is of a raster type the vault takes — PNG, JPEG,
  WebP, GIF, BMP or AVIF. The export embeds PNG and JPEG as they are; a raster of
  another type is written again as a PNG where the browser can draw it, and where
  it cannot the export names the loss (§4.11).
- What the studio itself wrote past a cap costs that value and never the record
  (`AT-T64`). A text past 65 536 characters — the body or the author of a note
  or of a layer, a property of the metadata, the text of a text edit, of the
  watermark, of the numbering or of the header and footer, an option or the
  default value of a placed field — is read as empty. The title of a bookmark is
  read as `Untitled`, since a bookmark never stands without one, and it is
  trimmed as the reader of a file trims it (`AT-T67`): a title of nothing but
  spaces is `Untitled` there as well. A layer or a
  drawing with more than 1 000 strokes or with a stroke of more than 20 000
  points keeps its place without its strokes, and a path past 500 000 characters
  is read as none. A placed field whose name is past 4 096 characters is dropped,
  and the fields beside it stay. A record of a shape or value the studio does not
  write is refused whole as before — except in the strokes of a layer that is
  past a cap: those points are not read at all, so a point that is not a point
  among them cannot refuse the record.
- A cap bounds the **work**, not only the result (`AT-T66`): the length of a
  stroke and the number of strokes are looked at before a single point is read,
  so a record with a stroke of a million points costs the strokes and not the
  memory of a million objects.
- What the boundary could not keep is **named** (`AT-T65`): the notice over the
  page says what did not come back — the ink of a layer, the image of a layer or
  a text — so that a layer the list of the page names and the page does not draw
  is told apart from one that came back whole.

### 2.14 The switch of the keeping (v0.6)

The **keeping** is the writing of §2.13. It stands unless the user turns it off.
The switch is one entry in the local storage of the origin:

```
openpdf-studio-keeping = "off"
```

- No entry, and any other value, means the keeping stands: a profile that knows
  nothing of the switch keeps as it did.
- The entry is read when the workbench starts, before the slot is asked for, and it
  is written when the user throws the switch. The browser tells the other tabs of the
  origin when the entry changes; a tab reads the entry again rather than trusting the
  message.
- Where the entry cannot be read, the keeping stands. Where it cannot be written, the
  switch holds for the tab that threw it only.

### 2.15 The language of the workbench (v0.7)

The workbench speaks **English or German**. English is the identity of the words:
every English word answers itself, so a workbench that speaks no other language
draws the pixels the tree has always drawn. The choice stands in one entry of the
local storage of the origin, beside the switch of the keeping (§2.14):

```
openpdf-studio-locale = "de"
```

- No entry means the language of the browser decides: the **first** language of the
  browser that names one the workbench speaks decides — a German far down the list
  does not speak over the languages before it. Where no language names one, the
  workbench speaks English.
- The entry is read when the workbench starts and written when the user throws the
  switch. Where the entry cannot be read or written, the choice holds for the tab
  that made it.
- The page names its language in `lang`, from the first start on: a workbench that
  speaks German under `lang="en"` reads wrong to the ear of a screen reader.
- The words stand in a table beside the components, the English word as the key. A
  gate holds the table against the sources: every word a component asks for is in
  the table, the table holds no word no component asks for, and every key answers
  itself (`AT-U152`, `AT-U154`, `AT-U155`). The tables of the kept work, the report
  of the export and the notice of a brought-back document speak the language of the
  session (`AT-U151`).
- The sentences that say why a script of a form did not run are words of the
  workbench the same way: the sandbox throws them with their gaps, and the panel
  fills the gaps and speaks the sentence in the language of the session, a
  sentence that stands in a gap included (§11.3, `AT-J08`).
- The switch stands in the toolbar, a group of two, the word of the choice pressed.
  On a phone under 480 px it takes a row of its own under the operations, so the
  name of the document is not cut (`AT-U146` … `AT-U153`, `AT-H08`).

### 2.16 Fields the workbench authors (v0.8)

```
PlacedField
  id            string          the handle of the field
  kind          'radio' | 'signature'
  name          the name the field carries in the form of the exported file
  options       the options of a radio group, top to bottom; empty for a signature field
  rect          placement in PDF user space, like the ink (§2.9)
```

**The tools.** The workbench authors two kinds of field on a page: a **radio group**
and a **signature field**. A tool arms like the tools of the ink do; a drag on the
page lays the field into the rectangle of the drag. The field is stored in the user
space of the page like the ink is, so it survives a turn of the page and a round trip
through the file format.

**The form of the exported file.** A radio group is written as a radio group with the
options of the workbench, laid out from the top down inside the rectangle; its widgets
carry a look of their own. A signature field is written as a widget of its own whose
look is a dashed border. The names are made unique in the form of the exported file:
a second field built on the same base carries `base-2`, and a field whose name the
form of the source already carries is written under a name of its own as well. A field
that lies under a redaction box is not written, and the export names that loss
(§2.9). The fields join the flatten switch: an export with the switch on bakes the
values into the pages, the fields the workbench authored included.

**The names.** A field the workbench authors and a field of the source stand in one
form of the exported file, so their names may not lie on each other. A new field takes
the first name that no other field carries — `Signature`, `Signature 2`, and so on,
and the names of the source count among the names that are carried. A field renamed
into a name another field carries already is refused: the field keeps the name it
had, and the input falls back to it. A rename is one change and not one per
keystroke: the name is taken in when the input leaves, the way the options of a
radio group are.

**The values.** The value of a radio group belongs to the field, not to the name it was
written under. A field that is renamed carries its choice along, so the choice the user
made does not vanish under a new name.

### 2.17 The session as a file (v0.18)

A **session file** carries the kept session of §2.13 and the file of every document
of its record in one envelope, so the unsaved work can travel to another machine.
The word it speaks decides what it is, not its name.

The envelope is plain bytes: the word `OPDFSESS`, one version byte (`1`), a 4-byte
big-endian length of the header, and behind it the header — plain JSON with the
record and the list of the files (`key`, `length`) — and behind the header the bytes
of the documents, concatenated, in the order the header names them.

- The word decides over the kind of the file. A file among the documents of a drop
  that speaks the word brings the session back; the files around it open as
  documents.
- The reader is strict. A file that is too short to speak the word, that speaks
  another word or another version, a header that lies about its length or is not a
  header, a record of another shape, and files that name a key twice or run past the
  end of the file are refused before any engine sees a byte of it.
- The writer refuses an empty record: a file that carries no work is not written. Work
  kept on a sealed file that waits for its password is work: the file is written for it
  alone, and carries the sealed file with it (§4.22).
- What a session file does not carry: the undo stacks, the selection, the zoom, the
  panels, the armed tool, the merge queue, the search, a signature that waits to be
  placed, the password of the export (§4.22) and the password that opens a sealed file
  of the record — the record of §2.13 holds none.

## 3. Commands, shortcuts and state transitions

| Command | Shortcut | Effect |
| :--- | :--- | :--- |
| Open document | `Ctrl+O` | file dialog; a second open **adds** to the merge queue |
| Close document | `Ctrl+W` | confirm if `dirty`; the kept work of the document goes with it (§4.19) |
| Go to page | `Ctrl+G` | numeric prompt, jumps and scrolls canvas |
| Next / previous page | `Ctrl+↓` / `Ctrl+↑` | scroll canvas to page |
| Zoom in / out | `Ctrl++` / `Ctrl+-` | step 12.5 % between 25 % and 400 % |
| Fit width / fit page | `Ctrl+0` / `Ctrl+1` | viewport fit modes |
| Two pages | `Ctrl+2` | the pages lie one under the other or two beside each other (§12) |
| Toggle thumbnail rail | `Ctrl+B` | collapse/expand the rail |
| Toggle inspector | `Ctrl+J` | collapse/expand the inspector |
| Select page | `Click` on thumb | replace selection |
| Add to selection | `Ctrl+Click` on thumb | toggle one page |
| Select range | `Shift+Click` on thumb | range from anchor to clicked page |
| Next / previous page in the rail | `↓` / `↑` | with the list of the pages focused: walk to the page, select it and show it |
| Extend the selection in the rail | `Shift+↓` / `Shift+↑` | range from the anchor to the page walked to; the canvas stays |
| First / last page in the rail | `Home` / `End` | walk to the first and the last page |
| Select the page under the keys | `Space` | with the list focused: select the page the keys stand on and show it |
| Add the page under the keys to the selection | `Ctrl+Space` | toggle the page the keys stand on |
| Select all pages | `Ctrl+A` | all pages of the active document |
| Invert selection | `Ctrl+Shift+I` | complement within the document |
| Move page up / down | `Alt+↑` / `Alt+↓` | reorder within the document |
| Rotate page 90° CW / CCW | `R` / `Shift+R` | target = selection, else active page |
| Delete page | `Delete` | mark selected pages deleted (undoable) |
| Duplicate page | `D` | put a copy of the selected pages behind them (undoable) |
| Crop page | `C` | arm the crop tool, then drag the box of the sheet the written page keeps (§4.24) |
| Add markup | `H` highlight, `U` underline, `S` strikeout, `B` box, `N` note | arm the tool, then drag on canvas |
| Flatten text | `T` | arm the text tool, then drag on canvas |
| Flatten stamp | `A` | arm the stamp tool, then drag on canvas |
| Flatten slanted text | `W` | arm the slanted text tool, then click on the page |
| Flatten redaction | `X` | arm the redaction tool, then drag over what to remove |
| Flatten signature | `P` | open the signature dialog, then click on the page |
| Next / previous hit | `F3` / `Shift+F3` | jump between the hits of the search |
| Cancel armed tool | `Esc` | disarm, clear pending drag; close a dialog that is open |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Shift+Z` | full document-state undo stack |
| Split | `Ctrl+E` | open the split dialog |
| Extract pages | `Ctrl+Shift+E` | open the extract dialog |
| Merge | `Ctrl+M` | open the merge dialog |
| Export | `Ctrl+S` | write the working document to disk; the document counts as saved (§4.11) |
| Export selection | `Ctrl+Shift+S` | write only selected pages |
| Export markup sidecar | `Ctrl+Alt+S` | write `.json` annotation sidecar |
| Print | `Ctrl+P` | print the working document: the pages are rendered out of the written file, so the print carries the ink, the markups and the flattened redactions |

### 3.1 Undo model

Undo is **document-state based**, not command based: each mutating action pushes an immutable
snapshot of the affected document (`pages`, `rotation`, `markups`, selection) onto a stack.
`Undo` pops, `Redo` re-applies. Depth: 50 snapshots.

Mutating actions: rotate, delete/restore, reorder, markup add, markup delete, markup move,
markup edit, split commit, merge commit.

Non-mutating: navigation, zoom, selection, panel toggles.

### 3.2 Arming and dragging a markup

1. User presses a markup key → tool is **armed**; the cursor becomes a crosshair and a hint
   line appears in the status bar (`Drag on the page to mark`).
2. Pointer-down on the canvas starts a rubber-band rectangle; pointer-move updates it
   live; pointer-up commits a markup with the armed kind.
3. A drag shorter than **4 px** in both axes is discarded (a click must not create an empty
   markup).
4. `Esc` while dragging cancels the pending rectangle without creating a markup.
5. For `underline` and `strikeout`, the committed markup receives one quad per **text line**
   that intersects the dragged rectangle (line detection uses the page text layer; when no
   text layer exists — a scanned page — the rectangle itself is used as a single quad and
   the markup is stored as a highlight instead).

## 4. Workflows

### 4.1 Open and inspect

1. User drops a `.pdf` on the window, chooses one through the drop area — a button, the way
   in where nothing can be dropped, named by its heading and described by the sentence that
   the file never leaves the machine — **or** uses `Ctrl+O`. Where nothing hovers, as on a
   phone, the first screen names no key.
2. The file is read into an `ArrayBuffer`; the document is parsed by `pdf-lib` for the
   structural model and by `pdfjs-dist` for rendering.
3. The first page is rendered in the canvas; the rail fills with thumbnails.
4. Status bar shows: file name, page count, byte size, and the active page.

**Error states**
- Not a PDF / encrypted PDF → explicit message, no stack trace, document not added. A file
  the engine reads but the viewer cannot show is reported as a damaged file, with the words
  of the workbench and not of the library.
- Corrupt page → that page renders as an empty placeholder labelled *page unavailable*;
  the rest of the document stays usable.
- File larger than 200 MB → refused with the size limit named.

### 4.2 Select and reorder

- Click a thumbnail → that page becomes active and the selection becomes exactly that page.
- `Ctrl+Click` toggles membership; `Shift+Click` selects the range between the last
  anchor and the clicked thumbnail.
- The anchor is set by a plain click and by `Ctrl+Click`. A ranged step leaves it where
  it is, so the next ranged step widens or shrinks the range from the same page.
- The list of the pages is one stop of the Tab key. `↓`, `↑`, `Home` and `End` walk the
  pages and do what a click on the page does; with `Shift` they do what `Shift+Click`
  does, and the canvas stays on the page it shows. `Space` and `Ctrl+Space` act on the
  page the keys stand on. `Ctrl+↓`, `Ctrl+↑`, `Alt+↑` and `Alt+↓` stay commands of the
  workbench.
- `Alt+↑` / `Alt+↓` move the selected pages (as a block) one slot up/down. A move that
  would cross the document edge is a no-op.
- Drag-and-drop a thumbnail onto another thumbnail reorders it; the drop indicator is a
  1 px accent line, not a floating card.

### 4.3 Rotate

- `R` rotates the current selection clockwise, `Shift+R` counter-clockwise, in 90° steps.
- Rotation is stored per page and is *not* applied to the rendered canvas until the page is
  re-rendered — the canvas re-renders the page immediately so the effect is visible.
- Rotation survives export and is reflected in the thumbnail.

### 4.4 Merge

1. `Ctrl+M` opens the merge dialog listing **all open documents** with their page counts.
2. Each document contributes a *page range expression* (see §4.5 for the grammar) — the
   default is `all`.
3. The dialog shows a live **output preview**: total page count, and the resulting page
   order as a compact list (`A:1-3, B:1, B:4-9`).
4. `Merge & export` writes a single PDF containing the pages in the resolved order.
5. The pages of a merge are exported like the pages of a working document: a page that
   carries a redaction loses the words under its box (§2.6), and what the merge does not
   carry is said the way an export says it (§4.11).

### 4.5 Range expression grammar

```
expr    := item ("," item)*
item    := number | number "-" number | "all" | "-number" | "number-"
```

- `3` → page 3 (1-based). A single number outside `1…pageCount` is **dropped**.
- `3-7` → pages 3…7 inclusive. A range is **clamped** to the document: the start is
  raised to at least 1, the end is lowered to at most `pageCount`. A range that ends up
  empty contributes nothing.
- `7-3` → invalid (start > end) → the field is flagged and export is blocked.
- `-3` → pages 1…3.
- `3-` → page 3 to the last page.
- `all` → every page of that document.
- Whitespace around items is ignored; empty items are ignored.
- A token that is not a number and not `all` flags the field as invalid.

### 4.6 Split

1. `Ctrl+E` opens the split dialog.
2. The user enters a **separator** expression in the same grammar as §4.5. The separator
   defines the *start page* of each new file.
3. Example: separator `1,4` on a 6-page document yields
   `Part 1 = pages 1-3`, `Part 2 = pages 4-6`.
4. The dialog lists the resulting parts with their page ranges before anything is written.
5. `Split & export` writes each part as its own PDF file.

### 4.7 Markup

- Five tools: highlight, underline, strikeout, box, note.
- Markups are stored per page and are listed in the inspector, grouped by page.
- Clicking a markup in the inspector selects it; `Delete` removes it.
- Colour palette for highlight/underline/strikeout: a fixed six-swatch palette (amber,
  green, cyan, magenta, blue, red) — the same set the mark-up tools of mainstream
  document editors use, because users expect it. Note boxes use the app accent.
- `note` markup additionally opens a small inline editor to type the note body.

### 4.8 Burned ink

- Five tools burn their ink into the page instead of annotating it: **free text**, a
  **stamp**, a **watermark**, a **signature** and a **redaction**.
- The ink of a text, a stamp and a watermark comes from the field **Text** in the inspector,
  so the same words can be used again and again. A watermark covers the whole sheet and runs
  diagonally across it.
- A **stamp** is a framed box with the text in the middle of it.
- A **signature** is either drawn with the pointer or typed. The drawn signature becomes
  the strokes of a path in the file; the typed one becomes text. After the dialog the
  signature is placed with the next click on the page.
- A **redaction** covers the area that was dragged over. The text underneath the box is
  gone from the file on export and not only covered: it is cut out of the page, and the
  page keeps the words beside the box — unless they share a string with the cut words
  or stand within half an em of the box; the cut takes a whole string (§2.6, and
  veto C13 of the P2 blueprint review).
- Every layer can be selected in the inspector, changed and deleted. The layers are listed
  with the page they belong to.

### 4.9 Find

- The find field in the inspector searches the text layer of the document.
- The number of hits is counted, and the current hit is shown as `n of m`.
- `F3` and `Shift+F3` jump between the hits; the page of the hit is brought into view and
  the hits are marked on the page.
- A word that is split over two runs of the text layer is still found.

### 4.10 Page slots

- `D` puts a copy of the selected pages behind them. The copy is a page slot of its own:
  it can be turned, marked up and deleted without touching the page it came from.
- A page can be dragged onto another page in the rail. The drop indicator is a 1 px accent
  line, not a floating card.
- Pages marked deleted go into no file. `Restore` puts them back; the button is on only
  while a page is deleted.

### 4.11 Export

- `Ctrl+S` exports the **working document**: all pages in current order, current
  rotations, deleted pages removed, markups applied.
- `Ctrl+Shift+S` exports only the selected pages.
- `Ctrl+Alt+S` exports the markup sidecar as JSON:
  `{ "document": "<name>", "version": 1, "pages": [ { "page": 3, "markups": [ … ] } ] }`.
- Export writes a file through the browser download mechanism; the file name is derived
  from the source name (`<name>-edited.pdf`).
- A second export of the same document increments a counter (`<name>-edited-2.pdf`).
- An export of the working document **saves** it: the document is no longer unsaved
  and its kept work is dropped (§4.19). An export of a selection or of a range is
  not a save — the working document still differs from the file on disk. Saved is
  what the export read: a change made while the file is written stays unsaved. From
  then on *Restore* brings back the properties the export carried (§4.18).
- The export writes a **new file** from the pages it was asked for. What hangs on the
  source document and not on its pages is not carried: the bookmarks (§2.9), the
  attachments, the page labels and the tags for screen readers. A page that is not
  exported leaves nothing in the file.
- A page brought along from another file can **act**: start a program, run a script, open
  an address that a reader runs as code. The export writes none of these — not in the
  annotations of the page, not in the triggers of the page, not in the fields its widgets
  belong to. What stays is what a link is for: opening an address, jumping to a page. The
  document the user has open is read, never written.
- A jump names the page it leads to, and a page that is named is not a page that is
  carried: the export leads every jump to the page **the file carries** — the written
  sheet, with its redactions and its edits — and keeps no second copy of a page behind a
  destination. A jump to a page that is not in the file is written without its target,
  and the export says so (`AT-X106`); so is a jump on a page whose words were cut, which
  named the page before the cut.
- A page can name more than its own things. An entry of a page that leads to the catalog of
  the source file — and behind it to every attachment and every name of that file — is
  taken out with what it led to, whether or not the export was asked to sanitize: the
  written file carries one catalog, and no page leads to it (`AT-T69`).
- An annotation of a type that carries a file — `FileAttachment`, `RichMedia`, `Sound`,
  `Movie`, `Screen` and `3D` — is taken out whole with its asset when the export is asked
  to take attachments out, and the report counts it as one. An annotation that stays loses
  the file it carries under `/AF`, on the annotation itself, on the catalog, on a page or
  on a field of the form (`AT-T70`, `AT-T71`, `AT-T72`).
- A hidden optional content group costs the file the block of marked content that names
  it, wherever the block is drawn — in the stream of the page and in a form the page
  draws, nested or not; the form keeps everything beside the block (`AT-T88`).
- A content stream the export rewrote is written as an object of its own, however the
  source wrote it: a stream that stands in the page itself is read by a reader once and
  never again (`AT-T87`).
- A place that is not a number is not a place. A markup whose rectangle or whose quads
  carry `NaN` or `Infinity` is written without an annotation, and a burned layer whose
  numbers are not all numbers is left out; the other layers of the page are burned all the
  same.
- What an export does not carry it **says**: after the download one message names what
  was left behind, in a fixed order, until it is dismissed or the next export replaces
  it. An export that carries everything says nothing. The same message carries what the
  export **measured**: the pages it proved by reading them back and at what scale, how
  many hidden annotations the file carries, how many layers stayed translucent (§2.6) —
  counted over every file a split or an extract wrote.
- A **signature** of the workbench is the most sensitive thing the export writes, and
  it is never left out without a word (`AT-T68`). A signature image of a raster type
  the file does not know — WebP, GIF, BMP, AVIF — is written again as a PNG where the
  browser can draw it. Where it cannot, the export names the loss: the image is not
  in the file, and the layer stands without it. A signature layer that carries no ink
  at all — no image, no quick mark, no strokes and no text — is written without one,
  and the export names that too.

### 4.12 Multiple documents

- Several documents can be open at once; the inspector has a **document switcher**.
- Each document keeps its own page order, rotation, markups, selection and undo stack.
- Closing a document removes it from the merge queue and confirms if it is dirty;
  the question says that closing takes the kept work with it (§4.19).

### 4.13 Interactive form

- A document that carries an AcroForm shows its fields in the inspector: text fields,
  checkboxes, dropdowns and radio groups can be read and changed; buttons are shown
  but not changed.
- The value the document carries is shown first; a field the user changed is marked and
  can be reset to the value of the document.
- The page shows the value the user typed (`AT-X71`). The look the source drew carries the
  value of the file, and the page paints that look; without the typed value written over it
  the page would keep saying what the file said and the user would type blind. The value
  stands in the box of its widget, on the page the widget stands on, turned with the page
  and cut off at the box. The look under the value is taken out of the way — paper under
  the value, so the old value and the new one do not stand on each other — and the price of
  that is named: a field shows the paper of the workbench, washed with the accent, while it
  holds what the user typed, ticked or chose — on the screen and not in the file (`AT-X77`).
  A box the file paints a background of its own (/MK /BG) keeps it: the paper under the
  value carries the colour the box names — a grey, a colour, a printing colour turned —
  and the wash of the workbench stands only where the box names none (`AT-X88`).
  The page wraps a value of more lines than one at the width of the box: a line breaks
  where a word ends, a word wider than the box breaks where a letter no longer fits, and a
  field that names no size of its own sinks the value to the size the block of its lines
  needs to fit the box — a field that names a size keeps it, and the box cuts what does not
  fit (`AT-X75`, `AT-X76`). The value stands in the colour the field names: the ink the
  letters on the screen are drawn with is the one the file's default appearance speaks,
  black where the field names none (`AT-X99`). A field the user did not change
  writes nothing, a hidden widget writes nothing, and a ticked box carries its check
  (`AT-X72`). A radio group writes no text: the widget whose `/AP` names the chosen
  option carries the dot on the page (`AT-X73`). The widget of a radio group knows its
  own option and the field does not hand it over, so the model reads the on state out of
  the look of every widget and speaks it in the words the field speaks its options; the
  widget of the value the file carried keeps its dot covered by the paper, and a group
  whose widgets name no option stays with the look of the source. The choice of a radio
  group travels with the export: the group is written again with every widget at the
  place of its source, under the word its look spoke, and the dot on the page is the
  workbench's own until the file is written.
- A read-only field is shown as text, never as an editable control.
- The export writes the values of the user into the form of the exported document, so the
  exported file stays fillable and carries what the user typed.
- A form the export keeps is laid out with the rule of the page, not with the rule of the
  writer's library: the look of a field of more lines than one draws the lines the user
  read on the page — the wrap of the page, and the size the block of its lines sank to
  when the field names no size of its own (`AT-X94`, `AT-X96`). The ask of the file
  stands: the default appearance keeps the zero of the auto, and the look names the size
  it sank to. A field that names a size keeps it, and the box cuts the lines that run
  past it (`AT-X95`). The ink the value is drawn with travels too: the model reads the
  colour the default appearance names — whether the file spoke it as RGB, grey or a
  printing colour turned — and a field that names no colour draws its value in black
  (`AT-I31`). The kept form names the colour in its default appearance, and the look the
  export draws paints its ink with it (`AT-X97`).
- **Flattening** is a choice: with it the fields are baked into the pages, so the values
  can no longer be edited; without it the exported document keeps its form.
- With flattening the export bakes the form **field by field**: the look of every widget
  is drawn where the widget stood, and the widget itself is taken off the page, so a page
  names no annotation that leads nowhere (`AT-X63`). A value whose letters join, which has
  no look because its line is shaped, is drawn as ink — one line, from the right edge of
  its widget, cut off at the widget (`AT-X62`, `AT-X65`). A value of more lines than one
  is baked with the rule of the page: the lines the user read stand in the file — the
  wrap of the page, the size the field names or the one the block of its lines sinks to
  (`AT-X78`), a field that names a size keeps it and the box cuts the lines that run past
  it (`AT-X79`), and a value the user broke into lines of their own stands as they broke
  it (`AT-X80`). The bake draws the ink in the colour the field names — the one its
  appearance spoke, grey or a printing colour turned — and black where it names none
  (`AT-X98`).
- A hidden widget stays hidden under flattening: neither its look nor the value of its
  field is drawn, and the page shows what it showed before (`AT-X67`). A field the
  document hides is written hidden into an export that keeps its form (`AT-X66`). A
  field the document hides is named where the user fills it in: the word hidden stands
  beside the name of the field in the panel, and the sentence under it names what the
  document hides — the whole field, or one box of it (`AT-X87`).
- The three flags a file uses to keep a widget off the screen are one answer to the
  workbench: **Invisible**, **Hidden** and **NoView**. A reader shows nothing for any of
  them — NoView keeps the box on paper and off the screen — so a box that carries one is
  a box the page writes no typed value into (`AT-X91`), and the flattening draws nothing
  for it (`AT-X90`). The export keeps the flag that hid the widget instead of turning the
  box visible: a box that was Invisible stays Invisible, one that was Hidden stays
  Hidden, and one that was NoView keeps its place on paper (`AT-X89`). The model carries
  the bits the file wrote beside the one answer (`AT-I30`).
- The look the bake draws is the look of the state the field holds: a widget that holds
  the value of its field is drawn with the on look of its own, or not at all — a checked
  box whose on look the file forgot is not drawn with the ink of the Off state; the
  field stays in the form, fillable, the file asks the reader to draw it, and the export
  names the loss (`AT-X86`).
- A field the export cannot bake — a value whose letters join among them, which has no
  look because a shaped line is not one run — stays in the form, fillable; the form asks
  the reader to draw it, and the export names the loss (`AT-X64`).
- A field the workbench cannot render (a character the standard font does not carry) is
  written anyway and marked for the reader to draw; its widget stands on the page, so the
  reader has a place to draw it.
- A button and a signature field are not written into the form of the export, and the
  export says so (§4.11). A radio group is written: every widget at the place of its
  source, with the word its look speaks as its on state and the value of the field as
  the chosen one; a widget whose look names no state stands under a word of the writer's
  own. A choice whose widget does not travel with the export is not set, and the export
  names it.
- A signature does not hold for a file that was written again: the export of a signed
  document carries no signature that holds, and it says so.
- A field on a page that was flattened (§2.6) is not in the file, and the export says so.
- A document that opens with interactive fields unfolds the *Form* panel by default (`AT-I35`)
  and overlays visible widgets directly over each sheet in visual reading order (`AT-I32`,
  `AT-I33`), so text fields, multiline boxes, checkboxes, radio groups and dropdowns can be
  filled, toggled, selected and traversed with `Tab` directly on the page. Text and choice
  controls stay transparent while blurred so the rendered ink shows without double text, take
  an opaque paper wash when focused, and mask stale source checkmarks when an originally
  checked checkbox is cleared (`AT-I34`). A *Highlight form fields* toggle controls the accent
  wash on the sheet, required fields carry a marker beside their name, focusing either side
  keeps the inspector and page widget in sync, the panel offers a button to scroll and focus a
  field's visible widget on the page (`AT-I36`), and editable export writes multi-select option
  lists intact alongside edited values (`AT-I37`).

### 4.14 Bates numbering

- The export can carry a **Bates stamp**: a number that identifies a page of a file.
- The stamp is made of a prefix, a start number, a number of digits, a place on the sheet
  and an optional footer line.
- The numbers run over the stamped pages in the order of the export: a set of pages
  pulled out of a file is numbered on its own.
- The stamp can be limited to the selected pages; the panel previews the first stamp of
  the run, so the user sees the numbers before the file is written.
- The stamp is burned into the page, like every other ink: it is part of the file and
  cannot be switched off.

### 4.15 Outline

- The inspector shows the **bookmarks** of the document as the tree they are stored in.
- A bookmark opens the page it points at; the page is found in the *current* order, so a
  bookmark still lands on the right page after the pages were reordered.
- A bookmark whose destination cannot be resolved stays visible and opens nothing.

### 4.16 Watermark (v0.4)

- The export can carry a **watermark**: text that runs across the sheet of a page.
- The mark is made of the text, the size of the text, its opacity, the angle it runs at,
  its colour and the pages that carry it.
- The pages that carry the mark are chosen by a **scope**: every page, a range of pages,
  only the even pages or only the odd pages. The numbers of the even and the odd scope
  count the pages of the *exported* file.
- A range that names no page is reported; the mark is never dropped silently.
- The angle is the one the reader sees: `-45°` runs the text from the upper left to the
  lower right.
- The mark is burned into the page, like every other ink: it is part of the file and
  cannot be switched off.

### 4.17 Extract and split (v0.4)

- A range expression in the grammar of §4.5 names the pages that are worked on.
- **Extract** writes the named pages into one file. The pages that are not named stay out.
- **Split** writes one file per range of the expression: `1-3, 5, 8-10` writes three files.
- The dialog lists the resulting pages and files before anything is written.
- A page the user deleted is written to no file; the dialog says so before it writes.
- The pages keep the ink, the markups and the rotation they carry in the workbench.

### 4.18 Properties (v0.4)

- The inspector shows the **properties** of the open document: its title, its author, its
  subject and its keywords, and the two programs that touched the file.
- The title, the author, the subject and the keywords can be changed; the creator and the
  producer are shown as they are.
- The export carries the properties of the panel. A property without a value is left out
  of the file.
- **Stripping** empties the properties and takes the creator, the producer and the XMP
  stream of the file with it: the exported file then names nobody.
- Stripping is a choice and can be undone; the properties of the file come back with it.
- The strip belongs to the document it was made on: another open document keeps its
  properties.
- Typing a property lifts the strip, because the value the user typed is asked for.

### 4.19 Kept work (v0.5)

- A document that carries a change is **kept** in the browser profile of the user.
  Nothing leaves the machine: the keeping is a write to the disk of the user, like
  the export.
- The first change is written at once; changes that follow within 400 ms are written
  together. The page the user is on is written the same way, as a change is: a write
  that starts only when the page is left does not land, the browser tears the page
  down before it is over. Leaving or hiding the page starts a write that is still
  open; it lands when the page is only hidden.
- The file of a document is stored before the record names it, and the record names
  only files that are stored. A file the browser has no room for is left out, the
  other documents are kept, and the status bar names the one that is not.
- **A reload brings the work back.** The studio opens the kept documents from the
  stored files the way it opens them from disk, puts the kept work on top and shows
  a notice: `Brought back the unsaved work on <name>.` The documents are unsaved
  again, as they were before the reload; the undo stacks start empty.
- *Discard* in the notice closes the brought-back documents and asks, as closing an
  unsaved document does.
- **Where the notice stands.** Over the page, fixed at the lower edge of the window,
  while a document is open. While nothing is open it stands in the row of the first
  screen, under the switch of the keeping (§4.20) and above the session file: a notice
  fixed over the page would cover that way on a phone. Where the window is narrower
  than a desk, a message over the page takes the window without its edges, and the ways
  of a kept copy stand under its sentence: in the half of a narrow window a label broke
  into two lines.
- A document that cannot be brought back is left out, the others come back, and the
  notice names the one that was lost.
- A kept session that cannot be read — a version the studio does not know, a shape
  it does not understand — is left as it is: nothing is written over it. The notice
  says so and offers to discard it; until it is discarded, the work of this session
  is not kept.
- Exporting the working document saves it (§4.11): the document is no longer unsaved
  and no longer kept. When no document carries a change, nothing is kept.
- **The browser asks before the page is left only when work would be lost**: a
  document is unsaved and the keeping does not stand — the browser cannot keep
  (no storage, the quota is full, the record could not be read, another tab holds
  the kept session) — or a write is still open. While the work is kept, the tab
  closes without a question. Work kept in this browser on a sealed file that waits
  for its password (§4.22) is kept work as well: the tab closes without a
  question, and the next start asks again.
- **Several tabs.** The kept session is one slot. A tab holds the slot while one of
  its documents carries a change, or while work kept on a sealed file waits in it
  (§4.22), and gives it up when none does and nothing waits. A tab that finds
  the slot taken keeps nothing and says so; it asks again whenever it comes into
  view or its work changes, and when the slot comes to it, it brings back what the
  slot holds before it writes over it.
- While a document is unsaved and the keeping does not stand, the status bar reads
  `Not kept — export to save`; while its work is kept, it reads `Kept in this
  browser`. The reason of a warning is there for a pointer or a screen reader.
- A kept session lives in the browser profile until it is exported, discarded or the
  site data of the origin is cleared. Carrying the work to another machine is the
  session file (§4.23).

### 4.20 The switch of the keeping (v0.6)

- **Where the switch stands.** On the first screen, and in the inspector of an open
  document: one control with one name, *Keep unsaved work in this browser*. The word
  next to it says what the keeping does and what the switch costs.
- **Off.** Nothing is kept from now on. The copy in the browser profile is discarded
  at once and the slot is given up. The open documents stay open and unsaved, as they
  are. Work kept in this browser on a sealed file that waits for its password (§4.22)
  stands nowhere else and goes with the copy. While one of the open documents is
  unsaved, the status bar reads `Not kept — export to save`
  with the reason `Keeping is turned off: a reload or a closed tab loses the unsaved
  work.`, and the browser asks before the page is left, as it does where it cannot
  keep.
- **The question.** A tab that keeps work asks before it throws the switch: *Turn the
  keeping off? The copy kept in this browser is discarded, and a reload or a closed
  tab loses the unsaved work from now on.* Where work kept on a sealed file waits in
  this browser, the question says that the work goes with the copy, and names the
  file (§4.22). No leaves everything as it was. A tab that keeps nothing throws the
  switch without a question.
- **A start with the switch off** asks for the slot and discards what it holds without
  reading it: a copy that a tab wrote before it learned of the switch goes the way of
  one that could not be read. Nothing is brought back, and no notice is shown.
- **Several tabs.** A tab that holds the slot discards what it holds when it learns
  that the switch is off, and keeps nothing from then on. A copy that could not be
  discarded — another tab holds the slot, or the write fails — is discarded when the
  tab comes into view again, and at the latest by a start with the switch off.
- **On again.** The keeping stands from that moment: the work that is unsaved then is
  written at once, changed or not.
- **A write that is open** when the switch is thrown is not written over the copy that
  is discarded: nothing is stored after the switch is off, and a file whose store was
  asked for before goes with the copy.

### 4.21 The text of a page, print, compression and pictures (v0.7)

**The words of a page.** The canvas of a page is a picture. The words of the page lie over it as
invisible text, in the place they stand, so they can be selected, highlighted and copied. The
links of a page stand over the words as boxes that can be pressed: a link that opens an address
opens it in a new tab, a link that names another page of the document brings that page into
view. A page without a text layer is a picture and stays one.

**The words of a page as a file.** The text of the document leaves the machine as plain
text (`.txt`) or as Markdown (`.md`). What a document says is written as it says it: in
the Markdown every sign of punctuation of the title and of every line is escaped, so no
line of a document becomes a heading, a list or a link of the export (`AT-T82`). The
plain text carries the words as they are.

**Print.** `Ctrl+P` and the *Print* button of the toolbar print the working document. The
document is written first, so the print carries the ink, the markups and the redactions. The pages are handed to the browser as pictures, because a picture prints the same
in every reader. The print is not an export: the document counts as unsaved afterwards.

**Compression.** An export can be written smaller. A preset writes every page as a picture of a
lower resolution, and the file shrinks with it — or, at the mode of images, only the pictures
the pages carry are written again, smaller, and the pages stay pages:

```
CompressionId   'off' | 'low' | 'medium' | 'high'
mode            'picture' (the pages become pictures) | 'images' (their pictures shrink)
dpi             0 (the page stays as it is) | 72 | 120 | 180
quality         the quality of the JPEG, 0..1
```

The trade is a real one: a page written as a picture has no words left — it cannot be found in,
copied out of, and its links are pixels. A preset is therefore a choice of the user and never a
default; *Off* leaves the file as it is. The preset belongs to the session and is not part of a
kept session (§2.13).

**The mode of images.** From *Low* up, the panel asks `Keep the words`. On, the export walks the
pictures of the copied pages — the pictures a page names in its resources, and the ones its
form boxes carry — and writes each one again at the resolution the sheet asks for: a picture
drawn across a full sheet needs no more pixels than the sheet has at the preset's dpi, and
never more than it carries now. The words of the page stay words (AT-X81).

A picture the walk cannot write honestly stays as it is (AT-X82): a picture with a mask or a
soft mask of its own, one whose decoding is spoken in the file (`Decode`), one whose samples
stand behind a predictor, one carried by more than one filter, a fax (`CCITTFaxDecode`), a
picture of a colour space the codec cannot read, a stamp of 128 × 128 pixels or less, and a
picture whose written form would not be smaller than the file's own — the file never grows by
the writing of a picture. The export copies the pages one at a time, so a picture two pages
draw is written once per page; the file keeps one written picture per page that draws it.

**The proof of a picture.** A page that a redaction wrote as its picture is read before the
file is given out (§2.6). The reading runs in workers and not on the thread of the page, and
an export that proves pages takes longer than one that proves none. A word inside a box
refuses the export and names the word; a proof that could not be shown to read the page
names itself inconclusive and refuses all the same. Nothing is written while the answer is
open.

**Pictures.** The pages of the working document can be written as pictures, one file per page,
as PNG or as JPG. The pictures are rendered out of the written file, so they carry the ink, the
markups and the redactions.

**Documents the studio builds.** The first screen offers three ways in that need no file: a
sample document with real text, a blank A4 sheet, and a PDF of the images the user picks
(PNG or JPG, one page per image, fitted onto the sheet). A file that is not an image is
reported and left out; the other files of the same pick still become a document.

### 4.22 The password of a file (v0.13)

**A seal on the export.** The settings of the export hold a password field. A password written
there seals the file the export writes: a reader asks for the password before it shows a page.
The same password opens the file for reading and for changing, and no right is taken from the
reader — the seal keeps the file closed, it does not fence what is inside. **The
second half is a promise the file does not keep today**: the engine's default withholds
every permission (`/P -3904`) because the export names none (`src/pdf/export.ts`), and
`pdf.js` — which reads the bits without asking which password opened the file — grants
the reader of a sealed file no right; what a desktop reader makes of the same file is
not measured. The P2 blueprint's `AT-P2-C06` is what turns it (veto C2 and C9 of
[`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md)). Handing the rights back needs
`printing: 'highResolution'` beside the other keys — plain booleans leave `/P -2052`
(veto C18) — and the seal's measured peak is **+1,298 MiB for a 60 MiB output** (+516 MiB
at 20 MiB, veto C19), so the 768 MiB ceiling the blueprint once estimated is not a ceiling
a sealed export can keep. The seal follows the
file on every path that writes a PDF (§4.11): the export of the document, of a selection, of a
range, the split, the extract and the merge. The pictures of the pages (§4.21) are not sealed —
a picture is not a PDF and carries no seal. The print is not sealed either: the browser reads
the print file itself and cannot answer a password question. An export written without a
password stands as it was.

**A sealed file at the door.** A file that asks for its password is not a refusal. The workbench
asks on the screen, with the name of the file in the question, and the error banner stays out of
the way. The files that came in the same drop wait behind the question; they follow when it is
answered, and they are opened anyway when it is turned down.

- **A password that does not open the file.** The question says so and stays open; the file
  stays closed. A wrong password is told from the missing one, so the question can say which of
  the two went wrong.
- **The password that opens it.** The file opens like any other, and the files that waited
  follow. Pressing `Enter` inside the password field submits the prompt directly (`AT-U161`).
- **The question turned down.** The file stays closed, and the files that waited are opened
  anyway.

A file whose owner restricted it but left it readable — an empty password opens it — is not a
password question (§4.1): the workbench tries the empty one and shows the file. Where the
engine cannot speak the encryption of the file, the workbench names that honestly and goes
on with the files it can open (`AT-E07`).

What the workbench does not say today: a file written from such a source is **open and
unrestricted** — the restriction of the source stays with the source (veto C11 of the P2
blueprint review) — and a file written from a sealed source without a new password is
unsealed. The P2 blueprint's `AT-P2-C09` owes the sentence in the report.

**Nothing kept.** The password lives in the settings of the session and is never part of the
work kept in the browser (§2.13): a kept session holds no password. The password that opened
a sealed file is not kept either: it opens the file and is gone.

**Work kept on a sealed file.** A password that is not kept meets work that is: the file
cannot be opened for the work the next start brings back. The work is **not lost** — it
waits for the password, and the question stands where a sealed file asks already:

- **A start** that brings back such work asks at once, one file after the other, as a drop
  does: `The file <name> is sealed. The work kept on it comes back with the password.`
  The way out is *Not now*, and it is no refusal: the work keeps waiting.
- **The password that opens the file** brings the work back, unsaved as it was kept, and
  the document stands in front. A password that does not open it is said so, and the
  question stays.
- **The notice** names the work that waits: `The work on <name> is still kept in this
  browser: it comes back with the password.` It offers *Enter password*, which asks
  again, and *Discard*, which throws the work away after a question that names it. It
  cannot be waved away: nothing else says that work is standing in the browser, outside
  every open document. It stands in the row of the first screen while nothing is open,
  and over the page while a document is (§4.19).
- **Kept like any other work.** The record names the waiting work in every write and the
  tab holds the slot while it waits (§4.19): the page is left without a question, and
  the next start asks again. *Clear all* asks a question that names the work, and
  turning the keeping off throws it away with the copy, named in the question of the
  switch (§4.20).
- **In a session file (§4.23).** The file is written for waiting work alone, and carries
  the sealed file with it — never the password. The machine that reads it waits as this
  one does, and the notice says `The work on <name> is still in the session file: open
  the file again and enter the password.` This notice can be waved away: the work then
  leaves the session, and the file holds it still.

### 4.23 The session as a file (v0.18)

- **Save the session.** The inspector of an open document carries the button
  *Save the session* under the switch of the keeping (§4.20). The first screen
  carries it too while nothing is open and work kept on a sealed file waits for its
  password (§4.22): from there it is the only way that work leaves this browser, and
  the word under the button says so. It writes one file: the record of the unsaved
  work (§2.13) and the file of every document of the record, in the envelope of
  §2.17. The name of the file is the name of the active document without its
  `.pdf`, and `-session.opsession` behind it; while only work that waits is
  written, it is the name of the file that waits.
- **Nothing without a change.** While no document carries a change and no work
  waits for its password, the button stands switched off, and nothing is written.
- **Bring back.** A session file that is opened — dropped on the workbench or
  chosen like any document — brings the documents back the way a reload brings the
  kept work back (§4.19): from the files the record names, with the work on top,
  unsaved again, the active document of the record in front, the settings of the
  export back with them. A document of the session that cannot be opened is lost
  work, and the notice names it, as the bring-back of the keeping does. Work kept
  on a sealed file of the session waits for its password here as at a start
  (§4.22). Files around the session in the same drop open as documents.
- **The refusal of a file that is no session** is named as one: `That file is not a
  session this workbench wrote.`

### 4.24 The crop of a page (v0.19)

- **The crop tool.** `C` arms the crop tool, and the *Crop* button of the page
  panel arms it too; a drag on a sheet keeps the rectangle it draws. The
  rectangle is narrowed to the sheet the source carries, and a rectangle that is
  smaller than 12 pt on either side, or that covers the whole sheet, is no crop
  and changes nothing.
- **The written file clips the page.** Every path that writes a PDF — the export
  of the document, of a selection and of a range, the extract, the split, the
  merge, an export with the form flattened and the print — writes the crop box
  of the slot. A turned page carries the box in the user space of its source.
  A page the export writes as its picture carries the box in the frame of the
  picture.
- **A crop is a view, not a cut.** The content outside the box stays in the
  file, and the words under it stay readable with an engine; the box only
  changes what a reader shows. The panel says so, and the redaction (§2.6) is
  the tool that takes content out of a file.
- **The slot carries its own crop.** It travels with undo and redo, with a
  duplicate of the page and with the kept record (§2.13); it makes the document
  unsaved. *Reset crop* takes it off the active page.
- **The bench shows what the file will keep.** The sheet veils the part outside
  the box, the frame names the box, and the rail marks a cropped page. The
  export of a page as a PNG or JPG picture writes the whole sheet of the
  source — the picture export carries no crop.


- The canvas renders pages at the device pixel ratio, capped at 2× to bound memory.
- Zoom levels: 25 %…400 % in 12.5 % steps, plus `fit-width` and `fit-page`.
- Continuous scrolling: all pages are laid out vertically with a 16 px gap; the page
  under the viewport centre is the *active page*.
- Two pages: on request the pages lie two beside each other as in an open book, the
  first page alone on request; a fit then takes every spread of the document, so
  that none is wider than the canvas (§12).
- Thumbnails are rendered lazily — a thumbnail is produced when it scrolls into view and
  is cached; the cache is bounded to 120 rendered thumbnails.
- A canvas re-render is debounced by 120 ms during zoom drags.
- Page numbering in the rail is `1, 2, 3 …`; the source file's own labels are not used.

## 6. Accessibility

- Every command is reachable by keyboard; the toolbar buttons expose `aria-label`s.
- The thumbnail rail is a `listbox` with `aria-selected` per page. Its list is one stop
  of the Tab key, and `aria-activedescendant` names the page the keys stand on.
- A deleted page is told by its empty frame, the cross in it and the line through its
  number, and a screen reader hears that the page is deleted. It is never faded.
- The canvas exposes `role="region"` with `aria-label="Page canvas"` and reports the
  active page through `aria-live="polite"`.
- Focus rings are visible on all controls and use the accent colour, 2 px, 2 px offset.
- All text meets WCAG AA contrast against its surface (≥ 4.5:1 body, ≥ 3:1 UI).
- `prefers-reduced-motion: reduce` disables all transitions.

## 7. File-format requirements

- Input: PDF 1.4 … 2.0, including documents with object streams and cross-reference
  streams. Encrypted documents (user password) are **asked for their password**
  (§4.22); documents encrypted with an empty user password are opened without a
  question.
- Output: PDF 1.7-compatible output written by `pdf-lib`.
- Output must round-trip: re-opening an exported file yields the same page count, the
  same page order, the same rotations and the same annotation set.

## 8. Non-functional requirements

- No network request leaves the origin of the page after the bundle is loaded. No
  telemetry, no fonts from a CDN, no remote API. The workbench asks its own origin
  for three kinds of work and for nothing else: the worker of the reader when
  the first document opens, the chunk of the packed faces when an export first
  draws a sign outside the standard fonts, and — when a proof of a picture
  runs — the worker of the crops, the worker of the engine, one core and the
  language data of its two tongues (`docs/ACCEPTANCE_TESTS.md` AT-U06, AT-V05;
  amended by wave 19). The faces of the export travel gzipped in a chunk of
  their own (§2.6), which takes the unpacker of the platform: Chrome 97,
  Firefox 102 or Safari 16.4 and newer. An older browser refuses the export
  with a word about it.
- Work that is not exported is kept- Continuous integration audits the dependencies after the install (`npm audit
  --audit-level=high`) and reads the code for vulnerabilities with CodeQL on every push,
  every pull request and every week; the actions of that workflow are pinned by commit
  (`AT-T84`). The smoke of a live target holds the host to the caching the files of the
  proof ask for — a day at most and never `immutable` — and to a `Server` header that
  names no version (`AT-T85`).
- Work that is not exported is kept in the browser profile and brought back after a
  reload (§4.19), unless the user turned the keeping off (§4.20); the rest of the
  state lives in memory, the switch of the keeping in the local storage of the origin.
  Where the browser cannot keep, or the keeping is off, it asks before the page is
  left with unsaved work.
- Cold start of the workbench shell under 2 s on a modern laptop.
- The core model layer is framework-free and unit-testable without a DOM.

## 9. Backlog and planned anchors (informational)

Out of scope, as before: editing encryption parameters, batch folder
processing, page reordering across documents without the merge queue, and a
validation of a signature against a certificate authority. The seal itself
ships (§4.22), and the engine of the export writes it with AES-256
(revision 6); what stays out of scope is the writing of permission bits that
take a right from the reader as a **feature** — a permissions password. The
file the tree writes today withholds every right by the engine's default, not
by decision (§4.22, veto C2 of the P2 blueprint review); giving the rights back
is owed by the P2 blueprint, with the test that reads the algorithm out of the
written file.
OCR of a scanned page stays out of scope (§1.1) until the owner decides
otherwise.

**Extended Acrobat-parity depth.** [`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md)
measures the four operations a buyer compares against a desktop suite —
compression, true redaction, the password of a file and client-side OCR —
against Acrobat, Stirling-PDF, PDF24, PDFsam and the OSS engines of the
browser, and separates what V1 can do inside the tab and under the policy of
§8 from what is a named browser limit and what is an extension hook. Nothing
of it is in the tree yet; its criteria stand in the blueprint as `AT-P2-…`
rows until the implementing wave lifts each one into
[`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md) with its test. Three findings
are already settled by reading the tree and the engines: the seal the export
writes is AES-256 revision 6 (`@cantoo/pdf-lib`'s default), the pixel proof
of a redacted picture page exists (wave 19), and no source font can be
subset in the browser — only a face no page draws can be unembedded.

Two more are settled by measurement, in the cross-family review of that blueprint
([`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md)): the same engine default withholds
every permission of a sealed file until the export grants them (`AT-P2-C06`), and the
redaction cut takes a whole string that touches a box, with half an em of tail
(`AT-P2-B17`). The review's corrections are folded into the blueprint.

Three of the four anchors below are in the tree since stage 3 of wave 19 and
stand in the table of [`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md) as
`AT-V01`–`AT-V09`, `AT-L01`–`AT-L04` and `AT-G01`–`AT-G03`; what the
acceptance run of stage 4 measured, mended and left open is written in
[`ACCEPTANCE_TESTS.md`](ACCEPTANCE_TESTS.md). The fourth is a seam and
stays in §AB as `PL-` criteria until the owner lifts scan search:

- **The pixel proof of a picture redaction — in the tree** (§2.6). The engine
  is `tesseract.js`; its worker, its core and the language data of English and
  German are files of the origin (§1.2, §8), never a CDN.
- **The scan-search hooks — a seam, not a product.** The words the engine
  reads are shaped into the page spans the search of §4.9 reads
  (`src/pdf/ocr/spans.ts`); `searchPage` and `searchDocument` are not changed
  and nothing of the workbench calls the seam. Scan search stays out of scope
  until the owner lifts it. The three rows of §AB (`PL-S01`–`PL-S03`) are kept
  by the tree and not lifted to `AT-` IDs.
- **The black-ink-only bake — in the tree** (§2.6), measured on the written
  file.
- **The hidden-information report — in the tree; the strip is an option of
  the export with its test** (`AT-G02`). The panel of the workbench offers no
  switch for it yet: whether it ships as one is the owner's decision.

Owed by the panel, and open after stage 4:

- **The cancel of an export.** The export ends when its signal is pulled, at
  every step of its run, and nothing is written (`AT-V09`); the session holds
  the handle of the run. No control of the workbench pulls it yet — the
  criterion is proven for the export and the session, not for a user's hand.

The anchors above carry the patch of a Stage-2 cross-family review of the
blueprint (2026-12-10; verdict `NEEDS_BLUEPRINT_PATCH`, folded into it in the
same wave): the OCR engine is constrained — `ocrs` reads no German — the
language data keeps AT-U06's promise only packed inside the bundle or from
the page's own origin, and the pixel proof now owes a widened calibration, a
timeout that names a page inconclusive, and a cancellation that ends its
worker. The review stands in the blueprint under *Cross-Family EGM &
Lücken-Veto*.

## 10. Wave P4 — Acrobat Pro Parity Scope (`v0.21.0`)

Every feature in this wave runs 100% client-side with zero external network calls, DE/EN UI localization, full Undo/Redo, and responsive layout across Desktop (`1440×900`), Mobile (`390×844`), and Landscape (`852×393`) with `>= 44×44 px` touch targets and WCAG AA contrast.

1. **Organize Pages Pro (`src/core/pageOps.ts`, `src/pdf/insertPages.ts`, `src/ui/OrganizeBar.tsx`):**
   - Insert Blank Page (`A4`, `Letter`, or Match Active Page dimensions) before or after the current page.
   - Insert Local Image(s) (`PNG`/`JPG`) as PDF page(s) locally, scaled cleanly to fit target page bounds while preserving aspect ratio.
   - Replace Active Page with a selected page from another local PDF file.
   - Reverse Page Order across the document and Split into equal `N`-page chunks (multi-file download / ZIP).
2. **6-Slot Header & Footer Editor (`src/core/headerFooter.ts`, `src/pdf/drawHeaderFooter.ts`, `src/ui/HeaderFooterDialog.tsx`):**
   - Dedicated Acrobat-style 6-slot editor (Top Left/Center/Right, Bottom Left/Center/Right) with live token insertion (`<<Page>>`, `<<Total>>`, `<<Date>>`, `<<Filename>>`), font size, color, page margins, page range, live preview, and embedded Noto Sans vector export.
3. **Bookmarks / Outline Authoring (`src/core/outlineEdit.ts`, `src/pdf/writeOutlines.ts`, `src/ui/OutlinePanel.tsx`):**
   - Add bookmark targeting the active page, rename, nest/un-nest (indent/outdent), reorder up/down, delete, and persist the `/Outlines` tree cleanly into exported PDFs (verified by `pdfjs-dist` `getOutline()` round-trip).
4. **Drawing Markup & Calibrated Measurement (`src/core/drawing.ts`, `src/core/measure.ts`, `src/ui/DrawMeasureOverlay.tsx`):**
   - Line/Arrow, Ellipse, and Freehand Ink stroke tools with color and stroke width selection, full undo/redo, and clean PDF export.
   - Calibrated Distance Measurement tool (drag between two points on sheet -> live distance readout in `pt`/`mm`/`cm`/`in` with configurable scale ratio e.g. `1 cm = 1 m`).
5. **Export Suite Pro & Live Progress/Cancel (`src/pdf/exportImages.ts`, `src/pdf/extractText.ts`, `src/ui/ExportPanel.tsx`):**
   - Expose visible export progress status and wire a working Cancel button directly to the `AT-V09` abort handle.
   - Batch export selected or all pages to `PNG`/`JPG` (150/300 DPI) and extract full document text locally (`.txt`/`.md`).
6. **Module Hygiene:** New `src/` modules stay concise (`<= 350 LOC`) and every new acceptance ID (`AT-*`) lands atomically with deterministic tests in `docs/ACCEPTANCE_TESTS.md`.

## 11. Wave P6 — Forms That Calculate, Word Compare & Signature Inspection (`v0.22.0`)

Every feature in this wave runs 100% client-side with zero external network calls,
DE/EN UI localization and WCAG AA contrast. A calculated value is derived state, not
an edit: Undo and Redo are not touched by a calculation.

1. **AcroForm Calculation & Validation Scripts (`src/core/formScript*.ts`,
   `src/core/formCalc.ts`, `src/pdf/formRead.ts`, `src/pdf/formScripts.ts`,
   `src/ui/FormCheckPanel.tsx`):**
   - The `/AA/C`, `/AA/V`, `/AA/F` and `/AA/K` actions of a field, as a string or as a
     decoded stream, are read into `FormField.script` (§2.7); the place of the field in
     the `/CO` array of the form is read as its order. An entry the file wrote
     wrong — a script without its action around it, actions that are no
     dictionary, a reference that leads nowhere, a stream that cannot be decoded,
     an order that is no array — names no script and never keeps a document from
     opening.
   - A script runs only inside the sandbox of §11.1. Nothing is handed to `eval` or to
     `Function`; the tree of `src/` carries neither.
   - `AFSimple_Calculate` (`SUM`, `PRD`, `AVG`, `MIN`, `MAX`), `AFNumber_Format`,
     `AFPercent_Format`, `AFRange_Validate`, `util.printf`, `this.getField`,
     `event.value`, `event.rc` and `app.alert` are supported (§11.2).
   - A script that uses anything outside the subset is refused before a statement
     runs: the field keeps its value and the panel names the field as *not run*.
   - Order and circles: a field is calculated after the fields its script reads, the
     order of `/CO` first (§11.3). The members of a circle are named and none of them
     is calculated.
   - A format script runs on a field the workbench calculates. A value the user typed
     stays as it was typed, and a keystroke script never runs.
   - A calculated field shows its computed value in the panel, on the page and in
     every export (*Export-Sync*). In the panel it is text, the way a read-only
     field is; typing into it changes nothing.
   - The export keeps stripping `/AA` (AT-X14): a written file carries the computed
     values and no script.
2. **Word Compare & Diff Report (`src/core/wordDiff.ts`, `src/pdf/compareWords.ts`,
   `src/pdf/diffReport.ts`, `src/ui/CompareDialog.tsx`, `src/ui/TextDiffView.tsx`):**
   - *Compare PDFs* (`v0.20`) has a third way beside the two layouts of the pages as
     pictures: *Word by word*. It compares the words of two documents page by page, in
     the dialog the two documents are named in, and the dialog is then titled *Compare
     text*. The words are cut out of the
     text spans of a page with their boxes; lines that are equal on both sides anchor
     the two pages, and between two anchors the words are aligned by their longest
     common subsequence (§11.4).
   - A passage between anchors is `added`, `removed` or `changed`. The similarity of
     a pair of pages is twice the number of matched words over the number of words
     of both pages.
   - The sheet of each side marks the words of a passage in the colour of the pixel
     compare; the dialog lists the passages by kind; the report leaves the machine as
     Markdown, JSON or PDF.
   - The report as Markdown escapes the names of the documents and every passage: what a
     document says is written as it says it, and no passage becomes markup of the report
     (`AT-T83`).
   - The compare reads the text layer as the engine extracts it: a hyphen at the end
     of a line and a ligature are reported as what the engine gives, and two
     documents that differ in nothing but their pictures compare as equal.
3. **Signature Inspection (`src/pdf/signatureRead.ts`, `src/pdf/der.ts`,
   `src/pdf/cmsRead.ts`, `src/pdf/signatureVerify.ts`, `src/pdf/timeStamp.ts`,
   `src/pdf/signatureInspect.ts`, `src/core/signature.ts`, `src/ui/SignaturesPanel.tsx`):**
   - The signature dictionaries of the form (`/ByteRange`, `/Contents`, `/SubFilter`,
     `/M`, `/Name`, `/Reason`, `/Location`, `/Reference`) are read from the bytes the
     file was opened from.
   - The digest of the bytes of the byte range is computed by WebCrypto with the
     digest the signature names and compared with the message digest of the signed
     attributes; the signature of the signer is verified over the signed attributes
     (§11.5).
   - The certificate of the signer is read by the workbench's own reader of DER
     (`src/pdf/der.ts`, `src/pdf/cmsRead.ts`): subject, issuer, serial number,
     validity, the public key and the certificates the signature carries. No
     library is added for it.
   - A certificate that is its own issuer is *self-signed*; a chain names its
     members from the signer up, and a chain whose last issuer is not among the
     certificates names that issuer.
   - SHA-1 and MD5 are *weak digests*; a digest or an algorithm the workbench does
     not check is *not checked*; bytes after the signed range are named, with the
     later signature that seals them where one holds.
   - A document time-stamp token (`/ETSI.RFC3161`, or a time-stamp attribute of a
     signature) is read the same way: time, authority, and whether its imprint is
     the digest of what was stamped.

### 11.1 The sandbox of the form scripts

- The script is lexed and parsed to a tree first. A script that does not parse is
  refused; no statement of it runs.
- The subset: literals (number, string, boolean), arrays and `new Array(n)`, the
  arithmetic, comparison and logical operators, assignment and compound assignment,
  `var`, `if/else`, `for`, `while`, ternary, function declarations and `return`.
- The roots a script may name: `event`, `this` (only `this.getField`),
  `AFSimple_Calculate`, `AFNumber_Format`, `AFPercent_Format`, `AFRange_Validate`,
  `util` (`printf`), `app` (`alert`), `Math`, `Number`, `Array`, `String`,
  `parseInt`, `parseFloat`, `isNaN`. A root outside the list refuses the script.
- A value is a number, a string, a boolean, `null`, `undefined`, a sandbox array or a
  field reference. The script reaches a host object through the members the sandbox
  names and through nothing else: there is no prototype, no `constructor`, no
  `globalThis`, no `document`, no `window` and no `eval` inside.
- Every run has a budget of steps, a limit of call depth and a limit of nesting depth
  of the tree. A whole form resolution shares a document-wide budget of steps and a
  wall-clock deadline across all calculations and validations; once either limit is
  reached, the remaining rules stop and are reported as not run.
- What a script makes the platform build or walk is charged to the budget of steps as
  well: the signs of a text that is built, compared or read as a number, the places of
  an array that is built or copied, the names of a list a built-in reads. Sixty-four
  signs or places are a step, and eight names. A text or an array past its size stops
  the run before it is built, number parsing runs linearly with a length bound so no
  field value backtracks quadratically, and `util.printf` writes at most a hundred
  decimals without backtracking on flag digits.
- Every text that leaves the sandbox — an `app.alert` entry, a message argument in
  `describe()` or `ScriptError`, and the detail of a form issue — is capped in length
  before it reaches the interface.
- Why the sandbox refuses a script, or why a run stops, is a sentence with its
  gaps. It stands as a literal where the sandbox refuses, and it goes through one
  door: the gate of the words reads it there, and the panel speaks it in the
  language of the session (§2.15, `AT-U152`).

### 11.2 The built-ins the sandbox offers

- `AFSimple_Calculate(op, names)` reads the named fields, counts a value that is not
  a number as nothing, and writes the result to `event.value`.
- `AFNumber_Format(nDec, sepStyle, negStyle, currStyle, strCurrency, bCurrencyPrepend)`
  and `AFPercent_Format(nDec, sepStyle, fFactor)` write the formatted value to
  `event.value`.
- `AFRange_Validate(bGreaterThan, nGreaterThan, bLessThan, nLessThan)` sets
  `event.rc` to false and alerts when the value lies outside the range.
- `app.alert(text)` keeps the text as the hint of the field; nothing is shown as a
  dialog. `util.printf(mask, …)` formats by the mask of the platform.
- `this.getField(name)` answers `value`, `valueAsString` and `name`, and `null` for a
  field the form does not carry.

### 11.3 Order, circles and failure

- A calculation reads the fields named in its `this.getField("…")` and
  `AFSimple_Calculate(…, ["…"])` calls. A field is ready when every field it reads
  is calculated or not a calculated field.
- The ready fields are taken in the order of `/CO` first and in the order of the form
  after it (Kahn's algorithm). Fields that are never ready form a circle: the circle
  is named with its members and none of its members is calculated.
- Every run is made twice: the second run starts from the values of the first. Where
  the two give different values for a field, the field is *unsettled* and keeps the
  value it had.
- A script that throws, stops at a limit or names a member the sandbox does not
  offer leaves the value of its field as it was and is named as not run, with the
  sentence that says why — a value the sentence names is spoken as a word of the
  workbench in its turn.
- Validation runs on the typed value of a field with a `/V` script that is not
  calculated and not read-only. A required field without a value is listed as empty.

### 11.4 The alignment of the words

- A line is anchored where its text, with the air of the spaces collapsed, is equal on
  both sides. Between two anchors the words are compared by a key with the air at
  both ends and the signs of punctuation taken off; the key keeps its case.
- The table of the alignment holds `m × n` cells and is bounded: where the words of a
  block would need more cells than the bound, the lines of the block are paired in
  their order instead.
- A ligature of the Latin alphabet (`ﬁ`, `ﬂ`, …) is two letters to the key, a
  no-break space is a space, and a soft hyphen is nothing.

### 11.5 What the inspection of a signature says — and does not say

- Every check ends in one of three words. *Intact*: the digest of the signed bytes
  equals the digest the signature carries, or the signature over the signed
  attributes is verified with the public key of the signer's certificate. *Broken*:
  it does not. *Not checked*: the check was not made, and its reason stands beside
  the word. The two checks are reported apart: a changed byte breaks the integrity
  and leaves the signature over the attributes intact. The other way round, a
  digest that matches proves the bytes only where the signature over the
  attributes holds: where that signature is broken or was not checked, the
  integrity is *not checked* and says that the digest matches but the signature
  does not hold. The imprint of a time stamp follows the same rule beside its
  token.
- The inspection says what the bytes and the certificates say. It does not say that
  the signer is who the certificate names, and it never calls a signer *trusted*.
- No revocation list and no OCSP responder is asked: the workbench makes no request
  (§8). A revoked certificate is reported as nothing of the kind.
- The time of a signature is the time the signer wrote into it; it is shown as such.
  A time stamp is shown with whether its imprint matches what was stamped.
- A file opened from a working copy whose bytes changed since it was signed is
  reported by its bytes: the workbench does not know the file it was signed from.
- A signature that names reference digests (`/Reference`), a digest algorithm the
  platform does not offer or a page without WebCrypto is *not checked*.
- A time-stamp token holds where its signed attributes name the content type of the
  stamped information (`id-ct-TSTInfo`) and carry the digest of the information that
  stands in the token. A token whose signed content is of another type is refused as
  other content, and nothing of its imprint is checked (`AT-T73`, `AT-T74`).
- The signatures of a document are checked one after the other: one copy of the signed
  bytes stands in memory at a time, whatever the number of signatures (`AT-T76`). A
  document with more than 64 signatures lists the slots past the cap and checks none of
  them; each says that the document carries more signatures than are checked (`AT-T77`).
- A name of a certificate that carries a code point no character has is read as the
  replacement sign, and a check that throws says its slot is *unreadable*; neither
  costs the document its other signatures (`AT-T78`, `AT-T79`).

## 12. Wave P7 — The Book View: Two Pages Beside Each Other (`v0.23.0`)

Every feature in this wave runs 100% client-side with zero external network calls,
DE/EN UI localization and WCAG AA contrast, with `>= 44×44 px` touch targets.
The way the pages lie is a state of the session beside the fit mode: it is not an
edit, and the kept work of a document does not carry it.

1. **The Way the Pages Lie (`src/core/spread.ts`, `src/ui/Canvas.tsx`,
   `src/ui/useActivePage.ts`, `src/styles/workbench/canvas.css`):**
   - The pages lie in one of two ways: one under the other, or two beside each other
     as in an open book (*two pages*).
   - The spreads are counted over the pages that are shown — a page marked deleted
     takes no place. With the cover switched on, the first page stands alone and the
     pages after it lie in pairs; switched off, the pages lie in pairs from the first.
   - A page without a page beside it stands alone in the middle of the canvas: the
     cover, and a page left over at the end of a document.
   - The pages stay one list in the page the browser holds; only the way they are
     placed changes. A sheet is not built anew when the way changes, so what was put
     on a page — markup, a redaction, a form field, a correction — stays on it, on
     the left page as on the right.
   - A spread is one line of the stack, centred as a whole, its pages sharing a
     top edge, and the line ends after it; a page that stands alone is a line of
     its own. The stack is as wide as its widest spread and never wider — a page
     lying on its side beside an upright one does not make the canvas scroll
     sideways.
   - The gap between two pages beside each other is the gap between two pages one
     under the other. No second number is named for it: the canvas reads it from its
     own style.
   - Two pages beside each other share the middle of the canvas. The page that is
     active stays it while its spread lies under the middle; a spread reached by
     scrolling names its left page (`src/core/scroll.ts`).

2. **The Zoom of a Spread (`src/ui/useViewport.ts`):**
   - With two pages, a fit takes every spread of the document, whichever page is
     active: the widest spread gives the width — the widths of its pages with the
     gap between them —, and the tallest of its pages the height. A page turned
     onto its side is taken in its turned shape. So no spread is wider than the
     canvas, in a document of one shape as in one whose spreads are not equally
     wide.
   - A page that stands alone is measured as a spread of two of its own size: it
     keeps the zoom of the spreads around it, and switching the cover on or off
     leaves no spread wider than the canvas.
   - The zoom is named in tenths of a percent, and a fit is never rounded over
     the canvas: a tenth of a percent too much makes a spread of two pages lying
     on their side up to `0.8 px` wider than the room, and the canvas scrolls
     sideways by a pixel.
   - The way the pages lie and the zoom that fits it are set together: the canvas
     never shows the new way with the zoom of the old one.
   - A zoom chosen by hand is left alone when the way changes.
   - When the way changes, the active page is brought back under the middle of the
     canvas at once. A page is seated by where it lies: a sheet takes the size
     the page has at the new zoom from the moment the zoom changes, and not the
     size of a paint that is over (`src/ui/usePagePaint.ts`).

3. **The Keys and the Ribbon (`src/ui/shortcuts.ts`, `src/ui/workbenchKeys.ts`,
   `src/ui/ToolbarLayoutGroup.tsx`, `src/styles/workbench/narrow.css`):**
   - `Ctrl+2` (§3) and the button *Two pages* of the ribbon change the way the pages
     lie. Both need an open document: without pages there is nothing to lay out. The
     button is offered from the first open document on, so the ribbon of the first
     screen keeps the line it had.
   - The button *Cover page* is offered only while two pages are shown and switches
     whether the first page stands alone. In German it shows its icon only from
     `1857` to `1957 px` as well (item 3).
   - Both buttons are one item of their row — the rows of a narrow ribbon never part
     them —, name themselves for the pointer and the screen reader, show their state
     as pressed, are `44×44 px` at the least and keep a contrast of `4.5:1`.
   - The two buttons cost the ribbon no line on the first screen, at `1440 × 900`
     and at `390 × 844` — the proof counts them there. From a width of `1024 px` on
     they print their name. Below it the cover prints its icon only, and below
     `600 px` the way does too, for a printed name costs a line as soon as the cover
     is offered — on a tablet the way keeps its name, which a finger cannot ask
     for. What is not printed stands in the tooltip.
   - A ribbon that wraps cannot take two buttons for free at every width.
     `scripts/bands-proof.mjs` counts the lines at every width from `320` to
     `2560 px`, in both tongues and at a zoom of `100 %` (`AT-Y14`). With two
     pages and the cover offered, the ribbon needs one line more than with one
     page in these bands: in English `396–397`, `546–575`, `1016–1023` and
     `1593–1700 px` in a flat window (`440 px` high), and `408–409`, `547–591`
     and `1593–1700 px` in a tall one and at a desk; in German `396–397`,
     `546–575`, `1016–1023` and `1857–1904 px` in a flat window, and `408–409`,
     `492–539` and `1857–1904 px` in the other two. The bands move with the
     tongue, for the words of the ribbon have other widths; the proof fails when
     a band moves and this list does not. Elsewhere the ribbon needs the lines
     it needed. (The numbers this list carried before were measured against the
     build of `v0.22.0` by a script that is not in the tree; they were replaced.)
   - The German band at a desk lay over `1920 px`: the cover with its name cost
     the ribbon a line there as soon as two pages were shown. From `1857` to
     `1957 px` the cover shows its icon only in German
     (`src/styles/workbench/narrow.css`), as it does below `1024 px`; the band
     that is left, `1857–1904 px`, lies under no common width of a screen.
   - Next and previous page go on page by page in both ways (§3).

4. **Status Bar Spread Indicator (`src/core/spread.ts`, `src/ui/StatusBar.tsx`,
   `src/styles/workbench/status.css`):**
   - In single-page view, the status bar, the ribbon page stepper (`Toolbar`), the
     thumbnail rail, `Ctrl+G` and the range dialogs all share the slot-position
     basis (`1..doc.order.length`, deleted slots included). Deleting the active page
     advances the active position to the nearest live page so no deleted page is
     ever active or named in the status bar, and `Next`/`Previous` (`Ctrl+↓`/`Ctrl+↑`)
     plus `Ctrl+G` skip or refuse deleted slots (`AT-Y15`).
   - While two pages are shown, the measure strip reports the visible spread pair
     (`Pages {a}–{b} / {m}`, DE `Seiten {a}–{b} von {m}`) when two pages lie beside
     each other, or the lone page (`Page {n} / {m}`, DE `Seite {n} von {m}`) for a
     cover or trailing page, excluding deleted pages (`AT-Y12`). This second,
     visible-spread basis applies to two-page book view only so deleted slots
     never shift a spread pair.
   - Alongside it, `spread-indicator` shows `Spread {n} / {m}` (DE `Doppelseite {n} von {m}`)
     while the three columns stand — from `800 px` up in a landscape window —
     and the stacked layout hides it: below `800 px`, in a portrait window up to
     `1023 px`, and in a flat landscape window up to `960 × 500 px`. It is not a
     rule of the width alone, and `820 × 1180 px` shows no indicator either.
     Where the columns stand, the indicator is one of the readings that give
     way when the bar is too narrow (item 6), so the bar never overflows.

5. **Module Hygiene:** New `src/` modules stay concise (`<= 350 LOC`) and every new acceptance ID (`AT-*`) lands atomically with deterministic tests in `docs/ACCEPTANCE_TESTS.md`.

6. **The Room of the Bar (`src/ui/useStatusBarYield.ts`, `src/styles/workbench/status.css`,
   `scripts/bands-proof.mjs`):**
   - A bar too narrow for everything it has to say gives way in a fixed order,
     measured in the page after every render and whenever its room changes — not
     by a rule of the width of the window, for the words have other widths in
     every tongue and with every page count. The order, first to last: the hint
     of the armed tool, the privacy note, the spread indicator, the geometry of
     the page, the weight of the file and the zoom of the strip, and the reading
     that the work is kept. A reading that gave way is hidden whole, never cut,
     and comes back when the window grows. The name of the document gives way
     before all of them, as it did. The warning that nothing is kept never gives
     way: in the stacked layout it gets the whole bar (`AT-Y13`).
   - Nothing lies outside the padding of the bar. Where the columns stand the
     strip never shrinks; in the stacked layout it ends with an ellipsis only
     when nothing is left to hide — the number of the page stands first and
     stays. Up to the width of a large phone (599 px) the strip keeps the page
     and the zoom alone (§13).
   - While a file is written, the progress and its button stand on one line in
     the bar at every width, and the readings before them give way first. Up to
     the width of a large phone the export gets the whole bar, as the warning
     does: the strip, the link to the source and the warning step aside until
     the file is written. The button is a button of the height of the bar, as
     the link is a word of the height of the bar: its target reaches over the
     height of the bar, its box moves no pixel of the bar, and it is reached
     where it stands, without scrolling for it (`AT-Y13`, `AT-V09`).

## 13. The Page for the Crawlers and the Link to the Source

The workbench is one page, and a crawler reads three things before it reads
that page: `robots.txt`, `sitemap.xml` and the head of the HTML. The first two
stood nowhere, and a host that falls back to the page for every path answered
a crawler with the workbench itself. The head named no canonical address and
said nothing a link preview can show (`AT-H18`).

1. **The Files for the Crawlers (`public/robots.txt`, `public/sitemap.xml`):**
   - Both stand in `public/` and travel with every build into `dist/`. A host
     that serves the files of the bundle beside it needs no rule of their own;
     a host that sends every unknown path to the page needs one — see *The
     live preview* in `docs/RELEASE_CHECKLIST.md`.
   - The robots file lets every crawler in (`User-agent: *`, `Allow: /`) and
     names the sitemap. The sitemap is a `urlset` without a `lastmod`, for a
     date nobody maintains would be wrong more often than right, and names two
     addresses: the workbench and `hilfe.html`.
   - Every address in both files stands on the origin that `index.html`
     declares canonical. A mirror under another host serves the same files, and
     that is right: the page says the same in its canonical link.

2. **The Head of the Page (`index.html`):**
   - `<link rel="canonical">`, `og:type`, `og:site_name`, `og:title`,
     `og:description`, `og:url`, `og:locale` (`en_US`) with `de_DE` as the
     alternate, and `twitter:card`. There is no `og:image`: the page has no
     picture of its own, and a wrong one is worse than none.
   - A block of JSON-LD — a `SoftwareApplication`, free, with its repository,
     its author and its languages — as `application/ld+json`. It is data and
     no script; the policy of the page stays as it was, and the list of the
     features names only what the workbench shows.
   - `<noscript>`: a reader whose browser runs no script gets a notice. The
     style sheet of the bundle arrives without script all the same, and the
     empty root would fill the first screen above it; so the notice stands
     first in the body, the empty root is hidden, and the notice carries its
     own style — in the colours of the theme — and leads to the online help,
     to the repository and to the author.

3. **The Link to the Source (`src/ui/StatusBar.tsx`, `src/styles/workbench/status.css`):**
   - The status bar ends in a link named `GitHub` that leads to the repository.
     It stands with and without a document, at the desk and on a phone.
   - The live region of the bar is an inner element (`.status__live`), so the
     link lies outside it and no reading names it again at every change of the
     page (`AT-U162`). The region is a real box and not `display: contents`:
     an element without a box is not a region for every reader.
   - On a narrow screen the measure strip may end with an ellipsis before it
     reaches the link — the number of the page stands first and stays — and
     the warning that nothing is kept gets the whole bar, as it did before the
     link came: the strip and the link step aside.
   - Up to the width of a large phone (599 px) the strip keeps the page and the
     zoom alone and leaves out the geometry of the page and the weight of the
     file: beside the link there is no room for them, and the page rail names
     them as well. The proof measures that the strip lies whole before the
     link.
   - `GitHub` is a proper name and stands untranslated in German.
   - The word is small and the bar is 28 px high: the target of the link
     reaches over the height of the bar and up to its edge, without moving a
     pixel of the bar.

4. **The Author (`docs/help-manifest.json`, `src/ui/HelpCenterModal.tsx`, `scripts/sync-wiki.mjs`):**
   - The manifest gains `authorUrl` beside `repoUrl`. The sources of the
     workbench name no absolute address (`AT-U06`), so the help center reads
     the address of the author from the manifest, beside its link to the
     repository.
   - `hilfe.html` is written by the generator and by nothing else; it gains its
     canonical address, the tags of the Open Graph and the link to the author
     in its navigation.

5. **The Live Check (`scripts/live-smoke.mjs`):** The smoke of the live target
   asks for both files. It fails when the target answers either one with the
   page — told by the content type — or when the sitemap names another origin
   than the page declares canonical. The address of the target itself may
   differ from that origin: the smoke runs against a mirror as well.
