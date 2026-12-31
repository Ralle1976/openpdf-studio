# DESIGN.md — OpenPDF Studio

A PDF workbench reads like a **print shop floor**: dark bench, white paper, ink that is
added deliberately. Everything chrome is matte graphite so the page is the only bright
object on screen.

## Aesthetic direction

- **Domain:** professional document prepress / PDF finishing. The user is trimming,
  reordering and marking a document before it goes out.
- **Benchmarks:** Acrobat Pro's tool rail (functional density, clear affordances) and
  SumatraPDF's restraint (no chrome-for-chrome's-sake). Both are dark-surface,
  keyboard-first, page-centric.
- **Surface mode:** dark matte graphite (the page is the light source in the room).
- **Signature:** a *measure strip* in the status bar that reads out the real page
  geometry (`595 × 842 pt · A4`) in tabular monospace — the print-shop detail no
  generic dashboard has — plus a 1 px accent spine on the selected page in the rail.

## Tokens

| Role | Value |
| :--- | :--- |
| Canvas (prepress desk) | `#1e232b` |
| Surface (rails, panels, ribbon) | `#14181f` |
| Surface raised (inputs, buttons) | `#1b2029` |
| Surface active (selected row) | `#232a36` |
| Border (hairline) | `#262c36` |
| Border strong (focus, inputs) | `#353d4b` |
| Text primary | `#e9ecf1` |
| Text secondary | `#a3acbb` |
| Text muted | `#8893a3` |
| **Accent (single)** | `#0f9c8e` (hover/focus `#19c2b0`) |
| Success *(status only)* | `#3fa672` |
| Warning *(status only)* | `#c98a2b` |
| Danger *(status only)* | `#e5605a` |

The accent is a print-shop **process teal** — used *only* for the primary action
("Export"), the active state, the focus ring and the selection spine. It is never
decoration.

**Markup palette (content colours, not status).** The six annotation swatches —
amber `#f2c14e`, green `#5fbf7f`, cyan `#4cc2e0`, magenta `#d977c8`, blue `#6b9bf0`,
red `#ef6a5c` — are *ink choices*, the way a highlighter has colours. They appear only
inside the markup tool palette and inside applied markup. They are never used for
chrome, and they never double as status colours.

**Burned ink (content colours, not status).** Burned ink is read on white paper, so it
starts dark: ink `#1b1f27` and black `#14171d` lead the palette of the burn-in tools,
followed by the six annotation colours for the cases where a coloured stamp is wanted.
A redaction is always black — it has to hide what is under it.

## Typography

Self-hosted via `@fontsource` (no CDN request, no external font fetch — a
privacy-first tool must not phone home for glyphs).

| Role | Face | Spec |
| :--- | :--- | :--- |
| Display / section headings | IBM Plex Sans | 600, `13px`, tracking `-0.01em` |
| Panel titles | IBM Plex Sans | 600, `11px`, uppercase, tracking `0.09em`, muted |
| Body / UI labels | IBM Plex Sans | 400, `13px`, line-height `1.55` |
| Data / mono (page numbers, sizes, geometry) | IBM Plex Mono | 400–500, `tabular-nums` |
| An example of what to type (`code`) | IBM Plex Mono | 400, `12px` — the face of the field it is typed into |

Numbers are always `font-variant-numeric: tabular-nums` so page numbers, byte sizes and
the measure strip do not jitter while they update.

## Layout & elevation

```
┌────────────────────────────────────────────────────────────────────────────┐
│ header   44px   brand · quick-access · doc · find (Ctrl+F) · print/export  │
│ ribbon   88px   [Home | Comment | Organize | Fill & Sign | Protect/Export] │
├───────────────┬──────────────────────────────────┬─────────────────────────┤
│ sidebar 224px │ canvas (#1e232b matte slate)     │ inspector 304px         │
│ [Thumb|Bm|Inf]│ centered white paper (#ffffff)   │ [All|Mark|Sign|Frm|Exp] │
├───────────────┴──────────────────────────────────┴─────────────────────────┤
│ status   28px   file · local privacy · page 3/12 · 595×842 pt · A4 · 148%  │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Structure over cards.** Three functional zones, not a grid of panels. The inspector
  is a stack of *sections* separated by 1 px rules, never a grid of equal rounded boxes.
- **Borders.** Surfaces are separated by `1px` hairlines; elevation is a tonal step
  (`surface → surface-raised → surface-active`), never a stacked shadow.
- **One shadow in the whole app:** the paper sheet on the desk
  (`0 1px 2px rgba(0,0,0,.45), 0 10px 28px rgba(0,0,0,.30)`). A page of paper on a bench
  physically casts a shadow; no other element does.
- **Radii:** controls `4px`, panels `8px`, the page sheet `2px`, swatches `3px`.
  Never `rounded-2xl`.
- **Layers.** The workbench keeps sticky bars at `z-index: 1`, isolates the canvas and
  each page sheet (`isolation: isolate`) so page overlays stay scoped inside the sheet,
  places banners and toolbar popovers at `z-index: 10`, and renders modal dialogs above
  everything at `z-index: 20`.
- **Motion:** `duration-150` on `color` and `transform` only. No `transition-all`, no
  bounce. `prefers-reduced-motion: reduce` sets all durations to `0ms`.

## The rail is a workbench, not a film strip

Above the list of thumbnails sits a bar with the six operations on the selected pages:
turn left, turn right, duplicate, delete, move up, move down. They act on the
selection, or on the active page when nothing is selected — the same rule the keyboard
follows. A page that is dragged onto another page shows a 1 px accent line as the drop
indicator.

## The inspector is a stack of sections

The inspector never becomes a grid of cards. It is a column of *sections* separated by
1 px rules, and every section answers one question about the open document:

| Section | Question |
| :--- | :--- |
| Documents | which file am I working on? |
| Find | where is that word? |
| Form | what does the interactive form ask of me? |
| Bookmarks | where does the document begin? |
| Bates numbering | how is every page of the export numbered? |
| Watermark | what runs across the sheet of every page? |
| Properties | what does the file say about itself? |
| Markup / Burn-in | what am I putting on the page? |
| Page | what is this page? |
| Keeping | does this browser hold a copy of the work I have not saved? |

The form rows are quiet: the field name as a small label, the control on its own line,
a `changed` marker only where something differs from the document. The Bates panel
previews the first stamp of the run in the mono face — the print-shop habit of checking
a number before it goes on paper.

The properties section sets the name of a property above its value, so the value
takes the whole width of the panel. A long value wraps where the text offers a
boundary — after a space, a slash, a hyphen — and only a value without any is
broken anywhere. An example of what to type, as the extract dialog shows for a
range of pages, stands in the mono face of the interface.

## The toolbar breaks its row

The toolbar is as tall as its rows. One row holds from 960 px plus the width of the
name of the document — 1020 px for a short name, 1370 px for one of 400 px. Up to
1023 px the toolbar takes the shape of
a title row and a tool row: the export at the right end of the name of the
document, the operations on the next row from the left, wrapping on a phone.
From 1024 px the operations and the export are one block at the right; a row
that cannot hold the block beside the name gets two — the name above, the
block below, flush right. The block moves as a whole: a row that broke between
the operations and the export would leave the export alone at the left edge.
The grid follows, so nothing is squeezed or pushed out of the window.

The rows lie at the same distance. Two groups are one item wherever the operations
wrap: Merge and the shortcuts — a wrap that left one button alone on the last row
would read like a lost button — and the two ways of reading the page, Fit width
and Fit page, which belong on one row. No rule stands at the end of a row in that
shape of the toolbar: where the rows can break, they separate the groups on their
own. A name too long for its row ends with an ellipsis — and only there: the name has
no cap of its own, so a row that has room for it shows all of it. On a phone, up
to 479 px, the toolbar shows the mark of the app without its name: the row
belongs to the name of the document.

## The narrow window

Up to 799 px wide, and in portrait up to 1023 px, the three columns stack: the
canvas first, then the rail, then the inspector. The rail and the inspector take
496 px together; beside them the page of such a window would be a sliver — on a
large phone nothing at all. A landscape window of 800 to 1023 px keeps the
columns: its height is better spent on one page beside the tools than on a stack
of zones.

In the stacked view the operations wrap under the title row of the toolbar —
two rows from 375 px, three under that on a small phone, where the second row
no longer holds both pairs — and the status bar
keeps its measure strip on one line: the hint that names the armed tool is
dropped rather than allowed to wrap into it. The rail becomes a strip of small
pages that keep their proportions, each with its number underneath — all the
numbers on one line, because a page turned onto its side is a flat picture whose
number would otherwise hang above the line of the others.

## Forbidden in this repo

- Zero blue/purple/indigo gradients, zero ambient glow orbs, zero glassmorphism stacks.
- Zero Sparkle-Hero + three-equal-Lucide-card clones, zero fake KPI counters, zero
  placeholder charts, zero meaningless pills.
- Zero `transition-all`, zero `rounded-2xl` on every container, zero shadow mush.
- Zero Inter / Space Grotesk / Poppins as a blind default (this project uses IBM Plex).
- Zero AI/agent traces, absolute local paths or secrets in the tree or the history.
