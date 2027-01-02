# ACCEPTANCE_TESTS — OpenPDF Studio

> Deterministic, black-box criteria. Every criterion is mechanically checkable.
> The IDs are referenced from the test suite (test names carry the ID).
> Fixtures are **generated in-test** — no binary PDF blobs are committed to the repository.

## A. Fixtures

| ID | Fixture | Construction |
| :--- | :--- | :--- |
| F1 | `blank-1p.pdf` | 1 page, 200×200 pt, no content |
| F2 | `three-pages.pdf` | 3 pages, each 595×842 pt (A4), unique text per page (`PAGE ONE` …) |
| F3 | `five-pages.pdf` | 5 pages, A4, distinct page sizes (100+i × 200 pt) |
| F4 | `two-docs.pdf` | 2 pages, 300×300 pt |
| F5 | `not-a.pdf` | the bytes `this is definitely not a pdf` |

## B. Range expression (§4.5, §2.11)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-R01 | `parseRange("1,3,5", 10)` | `[1,3,5]` |
| AT-R02 | `parseRange("3-7", 10)` | `[3,4,5,6,7]` |
| AT-R03 | `parseRange("-3", 10)` | `[1,2,3]` |
| AT-R04 | `parseRange("3-", 10)` | `[3,4,5,6,7,8,9,10]` |
| AT-R05 | `parseRange("all", 4)` | `[1,2,3,4]` |
| AT-R06 | `parseRange(" 2 , 4 - 5 ", 10)` | `[2,4,5]` |
| AT-R07 | `parseRange("", 10)` | `[]`, no error |
| AT-R08 | `parseRange("7-3", 10)` | error flag `range-reversed` |
| AT-R09 | `parseRange("2-", 4)` | `[2,3,4]` |
| AT-R10 | `parseRange("99", 4)` | `[]` (single number out of range is dropped) |
| AT-R11 | `parseRange("abc", 10)` | error flag `range-not-a-number` |
| AT-R12 | `parseRange("1,,2", 10)` | `[1,2]` (empty item ignored) |
| AT-R13 | `parseRange("3-", 2)` | `[]` (range lies beyond the document) |
| AT-R14 | `parseRange("2-9", 4)` | `[2,3,4]` (range end clamped) |
| AT-R15 | `parseIntervals("1-3, 5, 8-10", 10)` | three intervals: `[1-3]`, `[5]`, `[8-10]` |
| AT-R16 | `parseIntervals("5, 1-2", 10)` | the intervals keep the written order: `[5]`, `[1-2]` |
| AT-R17 | `parseIntervals("all", 4)` | one interval: `[1-4]` |
| AT-R18 | `parseIntervals("2-99", 4)` | the interval is clamped to the document: `[2-4]` |
| AT-R19 | `parseIntervals("99", 4)` | no interval |
| AT-R20 | `parseIntervals("abc", 10)` | error flag `range-not-a-number`; a reversed range gives `range-reversed` |
| AT-R21 | `missingStretches("1-3, 5, 8-10", 6)` | the stretch of pages the document does not have: `[8-10]`; `("99", 4)` gives `[99-99]`, `("2-9", 4)` gives `[5-9]`, `("-8", 6)` gives `[7-8]`, and an invalid expression names none |
| AT-R22 | `parseRange("2-125000", 4)` and `missingStretches("2-125000", 4)` | `[2,3,4]` and `[5-125000]`, with no `RangeError`: a stretch of any length is taken, and the pages it lacks are named as a stretch and not as a number for every page |
| AT-R23 | `parseRange("2-99999999999999999999", 4)` | error flag `range-not-a-number`: digits past what a number holds exactly name no page |

## C. Page selection (§2.4, §4.2)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-S01 | select(1) on a 5-page doc | selection `[0]` |
| AT-S02 | toggle(3) after select(1) | selection `[0,2]` |
| AT-S03 | toggle(1) after select(1) | selection `[]` |
| AT-S04 | rangeSelect(anchor 1, target 3) | selection `[0,1,2]` |
| AT-S05 | rangeSelect(anchor 3, target 1) | selection `[0,1,2]` (direction-independent) |
| AT-S06 | selectAll on a 5-page doc | selection `[0,1,2,3,4]` |
| AT-S07 | invert of `[0,2]` on a 4-page doc | `[1,3]` |
| AT-S08 | invert of all pages | `[]` |
| AT-S09 | moveUp on `[0]` in a 3-page doc | unchanged (edge) |
| AT-S10 | moveUp on `[1]` in a 3-page doc | order becomes `[1,0,2]` |
| AT-S11 | a page that is dragged downwards in the rail | the page lands where the drop line stands, and not one slot lower |
| AT-S12 | moveUp on a selection that is not contiguous (`[0,3]`, `[1,3]`) | each block of the selection swaps with the page above it; the pages keep their order among themselves, nothing is compacted |
| AT-S13 | a selection that reaches the edge of the document (`[0,3]` down, `[0,2]` down on 3 pages, `[0,2]` up on 3 pages) | the block at the edge stands still; the inner blocks swap where they can |

## D. Split plan (§4.6)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-P01 | splitPlan(separator `1,4`, 6 pages) | `[[1,2,3],[4,5,6]]` |
| AT-P02 | splitPlan(separator `4`, 6 pages) | `[[1,2,3],[4,5,6]]` |
| AT-P03 | splitPlan(separator `1`, 6 pages) | `[[1,2,3,4,5,6]]` |
| AT-P04 | splitPlan(separator `1,2,3`, 6 pages) | `[[1],[2],[3,4,5,6]]` |
| AT-P05 | splitPlan(separator `2,5`, 6 pages) | `[[1],[2,3,4],[5,6]]` |
| AT-P06 | splitPlan(separator ``, 6 pages) | `[[1,2,3,4,5,6]]` |
| AT-P07 | splitPlan(separator `1,99`, 6 pages) | `[[1,2,3,4,5,6]]` (out-of-range ignored) |
| AT-P08 | splitPlan(separator `4,2`, 6 pages) | error flag `range-reversed`, no plan |

## E. Markup geometry (§3.2, §4.7)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-M01 | drag of 0×0 px | no markup created (below the 4 px threshold) |
| AT-M02 | drag of 10×10 px | exactly one markup created |
| AT-M03 | underline over 3 text lines | 3 quads, one per intersected line |
| AT-M04 | underline over 1 text line | 1 quad |
| AT-M05 | markup on a page without text layer | fallback: 1 rect-shaped quad, kind downgraded to `highlight` |
| AT-M06 | rect stored in PDF user space | a rect of `(x, y, w, h)` is stored verbatim, no conversion |
| AT-M07 | quad ordering | quads sorted top-to-bottom (descending y), left-to-right |
| AT-M08 | delete markup | markup removed, undo restores it |
| AT-M09 | a drag of five pixels at 200 % zoom (two points on the page), then a drag of three pixels of height | the first drag lays a markup down; the trivial second one is a click and lays none |
| AT-M10 | a note drawn at any colour the swatch holds | the note carries the accent teal `#0f9c8e`, not the ink of the swatch |
| AT-M11 | a note is drawn | the editor of the note stands open: the inspector holds the note and shows its body field |

## F. Structural export (§4.4, §4.8)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X01 | export F2 unchanged | output has 3 pages |
| AT-X02 | export F2 with page 2 deleted | output has 2 pages, remaining text is `PAGE ONE` + `PAGE THREE` |
| AT-X03 | export F2 with pages reordered `[2,0,1]` | output page order is `PAGE THREE, PAGE ONE, PAGE TWO` |
| AT-X04 | export F2 with page 1 rotated 90° | output page 1 rotation = 90 |
| AT-X05 | export F3 (distinct page sizes) | output preserves each page's MediaBox |
| AT-X06 | merge doc A (3 pages) + doc B (2 pages), all | output has 5 pages in A-then-B order |
| AT-X07 | merge doc A range `2-3` + doc B range `1` | output has 3 pages |
| AT-X08 | export then re-export | byte-identical page structure, page count unchanged |
| AT-X09 | export a doc with 1 highlight markup | output page carries one `/Annots` entry of subtype `/Highlight` |
| AT-X10 | export a doc with 1 note markup | output page carries one `/Annots` entry of subtype `/Text` with the note body in `/Contents` |
| AT-X11 | output is re-openable | the exported file loads without error and reports the same page count |
| AT-X12 | sidecar export | JSON parses, has `version: 1`, and lists every markup of every page |
| AT-X13 | open a file whose pages carry a turn of their own (90°, 0°, 180°, −90°) and export it unchanged | every page is opened in its turn, and the export writes the same turns back |
| AT-X14 | open a file whose pages and annotations carry actions that start a program or run a script — a `/Launch`, a `/JavaScript`, a `javascript:` address, a script behind a chain of jumps — and export it | the export carries none of them: the entry of such an action is gone, the chain behind it is followed and the script at its end goes with it, an entry that is no action at all is left alone, a jump stays however its destination is written — an array or a dictionary — while a program or a script hidden beside the destination, or written where the destination stands, goes with the jump, and the document the user has open is read, never written |
| AT-X15 | open a file whose pages and annotations carry harmless triggers beside the scripts | the harmless triggers stay — a jump when a page opens, a link under the cursor — and the scripts go; a page whose triggers all ran a script is left without the entry |
| AT-X16 | a markup whose rectangle or whose quads are not numbers, and a layer whose numbers are not all numbers | the export writes no annotation over a place that is not a number, keeps the quads that are, draws an underline without a finite quad as a highlight, and leaves out a layer it cannot place while the others are burned |
| AT-X20 | an export that copied a page and did not use it | the file carries no object that nothing in it points at: the page that was not exported is gone with its text, the objects two exported pages share stay, and what the export made itself keeps its page |
| AT-X17 | an export of a document with bookmarks, attachments, page labels and tags; one with a button, a radio group and a signature field on an exported page; and one that is signed | beside its bytes the export returns what it left behind, each once and in a fixed order: the parts of the document first (`bookmarks`, `attachments`, `page-labels`, `tags`), then what its form does not carry (`buttons`, `signature-fields`, `signatures`, and `radio-groups` for the choice of a radio group that does not travel with the export), then the flattened pages (`fields-on-flattened-pages`, `annotations-on-flattened-pages`); a plain document loses nothing, a document that contributes no page names nothing, and a merge names the union over its documents |
| AT-X18 | a merge over a page that carries a redaction | the words under the box leave the file the way an export takes them out: the merged file carries no text under the box |
| AT-X19 | an export of the first page of a three-page document | the file carries no trace of the pages that were not exported: their text is in it neither as a page nor as an object nobody points at |
| AT-X106 | a page whose link, whose chain of jumps or whose own trigger jumps to another page — the destination written as an array, as a dictionary or on the link itself — exported without that page, and exported with that page under a redaction | the file carries no second copy of the page a jump names: a jump to a page the file carries leads to the written page — the first sheet of a page the rail holds twice — and the words a redaction took off that page are in no object of the file; a jump to a page the file does not carry is written without its target, nothing of that page is in the file, and the export names the link that lost its target. A link to the page it stands on follows the same rule when that page is cut |
| AT-X107 | a composite font whose CMap carries a literal string — the system information every honest CMap names, and a code written as a literal string — and a CMap with a bracket that opens a string the stream never closes, a closing bracket and a closing angle bracket that stand alone | the literal strings are read and their codes are mapped; an unterminated string and a stray closing delimiter are refused with the byte they stand at, and the reader returns — fails when the reader stands on a bracket for good and the words of a page never come | `tests/pdf/cmap.test.ts` |
| AT-X108 | a CMap of a hundred thousand pieces, a stream that inflates past the byte cap, and a stream no filter of the reader decodes | each is refused before the reader walks or decodes it whole — by its count of pieces, by its decoded length, and as a refusal of the content and not as an error of a filter — fails when a stream is decoded whole before its cap is looked at | `tests/pdf/cmap.test.ts` |
| AT-X109 | an export of the first page of a document whose second page carries a field with a value, and a kept annotation on the first page whose chain of parents names the form of the source; the same with a redaction box over the field and beside it | the file carries no field of a page that was not exported and no second form: the kept annotation stays for its look alone, the value of the field is in no object of the file, a field under a box stays on its page blank and a field beside the box is written anew under the one form of the file — fails when the chain of a kept annotation carries the form of the source along | `tests/pdf/exportFormChain.test.ts` |
| AT-X110 | a source that carries a second form beside the one its catalog names, reached by an annotation of a page that names the form as its parent | the export refuses to write the file and names the second form; a form nothing in the file points at is not counted — fails when a file is written that carries two forms | `tests/pdf/exportFormChain.test.ts` |
| AT-X21 | a merge of a document whose page 2 is deleted, whose page 1 is duplicated and whose pages were reordered | the merged file holds the pages the rail shows: the deleted page is in no file, the duplicated page is written as often as the rail shows it, and the pages stand in the order of the rail |
| AT-X22 | the range `2` of a document in the merge, and a range that cannot be read | the range names the slot of the rail — the second slot, whatever page of the source it holds — the dialog counts the pages that will be written and marks the deleted slots, and a range that cannot be read writes no file at all |
| AT-X23 | a split part, an extract range, a merge, a selection and the field of the inspector whose pages are all deleted | no file is written, and the workbench says which pages are gone |
| AT-X24 | a split of a document whose export carries a Bates stamp, a watermark, form values, the flattening of the form and the strip of the properties | every part carries them, the way the export of the document does |
| AT-X27 | a page with a redaction over a text | the exported page is a page and not a picture, the words under the box are gone from the file, and the words beside the box are still there |
| AT-X28 | a page the cut cannot follow (a picture under the box), with a picture of the page and without one | with a picture the page falls back to it and carries no text under the box; without one the export writes no file and says that the words under the box cannot be taken out |
| AT-X29 | an annotation of the source that lies under the box | it is gone from the exported file, and the annotations beside the box stay |
| AT-X30 | a field of the form whose widget lies under a redaction box | the value of the field is not written into the file - neither in the form nor in the look of the widget - and the fields beside the box keep their values |
| AT-X31 | a page that draws a form XObject with a matrix of its own, under a matrix of the page | the words of the form under the box are cut out of the file, and the page keeps its own content |
| AT-X32 | a page whose resources carry a pattern that draws words | the page is written as a picture, and the words of the pattern are not in the file |
| AT-X33 | a page whose words a Type 0 font draws through the CMap named Identity-H | the words under the box are cut out of the file like any other words, and the page stays a page |
| AT-X34 | a Type 0 page whose font names the widths of its CIDs in a /W array | the widths of the file steer the cut: a box that only reaches the glyphs the /W array places under it cuts the line, and the line beside it stays |
| AT-X35 | a font whose encoding renames glyphs through /Differences, with a /Widths array and without one | with widths of its own the line is cut by the widths of the file; without them, on a standard font, the renamed codes are measured with the widest glyph of the font and the line is cut all the same |
| AT-X36 | a Type 0 page the walker cannot follow: a named CMap it does not carry, vertical writing, vertical writing named in an embedded CMap | each such page falls back to the picture of the page, which takes every pixel under the box with it |
| AT-X37 | ink of a foreign alphabet: a burned word, a watermark, a Bates prefix or a form value written in Cyrillic or in Greek | the export embeds Noto Sans as a subset, draws the ink with it, and the words survive the file as words the reader reads back |
| AT-X38 | ink that carries a sign neither the standard fonts nor the carried faces carry (a Devanagari letter, a check mark, an emoji) | the export refuses before it writes anything, and names the sign and its place in Unicode |
| AT-X39 | a form value of a foreign alphabet | the value keeps a look of its own: the export draws it with the embedded font, and the file does not ask the reader to draw it |

## G. Burned ink (§2.6, §4.8)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-B01 | burn a text on an unrotated page | the exported page carries the text; its baseline starts at the left edge of the dragged box, one cap height below its top |
| AT-B02 | burn a text on a page that is turned by 90° | the text is turned with the page, so it is not lying on its side in the file |
| AT-B03 | burn a redaction | the exported page carries a filled path over the box; the fill is black and opaque |
| AT-B04 | burn a handwritten signature | the exported page carries the strokes of the signature as a stroked path |
| AT-B05 | a page that is written as a picture (a compression preset, or a redaction whose page cannot be cut) | the exported page carries an image instead of a content stream, has rotation 0 and the size of the displayed sheet |
| AT-B06 | a layer is placed on a page that is turned | the layer and the export agree on the place, to the point |
| AT-B07 | a layer is removed | the layer is gone from the export, undo restores it |
| AT-B08 | a watermark is placed | it covers the whole sheet, whatever rectangle the user dragged |
| AT-B09 | a page of the usual size and a page too large for the canvas of the browser | the page of the usual size gets every pixel it asks for, the large one is shrunk into the budget in the same proportions, and the canvas never comes without pixels |
| AT-B10 | a page with a redaction is flattened | the exported page is made anew: it carries the picture, its ink and the markups of the workbench and nothing of the source page — no content stream, no text, no link and no widget of the source |

## H. Search (§4.9)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-F01 | search for a word that is in the text layer | one hit, the rectangle of the run |
| AT-F02 | the word is split over two runs of the text layer | one hit that covers both runs |
| AT-F03 | search for a word that occurs three times | three hits |
| AT-F04 | search ignores the case of the needle | the hit is found |
| AT-F05 | search for an empty needle | no hits, no error |
| AT-F06 | the hits of a document | the hits are listed in page order |
| AT-F07 | the focus stands in the field of the find and F3 or Shift+F3 is pressed | the next or the previous hit is shown, as from the page |
| AT-F08 | a hit of the find and then a click on another thumbnail | the page of the hit does not come back; the user goes where they want |
| AT-F09 | hits of the search, then another document is opened, activated, or the active one closed | the hits and the cursor are gone; a document closed in the background leaves the search of the active one standing |

## I. Error handling (§4.1)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-E01 | load F5 | an error is raised, no document is added to the session |
| AT-E02 | load a password-protected PDF | error message names the password requirement, no crash |
| AT-E03 | export with an unresolved selection | export is blocked and the reason is shown |
| AT-E04 | a file larger than 200 MB | it is refused before it is read, and the message names the limit |
| AT-E05 | a page the viewer cannot show | the page stands as an empty placeholder labelled *page unavailable*, and the rest of the document stays usable |
| AT-E06 | an export that fails | the failure is reported in the banner; no file is written silently |
| AT-E07 | a PDF the owner restricted but left readable (empty user password), asked of the reader | the message names the restriction and asks for no password; a file the reader cannot open either stays a password request |

## J. UI contract (§3, §5, §6)

| ID | Criterion |
| :--- | :--- |
| AT-U01 | Every listed shortcut in §3 is bound exactly once and documented in the shortcuts sheet |
| AT-U02 | The thumbnail rail is a listbox; each page is an option with `aria-selected` |
| AT-U03 | The status bar reports the active page and the total page count |
| AT-U04 | The dirty indicator appears exactly when the document has unsaved changes |
| AT-U05 | Empty state (no document) shows the drop target and the keyboard hint |
| AT-U06 | After the initial load the app makes **zero** network requests to hosts outside its own origin: no telemetry, no font or script from a CDN, no remote API. It asks its own origin for three kinds of work and for nothing else — the worker of the reader when the first document opens, the chunk of the packed faces when an export first draws a sign outside the standard fonts, and, when a proof of a picture runs, the worker of the crops, the worker of the engine, one core and the language data of its two tongues (§AC). *Amended for same-origin bundled OCR assets.* |
| AT-U157 | The faces the export embeds travel gzipped inside the bundle: no chunk carries a face raw, every face of the source is in the bundle, and the packed faces are clearly smaller than the raw ones would be; they travel in one chunk of their own that the page does not name at its load — the entry chunk carries no face, asks for that chunk and stays under 340 kB gzipped, so the first screen does not wait for the faces — and an export whose ink stays inside the standard fonts never asks for the chunk |
| AT-U158 | The crop tool armed by `C` or by the button of the page panel | the tool is armed, the status bar names the crop, and a drag on the sheet hands the narrowed rectangle over as the crop of that page |
| AT-U159 | A page that carries a crop | the sheet veils the part the file does not keep and frames the box, the rail marks the page, the panel names the kept size and says that the content outside stays in the file, and *Reset crop* is on only while a crop stands |
| AT-U160 | the question of a start over work kept on a sealed file, and the notice of the work that waits in this browser or in a session file, in German | the question says that the work comes back with the password and its way out is no refusal; the notice says where the work stands, and its ways are *Passwort eingeben* and the way to throw the work away |
| AT-U07 | Zoom is clamped to 25 %…400 % and `fit-width`/`fit-page` are reachable |
| AT-U08 | `prefers-reduced-motion` disables transitions |
| AT-U09 | All text meets WCAG AA contrast against its surface |
| AT-U10 | At 390 px viewport width the workbench reflows to a single column with the canvas first |
| AT-U11 | The form panel shows the value the document carries for a text field |
| AT-U12 | The form panel offers a reset for a changed field only |
| AT-U13 | A read-only field is shown as text, never as an editable control |
| AT-U14 | A dropdown lists every option of the field plus the value the document carries |
| AT-U15 | The form panel says plainly that a document has no fields |
| AT-U16 | The Bates panel shows its settings only while the stamp is switched on |
| AT-U17 | The Bates panel previews the first stamp of the run |
| AT-U18 | A change in the Bates panel is handed to the caller as a partial configuration |
| AT-U19 | A bookmark with a page opens that page |
| AT-U20 | A bookmark whose destination cannot be resolved opens nothing |
| AT-U21 | The outline panel says plainly that a document has no bookmarks |
| AT-U22 | The watermark panel shows its settings only while the mark is switched on |
| AT-U23 | A change in the watermark panel is handed to the caller as a partial configuration |
| AT-U24 | The watermark panel offers the page range only for the range scope |
| AT-U25 | The watermark panel switches the mark on and off |
| AT-U26 | The properties panel shows the properties of the document |
| AT-U27 | A change in the properties panel is handed to the caller as a patch |
| AT-U28 | The properties panel offers to strip the properties and to bring them back |
| AT-U29 | The extract dialog lists the pages of the expression |
| AT-U30 | The extract dialog lists one file per range of the expression |
| AT-U31 | The extract dialog blocks the export of an expression that names no page |
| AT-U32 | The extract dialog reports an invalid expression |
| AT-U33 | The extract dialog hands the expression to the caller |
| AT-U34 | The watermark panel takes a negative angle |
| AT-U35 | A cleared number field keeps the number it carried |
| AT-U36 | The watermark panel keeps the size inside its bounds |
| AT-U37 | The watermark panel reports a page range that names no page |
| AT-U38 | The extract dialog hands the expression to the caller for a split |
| AT-U39 | The extract dialog names the pages the user deleted |
| AT-U40 | The extract dialog writes no file when every named page was deleted |
| AT-U41 | The extract dialog closes with the escape key |
| AT-U42 | A number field keeps the digits that were typed |
| AT-U43 | A number field writes a decimal as it was typed |
| AT-U44 | A number field snaps into its bounds when it loses the focus |
| AT-U45 | A number field keeps the number it carried when it is cleared |
| AT-U46 | A number field leaves the number alone when the text cannot be read |
| AT-U47 | The split, merge and shortcuts modals close with the escape key |
| AT-U48 | A modal keeps the escape key bound while it is on the screen |
| AT-U49 | The keyboard of the workbench is held while a modal stands open |
| AT-U50 | In the narrow view a thumbnail of the strip keeps the proportions of its page |
| AT-U51 | Up to 1023 px wide the name of the document and the export share the first row of the toolbar |
| AT-U52 | A dialog takes the focus when it opens and hands it back to the opener when it closes |
| AT-U53 | The Tab key stays inside an open dialog |
| AT-U54 | Fit page shows the whole active page: the canvas reports its visible room, padding taken off |
| AT-U55 | Without a document the zoom and the export controls are disabled, the zoom shows no readout and the zoom keys change nothing |
| AT-U56 | The signature pad never gets wider than the dialog around it |
| AT-U57 | Every colour swatch is a target of 44 px |
| AT-U58 | The hidden file input is no tab stop; the Open button opens it |
| AT-U59 | A click on the backdrop of an open dialog leaves the focus where it is |
| AT-U60 | Without a document the status bar names no page |
| AT-U61 | A dialog hangs from a fixed top edge and keeps a line for the message under its field |
| AT-U62 | An invalid page list is a message under the field and never a file of the preview |
| AT-U63 | The preview of the extract dialog tells what the button will write |
| AT-U64 | A native radio or box takes the accent of the workbench |
| AT-U65 | A message of a dialog is body text and keeps AA against every surface |
| AT-U66 | A primary button that is disabled does not call for a click |
| AT-U67 | Without a document no zoom mode is marked as on |
| AT-U68 | The shortcuts sheet keeps its title and its actions in view while its list scrolls |
| AT-U69 | The empty workbench keeps its stage when the view is narrow |
| AT-U70 | A merge waits until every page range can be read |
| AT-U71 | A file of the merge queue is named as it is spelled |
| AT-U72 | The page on the canvas wears a line around its thumbnail in the rail |
| AT-U73 | The bar of the page operations stays in view while the list scrolls |
| AT-U74 | The page operations start at the edge of the thumbnails and fit beside the scrollbar; six targets of 44 px stand as three columns of two |
| AT-U75 | The label of a check box is a target of 44 px |
| AT-U76 | A long name of a program in the properties wraps instead of ending in dots |
| AT-U77 | The keys of the hint stand in one cap, as in the sheet of the shortcuts |
| AT-U78 | The count of the ink sits on the corner of its thumbnail |
| AT-U79 | A click on a thumbnail selects the page and brings it into view; a toggled or ranged click leaves the page where it is |
| AT-U80 | The strip of the narrow layout is as tall as its pages |
| AT-U81 | Only the canvas names the bare class of a page; the shortcuts name their columns as a child of the dialog |
| AT-U82 | A page that is wider than the canvas can be scrolled to both of its edges |
| AT-U83 | The page under the middle of the canvas becomes the active one once the scrolling rests; the page the canvas was sent to keeps the lead while most of it is in view |
| AT-U84 | A page that is activated by pointing at it stays where it is: the canvas does not move under the pointer |
| AT-U85 | The rail keeps the active page in view, below the bar of the page operations |
| AT-U86 | A thumbnail keeps the shape of its page before the page is painted, so the rail does not grow while it is scrolled |
| AT-U87 | A dialog and the banner are painted above the bar of the page operations, which is sticky and sits in a layer of its own; the banner stays behind an open dialog |
| AT-U88 | At the limits of the zoom (25 % and 400 %) the step that would cross the limit is switched off |
| AT-U89 | Fit page and Fit width fit the active page in the shape it lies: a page turned onto its side is as wide as it is tall |
| AT-U90 | A value of the properties that wraps starts its lines at the left |
| AT-U91 | The input that a message of a dialog complains about wears the border of the message |
| AT-U92 | A value of the properties breaks at a boundary of the text, not in the middle of a word; a value with no boundary at all is broken anywhere |
| AT-U93 | The two ways of reading the page stand next to each other, also in the narrow window |
| AT-U94 | The extract dialog names the pages that go into the output, and lists them without a number of its own |
| AT-U95 | The value of a property takes the whole width of the panel, so that a long path is not cut at the edge of it |
| AT-U96 | No rule dangles at the end of a row of the narrow toolbar |
| AT-U97 | The extract dialog says what it writes before it lists the pages, and names the pages the document does not have |
| AT-U98 | Up to 799 px wide, and in portrait up to 1023 px, the workbench stacks its zones in the order canvas, rail, inspector, and the canvas takes the whole width |
| AT-U99 | The toolbar breaks its row where the window is too narrow for it: no button leaves the window, the operations and the export move to the next row as one block from 1024 px and up to 1023 px the operations take the next row from the left, and the row of the grid follows the toolbar |
| AT-U100 | In the strip of the stacked view the number of a page stands under its thumbnail, on the line of the numbers of the other pages — a page turned onto its side included |
| AT-U101 | Wherever the toolbar has more than one row, its rows lie at the same distance |
| AT-U102 | No row of the operations holds one button alone |
| AT-U103 | On a phone up to 479 px the toolbar shows the mark of the app without its name, so the name of the document keeps its row |
| AT-U104 | The name of the document takes the room of its row and ends in an ellipsis only where the row is too narrow for the name alone |
| AT-U105 | An example of what to type, set as code, takes the mono face of the interface |
| AT-U106 | The drop area of the first screen is a button that opens the file chooser and hands on the chosen files, as the drop does; its description is the sentence that the file never leaves the machine |
| AT-U107 | The field that carries the words of a text, a stamp and a watermark is labelled *Text* |
| AT-U108 | Where nothing hovers, as on a phone, the first screen names no key of the keyboard; the visual proof measures it with a finger instead of a mouse |
| AT-U109 | A file the engine reads but the viewer cannot show is refused as a damaged file, with the words of the workbench and not of the library |
| AT-U110 | Restore deleted pages is off until a page is deleted |
| AT-U111 | Every button, field, swatch, well and label of the workbench is a target of at least 44 × 44 px |
| AT-U112 | The icons of the page operations are drawn, not glyphs, and every one of them carries its name as a tooltip |
| AT-U113 | A control that is switched off is told from a control that is on: its words keep AA for interface chrome and stand at least 3:1 below the words of a control that is on, and it has a surface of its own |
| AT-U114 | After a document is opened the tools of the inspector — *Markup* and *Flatten* — stand inside the inspector without scrolling, above the panels of the document |
| AT-U115 | A hit of the find marks the characters that were found, not the run of text that carries them |
| AT-U116 | The find panel says nothing about hits before anything was searched |
| AT-U117 | One word for the ink that becomes part of the file — *Flatten*; one feature called *Watermark* — the mark of the export; every export is written *& export* |
| AT-U118 | The sheet of the shortcuts names the tools the way the tools name themselves |
| AT-U119 | The merge dialog adds a document from inside the dialog, at the end of the queue, and refuses a merge that would write no page with a word |
| AT-U120 | The panel of the watermark previews the mark on a page, and its size, opacity and angle carry their unit |
| AT-U121 | *Clear* is off while the pad of the signature is empty |
| AT-U122 | The split dialog shows no example inside the field it asks for, names its example, and names the separator above the preview of the parts |
| AT-U123 | In the stacked view the canvas takes more than half of the height of the window |
| AT-U124 | The ink of the workbench has one spelling: the six annotation colours are written once, in the core; the theme declares no token for them; the accent is asked for by name |
| AT-U125 | A tab that carries a document with unwritten work that the browser does not keep asks before it closes |
| AT-U126 | The keys the specification names and the keys the registry binds are the same set |
| AT-U127 | Every key of the registry is bound to the command the specification names for it |
| AT-U128 | The colour well of the watermark shows the colour on the paper the mark is written on, so the default dark ink is not a hole in the dark panel and a white mark is not a missing control |
| AT-U129 | A PDF dropped on the open workbench is opened the way *Open document* opens it, and the browser does not leave the page to show the file |
| AT-U130 | A file that is not a PDF, dropped on the first screen or chosen through its button, is reported by the message of the workbench, and no document is opened for it |
| AT-U131 | A check box, a radio button or the colour well of the inspector has the focus: the keys of the workbench run as from the page |
| AT-U132 | A PDF dropped while a dialog stands open opens nothing, and the browser does not leave the page to show the file |
| AT-U133 | A PDF and a file that is not a PDF are opened together, in either order: the PDF opens and the message still reports the file that is not a PDF |
| AT-U134 | A second export of the working document is named `<name>-edited-2.pdf` and a third `-edited-3.pdf` (§4.11) |
| AT-U135 | A dialog takes the focus on its first control a person can reach, and the Tab key wraps from its last to its first: a hidden input, a control out of sight, one hidden from readers, an inert one and one switched off with its group are no stop |
| AT-U136 | A part of the workbench that throws while it is drawn is caught: the screen says what happened and takes the workbench back, the open documents, their ink and their history stay where they were, the open document can be written from that screen, and a net under the root catches a throw above the workbench |
| AT-U137 | The list of the pages is a stop of the Tab key and walks with its keys: Down and Up go to the next and the previous page, Home and End to the first and the last; a plain key selects the page it comes to and shows it, with Shift it extends the selection from the anchor and the canvas stays, Space selects the page the keys stand on and Ctrl+Space toggles it; the keys are bound in the registry and nowhere else, the list names the page the keys stand on, and that page is kept in view |
| AT-U138 | A deleted page is told by its empty frame, the cross in it and the line through its number, not by fading: the frame stands at 3:1 and the number at 4.5:1 against every surface of the rail, and a screen reader hears that the page is deleted |
| AT-U139 | An export that left something behind says it in one message: a screen reader announces it and it takes no focus, it names what was left behind in a fixed order, it goes away when it is dismissed or when the next export replaces it, and an export that carried everything leaves no message |
| AT-U140 | Every command of §3 of [`SPEC_WALL.md`](SPEC_WALL.md) does what the wall names for it: its key is pressed on the window of the workbench — the gesture of a pointer is made on the thumbnail — and the session shows the effect. The proof of a command quotes the words of the wall it proves, and the wall carries those words |
| AT-U141 | The proofs of the commands are the commands of the registry: a command without a proof, and a proof without a command, fails the gate |
| AT-U142 | The key of a command, pressed as an event of the keyboard, reads back as the key the registry writes, so a proof presses the key the specification names and no other |
| AT-U143 | The counter of the export is kept in the profile of the browser: a second export of the same file after a reload of the page carries the counter as well, and the browser never names a file by its own rules (§4.11). Where the profile cannot be written the counter still goes up, and two names that differ in nothing but their case are counted as one file |
| AT-U144 | The Delete key is pressed with a markup held by the inspector | the markup is removed, not the pages; without a markup held, the deletion takes the pages of the selection |
| AT-U145 | Ctrl+G is pressed and the dialog is answered with the number of a page | the workbench goes to that page; an answer that is no word of a number changes nothing |
| AT-U146 | the switch of the language in the toolbar is pressed from English to German | the words of the workbench change in place — buttons, panels, notes, the questions of the keys — and the pair of buttons carries its pressed states |
| AT-U147 | the choice of language is written to the profile of the browser and the page is mounted again | the workbench speaks the chosen language without a click, and the stored choice wins over the language of the browser |
| AT-U148 | the workbench is started with no stored choice | it speaks the language of the browser where the browser names one it speaks, and English otherwise |
| AT-U149 | the stored entry names no language the workbench speaks | the workbench falls back to English |
| AT-U150 | the workbench is started in German | the page names its language for the reader of a screen from the first start on |
| AT-U151 | the tables the components receive whole — the keeping, the export report and the notice of the kept work | they answer with the words of the session, German where German is chosen |
| AT-U152 | a word a component asks for, or a sentence the sandbox throws, is not in the German table | the gate fails, and no word of the workbench stands missing |
| AT-U153 | the choice of language cannot be written to the profile | the words change for this tab all the same, and nothing breaks |
| AT-U154 | a word of the German table is asked by no component | the gate fails: the table carries no orphan |
| AT-U155 | English is the default | every word answers itself; the workbench reads exactly as it did before the languages came |
| AT-U156 | the languages of the browser are read on the first start | the first language the browser names that the workbench speaks decides; a German far down the list does not speak over the languages before it |
| AT-U161 | a password typed into the prompt of a sealed file and submitted with the Enter key | the workbench tries the password the same way pressing the primary button does |
| AT-U162 | the status bar stands with a document open, and the help center is opened | a link named `GitHub` at the end of the status bar leads to the repository of the workbench and lies outside the live region, so no reading of the page names it; the help center carries the link to the repository and beside it a link to the author |

## K. Repository hygiene

| ID | Criterion |
| :--- | :--- |
| AT-H01 | `node scripts/zero-leak-guard.mjs --worktree --history` passes |
| AT-H02 | No absolute local path, secret, private key, private IP, private host name, password inside an address or AI trace exists in the tree or history |
| AT-H03 | `npm run lint` (typecheck) reports no error |
| AT-H04 | `npm run build` succeeds |
| AT-H05 | `npm test` is green |
| AT-H06 | `npm run proof` writes twenty-three screenshots: the first screen at the desk (1440 px) and on a phone (390 px), the workbench as a document opens it, the desk, the watermark settings, the extract dialog, the properties, the fields of the form, half of a wide screen (960 px), a tablet in portrait (820 px), the narrow view (390 px), a refused file, the work a reload brings back, and the work kept on a sealed file — the question of a start at the desk and on a phone, the notice of the work that waits on the first screen at the desk and on a phone, and the notice over an open page at the desk, in a window of a laptop (1280 px), in a small landscape window (1024 px) and on a phone — and the report of a sealed export at the desk and on a phone. The pictures of the tree in the directory of the platform under `docs/visual-proof/` are the ones of the tree |
| AT-H07 | Every screenshot of an open document in `docs/visual-proof/` shows the toolbar and the thumbnail rail without overlapping text or a control cut in half, `desktop-workbench.png` shows the burned signature and note, and the pictures of the first screen show the drop area whole |
| AT-H08 | Two runs of `npm run proof` write the same twenty-three pictures, as far as the eye can tell, so a clean tree stays clean |
| AT-H09 | `npm run proof` starts its preview although a preview of the same tree is already open |
| AT-H10 | `npm run proof` measures the layout at 375 px, 412 px, a phone on its side (667 px), 800 px, 820 px in portrait, 960 px and 1024 px and fails on a button outside the window, a canvas under 300 px or beside its zones, an export that left its row, rows of the toolbar at different distances, a row of the operations with one button alone, a number of a page that left the line of the other numbers (a page turned onto its side included) or a name of the document that is cut; before a document is opened the first screen is measured at the desk, at these sizes and as a phone with a finger instead of a mouse, and the run fails on a zoom readout without a document, on a drop area that is no button or does not lie whole between the toolbar and the status bar, or on a hint of the keyboard where nothing hovers |
| AT-H11 | The suite opens a document with the engine of pdf.js and logs no warning about the standard fonts |
| AT-H12 | `npm run proof` serves the bundle it built on a port of its own, refuses to measure a server that does not answer with the workbench, and says so when its own preview did not start |
| AT-H13 | A private host name — a name under a suffix the public DNS does not delegate — is refused in the working tree, in the index, in the message of a commit and in the history of a file that was committed and cleaned again, while a member of a type that ends in the same word and a file whose name carries the suffix are left alone |
| AT-H14 | `npm run proof` leaves the tree clean: it writes its pictures into a scratch directory and compares them with the pictures of the tree. Only `npm run proof:commit` renews the pictures of the tree |
| AT-H15 | The proof draws the same picture on every machine: the browser is launched without the subpixel antialiasing, the hinting and the subpixel position of the operating system, so the picture is a function of the letter shapes of the fonts that travel with the bundle |
| AT-H16 | `npm run proof` walks the work kept on a sealed file against the bundle and fails on a question of a start that does not say that the work comes back with the password or whose way out is a refusal, on a notice of the waiting work kept in this browser that can be waved away, on a way of the first screen — the notice or the session file — that is cut, lies not whole in the window, is a button under 44 × 44 px, carries a label on two lines or is covered, and on a notice over an open page whose way fails the same or that covers a button of the toolbar, of the page operations, of the inspector or of the status bar; the notice over a page is measured at the desk, in a window of a laptop (1280 px), in a small landscape window (1024 px) and on a phone, and last the password brings the page back as it was turned |
| AT-H17 | `npm run docs:check-drift` takes the digest of a watched source, of a page of the wiki and of the online help over their text: a checkout that ends its lines with a carriage return reads as the same file and as nothing stale, and a changed word reads as a stale video |
| AT-H18 | `public/robots.txt` lets every crawler in and names the sitemap; `public/sitemap.xml` is well formed and names the workbench and its online help on the origin that `index.html` declares canonical; the page carries that canonical address, the tags of the Open Graph and a block of JSON-LD that describes a free software application with the repository `package.json` names, and a notice for a reader without script that leads to the online help, the repository and the author; the online help page carries its own canonical address and the same links |
| AT-H19 | No page of `docs/wiki/` links to a relative `*.md` file of the code repository and none to a file under `blob/<branch>/`: a link in a code span is text and is not read, and a link to a page of the wiki, to an anchor of the page itself or to an absolute address stands. The publisher refuses such a page before it touches the wiki, names the page and the line, and ends with the code 1 |
| AT-H20 | `npm run wiki:publish` puts the pages of `docs/wiki/` into the wiki repository `<repository>.wiki.git`: it takes every page of the tree at the first run, changes a page that moved on, takes away a page the tree no longer generates and leaves a page a person wrote alone. A wiki that has no page yet is not written: the run ends with the code 2 and the one address of the form of the first page. `npm run wiki:publish -- --open` leads through that page in one run: the page goes onto the clipboard of the machine, the form opens in the browser, and the run looks again until the repository stands — up to ten minutes, or as long as `--wait=<seconds>` says, up to an hour — and publishes by itself then; a page that does not stand in time ends the run with the code 2, a `--wait` that names no number or more than an hour, or a flag the run does not know, with the code 1. `npm run wiki:publish:check` writes nothing, opens no form and names the pages that differ |
| AT-H21 | `npm run docs:check-drift -- --json` names for every video, beside its state and its reasons, the two digests the guard took — of the watched sources and of the narration — and `--stamp-video` writes the same two into `docs/help-sync-state.json`: another word in the narration moves the digest of the narration and leaves the digest of the sources. The producer takes the digest of a narration from this report and from no reckoning of its own, to tell a take of a release that spoke this narration from one that spoke another |
| AT-H22 | `npm run live:smoke` asks the target with `HEAD` for every video of the manifest, in both of its containers, and fails the run on one that is not answered with 200, a type `video/*` and a length above zero: a video that is not on the target, one the server answers with the page, and an empty file each fail, and the run names the file |
| AT-H23 | `npm run videos:rehearse` walks every scenario against the built bundle, without a track and without a tape, and ends with the code 1 on a step the narration speaks about that did not happen or on a scenario that raised, naming the step and the scenario; it ends with the code 0 when every step of every scenario happened. `npm run videos:refresh-stale` stamps a video only when its scenario took every step: a video with a step that did not happen is written, named and not stamped, and the run ends with the code 1. A track that is missing keeps the other videos from nothing — the run names the video, goes on and ends with the code 1 |
| AT-H24 | The publisher refuses a repository address that carries a password before git runs and before a browser opens: the run ends with the code 1 and a line that says the address must be without a password, the password stands in no line of the output, the trace of git is not written, and the form of the browser — `browserCommand` and `openInBrowser` — refuses such an address on every platform; the publisher asked in a process answers `failed` with a message that names the password |

## L. Interactive form (§4.13)

The model of a field is plain data: the name, the kind, the value the document carries,
the options of a choice field and the widgets that draw it.

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-I01 | a checked box | the value means "checked" |
| AT-I02 | an empty or off box | the value means "unchecked" |
| AT-I03 | the state of a box | the value `Yes` or `Off` |
| AT-I04 | a field and no entry of the user | the value of the document is shown |
| AT-I05 | a text, a checkbox and a dropdown, one of them read-only | only the two editable fields are offered |
| AT-I06 | a value that differs from the document | the field is reported as changed |
| AT-I07 | an entry that is set and then dropped | the other entries stay untouched |
| AT-I08 | the name `invoice.recipient` | the label is `recipient`, the name stays visible |
| AT-I09 | the value `Germany, France` of a choice field | the two options are listed |

The reading and the writing of a real form happen in the export.

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-I10 | a document with a text field, a checkbox and a dropdown | the three fields are read, in that order |
| AT-I11 | the same document | the values `ACME`, `Yes` and `Germany` are read |
| AT-I12 | the same document | the options of the dropdown are read |
| AT-I13 | the same document | the widget of a field knows its page and its place |
| AT-I14 | a document without a form | no form is reported, and none is invented |
| AT-I15 | an export with a value for a text field and a checkbox | the export carries the new values |
| AT-I16 | an export without flattening | the fields of the export stay fillable |
| AT-I17 | an export with flattening | the export has no fields left and the value sits in the page |
| AT-I18 | an export of a document with a form | every field has its widget on the page again |
| AT-I19 | an export of a page with a button, a radio group and a signature field | the group of the radio is written: its option stands on the page again under the word the look of the source spoke, and the export names the button and the signature field it does not write |
| AT-I20 | an export of a page with a signature field that is signed | the export names the signature: it does not hold for the file that was written again |
| AT-I21 | an export with a value a character of which the standard font does not carry | the field keeps its value and its widget stands on the page, and the form is marked for the reader to draw |
| AT-I22 | an export of a page that is flattened and carries a field | the field is not in the form of the export, and the export names it |
| AT-I23 | a radio group whose file carries export values | the on state of every widget is read out of its look and spoken as the export value it maps to, so a choice and its widget find each other |
| AT-I24 | a radio group whose file names no export values | the options and the value are the on states of the looks of the widgets, and every widget speaks the same word as the value |
| AT-I25 | an export with a choice of the user for a radio group | the group stands in the form of the export with every widget at the place of its source and the word its look spoke as the on state, the choice is the value of the field, a reader reads it back, and a flattened form bakes the dot of the chosen option into the page |
| AT-I26 | a radio group in the panel | the words of the group are offered as a choice the way a dropdown offers its options, and the choice of the user is written into the export |
| AT-I27 | a radio group whose choice does not travel: every widget stands on a page the export does not keep, or the choice of the field is a word no kept widget speaks | the export names the choice as left behind, and a choice that travels is named by no one |
| AT-I28 | a field whose look names a face of its own | the model reads the face the file asks for, and the export writes the value with that face; the appearance of the written field speaks the face the value was drawn with, and the resources of the form carry it so a reader that draws the field itself finds the face the word names; a face no resource answers keeps the face of the writer |
| AT-I29 | a widget whose mark names a background (/MK /BG), on the widget or on the field | the model carries it as red, green and blue in 0..1: a grey of one, a colour of three, a printing colour of four turned the way ink turns into light; a mark that names none leaves the model with no colour |
| AT-I30 | a widget whose file sets Invisible (1), Hidden (2) or NoView (32) | the model answers that the document keeps the widget off the screen for any of the three, and carries the bits the file wrote, so the export can write the same flag back |
| AT-I31 | a field whose default appearance names the colour its value is drawn with — RGB, grey or a printing colour | the model reads the colour as red, green and blue in 0..1; a field that names no colour, a colour in a space of its own, or an operator badly spoken leaves the model with no colour, and the ink of the screen and of the export turns black |
| AT-I32 | visible, editable widgets on a page — unrotated or turned, with or without a crop box | the layout excludes read-only, hidden, button, signature and outside-crop widgets and orders the remaining widgets in displayed reading order (top to bottom, left to right) |
| AT-I33 | text, multiline text, checkbox, radio and dropdown widgets rendered directly on the page sheet | typing, toggling, choosing an option or clearing a source-checked box updates the value and masks a cleared box cleanly |
| AT-I34 | the highlight toggle and the active field focus across the page and the form panel | highlighting marks editable widgets on the sheet, active focus highlights both views together, and arming a page tool takes pointer and tab focus off the page form controls |
| AT-I35 | keyboard traversal across interactive widgets on a page sheet | widgets follow reading order via Tab and Escape blurs the active field back to the sheet |
| AT-I36 | the form panel of a document carrying interactive fields | the panel opens with the highlight switch, names required fields, and offers a 44 px locate button that jumps to the widget page |
| AT-I37 | an optionlist carrying more than one selected option | the export preserves multiselect and writes every selected option back into the file |
| AT-I38 | a script of a field written as a plain string: one of two hundred thousand signs, one of five hundred thousand, and one string shared by two hundred fields | the string gets the bound of a stream — 65536 signs: a shorter one is read in pieces and the field says why its script does not run, a longer one is not read and the field says so by the bound, and a string is decoded once per object however many fields share it — fails when the decoder spreads the signs of a string as arguments and ends the read of the form in a stack overflow | `tests/pdf/formBounds.test.ts` |
| AT-I39 | fields named the way a file likes: a name of 4096 signs and one of 250 000, a chain of three parents and one of forty-one, a field named as its own ancestor, a name written as a name or as a number, a signature under a name too long to read, and an issue over a field of 250 000 signs | a field is read under a name of at most 4096 signs joined over its parents to a depth of 32, and none beyond: the reader returns from the ancestor that is its own, from a name of another shape and from one too long, says how many fields it did not read, names the signature by nothing, and cuts the name of an issue to two hundred signs — fails when the walk of the parents ends in a stack overflow, the read of a name throws or a name of any length reaches the panel | `tests/pdf/formBounds.test.ts`, `tests/ui/formCheck.test.tsx` |
| AT-I40 | a field whose widget has no rectangle, and a field whose value is a string of five hundred thousand signs | the first is read without a place and the second is left out and said by its count, and the file opens either way — fails when a widget without a rectangle throws in the read of its place and the file does not open | `tests/pdf/formBounds.test.ts` |

## M. Bates numbering (§4.14)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-N01 | the number 1 with four digits | `0001` |
| AT-N02 | the start number 10 and the third stamped page | `012` |
| AT-N03 | the prefix `INV-` | the label is `INV-0001` |
| AT-N04 | three stamped pages | the labels `01`, `02`, `03` |
| AT-N05 | the lower right corner | the stamp sits at the margin, right aligned |
| AT-N06 | the upper left corner | the stamp sits at the margin, left aligned |
| AT-N07 | the lower centre | the stamp sits in the middle of the sheet |
| AT-N08 | a footer line | the footer stands below the number |
| AT-N09 | an empty footer | there is no footer |
| AT-N10 | a configuration outside its bounds | the numbers are kept inside their bounds |
| AT-N11 | an export with a stamp on the first page | the page carries `INV-0007` |
| AT-N12 | an export with a stamp on the first page | the second page carries no stamp |
| AT-N13 | an export with a stamp on both pages | the pages carry `INV-01` and `INV-02` |
| AT-N14 | an export with a footer | the page carries the footer as well |
| AT-N15 | an export without a stamped page | no stamp is written |

## N. Outline (§4.15)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-O01 | a tree of bookmarks | the entries are listed depth first |
| AT-O02 | the same tree | every bookmark is counted |
| AT-O03 | a known handle | the bookmark is found |
| AT-O04 | a page | the bookmarks of that page are collected |
| AT-O05 | an empty tree | nothing is listed, no error |
| AT-O06 | a document without an outline | the tree is empty |
| AT-O07 | a bookmark with a page reference | the page is read |
| AT-O08 | a bookmark with a named destination | the destination is looked up |
| AT-O09 | a bookmark without a destination | the page stays unknown |
| AT-O10 | a bookmark with children | the children are read as well |
| AT-O11 | a bookmark without a title | the title is `Untitled` |

## O. Session state (§4.13–§4.15)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-C01 | a value the user entered | the document keeps it |
| AT-C02 | a value that is dropped | the field falls back to the value of the document |
| AT-C03 | a filled field | the document is reported as unsaved |
| AT-C04 | an undone filled field | the document is clean again |
| AT-C05 | the bookmarks of a document | they are stored with the document |
| AT-C06 | the bookmarks of a document | they are not an undoable change |
| AT-C07 | a new Bates configuration | the parts that were not changed stay as they were |
| AT-C08 | the stamp is switched on and off | the flag follows |
| AT-C09 | the scope of the stamp | the pages that carry a stamp are remembered |
| AT-C10 | the choice of the flattening | it is remembered |
| AT-C11 | a name typed into a field, letter by letter | one undo takes the whole name back |
| AT-C12 | a value that is set to the value it already has | the undo stack does not grow |
| AT-C13 | a title the user typed | the document keeps it |
| AT-C14 | a changed title | the document is reported as unsaved |
| AT-C15 | an undone changed title | the document is clean again |
| AT-C16 | a title typed letter by letter | one undo takes the whole title back |
| AT-C17 | stripped properties | the properties are empty and the export is told to carry none |
| AT-C18 | restored properties | the properties of the file are back and the export is told to carry them |
| AT-C19 | a new watermark configuration | the parts that were not changed stay as they were |
| AT-C20 | the watermark switched on and off | the flag follows |
| AT-C21 | the watermark and the export | the export carries the mark only while it is on |
| AT-C22 | the properties of the active document | the export carries them |
| AT-C23 | stripped properties and the export | the export is told to carry none |
| AT-C24 | an undone strip | the properties and the export flag come back |
| AT-C25 | a redone strip | the properties are stripped again |
| AT-C26 | a property typed after a strip | the export carries it |
| AT-C27 | a watermark configuration outside its bounds | the state keeps it inside them |
| AT-C28 | one document stripped and another left open | the other document is untouched |

## P. Watermark (§4.16)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-W01 | the scope `all` and four pages | every page carries the mark |
| AT-W02 | the scope `even` and five pages | the second and the fourth page carry the mark |
| AT-W03 | the scope `odd` and five pages | the first, the third and the fifth page carry the mark |
| AT-W04 | the scope `range` and the range `1-3, 5` | the first, the second, the third and the fifth page carry the mark |
| AT-W05 | a range that names no page | no page carries the mark |
| AT-W06 | a range that reaches past the document | the range is clamped to the pages of the export |
| AT-W07 | a size outside its bounds | the size is kept inside its bounds |
| AT-W08 | an opacity outside its bounds | the opacity is kept between 0 and 1 |
| AT-W09 | the angle `-45` and the angle `315` | both describe the same line |
| AT-W10 | a configuration with a text and a colour | the text and the colour stay as they are |
| AT-W11 | a range with spaces around it | the spaces are trimmed |
| AT-W12 | an export without pages | no page carries the mark |
| AT-W13 | an export with a marked page | the page carries the text of the mark |
| AT-W14 | an export with an unmarked page | the page carries no text of the mark |
| AT-W15 | a mark with an opacity | the page carries the opacity in its graphics state |
| AT-W16 | a mark at `-45°` | the text matrix of the page turns the text |
| AT-W17 | a mark without a text | nothing is written |
| AT-W18 | a mark on every page of the export | every page carries the text |

## Q. Extract and split (§4.17)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-K01 | the range `1-3, 5, 8-10` | the pages 1, 2, 3, 5, 8, 9 and 10 are taken |
| AT-K02 | the range `2` of five pages | the page 2 is taken and the others are left out |
| AT-K03 | the range `3, 1, 3` | the pages are sorted and the duplicate is dropped |
| AT-K04 | a range that names no page | no page is taken, no error |
| AT-K05 | an invalid range | the range is reported |
| AT-K06 | the range `1-3, 5, 8-10` | three files are planned, one per range |
| AT-K07 | the range `5, 1-2` | the files keep the written order |
| AT-K08 | the range `1-2, 6-7` | the pages between the ranges are in no file |
| AT-K09 | a range that names no page | no file is planned |
| AT-K10 | an invalid range | the split is reported |
| AT-K11 | the ranges `1-3` and `5` | the ranges hold four pages |
| AT-K12 | the range `5` and the range `8-10` | they are named `page 5` and `pages 8-10` |
| AT-K13 | the pages `1, 2, 3, 5` and the deleted page `2` | the pages `1, 3, 5` are still there |
| AT-K14 | the pages `1, 2, 3` and no deleted page | every page is still there |
| AT-K15 | the range `1-3` and the deleted page `2` | the range holds two pages |
| AT-K16 | the range `1-3` and every page of it deleted | the range holds nothing |
| AT-K17 | the split dialog of a document whose page 2 is deleted, with the separator `1,2,3` | the part that holds no page is named as such, the dialog says how many files it writes, and exactly those files are written |

## R. Properties (§4.18)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-D01 | a title with spaces and a line break | the value is folded into one line |
| AT-D02 | a property the file does not have | the value is an empty string |
| AT-D03 | a changed title | the change is reported |
| AT-D04 | an unchanged title | no change is reported |
| AT-D05 | a title that only differs in its spaces | no change is reported |
| AT-D06 | two properties with a value | two fields are counted |
| AT-D07 | the properties of a document | four of them can be edited |
| AT-D08 | a file with a title, an author, a subject and keywords | they are read |
| AT-D09 | a file without a title | the title is an empty string |
| AT-D10 | an export with four properties | the export carries them |
| AT-D11 | an export with one property | the other three are left out |
| AT-D12 | an export with stripped properties | the export carries none |
| AT-D13 | an export without properties | the export carries no producer of its own |
| AT-D14 | a document whose properties are emptied | the document carries no title |

## S. Kept work (§2.13, §4.19)

The record of a kept session is plain data. Its rules are proven without a browser
storage: the writing, the restoring and the guard run against a slot that stands in
for the storage of the browser, except the criteria of the reload (AT-T26 to
AT-T29) and of the switch on the screen (AT-T43), which run in the visual proof.
The criteria of the switch (AT-T32 to AT-T42, AT-T44) run against the same slot and
a setting that stands in for the local storage of the origin.

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-T01 | two open documents, one changed | the record names the changed one only |
| AT-T02 | no changed document | the record is empty and the slot is cleared |
| AT-T03 | a changed document | the record carries its page order with its ink, its form values, its properties, its strip flag and the page the user was on; the session carries its export settings and its active document |
| AT-T04 | a record of the version of the studio | every document is read; a record of another version or of a shape the studio does not know is refused |
| AT-T05 | work that names a page the document does not have, two page slots of one id, a turn that is no step of 90° or two marks of one id | the work does not fit the document |
| AT-T06 | work that fits | the pages come back in their order with their ink, and the document is unsaved against the state it was opened in |
| AT-T07 | an active page beyond the end of the order | the last page is the active one |
| AT-T08 | a restore while a document is open | the open document stays the active one; with none open, the active document of the record is |
| AT-T09 | one document brought back | `Brought back the unsaved work on quarterly-report.pdf.` |
| AT-T10 | three brought back and one lost | `Brought back the unsaved work on 3 documents. The work on notes.pdf could not be brought back.` |
| AT-T11 | every brought-back document closed | no notice is shown |
| AT-T12 | an unsaved document | `Not kept — export to save` only while the keeping does not stand — no storage, no room, a failed write, a record that could not be read, another tab holding the slot — with the reason |
| AT-T13 | the page is left | the browser is asked only while a document is unsaved and the keeping does not stand, or a write is open |
| AT-T14 | an export of the working document | the document is no longer unsaved, and an undo makes it unsaved again; a change made while the file is written stays unsaved |
| AT-T15 | a change, then more within 400 ms | the first change is written at once and the others as one write |
| AT-T16 | a document that carries a change for the first time | its file is stored once, before the record that names it, and not again |
| AT-T17 | a kept record at the start | the documents are brought back through the opening path, unsaved, with ids a later open does not reuse, and the export settings come with them |
| AT-T18 | a write still open when the page is hidden or left | the write starts at once |
| AT-T19 | a write that fails | the keeping does not stand until a write works again |
| AT-T20 | a record that cannot be read | nothing is written over it, the notice says so, and the work of the session is not kept |
| AT-T21 | another tab holds the slot | nothing is read or written; the tab asks again when it comes into view or its work changes, and brings back what the slot holds before anything is written |
| AT-T22 | a stored file that is not the one the record names, by its size, or that cannot be opened | that document is lost and the others come back |
| AT-T23 | the last unsaved document exported or closed | the slot is cleared and given up |
| AT-T24 | a document whose file can no longer be read, or one the browser has no room for | it is left out, the others are kept and the warning names it |
| AT-T25 | *Discard* in the notice | the brought-back documents close, after a question while one is unsaved; over a record that could not be read it discards the record, after a question, and the work is kept again |
| AT-T26 | the warning of the status bar on a phone | it is read whole, and the measure strip makes room for it |
| AT-T27 | a reload of the workbench after the writes settled | the document comes back with its ink, its properties and its page, and the browser is not asked |
| AT-T28 | a change made right before the reload | it survives the reload |
| AT-T29 | *Discard* after the reload | the first screen is back and nothing is kept |
| AT-T30 | an unsaved document whose work is kept | the status bar reads `Kept in this browser`, and not the warning |
| AT-T31 | the user goes to another page and nothing else changes | the page is written at once, and pages that follow within 400 ms as one write |
| AT-T32 | a start with the switch off | the slot is asked for and cleared without being read; the status is `off` from the first moment, and nothing is stored or written |
| AT-T33 | the switch off, a document opened and changed | nothing is stored or written; the status bar reads `Not kept — export to save` with the reason `Keeping is turned off: a reload or a closed tab loses the unsaved work.`, and the browser is asked before the page is left |
| AT-T34 | work kept and the switch turned off | the copy is discarded at once and the slot given up; the open documents stay open and unsaved; the entry of the switch says `off` |
| AT-T35 | the switch turned off while the tab keeps work | the question comes first, and *no* leaves the keeping as it was; a tab that keeps nothing is not asked |
| AT-T36 | the switch off, then on again | the work that is unsaved at that moment is written at once, changed or not, and the entry is gone |
| AT-T37 | a start after the switch was turned off | the keeping is off: the switch outlives the reload |
| AT-T38 | another tab turns the switch off while this tab holds kept work | this tab discards what it holds, gives up the slot and keeps nothing; its status bar names the switch as the reason, and it writes no entry |
| AT-T39 | another tab turns the switch on again | this tab asks for the slot and keeps its unsaved work |
| AT-T40 | a start with the switch off over a copy that can be read, and over one that cannot | both are discarded; nothing is brought back and no notice is shown |
| AT-T41 | the copy cannot be discarded — another tab holds the slot, or the write fails | the keeping is off all the same, and the copy is discarded when the tab comes into view |
| AT-T42 | the entry cannot be written | the switch holds for the tab: its work is not kept while the tab lives |
| AT-T43 | the switch on the first screen and in the inspector, at every size the proof visits | it is named `Keep unsaved work in this browser`, its word says what the keeping does and what the switch costs, and its row is a target of at least 44 × 44 px |
| AT-T44 | a store of a file still open when the switch is turned off | nothing is stored after the switch is off, and the file is not in the slot afterwards |

The session as a file (§2.17) carries the record of the unsaved work and the file of
every document of the record in one envelope. Its criteria run without a browser:
the envelope is written and read strictly, and the file decides over its kind by the
word it speaks, not by its name.

| AT-T45 | an envelope written and read back | the word, the version, the record and the file of every document stand in it as they were written, and the lengths of the header name the bytes of the files |
| AT-T46 | a file that is too short to speak the word, that speaks another word or another version, a header that lies about its length or is no header, a record of another shape, and files that name a key twice or run past the end of the file | every one is refused before any engine sees a byte of it, each with its own reason |
| AT-T47 | a workbench with no changed document and no work kept on a sealed file waiting, and the session written | nothing is written: the writer refuses an empty record, and the button of the session stands switched off |
| AT-T48 | a session file opened | the documents come back with their work, the active document is the one of the record, the settings of the export come back with them, and a document of the session whose file does not come back whole is lost work, named |
| AT-T49 | the button of the session in the inspector, with and without a changed document | it stands switched off while no document carries a change and no work waits, and pressing it writes one file that holds the record and the files |
| AT-T50 | a page slot the user crops | the crop travels with undo, redo, a duplicate of the page and the kept record, and it makes the document unsaved |
| AT-T51 | a kept record with the work of a sealed file, brought back | the work is handed back as waiting for the password of its file, not as lost |
| AT-T52 | a session file with the work of a sealed file, read | the work is handed over as waiting for the password, not as lost |
| AT-T53 | a start over the slot of the browser with the work of a sealed file | the keeper asks for the password of the file instead of naming the work lost |
| AT-T54 | work that waits for its password, and a record written | every record names the waiting work behind the changed documents, and the tab holds the slot while the work waits |
| AT-T55 | the waiting work thrown away | the work goes with its file, and the record with it; an idle tab gives the slot up |
| AT-T56 | the keeping turned off while work waits | the waiting work is thrown away with the copy |
| AT-T57 | the password of the file given | the document the password opened stands unsaved in the record, in front, and the file behind it is asked for |
| AT-T58 | kept work that does not fit the file the password opened | the work is named lost and nothing of it stays |
| AT-T59 | several files whose work waits, the questions turned down one after the other, and the same work brought back again | every file is asked for once, turned down is not thrown away, and nothing is asked twice |
| AT-T60 | the notice over work that waits | it names the file and says where the work stands — kept in this browser, or in the session file; the first cannot be waved away, the second can |
| AT-T61 | a session file written while work waits, and read again | the waiting work travels with its sealed file and is handed over again where the file is read; the file is written for work that waits alone, under the name of its file |
| AT-T62 | work that waits, nothing open, then a document opened | the notice stands in the row of the first screen, under the switch of the keeping, and over the page once a document is open |
| AT-T63 | a record the studio wrote with a form value named like a member of `Object.prototype`, a signature image the vault takes by its type alone, and a PNG that does not decode | every document is brought back with its other work, and the notice does not say the record cannot be read |
| AT-T64 | a record the studio wrote with a note, the title of a bookmark, a property of the metadata, the ink of a layer and the name of a placed field past their caps, beside a form value | every document is brought back with its other work: the texts are empty, the bookmark is `Untitled`, the layer keeps its place without its strokes, the field is gone, the notice does not say the record cannot be read, and the export writes the page |
| AT-T65 | a record the studio wrote with a signature image of a raster type the vault takes and a layer whose ink is past its cap | the work comes back with its other work, the notice names the ink that was not kept, and the export names the signature image that is not in the file |
| AT-T66 | a record the studio wrote with a stroke of more than 20 000 points, and one with more than 1 000 strokes | the cap bounds the read and not only the result: no point of the strokes is read, the layer keeps its place without its strokes, and the record is not refused |
| AT-T67 | a record the studio wrote with a bookmark whose title holds nothing but spaces, and one whose title carries spaces | the title is trimmed as the reader of a file trims it: the first is `Untitled`, the second carries no spaces |
| AT-T68 | an export of a signature image of a raster type the file does not know | the image is written into the file again as a PNG where the browser can draw it, and where it cannot the export names the loss and the layer stands without its image |

## T. Fields the workbench authors (§2.16)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X40 | a radio group drawn on a page, with the options of the workbench | the export writes a radio group whose options are laid out inside the rectangle from the top down, and the value the panel chose is selected in the file |
| AT-X41 | a signature field drawn on a page | the export writes a signature field whose widget carries a look of its own — a dashed border — and the file keeps the field interactive |
| AT-X42 | a second field built on the name a first field carries, and a field whose name the form of the source already carries | both are written under a name of its own: `base-2` beside `base`, and beside the name of the source its `name-2` |
| AT-X43 | a field that lies under a redaction box | the field is not written into the file, and the export names the loss |
| AT-X44 | a field the workbench authored, changed and taken off its page | the workbench carries the change: name, options and the page slot it stands on |
| AT-X45 | a field drawn on a page written as a picture, the page turned | the field stands where the user drew it — the widget of the file carries the place of the displayed page |
| AT-X46 | a page duplicated with a field on it | the copy of the page carries a field of its own, and the export writes both under names of their own |
| AT-X47 | a radio group that carries a choice, named into another name | the field carries the choice along: the value stands under the new name, and the choice does not vanish |
| AT-X48 | a field renamed into a name that another field carries already | the rename is refused: the field keeps the name it had, and the input falls back to it |
| AT-X49 | the name of an authored field, typed letter by letter | the name is taken in when the input leaves, so a half-written name never reaches the page and the rename is one change and not one per keystroke |
| AT-X50 | the delete of an authored field and the reset of a field of the source | both are targets of at least 44 × 44 px, at every size the proof visits |

## U. The faces the export embeds (§2.6)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X51 | a watermark of a foreign alphabet | the export draws it with the **bold** face of the carried cut, and the written file names the face that draws it; the words stand in the file the engine reads |
| AT-X52 | a sign outside the cut the faces follow | the export refuses with the sign and its place in Unicode named, the way it refuses a sign of an alphabet no face carries |
| AT-X53 | a watermark of the Chinese alphabet | the export draws it with the Chinese face, the written file names the face that draws it, and the words stand in the file the engine reads |
| AT-X54 | a text of two alphabets — a Chinese word and a Latin one | the export draws the line with the face that carries every sign of it, the words of both stand in the file the engine reads, and the line stays one text in the file |
| AT-X55 | a typed signature of a foreign alphabet | the export draws it with the oblique face, and the words stand in the file the engine reads |
| AT-X56 | a value of the form of the Chinese alphabet, beside a number | the value keeps a look of its own: the export draws it with the Chinese face, and the file does not ask the reader to draw it |
| AT-X57 | a sign of the Chinese alphabet outside the cut — a kana, a hangul, a hanzi of the second level | the export refuses with the sign and its place in Unicode named |
| AT-X58 | a watermark of the Arabic alphabet | the export draws it with the face of the alphabet whose letters join, the file names that face, and the shaped words stand in the file the engine reads |
| AT-X59 | a line of two alphabets — a Latin word and an Arabic one | the export draws the line with the one face that carries every sign of it, and the words of both stand in the file the engine reads |
| AT-X60 | a line of the Arabic alphabet with its marks | the typed line, marks included, stands as the actual text of the drawing, so a reader that honours it copies the word as it was written |
| AT-X61 | a value of the form of the Arabic alphabet | the value keeps its text, and the file asks the reader to draw it — the look of a widget is one run of glyphs, and a shaped line is not one run |
| AT-X68 | a face of the workbench, packed into the bundle | it comes back as the bytes of its source: the export draws with the face the source names, not with a copy that drifted |
| AT-X69 | a browser without the unpacker of the bundle, a face that arrived damaged, or a chunk of the faces that did not arrive when the export asked for it | the export refuses with a word that names what mends it — the refusal comes before a file is written |

## V. The form baked into its pages (§4.13)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X62 | a value of the form of the Arabic alphabet, in a form that is flattened | the value is part of its page: the form has no field left, the words stand in the file the engine reads, and the file names the face that joins |
| AT-X63 | a page whose fields were baked into it | the page lists no widget the form gave up: its annotations are gone with the fields, not only out of the form |
| AT-X64 | a value of more lines than one whose letters join, in a form that is flattened | the field stays in the form with its value, the file asks the reader to draw it, and the export names the loss |
| AT-X65 | a value of the Arabic alphabet baked into its widget | the line stands inside the box the field was placed in, runs from its right edge, and is cut off at the widget |
| AT-X66 | a field the document hides | the export writes the field hidden the same way: the file shows nothing for it, on the screen and on paper |
| AT-X67 | a hidden field, in a form that is flattened | the page the field stood on got neither the value nor the look, and the form has no field left |
| AT-X86 | a widget that holds the value of its field, whose on look the file forgot | the bake draws no ink of the Off state over it: the field stays in the form, fillable, the file asks the reader to draw it, and the export names the loss |
| AT-X87 | a field the document hides, in the panel of the form | the word hidden stands beside the name of the field, and the sentence under it names what the document hides — the whole field, or one box of it; a field the document shows carries no word |
| AT-X89 | an export of a widget the file marked Invisible, Hidden or NoView | the written widget carries the flag that hid it — a box kept off the screen stays off it, a box kept off the screen alone keeps its place on paper — the Print flag the writer sets stands beside it, and the value of the field travels |
| AT-X90 | an export with the form flattened, over widgets the file marked Invisible, Hidden or NoView | the page gains neither an annotation nor ink for those boxes, the widget the document showed is the only look drawn, and the form has no field left |
| AT-X78 | a value of more lines than one, in a form that is flattened | the bake draws the lines the rule of the page made of the value — the wrap of the page, and the size it sank to when the field names no size of its own — so the file carries the lines the user read |
| AT-X79 | a field of more lines than one that names a size of its own, in a form that is flattened | the bake keeps the size the field names, and the box cuts the lines that run past it |
| AT-X80 | a value the user broke into lines of their own, in a form that is flattened | the file carries the lines the user broke, where they broke them |
| AT-X94 | a value of more lines than one, in a form the export keeps | the form stays fillable, and the look of its widget draws the lines the rule of the page made of the value — the wrap of the page, and the size it sank to when the field names no size of its own — so a reader sees the lines the user read on the page, and the ask of the file keeps the zero of the auto |
| AT-X95 | a field of more lines than one that names a size of its own, in a form the export keeps | the look draws at the size the field names, and the box cuts the lines that run past it |
| AT-X96 | a value the user broke into lines of their own, in a form the export keeps | the look carries the lines the user broke, where they broke them |
| AT-X97 | a value of more lines than one whose field names a colour, in a form the export keeps | the default appearance of the written field names the colour the source named, and the look the export draws paints its ink with it |
| AT-X98 | a value of more lines than one whose field names a colour, in a form that is flattened | the bake draws the value with the colour the field names — grey or a printing colour turned — and black where the field names none |

## W. The value the page shows (§4.13)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X71 | a value the user typed into a field of the source | the page shows it: the value stands in the box of its widget, on the page the widget stands on, turned with the page and cut off at the box, with the look of the source taken out of the way under it. A field the user did not change writes nothing over the look of the source, and a hidden widget writes nothing |
| AT-X72 | a box the user ticked, and one the user cleared | the ticked box carries a check inside the box on the page; the cleared one carries nothing |
| AT-X73 | a radio group the user changed | the widget whose look names the chosen option carries the dot on the page, the widget of the value the file carried keeps its dot covered by the paper, and a group whose looks name no option stays with the look of the source |
| AT-X74 | a field whose look names the times or courier face | the page draws the typed value with the family of that face: serif for times, monospace for courier; a field that names no face of its own draws the sans of the standard fonts — the family the measure asks of and the export writes |
| AT-X75 | a value of more lines than one in a field of more lines than one | the page wraps the value at the width of the box: a line breaks where a word ends, and a word wider than the box breaks where a letter no longer fits. A field of one line keeps one line, and the box cuts it off |
| AT-X76 | a field of more lines than one that names no size of its own | the value sinks to the size the block of its lines needs to fit the box, and no further; a field that names a size keeps it, and the box cuts what does not fit |
| AT-X77 | a field that holds what the user typed, ticked or chose | the paper of the workbench stands under the value, the tick or the dot, washed with the accent of the workbench, while it holds it — on the screen and not in the file |
| AT-X88 | a field whose box names a background of its own (/MK /BG) | the paper under the value the user typed carries the colour the box names — the grey, the colour, the printing colour turned — and the wash of the workbench stands only where the box names none |
| AT-X91 | a value the user typed into a widget the file marked Invisible, Hidden or NoView | the page writes no typed value into that box; only the widgets the document shows carry the value |
| AT-X99 | a value the user typed into a field that names a colour | the ink of the letters on the page stands in the colour the file's default appearance speaks — black where the field names none |

## X. The redaction on every path that writes a file (§2.6)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X70 | a redaction box on a page, written by the export of the document, of a selection, of a range, the extract, the split, the merge or an export with the form flattened | the text layer of the written page carries no word under the box, and the words beside the box stay words — on every one of the paths |
| AT-X92 | the picture of a page the cut cannot follow, with the box painted into it | the box is painted at whole pixels: every pixel under the box is the ink of the box, at the corners, at the middle of its edges and in the turn of the page too — the page shows through no half-covered pixel of the box |
| AT-X93 | the written file of a picture page, read back with a machine | every pixel under the box in the picture of the written file is the ink of the box, the ink beside the box is the page still, and the page carries no word under the box — the pixels of the picture are what no gate read back before |

## Y. The password of a file (§4.22)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-E08 | an export written with a password in the settings of the export | the file carries the seal: a reader asks for the password before it shows a page; an export written without a password carries no seal |
| AT-E09 | a password that does not open the sealed file, and the password that does | the wrong one is refused as its own case, the missing one is asked for, and the right one opens the file |
| AT-E10 | the engine of the reader asked about the password of a sealed file | the two reasons of the engine — none given, one refused — become the words of the workbench, and a password given travels with the file into the reader |
| AT-E11 | a sealed file dropped on the workbench | the workbench asks on the screen, with the name of the file in the question, instead of refusing the file |
| AT-E12 | a password given to the question that does not open the file | the question says so and stays open; the file stays closed |
| AT-E13 | the password that opens the file, given to the question | the file opens, and the files that waited behind it in the same drop follow |
| AT-E14 | a question turned down | the file stays closed, and the files that waited are opened anyway |
| AT-E15 | a session with a password in the settings of the export, kept by the browser | the record of the kept session holds no password: its fields are named one by one, and the password is not one of them |
| AT-E16 | a kept record with the work of a sealed file, and the password of the file | the work comes back with the password, through the path the workbench opens a file with, and the document carries no password |
| AT-E17 | a start over a kept record whose file opens with its password, the keeping on | the workbench asks for the password and says that the work comes back with it; the file is not opened behind the question, and the work is not named lost |
| AT-E18 | the question of a start turned down | the work is kept and waits for the password; the notice says that it is still kept in this browser and comes back with the password, and the notice cannot be waved away |
| AT-E19 | the password given to the question | the file opens with the kept work on it, unsaved, in front; the notice is gone, and nothing of the session carries the password |
| AT-E20 | a password that does not open the file | the question says so and stays open, and the work waits on |
| AT-E21 | *Enter password* and *Discard* in the notice | *Enter password* asks for the file again; *Discard* asks first and names the file, *no* leaves everything as it stands, and *yes* throws the waiting work away with its copy in the browser |
| AT-E22 | a session file that carries the work of a sealed file, opened | the workbench asks for the password and says that the work comes back with it; the work waits outside every open document, and nothing of it is copied into the browser |
| AT-E23 | several sealed files whose work is kept, brought back at one start, the questions turned down one after the other | the files are asked for one after the other, and the notice names them all |
| AT-E24 | *Close everything and clear this browser* while work on a sealed file waits | the question names the file; *no* leaves the work waiting, and *yes* throws it away with everything else |
| AT-E25 | work that waits for its password and nothing changed, on the first screen and with a document open | the button of the session file stands switched on, and the file is written for the waiting work alone, under the name of its file, and carries the sealed file with it |
| AT-E26 | the switch turned off while work on a sealed file waits in this browser | the question names the file; *no* leaves the work waiting, and *yes* throws it away with the copy |
| AT-E27 | the notice of work that a session file carried, waved away | the work leaves the session and lands nowhere else: nothing is copied into the browser, and the file holds it still |

## Z. The words that stay while the pictures shrink (§4.21)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X81 | an export at a preset from Low up, with `Keep the words` on, over a page that draws words beside a picture | the words of the page stand in the written file as words, the picture in the file is written again at the pixels the sheet asks for, and the file is smaller than the export at Off writes it |
| AT-X82 | a picture the walk cannot write honestly — one with a mask of its own, one whose decoding is spoken in the file, one behind a predictor, one carried by two filters, a fax, a picture of a colour space the codec cannot read, a stamp, one whose written form would not be smaller | every one of them stays as it is, in the file the export writes |
| AT-X83 | the panel of the export at a preset from Low up | the toggle `Keep the words` stands in the panel, and turning it on hands the preset at the mode of images to the caller |
| AT-X84 | the panel of the export at Off | the panel asks nothing about the words: no toggle stands there |
| AT-X85 | the strength of the export changed while the words are kept | the new preset keeps the mode: the words stay kept at the new strength |

## AA. The crop of a page (§4.24)

| ID | Given | Expect |
| :--- | :--- | :--- |
| AT-X100 | a page whose slot carries a crop | the written file carries the box as its crop box, the media box and the words of the page stay as they were, and a box that is no crop of the sheet writes no crop |
| AT-X101 | a turned page whose slot carries a crop | the written page keeps its turn and carries the box in the user space of its source; the sheet a reader shows is the box, turned |
| AT-X102 | a page written as its picture, with a crop | the box is written in the frame of the picture: the rectangle travels through the turn of the source, and the picture keeps its own size |
| AT-X103 | a box drawn on a page — past an edge, below 12 pt, over the whole sheet, with a value that is no number | the box is narrowed to the sheet; one that is too small or covers the whole sheet changes nothing; a box with no number is no box |

## AC. The proof of a picture redaction (§4.21, wave 19)

A page the cut cannot follow is written as its picture, and the picture is
proven: before anything leaves the export, a local engine reads the picture
the page is written as — the bytes the file embeds, unchanged — in the boxes
the redaction painted. The proof answers within named budgets, and a proof
that cannot answer names itself inconclusive instead of waving the page
through. AT-V05 the privacy probe proves, the way §K is proven by its gates.

*Corrected by the acceptance run of wave 19, which measured what the tree
does: the proof reads the picture before it is embedded and not a render of
the written file. Only the bake is measured on a read-back (§AD); whether the
proof is to read the written file back too is the owner's question.*

| ID | Given | Expect — fails when |
| :--- | :--- | :--- |
| AT-V01 | a picture page with a word under a redaction box, written by any path that burns | the proof over the pixels of the box in the *written file* reads no word above the confidence floor, and it accepts the page when the control band beside the box reads living text, reporting the scale it measured at; fails when any word of the box region is read back. *Measured by the acceptance run of wave 19: the pixels proven are those of the picture the page is written as, the bytes the file embeds; the written file itself is not rendered back for the proof — the open question §AC names.* |
| AT-V02 | the words of the page beside the boxes standing | the calibration reads the bands beside the boxes, widens once to the page outside the boxes when every band reads nothing, refuses a page it cannot calibrate, and never calibrates on a word inside another redaction box; fails when the proof passes with no calibration at all, or passes a blind page by calibrating inside a box |
| AT-V03 | an export whose picture-page proof finds a readable word inside a box | the export is refused and the word is named; fails when the file is written anyway or the failure stays unnamed |
| AT-V04 | a machine without the OCR engine or its language data, or language data whose declared length does not match its bytes | the proof names what is missing and the export waits; fails when the export is waved through silently. *Open after the acceptance run of wave 19: what is missing is named and nothing is written. The export does not wait for the asset — the user starts it again once the origin carries it.* |
| AT-V05 | any proof run | every request of the run stays on the origin of the page; fails when a request leaves the origin |
| AT-V06 | a long document with picture pages | the proof decodes and crops outside the calling thread and answers within a per-page time budget named as a constant; fails when the main thread is blocked or a page's proof overruns the budget without a named inconclusive |
| AT-V07 | the proof result shown at 1440/1280/1024/960/820/390 px | the result line stands reachable and its ways measure within the reach budgets; fails when it is covered or its touch target falls below 44 px on a narrow viewport |
| AT-V08 | a proof whose engine does not answer within the time budget | the run stops, names itself inconclusive and the export is refused, never waved through; fails when the file is written anyway or the timeout passes unnamed |
| AT-V09 | a user who cancels an export while its proof runs | the worker is terminated, nothing is written and nothing of the proof is kept; fails when the file is written anyway or proof state survives the cancel. *Measured by the acceptance run of wave 19: a pull ends the run before a proof, after it and while pages are written, and a pull during the start of the engine terminates the worker at once — nothing is downloaded and the cancelled run leaves no report in the session. Open: no control of the panel pulls the handle, so a user's hand has not reached the cancel yet.* |

## AD. The ink the written page carries (§2.6, wave 19)

The bake that carries only black is measured on the written file itself: the
verify renders the written file and samples the ink it carries — the interior
of every redaction fill and the strokes of every opaque signature. Text,
stamps and watermarks are made black and are not sampled.

| ID | Given | Expect — fails when |
| :--- | :--- | :--- |
| AT-L01 | an export burned with black-ink-only | every interior sample of every fully-opaque baked ink region of the rendered written file sits within the named per-channel tolerance of `rgb(0,0,0)`, translucent pen strokes stay out of the sample, and a region the verify cannot measure is refused by name; fails when one interior sample exceeds the tolerance or an unmeasurable region is waved through. *Measured by the acceptance run of wave 19: the regions sampled are the redaction fills and the strokes of an opaque signature — eight points inside the fill's edge, a sample every six points. Text, stamps and watermarks are black by the colour the layer is given and by no sample; whether they are to be measured is the owner's question.* |
| AT-L02 | an ink the user drew in a colour, burned black-only | the file carries the ink in the one black, and a translucent ink stays translucent; fails when a colour ink survives where black-only was asked |
| AT-L03 | black-only bake over a JPEG-encoded page | the named tolerance applies to the interior of a JPEG page only, with a named edge band excluded; fails when ringing shifts a JPEG interior sample off black beyond the tolerance, or a page that is no JPEG is measured with the laxer tolerance. *Measured by the acceptance run of wave 19: a JPEG page is a page written as its JPEG picture. A page copied from its source is measured exactly whatever was asked of its pictures, and a stroke is measured by its own bound on either page.* |
| AT-L04 | a bake that cannot keep the one ink honestly | the bake is refused by name; fails when the file is written with a bent ink |

## AE. The flags that stay hidden (§2.6, wave 19)

The three flags of §2.6 keep annotations off the screen; the export reports
what it carries and strips only on an explicit ask.

| ID | Given | Expect — fails when |
| :--- | :--- | :--- |
| AT-G01 | an export where the file carries annotations the flags keep off the screen | the flags stand as v0.17 kept them and the export names how many it carries; fails when one comes back visible or the count stays silent. *Measured by the acceptance run of wave 19: a split and an extract are counted over every file they wrote and say the count together; an export that measured nothing says nothing. The count goes by the flags an annotation carries itself — a flag that only its parent field names is not read, and whether a reader hides a widget for its parent's flag is the owner's question.* |
| AT-G02 | an export asked explicitly to strip what is hidden | the written file carries no annotation any of the three flags kept off the screen, and without the explicit ask nothing is stripped; fails when one survives, or the strip runs unasked. *Open after the acceptance run of wave 19: the strip is an option of the export with its tests, and nothing is stripped without it. No control of the panel asks for it — whether the panel gets one is the owner's decision (blueprint §4).* |
| AT-G03 | a hidden signature field | it follows the same rule as any hidden annotation, and nothing of signing is answered; fails when the field is treated by another rule |

## AF. The forms and the patterns the cut refuses (§2.6, wave 19)

The cut of a page walks the content of the page and of the forms it draws,
one stream at a time. Two shapes of a page break that: a form whose one
stream serves more than one drawing, and a pattern that reaches the page by
a way other than the `/Pattern` of its own resources (AT-X32). Both are
refused, and the page is written as its picture.

| ID | Given | Expect — fails when |
| :--- | :--- | :--- |
| AT-X104 | a page that draws one form XObject more than once, with a box over the words of the form — in one drawing or in each | the page is written as its picture and carries no word of the form, and a form that no box touches stays a form however often the page draws it; fails when a word of the form stays in a cut file, or vanishes from a drawing the box does not cover |
| AT-X105 | a pattern that hides words and reaches the page by another way than its own resources — in the resources of a form the page draws, in a form the pattern draws, in the stroke pattern of an extended graphics state, in a pattern the pattern paints | the page is written as its picture, and the words of the pattern are not in the file; fails when such a page is cut and its pattern keeps its words |

## AB. OCR, Ink & Sanitization Criteria

These criteria are **planned**. They carry `PL-` IDs so the coverage gate
(`tests/config/acceptanceCoverage.test.ts`), which reads `AT-` rows only,
does not count them as owed tests; the wave that implements them lifts each
to an `AT-` ID in the section it belongs to, with the test named after it.
Every criterion states how it **fails**. Where a picture is taken, the
viewports of the visual proof apply: 1440, 1280, 1024, 960, 820 and 390 px,
with the reach budgets of §J measured at each. The Stage-2 cross-family
review of the blueprint (blueprint, *Cross-Family EGM & Lücken-Veto*) folded
its obligations into these rows; timeout and cancel carry criteria since
that review (PL-V08, PL-V09 — since stage 3 AT-V08 and AT-V09). Stage 3 of
wave 19 lifted its rows: the proof rows stand in §AC as AT-V01–AT-V09, the
bake rows in §AD as AT-L01–AT-L04 and the flags rows in §AE as AT-G01–AT-G03.
What remains are the three rows of the scan-search hooks. The tree keeps them
as a seam and not as a product, and they stay `PL-` rows until the owner lifts
scan search.

### The pixel proof of a picture redaction (blueprint §1)

Lifted by stage 3 of wave 19: the rows stand in §AC as AT-V01–AT-V09.

### The scan-search hooks (blueprint §2)

| ID | Given | Expect — fails when |
| :--- | :--- | :--- |
| PL-S01 | the worker's recognition output, shaped as page spans | it feeds the search of §4.9 unchanged; fails when `searchPage`/`searchDocument` need a change to accept the shape |
| PL-S02 | the language data of a proof | it travels inside the bundle or from the page's own origin, never from another host; fails when a request leaves the origin to fetch one |
| PL-S03 | a page larger than the canvas budget | the proof runs at the scale `fitCanvas` grants and the report names the scale; fails when it renders at a scale no browser can draw, or over the budget without a named refusal |

Kept by the tree since stage 3, as a seam and not as a product:
`spansOfWords` (`src/pdf/ocr/spans.ts`) shapes the words into the page spans
`searchPage` and `searchDocument` read unchanged (`tests/pdf/ocrSpans.test.ts`),
the language data travels from the origin of the page and from nowhere else
(§AC, AT-V05), and a page above the canvas budget is proven at the scale the
budget grants, which the report names. Nothing of the workbench calls the
seam. The tests named after the three rows carried the IDs of the selection
(§C, AT-S01–AT-S03) until the acceptance run of stage 4 renamed them.

### The black-ink-only bake (blueprint §3)

Lifted by stage 3 of wave 19: the rows stand in §AD as AT-L01–AT-L04.

### The hidden-information report and strip (blueprint §4)

Lifted by stage 3 of wave 19: the rows stand in §AE as AT-G01–AT-G03.

## AG. Extended PDF Workbench Criteria

The four operations of the Acrobat benchmark — compression, true redaction,
the password of a file and client-side OCR — are measured against Acrobat,
Stirling-PDF, PDF24, PDFsam and the OSS engines of the browser in
[`SPEC_WALL.md`](SPEC_WALL.md). Its criteria stand there
as `AT-P2-A01` … `AT-P2-X06` rows, each with the way it fails.

The rows stage 3 proved stand in §AH. A row of this file is a criterion the
tree proves, and the coverage gate (`tests/config/acceptanceCoverage.test.ts`)
demands a test named after every `AT-` row it reads — the `AT-P2-…` rows of
§AH included, named in real test names. A row cannot steal a promise or leave
an owed test unnamed: lifting one here owes the test that proves it in the
same commit, and strikes it from the blueprint's table at the same time.

What the blueprint adds to this file's vocabulary, one line each:

- **Compression** — an audit of where the bytes are, object streams on every
  export, unused page resources pruned, identical streams deduped, the image
  codec off the main thread, and the rule that a preset never grows a file.
- **Redaction** — the 0-hit guarantee proven at **runtime** on every path that
  writes a file (not only in the suite), search-&-redact-all, a sanitize
  bundle with counts, and the pixel proof over boxes that cover no text.
- **The password** — the algorithm the engine already writes (AES-256,
  revision 6) pinned by reading the written bytes, named in the panel, and
  proven by a reader round trip; permissions stay unwritten by decision.
- **OCR** — the verifier stays a verifier; the tongues it cannot read are
  named and refused, and no product is shipped.

### AH. The rows stage 3 proved (`AT-P2-…`, tests in `tests/pdf/`)

Stage 3 lifted the veto's preconditions into tests. Each row keeps its
`AT-P2-…` ID here, and the coverage gate checks these rows the way it checks
every row: one without a test that names it fails here, by name. The test
behind each row names the row, and the row says how it fails.

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| `AT-P2-C01` | the bytes of a sealed export | `/Encrypt` carries `/V 5`, `/R 6`, `/AESV3`, 48-byte `/O`/`/U`, read from the written object, not the API call — fails when the revision drops or the filter changes | `tests/pdf/seal.test.ts` |
| `AT-P2-C06` | the `/P` of a sealed export | every permission bit granted (`/P -4`, written only with `printing: 'highResolution'`); the reader honours the bits; the report says the seal fences nothing — fails when a right is taken away (today: `/P -3904`) | `tests/pdf/seal.test.ts` |
| `AT-P2-C03` | a sealed file, opened with and without its password | `pdf.js` opens with it and is refused without it; upstream `pdf-lib` cannot open it at all — fails when the seal is not a seal | `tests/pdf/seal.test.ts` |
| `AT-P2-C08` | a sealed export above the named door (40 MB) | refused by name before the write, nothing written; the report names the wait the seal takes — fails when a tab is left to be killed (veto C19: +1,298 MiB at 60 MiB) | `tests/pdf/seal.test.ts` |
| `AT-P2-B19` | a line written as three consecutive `Tj` runs, and as a three-item `TJ` array, with a box over each in turn; the same with a character spacing and a horizontal scale, with a `T*`, a `'` and a `"` between the runs, and with kerning numbers around the cut string | the cut places every run where the file puts it (the text matrix moves by the unpadded advance, C14/C16), read back with the engine of pdf.js; a kerning that stands alone is written without the character spacing, so the run after the cut stands where the page draws it — fails when a run survives under the box, a public word beside it vanishes, or a run beside the box is moved | `tests/pdf/redactGeometry.test.ts` |
| `AT-P2-B20` | a form XObject that shows text with the page's `Tf` and no `Tf` of its own | the cut reads the form with the text state of its page (C15) — fails when the word under the box survives | `tests/pdf/redactGeometry.test.ts` |
| `AT-P2-B10` | a note under the box, its popup outside it, a reply outside it that answers the note | no word of the note is in the written file, and the export counts the orphans — fails when the pointer keeps the words (today it did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B11` | a choice field whose widget lies under the box | the value is gone and no option of its list is in the file; the count names the lists — fails when an option survives (today it did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B12` | `/ActualText` over glyphs under the box, as a literal string and as a hexadecimal one | the alternate text is gone with the glyphs, the words beside the section stay — fails when the string survives in the content stream (today it did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B13` | a document with a hidden optional-content layer | the layer configuration travels, the layer stays hidden, and the report counts the groups and the hidden ones — fails when a reader draws what the author had hidden (today it did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B14` | a redacted page that carries a thumbnail, `/PieceInfo`, page metadata or its own `/AF` | none of them is in the written file, on any path, bundle on or off; the report counts the keys — fails when one key of the source's page travels (today all four did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B15` | a note under the box whose rectangle is not four numbers | the note is removed — fails when the note survives unannounced (today it did) | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B01` | a redaction box written by the export | the saved file — sealed or not — is read back with the engine of pdf.js, string for string: every string beside the box stands as it stood, the box's own string is gone, and the bytes of the file carry it nowhere — fails when a string beside the box moves or the box's string survives in the bytes | `tests/pdf/redactRest.test.ts` |
| `AT-P2-B02` | a word the file carries in pieces: two content streams, a `TJ` array with a kerning, or two form XObjects, with a box over it | the read-back page carries no fragment and the rest of each stream or form stays (the public word on the line below keeps its line, C13); a stream with no font of its own is refused, and the refusal hands the page to the picture — fails when a fragment survives or a refusal writes bytes | `tests/pdf/redactRest.test.ts` |
| `AT-P2-B06` | a document with optional-content groups, some hidden | the report counts the groups and the hidden ones, a hidden layer stays hidden and loses nothing unasked — fails when a hidden layer is reported as visible or removed unasked | `tests/pdf/redactionHygiene.test.ts` |
| `AT-P2-B07` | a sealed export with a redaction | the report names the seal and carries the password in no field; the rest of the page is read back with the password — fails when the password leaks into a report | `tests/pdf/redactRest.test.ts` |
| `AT-P2-B08` | a page whose proof engine fails to come up (absent, rejected, thrown) | the export refuses by name, and no file is handed out — fails when the file is written anyway (AT-V04/V08 stand for pictures) | `tests/pdf/redactRest.test.ts` |
| `AT-P2-A03` | the same export with *Keep the words* on | every word of every page is readable by the engine of pdf.js, every rewritten picture is smaller than the one it replaced, and the file is smaller than the Off export — fails when one word is lost or one picture grows | `tests/pdf/exportCompact.test.ts` |
| `AT-P2-A05` | a picture the codec cannot write honestly (mask, `Decode`, predictor, two filters, fax, unreadable colour space, a stamp, one that would not shrink) | it stays byte-identical in the written file (AT-X82 stands) — fails when the walk rewrites it | `tests/pdf/compressImages.test.ts` |
| `AT-P2-A06` | two pages that draw the same picture | the written file carries the picture's stream once, and both pages still draw it — fails when the dedupe changes what a page shows or the streams stay doubled | `tests/pdf/exportCompact.test.ts` |
| `AT-P2-A08` | an export of a source whose header is 1.4 | the written file carries object and cross-reference streams and opens in `pdf.js` and upstream `pdf-lib` — fails when the objects are written flat or a reader refuses the file | `tests/pdf/exportCompact.test.ts` |
| `AT-P2-D03` | the proof's assets at the build | worker, cores and language data stay on the origin and weigh no more than the named budget — fails when a request leaves the origin or the weight grows past the budget | `tests/config/proofAssets.test.ts` |
| `AT-P2-D04` | a session in which no proof runs, then one proof | no asset of the proof is requested before the first proof; after the run the worker is terminated and nothing of the run is kept — fails when an asset is fetched early or a worker outlives its run | `tests/pdf/tesseractClient.test.ts` |
| `AT-P2-X01` | the start of the proof engine and one read of a picture | the worker runs from the origin (no `blob:`), and every buffer that crosses — the language data and the raster of the read — is handed over as a transferable, not a clone — fails when a buffer crosses as a copy or a worker is built from a blob | `tests/pdf/tesseractClient.test.ts` |

## AI. Acrobat Pro Parity (Wave P4)

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| AT-Q01 | a blank page preset (`A4`, `Letter`, or `match`), image fitting bounds, reverse page order, and equal N-page split plan | resolved sizes, centered aspect-preserving image bounds, reversed active page slots preserving deleted entries, and exact chunk intervals + PKZIP archive headers — fails when aspect ratio distorts, active page is lost, or ZIP headers fail validation | `tests/core/waveP4Core.test.ts` |
| AT-Q02 | a 6-slot Header & Footer template carrying `<<Page>>`, `<<Total>>`, `<<Date>>`, and `<<Filename>>` tokens across a page range | every token resolves accurately and bounds clamp safely — fails when any token leaks unreplaced or range targets invalid pages | `tests/core/waveP4Core.test.ts` |
| AT-Q03 | an outline tree modified via add, rename, indent, outdent, move up/down, and delete | hierarchy and siblings update immutably with new nodes linked to their page index — fails when nesting breaks or sibling order drifts | `tests/core/waveP4Core.test.ts` |
| AT-Q04 | drawing geometries and calibrated point distances (`pt`, `mm`, `cm`, `in`, `m`, scale `1:100`, `1 cm = 1 m`) | finite arrowhead vertices, bounding rectangles, and unit conversions — fails when scale factor or units miscompute | `tests/core/waveP4Core.test.ts` |
| AT-Q05 | positioned PDF text spans across lines and columns | reading-order line reconstruction joins gaps cleanly — fails when words fuse or vanish | `tests/core/waveP4Core.test.ts` |
| AT-Q06 | inserting a blank page, an image page (PNG), and replacing a page from another local PDF via `insertPages` | returned PDF contains appended pages with preserved existing pages for undo — fails when page count mismatches or prior content drops | `tests/pdf/waveP4Pdf.test.ts` |
| AT-Q07 | an export with enabled 6-slot Header & Footer (including Unicode umlauts) | `pdfjs-dist` reads back the resolved page numbers and filename per page — fails when header/footer text is missing or corrupted | `tests/pdf/waveP4Pdf.test.ts` |
| AT-Q08 | an export with nested authored bookmarks written to `/Outlines` | `pdfjs-dist` `getOutline()` and `getPageIndex()` recover every title, nested child, and target page index — fails when outline tree drops on save | `tests/pdf/waveP4Pdf.test.ts` |
| AT-Q09 | an export with vector drawings (line, arrow, ellipse, freehand ink) and calibrated distance measurement | output PDF saves cleanly and renders distance measurement readout readable in `pdfjs-dist` — fails when drawing export breaks PDF structure | `tests/pdf/waveP4Pdf.test.ts` |
| AT-Q10 | full-document local text extraction in `.txt` and `.md` formats via `extractDocumentText` | extracted output preserves headings and text per page — fails when text drops or page headings omit | `tests/pdf/waveP4Pdf.test.ts` |
| AT-Q11 | the 6-slot `HeaderFooterDialog` | clicking token chips inserts tokens, live preview resolves them, and saving enables header/footer config — fails when preview lags or submit drops config | `tests/ui/waveP4Ui.test.tsx` |
| AT-Q12 | the interactive `OutlinePanel` authoring bar | adding, selecting, renaming, nesting, reordering, and deleting bookmarks invoke handlers cleanly — fails when controls do not dispatch tree edits | `tests/ui/waveP4Ui.test.tsx` |
| AT-Q13 | `ExportPanel` while running with live progress and `onCancelExport` / `onExportText` | progress indicator displays, Cancel button invokes `cancelExport`, and TXT/MD + 300 DPI actions fire — fails when cancel button is inert | `tests/ui/waveP4Ui.test.tsx` |
| AT-Q14 | `SplitDialog` in Equal Chunks mode with ZIP option and `OrganizeBar` | chunk count previews cleanly, `onSplitEqualChunks(chunkSize, asZip)` fires, and `OrganizeBar` controls trigger blank/reverse/header-footer actions — fails when callbacks mismatch | `tests/ui/waveP4Ui.test.tsx` |

## AJ. Forms That Calculate (Wave P6)

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| AT-J01 | a field whose calculation, validation and format scripts stand as strings, one whose script is a Flate stream, and a form with a `/CO` array; and a file whose entries around the scripts are of the wrong sort: a script without its action, a field whose actions are a name, a reference that leads nowhere, a stream that cannot be decoded, an order that is no array | each script is read into the field as text and the field carries its place in the order; a field without scripts carries none; an entry of the wrong sort names no script, the other scripts of the field stay and the document opens — fails when a stream stays unread, the order is lost or an entry of the wrong sort keeps a document from opening | `tests/pdf/formScripts.test.ts` |
| AT-J02 | a script of the subset (`var`, `if/else`, `for`, a function declaration, arithmetic, ternary) and one that names `eval`, `Function`, `this.constructor`, `app.execMenuItem`, a regular expression, `try` or an unknown root | the first runs to its value; the second is refused before a statement runs and is reported as not run, and no file of `src/` calls `eval` or `Function` — fails when a refused script changes a value or a supported one is refused | `tests/core/formScript.test.ts` |
| AT-J03 | a script that never ends (`while (true) {}`), one that calls itself without an end, one nested a hundred brackets deep, and one that builds, walks or asks for a text, an array or a list without an end | the run stops at the step budget, the call depth limit, the nesting limit and the size of a text or an array — before the text or the array is built — is reported as not run, and the field keeps its value — fails when the workbench hangs, runs out of memory or writes half a value | `tests/core/formScript.test.ts` |
| AT-J04 | `AFSimple_Calculate` over `SUM`, `AVG`, `MIN`, `MAX` and `PRD`, `AFNumber_Format`, `AFPercent_Format`, `AFRange_Validate` and `util.printf` | the sums, means and products are right, a value that is not a number counts as nothing, and the formats carry the separators they name — fails when a word makes a sum `NaN` or a format loses its decimals | `tests/core/formScript.test.ts` |
| AT-J05 | forms whose calculations read each other in the order of `/CO`, without a named order, in a circle (`a → b → a`), with a script that throws, with a script that reads a field only under a condition, and a form of thousands of fields in one chain or in one circle | an order that has every field after the fields it reads, built without a stack of its own; the members of a circle are named and none is calculated; a field whose script fails keeps its value and is named; where a second run gives another value the field is named unsettled — fails when a circle is calculated silently or a failed script empties a field | `tests/core/formCalc.test.ts`, `tests/core/formOrder.test.ts` |
| AT-J06 | a required field without a value, a field with a validation script that sets `event.rc = false` and calls `app.alert`, and one whose value lies in the range | the empty field is listed, the invalid field carries the text of the alert as its hint, and the valid one is not listed — fails when a hint is lost or a valid value is called invalid | `tests/core/formCalc.test.ts` |
| AT-J07 | a document with a calculated field: its export, its page and its export after a typed value changes | the export carries the computed values in place of the values of the file and strips `/AA` (AT-X14 stands); a typed value changes the computed value on the page and in the panel without an undo entry — fails when the export writes the old value or a script travels | `tests/state/formExportSync.test.ts` |
| AT-J08 | the group of the form rules in English and German, a document without rules, and a field that cannot be edited by hand; the scripts the sandbox refuses to the last word | calculated, invalid, not-run and circling fields are listed with a hint at AA contrast and a button to locate the field; a document without rules shows no group; typing into a calculated field changes nothing; why a script did not run is spoken in German gap by gap, a value in a gap as a word of its own — fails when a hint stands untranslated, the group stands over a document without rules or a reason stands in English | `tests/ui/formCheck.test.tsx`, `tests/ui/sandboxWords.test.ts` |
| AT-J09 | a form of two thousand and one fields; a document whose form holds fields the reader did not read, in English and in German, with rules and without; the export of such a document | two thousand fields are read and the form says how many more it holds; the group of the form rules says by its count that fields were not read — one in the singular, more in the plural — above its rules and without any; the export carries an unread field as the file drew it and names it — fails when the panel stands silent over an unread field or over a form past the cap | `tests/pdf/formBounds.test.ts`, `tests/ui/formCheck.test.tsx`, `tests/state/hostileFormWorkflow.test.tsx`, `tests/core/exportLoss.test.ts` |
| AT-J10 | a script that runs out of time on every call, asked for four times with the same values, and asked for again after the user changes a value | the resolution that ran out of time is kept for the life of the values: its issue is shown from what is kept, the stall is paid once and not per drawing, and a changed value asks for a new run and recovers — fails when every drawing pays the stall again or when the issue of a stall disappears between two drawings | `tests/core/formCalc.test.ts`, `tests/state/hostileFormWorkflow.test.tsx` |
| AT-J11 | a script of forty thousand signs shared by forty fields and read a second time, twenty scripts that fill the budget of the parse and are asked for again with other values, and a hundred fields sharing a script the sandbox refuses | a script is parsed once per text, however many fields share it and however often the form is read; the parse stops at its budget of a million signs and says of every field beyond it that its script does not run, and the budget is taken once per form: a second asking parses nothing and runs the same fields; a refused script is refused for every field that shares it — fails when the same text is parsed again or the parse holds the workbench | `tests/core/formParseBudget.test.ts` |

## AK. Word Compare and Diff Report (Wave P6)

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| AT-Z01 | two pages whose words differ by an insertion, a deletion and a change, on one line and across lines, and pages that only one side has | the words are aligned by their longest common subsequence inside equal lines: the insertion is `added`, the deletion `removed`, the rest `changed` with both texts; the similarity is twice the matches over the words of both sides — fails when an equal line is called changed or a similarity stands above 1 | `tests/core/wordDiff.test.ts` |
| AT-Z02 | two pages of three thousand words each that share nothing | the alignment stays under its cell budget by pairing the lines of the block in their order, and the report still names every passage — fails when the workbench allocates a table of nine million cells or drops a word | `tests/core/wordDiff.test.ts` |
| AT-Z03 | a report of the compare as Markdown, JSON and PDF | Markdown marks a passage `~~old~~ **new**`, JSON carries the version of its shape, the passages and the similarity, and the PDF opens with the engine of pdf.js and carries the passages in English or German — fails when a format drops a passage or the PDF loses its umlauts | `tests/pdf/diffReport.test.ts` |
| AT-Z04 | the dialog of the text compare with two open documents, with one, and in German | the pages with their similarity and the passages by kind are listed, a chosen passage is marked on the page, the three exports call their download, and with one document the dialog offers to add one or load the demo pair — fails when a filter hides a kind or a button is inert | `tests/ui/textDiff.test.tsx` |

## AL. Inspection of a Signature (Wave P6)

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| AT-A01 | a signed document whose signed bytes are intact, one with a byte changed inside the byte range, one with bytes appended after it, and one with a byte range outside the file | the digest of the byte range equals the message digest in the first and not in the second; appended bytes are named and, where a later signature seals them, named as sealed; a range outside the file is not checked — fails when a changed byte is called intact | `tests/pdf/signatureVerify.test.ts` |
| AT-A02 | a signature made with an RSA key and one made with an ECDSA key, one with a signed attribute changed after it was made, and a platform that digests but refuses to verify | the signature of the signer is verified over the signed attributes with WebCrypto, and a changed attribute fails; where the signature fails or was not checked, the integrity is not checked either, though the digest of the bytes still matches — fails when the verification is skipped, a wrong signature passes, or an integrity reads as intact beside a signature that does not hold | `tests/pdf/signatureVerify.test.ts` |
| AT-A03 | a certificate that is its own issuer, a chain of two certificates, and a chain whose issuer is missing | the status says self-signed, names the chain, or says the issuer is not among the certificates — and never calls a signer trusted — fails when an unknown issuer reads as verified | `tests/core/signature.test.ts` |
| AT-A04 | a signature naming SHA-1, one naming MD5, one naming a digest the platform does not offer, and a page without WebCrypto | SHA-1 is computed and marked weak, MD5 and the missing digest are not checked and say so, and without WebCrypto nothing is called intact — fails when a digest that was not checked reads as verified | `tests/pdf/signatureVerify.test.ts` |
| AT-A05 | a document time stamp whose imprint is the digest of the document, one whose imprint matches nothing, and one whose imprint matches but whose token nobody signed | the time and the authority are read from the token and the match is reported; a mismatch is named, and an imprint beside a token that does not hold is not checked — fails when a time stamp is shown without its imprint checked or an imprint reads as intact though nobody signed it | `tests/pdf/timeStamp.test.ts` |
| AT-A06 | the group of the signatures with a signed document, an unsigned one, and in German | integrity, signer, digest, certificate, issuer and time are listed with a status word at AA contrast; an unsigned document shows no group; the result of a document that was replaced meanwhile is not shown — fails when a status stands without its check or the group stands over an unsigned document | `tests/ui/signaturesPanel.test.tsx` |
| AT-A07 | a signature whose byte range signs ten bytes at each end of the file though it holds, one whose hole is forty bytes wider than the entry of its signature on both sides, and one that signed neither the name of its entry nor its brackets | the place of `/Contents` — its name, its brackets and its digits — is left out of the bytes outside the range and nothing is named; every other byte outside a range is named with its count though the digest and the signature hold — fails when a signer signs a hole into the file and the panel says the file is whole | `tests/pdf/signatureVerify.test.ts` |

## AM. Two-Page / Book View (Wave P7)

| ID | Given | Expect — and how it fails | Test |
| :--- | :--- | :--- | :--- |
| AT-Y01 | six pages with the cover switched on and off, one of them marked deleted, a document of one page and one with a page left over | with the cover the first page stands alone and the pages after it lie in pairs; without it the pages lie in pairs from the first; a deleted page takes no place in a pair; a page without a page beside it stands alone — fails when a deleted page shifts a pair or a lone page is given a place on the left | `tests/core/spread.test.ts` |
| AT-Y02 | a canvas whose way of lying is changed | every page carries its place — alone, left or right — as a class, and a line of the stack ends after each spread and after a page that stands alone, but not after the last page; switched off, no place and no break stays; the sheet of a page is the same node as before the change — fails when a sheet is built anew on the change | `tests/ui/bookView.test.tsx` |
| AT-Y03 | a stack with a gap, in both ways of lying | the canvas reports its room and, beside it, the gap the style of the stack names; the room does not depend on the way the pages lie — fails when the gap is taken off the room twice or not reported | `tests/ui/bookView.test.tsx` |
| AT-Y04 | a canvas that offers 968 × 520 to the pages, two portrait pages of 595 × 842 beside each other, and the ways *fit width* and *fit page*; then a document of two upright and two lying pages | the spread fits by width at 79.6 % and as a whole page at 61.7 % — both widths with the gap of 20 px between them against the room, and the height of the taller page; with the cover switched on while the first page is active, the cover alone keeps 61.7 % and then 79.6 %; in the document of two shapes the widest spread gives 56.2 %, with a page of the narrow spread active as with one of the wide — fails when a spread is fitted as one page, a page that stands alone is fitted into the whole canvas, or a fit is rounded over the room | `tests/ui/viewport.test.tsx` |
| AT-Y05 | the way of lying changed by its command, in a fit mode and at a zoom chosen by hand | the way and the zoom that fits it are set in one step — the session never shows the new way with the zoom of the old one; a zoom chosen by hand stays — fails when the way changes without its zoom, or the zoom moves at a fixed level | `tests/ui/viewport.test.tsx` |
| AT-Y06 | the way of lying changed while a page in the middle of the document is active, a page whose zoom changes, and a canvas that is first shown | the active page is scrolled under the middle the moment the way changes; a page takes the size of the new zoom the moment the zoom changes and not the size of a paint that is over — the sheet lies where the page is seated from the first moment; a canvas that is first shown scrolls nothing — fails when the canvas keeps the offset of the old way, seats a page by the size of an old paint, or jumps on opening | `tests/ui/bookView.test.tsx` |
| AT-Y07 | the ribbon with a document open, without one, in a narrow window and in German | *Two pages* is pressed while two pages are shown; without a document neither button stands — the ribbon of the first screen keeps its line; *Cover page* is offered only while two pages are shown and is pressed while the cover stands alone; both are one item of their row; from a width of 1024 px on both print their name, below it the cover prints its icon only and below 600 px the way does too — what is not printed stands in the tooltip only; in German both read *Zwei Seiten* and *Deckblatt* — fails when a button stands without a document, the rows of the ribbon part the two, the way prints its name below 600 px, the cover below 1024 px, or a button is in English | `tests/ui/bookView.test.tsx`, `tests/ui/zoneStyles.test.ts` |
| AT-Y08 | the key `Ctrl+2` over the workbench, with a document and without | the key changes the way of lying and nothing else; without a document it does nothing — fails when the key is bound twice or is missing from the registry | `tests/ui/workbenchKeys.test.ts` |
| AT-Y09 | a box drawn on the right page of a spread and on the page that stands alone | the markup is put on that page alone, and the page beside it keeps its own — fails when the overlay of a sheet is placed by its place in the spread instead of by the sheet | `tests/ui/bookView.test.tsx` |
| AT-Y10 | a real browser with six pages, at 1440 × 900 and at 390 × 844, and six pages of two shapes in three spreads, the widest of them behind the one the document opens on | two pages lie beside each other with the gap of the stack between them and share a top edge, a tall page beside a short one too; the widest spread fills the room and the narrower ones lie in the middle inside it, and nothing scrolls sideways; the zoom of the fit takes the gap from the style of the stack; the cover stands alone in the middle, at the zoom of the spreads; both buttons are at least 44 × 44 px and at both sizes the ribbon needs as many lines with the cover offered as it needed without the two; the first page starts at the top edge of the room once the way changed, and a page from the middle of the document lies under the middle after the way changed twice — fails when a layout is trusted to a DOM that has none, a sheet keeps the size of a paint that is over, the fit is made for the spread of the active page alone, the buttons cost the ribbon a line at one of the two sizes, or the build of the proof takes the command lock of Vite and is refused beside the proof of the tree, which the suite runs at the same time | `tests/config/bookViewProof.test.ts` |
| AT-Y11 | a spread under the middle of the canvas whose right page is active, and a spread reached by scrolling | the right page stays active when the canvas is scrolled a little and comes to rest — and the left page too; a spread reached by scrolling names its left page — fails when a right page gives way to the left one on every scroll | `tests/core/scroll.test.ts`, `tests/ui/canvasScroll.test.tsx` |
| AT-Y12 | the status bar in two-page view with and without a cover page, with a deleted page, and in German | in two-page book view (second basis excluding deleted pages before pairing), `active-page` reports `Pages {a}–{b} / {m}` (`Seiten {a}–{b} von {m}`) when the active page shares a pair and `Page {n} / {m}` (`Seite {n} von {m}`) when standing alone; `spread-indicator` reports `Spread {n} / {m}` (`Doppelseite {n} von {m}`); deleted pages are excluded before pairing — fails when a spread reports only one page number or counts deleted pages | `tests/core/spread.test.ts`, `tests/ui/workbench.test.tsx` |
| AT-Y13 | a status bar too narrow for everything it has to say — a document of three-digit pages, the cover with a tool armed, the warning that nothing is kept, the reading that the work is kept and a file of 600 pages being written — at 360 × 740, 390 × 844, 800 × 600, 960 × 800, 1024 × 768 and 1366 × 768, in English and German | nothing lies outside the padding of the bar; the readings give way in a fixed order — the hint, the privacy note, the spread indicator, the geometry, the weight and the zoom of the strip, and the reading that the work is kept — and never one before the one before it, in a page that lays out as in one that measures by hand; the warning never gives way; the strip lies whole wherever the zones stand side by side, and in the stacked layout it ends with an ellipsis only when nothing is left to hide; the readings come back when the window grows; while a file is written the progress is one line inside the bar, its button is reached where it stands without scrolling, its target is the height of the bar, and pressing it ends the export — fails when a reading runs past the padding or over the edge of the window, when a reading gives way out of turn, when the progress wraps or its button stands over the bar | `tests/ui/statusYield.test.tsx`, `tests/config/bandsProof.test.ts` |
| AT-Y14 | the ribbon with a document of six pages at every width from 320 to 2560 px, in a flat window of 440 px, a tall one of 844 px and at a desk of 900 px, in English and in German, at a zoom of 100 % | the bands where two pages cost the ribbon a line are the ones §12 names — English 396–397, 546–575, 1016–1023 and 1593–1700 px in a flat window and 408–409, 547–591 and 1593–1700 px in the other two; German 396–397, 546–575, 1016–1023 and 1857–1904 px in a flat window and 408–409, 492–539 and 1857–1904 px in the other two — fails when a word of the ribbon moved a band and neither §12 nor `BANDS` in `scripts/bands-proof.mjs` moved with it | `tests/config/bandsProof.test.ts` |
| AT-Y15 | a document with a deleted page across single-page status bar, ribbon page stepper, rail, `Ctrl+G`, `Ctrl+↓`/`Ctrl+↑`, and deleting the active page | deleting the active page moves `doc.active` to the nearest live page (never keeping a deleted slot active or dropping the two-page spread indicator); single-page status bar, ribbon field, rail and `Ctrl+G` share the slot-position basis (`Page {pos} / {total}`), Next/Prev skip deleted slots and disable only when no live page precedes or follows, and jumping to a deleted slot is ignored — fails when a counter disagrees in single-page view, reads past the total (`6 / 5`), disables Next while a live page follows, or leaves the status bar on a deleted page | `tests/state/reducer.test.ts`, `tests/ui/toolbar.test.tsx`, `tests/ui/workbench.test.tsx`, `tests/ui/workbenchKeys.test.ts` |
