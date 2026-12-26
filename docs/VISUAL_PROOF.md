# Visual proof — what the pictures showed

Run of 2026-12-05 on the workbench of v0.6.0, on the consolidated tree of the
sixth wave. The twelve pictures of
`npm run proof` (`docs/visual-proof/`) are the first screen, a refused file,
the dialogs and the work a reload brings back.

**Verdict of this round: the pictures show no defect; driving the workbench
found five, and they are mended, and the gate that writes them was wrong.**
None of the mends changes a picture, and all twelve were read again as images.
The proof of this machine drew every picture differently from the committed
ones — in the glyphs, not in the layout. `AT-H08` was red with the gate of
that day, which counted every differing pixel, and the pictures in the tree
were put back as the committed ones ([`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md)). The gate
compares what the pictures show since (section 8) and is green here.

Two runs of the proof wrote the same twelve pictures before, and the gate
compared a run with the pictures of the tree — so the first run after a change
was red and the second was green, whatever the tree held. The proof wrote its
pictures into the tree it compared itself with. The proof writes them into a
scratch directory now, compares them with the tree and leaves the tree clean;
the pictures of the tree are renewed by one command, `npm run proof:commit`,
and by nothing else (`AT-H08`, `AT-H14`).

The mends of the waves after that one touch no picture either: the twelve
files of the tree are the ones of the run, byte for byte, and the defects they
mended stand in the navigation, in the rail, in the opening of a file, in the
sheet of a damaged page and in the export — none of them changes a letter or a
line of the interface, and the proof says so.

The pictures were drawn by the browser of the text stack of the operating
system, and two machines drew the same letter differently. The proof draws
its pictures without that stack now — no subpixel antialiasing, no hinting, no
subpixel position — so a picture is a function of the letter shapes of the
fonts that travel with the bundle (`AT-H15`). The pictures of the tree were
drawn again with that rule and the layout of every one of them is the layout
of the picture before: the letters are drawn in grayscale, and nothing else
moved.

Beyond the pictures, the walk of the buyer veto lives in the tree and is run
by `npm run veto`: it drives the built bundle with real drops, real keys and
real downloads, and reads every file it wrote back with the engine. It has 34
checks now — four of them walk the redaction the way a buyer would: the tool
takes the drag, the words under the box are gone from the written file (the
engine reads the exported cover and finds no word on it), the redacted page
stands in the file as a picture, and the rest of the document keeps its words.
Over the waves that drove it they found three defects — the counter
of the export was forgotten by a reload of the page (`AT-U143`), a hit of the
find held the user on its page (`AT-F08`), and a page dragged downwards landed
one slot lower than the drop line showed (`AT-S11`). What it found is in
[`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).

Sections 3 to 6 are the record of the rounds before and stand as they wrote
them. The finding of the third wave is still open and needs a decision: the
status bar of a phone, which stands below the fold and carries the kept
reading and the warning of a browser without a storage.

## 1. How the pictures were read

1. `npm run proof` wrote its twelve pictures and measured the layout before
   every shot, at 375 px, 412 px, a phone on its side, 800 px, 820 px, 960 px
   and 1024 px, at the desk, on the first screen and as a phone with a finger
   instead of a mouse. The measurements were green. On this machine the
   pictures differ from the committed ones in the glyphs, so they were put
   back after the run — by hand then; the gate of that day put them back by
   itself.
2. The twelve committed pictures were read as images, one by one and at their
   full size; where a doubt arose the place was enlarged or measured in the
   page (section 9).
3. The states of the five mends were photographed by a probe against the built
   bundle: the signature with a stroke drawn, a PDF dropped on the open
   workbench, a file that is not a PDF dropped on the first screen. The
   pictures of the tree were compared with the ones of the run before,
   picture by picture: the layout is the same, the glyphs are drawn in
   grayscale instead of with the subpixel antialiasing of a screen.
4. Beyond the pictures, the walk of the buyer veto drove the built bundle
   with real drops, real keys and real downloads; the walk of the tree before
   it had 39 checks and ran before the fixes, after them and once more on the
   final tree. What they found is in [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).

## 2. The twelve pictures

| Picture | Shows |
| :--- | :--- |
| `first-run.png` | The first screen at the desk (1440 × 900): no document, the drop area as a button, and under it the switch *Keep unsaved work in this browser*, on, with a hint of three lines |
| `first-run-phone.png` | The first screen on a phone (390 × 844): a finger, no key of the keyboard named, the switch under the drop area with a hint of four lines |
| `as-opened.png` | The workbench as a document opens it: nothing placed, the inspector not scrolled |
| `desktop-workbench.png` | The desk with a burned signature and note; the section *Markup* framed |
| `desktop-watermark.png` | The settings of the watermark of the export, with the preview of a page |
| `extract-dialog.png` | The extract dialog with a page expression |
| `desktop-properties.png` | The properties of the document, the inspector scrolled to its end: the section *Keeping* with the switch |
| `mobile-workbench.png` | The narrow view at 390 px |
| `tablet-workbench.png` | A tablet in portrait (820 × 1180) |
| `half-window-workbench.png` | Half of a wide screen (960 × 800) |
| `error-banner.png` | A file that is not a PDF, refused; the document stays as it was |
| `kept-work.png` | The work a reload brings back: the signature and the note on the first page, the status bar reading *Kept in this browser*, and the notice that names the document, with *Discard* |

## 3. The colour well of the watermark

The default ink of the mark is `#1b1f27` — the colour of the panel it was set
in. The well was filled with the panel as well, so the picture showed a square
with a border of the browser and nothing inside: a buyer could not read which
colour the mark had without exporting a file. The round of the veto had
deferred the defect because it needed a criterion.

The well stands on the paper the mark is written on now (`--paper`): a ring of
paper around the swatch, four pixels wide, inside the 44 × 44 px target. The
default dark ink and a white mark are both told from the panel around them.
`AT-U128` is the criterion; the stylesheet of the panel and the contrast of the
tokens prove it in the suite, and the proof measures the rendered background of
the well against the inspector at every size it visits. The pictures
`desktop-watermark.png` and `desktop-properties.png` show the well on paper.
The third wave read it; this round changed neither picture.

## 4. The status bar of a phone — open

The pictures of the phone show the strip of the pages and no status bar. The
measurement of the third wave: with a document open, the workbench is 981 px
high in the 844 px of the phone, and the status bar begins at 953 px; at
375 × 812 it begins at 987 px, and on a phone on its side at 647 px of 375.
The bar carries the kept reading (`Kept in this browser`) and the warning of a
browser without a storage, so a phone reads both only after scrolling the
whole workbench.

The criterion `AT-T26` promises that the warning is read whole on a phone; the
proof reads its words and the layout, and the words are in the page — but a
hand does not see them without the scroll. The layout cannot hold every zone
beside a canvas of more than half the window: 161 px of toolbar, 464 px of
canvas, 232 px of strip, 96 px of inspector and 28 px of status are 981 px of
844. A fixed bar would show the kept reading and cover the numbers of the
strip, which the round of the veto put under the thumbnails; a smaller strip
would show both and spend the room of the pages. **The decision was handed to
this wave and is handed on**: the finding is measured and recorded, not mended.
The layout of the workbench with a document open did not move in this wave.

## 5. The switch of the keeping on the first screen

The switch stands under the drop area, sixteen pixels below it and as wide,
and the two are centred in the room between the toolbar and the status bar.
The centring is done with a margin that takes the room which is left, and the
stage scrolls when there is none. The first run of the proof after the switch
was added stopped in the measurement of the first screen — at 667 × 375, a
phone on its side, where the two did not fit the stage — before a picture was
taken.

Measured by hand on the built bundle after the change:

| Window | Toolbar | Stage | Drop area and switch | Reached |
| :--- | :--- | :--- | :--- | :--- |
| 1440 × 900 | 60 px | 60 to 872 px | 313 to 619 px, centred | without a scroll |
| 390 × 844, a finger | 161 px | 161 to 816 px | 334 to 643 px, centred | without a scroll |
| 667 × 375, a phone on its side | 109 px | 109 to 347 px, 238 px high | 306 px from 133 px; the row of the switch begins at 337 px, ten pixels above the status bar | by a scroll of 116 px; then the row and the hint stand in view |

On the phone on its side the first screen is a stack that scrolls, like the
workbench of a phone: a finger reaches the switch only after a scroll. The
proof measures that the drop area lies whole between the toolbar and the
status bar at every size; that the switch is reached is not measured. The
first screen of a phone held upright (375 × 812) was measured the same way and
needs no scroll.

## 6. What the proof measures at every size

- every button, field, swatch and well of the workbench is at least 44 × 44 px
  (`AT-U111`), the row of the switch of the keeping with it (`AT-T43`);
- in the stacked view the canvas takes more than half of the height of the window
  (`AT-U123`);
- the rail keeps as many pixels for the bar of the page operations as the bar is
  high, in both layouts (`AT-U85`);
- the tools of the inspector stand in view after a document was opened
  (`AT-U114`);
- the colour well of the watermark is not the panel it stands on (`AT-U128`);
- the switch of the keeping is one control named *Keep unsaved work in this
  browser* — on the first screen at the desk, on the first screen of a phone
  and in the inspector — and its word says that the copy is kept in the browser
  profile, that it is not encrypted and that a reload or a closed tab loses the
  unsaved work while the keeping is off (`AT-T43`).

Once per run the proof also walks the kept work (`scripts/visual-proof/kept-work.mjs`)
and reads the page out instead of photographing it:

- after the changes the status bar reads *Kept in this browser*, and the
  signature and the note stand on the first page;
- the third page is opened and the page is reloaded: the third page comes back,
  the ink stands on the first page again, the title, the author and the watermark
  are as they were, the notice names the document, no warning stands and the
  browser did not ask (`AT-T27`);
- a change made right before a reload survives it (`AT-T28`);
- *Discard* asks once, because the document is unsaved, and leaves nothing
  behind: after another reload the first screen is back (`AT-T29`);
- in a browser without a storage the warning is read whole on a phone, the
  browser asks before the page is left, and nothing comes back (`AT-T26`).

And once per run it throws the switch, in a context of its own so that its
entry does not reach the other flows:

- with a document open, turned and kept, the switch in the inspector is
  clicked: one confirm dialog asks *Turn the keeping off?* (`AT-T35`), the
  status bar reads *Keeping is turned off:*, the document stays open, the
  entry in the local storage says `off`, and the object store of the keeping
  holds no key any more (`AT-T34`);
- the page is reloaded: the browser asks before it is left, the first screen
  comes back with no notice and no document, and the switch stands as off
  (`AT-T37`);
- the switch is clicked again: it stands as on, and the entry is gone
  (`AT-T36`).

## 7. Observed — not a defect of the workbench

- The properties of the sample name *pdf-lib* and its address as Creator and
  Producer: the sample is written by the engine, which names itself. Whether an
  export of the workbench should name itself instead is open.
- The suite prints one warning in each file that loads the engine: *Please use
  the `legacy` build in Node.js environments*. See
  [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).
- The rows of the colour swatches wrap five and one (the six of the markup) and
  five and two (the seven of the ink). The palette is the set the specification
  names, and the rows are the room of the inspector; it reads as a palette, not
  as a ragged grid, and no picture showed a swatch without its colour.
- `Ctrl+G` is the one place where the workbench asks with a prompt of the
  browser (`Page number`) and not with a dialog of its own.
- After a turn of the page the reading of the page's size stays the printed
  one (`595 × 842 pt · A4`) while the thumbnail lies on its side. The wall
  names no reading for a page that is turned.
- *Export*, switched off, stands at 3.94 : 1 against its surface: above the
  3 : 1 the wall asks of the text of an interface, under the 4.5 : 1 of a body
  text. WCAG asks for no ratio from a control that is inactive.
- On the first screen the banner of a refusal stands at the foot of the stage,
  under the drop area and the switch, not next to the drop area.

## 8. Limits of this proof

- **The renderer.** The letters of the interface are drawn by the text stack
  of the operating system, and two machines draw the same letter differently.
  The proof draws them without that stack — no subpixel antialiasing, no
  hinting, no subpixel position, and the pages drawn by the processor and not
  by the card of the screen — so a picture is a function of the letter shapes
  of the fonts that travel with the bundle (`AT-H15`). Two runs of the same
  tree on one platform are byte for byte the same. What the flags cannot take
  away is the rasteriser under them: Linux draws its letters with FreeType,
  Windows draws them with DirectWrite, and the two draw the same letterforms
  with a different weight.
  - *The measurement that settled it* (2026-12-13). A Linux worker that
    carries no system face of IBM Plex ran the proof of this tree against the
    pictures the tree carried: all twenty-three differed, every differing
    pixel lay on the edge of a glyph — 38,661 pixels of `first-run.png` — the
    layout stood still, and two runs of that worker wrote the same bytes. The
    browser was the one the lockfile pins, so the pictures of the tree had
    been drawn by the rasteriser of another platform (issue #1). Since, the
    pictures of the tree are carried per platform — `docs/visual-proof/linux/`,
    `docs/visual-proof/windows/` — and a run reads and renews the pictures of
    its own platform. `AT-H08` keeps its promise on every machine of a
    platform the tree carries: a run repeats itself, and the pictures of the
    tree stay untouched while it runs.
  - *The measurement on Windows* (2026-12-13). A machine of the Windows
    platform ran the proof of this tree at the tip of `main`: all twenty-three
    pictures were written into a scratch directory and not one differed from
    `docs/visual-proof/windows/` — the tree came out of the run clean, and the
    gate of the suite, which runs the proof twice, stayed green with them.
    The twenty-three names are the same ones `docs/visual-proof/linux/`
    carries, and the pictures read as images show the workbench whole: no
    overlap, no clipped letter, no face missing. DirectWrite draws the
    letters the tree carries as its own.
  - *The reading of the run before that rule.* The pictures of this tree were
    drawn on another machine than that run's. Every picture came out
    differently there, and every differing pixel but a score lies on the edge
    of a glyph: the text of the page in another typeface, the text of the
    interface a little heavier. The layout is the same, and three runs of
    that machine wrote the same bytes for all twelve pictures. The reading
    above is a reading of the committed pictures.
  - *The page.* The committed pictures show its text in the typeface the
    engine brings along as its standard font (Liberation Sans); this machine
    takes a font of the system (Arial). The app hands the engine the folder of
    the standard fonts but not `useSystemFonts: false`, and without it the
    engine takes a font of the system. A probe that turned the option for one
    run put the heading of the page on the rows of the committed picture: of
    the 8,986 pixels of the page that differed, 6,919 remained, all on the
    edge of a glyph. The two machines rasterise the same font differently.
    Why the interface is heavier here was not measured.
  - *What `AT-H08` compared* (`tests/config/visualProof.test.ts`). The twelve
    pictures of the tree are read before and after a run of the proof; every
    name has to be written again, and no other. Which rule holds is read off
    the pictures. While one of the twelve is reproduced pixel for pixel, the
    machine is the one whose pictures are committed, and every picture has to
    be reproduced. Otherwise each picture has to show the same work as the
    committed one (`tests/config/sameWork.ts`), and a second run has to agree
    with the first, pixel for pixel. The same work means:
    - the same size;
    - at most 64 pixels on an even surface showing another colour — a pixel
      lies on an even surface when the luminance of the three by three pixels
      around it spans at most 4 of 255 in both pictures, and its colour
      differs by more than 4;
    - at most a tenth of the pixels differing by more than the eye can tell
      (8 of 255).

    The numbers were calibrated on these twelve pairs and on thirteen changes
    made to the pictures of that machine. The worst pair shows 22 pixels of
    surface and 4.53 % of its pixels differing; the weakest change that has to
    be seen — a word of another length in a button of the toolbar — shows 144
    pixels of surface. On another machine the gate runs the proof twice: 77 s
    here, of 240 s allowed.
  - *What it cannot see on another machine.* A changed character. A changed
    word that keeps the width of its control. A colour that moves by 4 units
    or less. A fill narrower than three pixels. A change that moves every one
    of the twelve pictures is judged by the loose rules, as another machine
    would be. On the machine whose pictures are committed the strict rule
    holds, and all of these show.
  - *The tree.* The gate of that day put the committed pictures back after it
    ran, and a run of `npm run proof` by hand left the pictures of its machine
    in the tree. The proof writes into a scratch directory now and leaves the
    tree alone.
  - A release sign-off reads the pictures of the platform that the tree renewed
    last; the pictures of the other platform are renewed by a run of
    `npm run proof:commit` on a machine of it.
- Chromium only, a mouse and one emulated phone. Nothing was rendered in Firefox
  or WebKit, on a device, with a screen reader, or at a device scale factor other
  than 1.
- The measurements cover the geometry, the colours and the words of the
  interface. They do not cover what a hand feels: the travel of a drag, the
  timing of a dialog, the weight of a page.
- The flows were driven by a script, not by a hand. The kept work and the
  switch are the flows the proof walks by reading the page out; the walk of
  the buyer veto lives in the tree and is run by `npm run veto`. A drop there
  is thrown through the protocol of the browser, which delivers the file but
  does not perform the default of the browser — the walk reads that the page
  took it, not that the tab stayed.
- The measurement of the first screen covers the drop area and the size of the
  row of the switch, not whether the row is in reach. That was measured by hand
  once (section 5); the proof does not repeat it.
- The proof never opens two tabs at once. That another tab holds the slot, and
  that it follows the switch, is proven by the suite with a rebuild of the lock
  and the storage API; the walk opens a second tab and finds that the switch
  follows.

## 9. What the eye doubted, and what the page said

A picture at a glance told five stories that the page did not confirm. Each
one was measured before it was written down — none is a defect.

| What the picture seemed to show | What the page said |
| :--- | :--- |
| Undo and Redo look switched on for a freshly dropped document | both carry `disabled`; enlarged, their labels are dim and *Open* is bright |
| The list of documents shows one row after the drop | two pictures were confused: one with a single document open, one without the section of the documents at all. Read from the page, the list has two rows before the drop and three after it |
| The drop area of the first screen stays teal after a refused drop | it is the hover of the pointer, which rests on the area after the drop; the class of the *over* state is gone and the background is unchanged |
| *Place signature* looks switched off with a stroke drawn | the button is on at once; the picture catches the colour change of 150 ms (`rgb(16, 19, 24)` at once, `rgb(15, 156, 142)` after 450 ms) |
| *Redo* looks switched on, or framed, in the pictures of the phone, the tablet, the half window and the kept work | switched off in all of them: the label is dim and the surface is the sunken one of a control that is switched off; the flow of the proof undoes nothing |

## 10. Gates of this tree

| Gate | Result |
| :--- | :--- |
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 errors |
| `npm test` | 102 files, 814 tests passed. On the tree of the wave of the effect column: 81 files, 636 tests passed, 1 failed — `AT-H08`, the renderer of that machine, counted with the gate of that day, which is not the gate of section 8. On the tree of the consolidation of the fifth wave: 98 files, 791 tests passed |
| `npm run build` | exit 0, three chunks — the workbench 371.48 kB — no warning. On the tree of the wave of the effect column: three chunks, the workbench 357.16 kB. On the tree of the consolidation of the fifth wave: three chunks, the workbench 369.39 kB |
| `npm run hygiene` | PASS, worktree and history |
| `npm run proof` | green; the twelve pictures are written, the pictures of the tree are the ones of this run — byte for byte — and the tree stays clean. On the tree of the wave of the effect column: green; the twelve pictures are written, and on that machine they differ from the committed ones in the glyphs — the gate puts the committed ones back |
| `npm run veto` | green; 30 of 30 checks of the walk of the buyer veto |
| `npm audit` | 0 vulnerabilities |

The run was on Node v24.12.0, below the floor of `engines`, and the
`EBADENGINE` warning says so. The report of the run is in
[`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).

## 11. The picture of the book view

The book view (§12) has a proof of its own, `scripts/book-view-proof.mjs`: the
suite names the place of every page, but it names classes, and the tree it runs
in lays nothing out. The proof builds the workbench, opens a document in a real
browser and measures where the pages lie — at a desk, on a phone, and among pages
of two shapes — and it writes four pictures into `docs/visual-proof-book/`.
Run it with `node scripts/book-view-proof.mjs`; `--out <dir>` writes the
pictures somewhere else, and the run leaves the tree as it found it.

| Picture | Window | What it shows |
| :--- | :--- | :--- |
| `book-desktop.png` | 1440 × 900 | six pages of A4, two beside each other: the spread is 880 px wide in a room of 880 px, the pages 20 px apart, the zoom of the fit 72 % |
| `book-desktop-cover.png` | 1440 × 900 | the cover alone in the middle and the pages after it in pairs, at the zoom of the spreads |
| `book-mixed.png` | 1440 × 900 | six pages of two shapes in three spreads: a page lying on its side beside an upright one, two upright, two lying. The top edges are level, the widest spread fills the room (859 of 880 px) and the canvas scrolls 0 px sideways (51 %) |
| `book-phone.png` | 390 × 844 | the spread is 358 px wide in a room of 358 px, at 28 %; the ribbon shows its buttons without words, and both are at least 44 × 44 px |

The pictures were taken on Linux, the way the pictures of the wrap, the Arabic
and the crop were; the tree carries no pictures of the book view from Windows.

The two buttons stand in sixteen of the twenty-three pictures of the tree as
well, and in nothing else: a run of the proof against the pictures of `v0.22.0`
differed in the rows of the ribbon only, and the first screen was as it was.
The pictures of `docs/visual-proof/linux/` were renewed by `npm run proof:commit`
for them; the ones of `docs/visual-proof/windows/` were renewed by `npm run
proof:commit` on Windows alongside the four book-view pictures (`AT-Y12`) and
verified as images.

What the proof measures and the eye cannot:

- **The seat of the page.** Once the way changed, the first page starts at the
  top edge of the room, and a page from the middle of the document lies under
  the middle after the way changed twice — at the desk and on the phone, within
  2 px. A sheet that kept the size of the paint that is over seats its page
  where that paint stood: without the rule of §12 the proof says *page 1 starts
  310 px above the top edge of the room; page 4 lies 676 px off the middle*.
  The first of the two was seen in a picture first — the lower half of the first
  spread where the cover should have stood — and measured afterwards.
- **The width of mixed pages.** The first way of laying two pages beside each
  other was a grid of two columns. On four pages of two shapes it made the stack
  wider than any of its lines, and the proof said *the spread of pages 3 and 4
  does not lie inside the canvas; the canvas scrolls sideways by 148 px*. The
  pages lie as lines of the stack since.
- **The widest spread.** The fit was made for the spread of the active page
  alone. In a document whose spreads are not equally wide — two upright pages
  and then two lying on their side — a wider spread then stood over the canvas:
  measured in a browser, *the canvas scrolls 358 px sideways*. The proof opens
  such a document since, and the fit takes every spread. Checked by turning the
  fit back to the first spread alone: the proof says *pages 5 and 6 take 1028 px
  in a room of 880 px; the canvas scrolls sideways*. The same run found the zoom
  rounded over the room — *the canvas scrolls sideways by 1 px*, for a tenth of
  a percent is 1.7 px on a spread of 1684 pt. A fit is never rounded over the
  canvas since, and the spread the fit was made for may leave 2.5 px of the room.
- **The lines of the ribbon.** The first button *Two pages* printed its name at
  every width and stood on the first screen too. The proof of the tree found it
  in its own pictures: `first-run.png` differed by 194,338 px — at 1440 px
  without a document the ribbon had wrapped onto a second line and took 56 px
  off the canvas — and `tablet-workbench.png` by 233,948 px — the ribbon with a
  document went from two lines to three. Since, the two buttons are offered from
  the first open document on and are one item of their row: from a width of
  1024 px on they print their name, below it the cover prints its icon only and
  below 600 px the way does too. A bundle of the main branch and one of the new
  build were then measured side by side in a browser, in English — 299 windows
  of 386–1920 px in steps of 1 to 32 px, 440, 844 and 900 px high, without a
  document, with one, with the way of two pages and with the cover offered —
  and the rows of the ribbon counted. The first screen needs the lines it needed
  in all 299 windows. With a document 518 of the 879 states need the lines the
  main branch needed and 361 need one line more, never two, in six bands of
  window widths (§12): a flat window of 396 px and a tall one of 408 px, each
  once one of the two is switched on; 512–589 px, flat 966–1022 px, flat
  1504–1696 px and 1484–1700 px, each from the way of two pages on and — up to
  546, 1014, 1568 (a grid of 32 px there) and 1592 px — from the first document
  on. The proof of the book view counts the lines at the desk and on the phone:
  with the cover offered, the ribbon needs the two and the four it needed
  without.
- **The lines of the ribbon in both tongues (P8, corrected).** P8 measured
  `de-DE` at seventeen widths with a script that is not in the tree and wrote
  the numbers down as prose: *Deckblatt* adds a line only at `512 px` and
  `1920 px`. That held at the widths it sampled and said nothing about the
  bands between them — the German band at a desk is `1857–1957 px` wide, and
  `1920 px` lies in the middle of it. The English bands it quoted (`512–589`,
  `1484–1700 px`) were measured against the build of `v0.22.0` and had moved
  since: on the tree of P8 the English desk band was `1593–1700 px`. Since
  `scripts/bands-proof.mjs` counts the lines at every width in both tongues
  (§13), the bands of §12 come out of a command, and the proof fails when they
  move. The sentence on the strip — *stays inside the `390 px` status bar with
  `10.7 px` to spare* — was measured on the six-page sample alone, against the
  outer edge of the bar; where the columns stand, the strip ran up to `362 px`
  past the padding with the warning beside the hint (§13).

`tests/config/bookViewProof.test.ts` runs the proof twice beside the suite
(AT-Y10): the four pictures come out at the sizes above, two runs show the same
pictures, and the pictures of the tree are left as they were.

## 12. The link to the source in the bar

The status bar ends in a link to the repository since (§13), and the bar stands
in every picture. The twenty-three pictures of `docs/visual-proof/windows/`
were renewed by `npm run proof:commit` and the four of
`docs/visual-proof-book/` by `node scripts/book-view-proof.mjs`, both on
Windows, after the difference was read; `desktop-workbench.png`,
`mobile-workbench.png`, `first-run-phone.png`, `kept-sealed-open-phone.png` and
`book-phone.png` were read again as images at their full size and the bar of
the others enlarged.

What the proof said before the pictures were renewed, and what each difference
was:

- **The bar — the change itself.** In every picture with a document open the
  measure strip moved left by the width of the link, and `GitHub` stands
  underlined at the right end of the bar. The first screens differ by 249 px
  and less: the link alone.
- **The page — older than this change.** `desktop-workbench.png` and five more
  of the desk differed by about 15,000 px on the page itself — the signature
  the proof draws and the box of the note —, `half-window-workbench.png`,
  `tablet-workbench.png`, `mobile-workbench.png` and `kept-work.png` in the
  same place, and `kept-sealed-question-phone.png` by 63,739 px: the dialog of
  the password stood 68 px higher. None of it is the link. Commit `650bc29`
  changed the pad of the signature, the layer of the burned text and gave a
  dialog on a phone a padding of `16px 12px` up to 560 px — it stood at 84 px,
  a tenth of the window — and renewed no picture of Windows. The baseline was
  stale since that commit; the renewed pictures carry that look as well.
- **The strip of a phone — found in the pictures.** Beside the link the strip
  of a 390 px phone read `Page 1 / 6 · 595 × 842 pt · A4 · 4.7 KB · …`: the
  zoom was cut off. Measured with a document open, in English and in German:
  the strip needs 324 and 346 px, and the bar beside the link offers 314 px at
  390 px, 284 at 360 and 244 at 320. Since, the strip leaves out the geometry
  of the page and the weight of the file up to 599 px — `Page 1 / 6 · 60%`,
  115 and 137 px — and names them again from 600 px on, where 524 px stand
  beside the link. One edge keeps the ellipsis: at 320 px, in German, over
  kept work, the strip reads `Im Browser aufbewahrt  Seite 1 von 2…` — the
  kept reading keeps its name and the number of the page stays.
- **The warning.** `mobile-workbench.png` shows the bar of a phone that keeps
  nothing: the warning gets the whole bar, and the strip and the link step
  aside. The picture differs from the one before in the page only.

What the proof measures and the eye cannot (`stripBeforeLink` in
`scripts/visual-proof/layout-checks.mjs`, and the warning in
`scripts/visual-proof/kept-work.mjs`): over an open document, at 1280 × 720,
at 1024 × 768 and on a phone, the link lies whole inside the bar, a pointer
reaches it at the edge of the bar and beside its word — the target of the link
is the height of the bar, which its box of 19 px is not —, and the strip lies
whole before it: no pixel of it is cut off and it does not run under the link.
On the phone without a storage the strip and the link are hidden beside the
warning. Whole is what the strip is in the windows of the proof; the ellipsis
is the last resort of a bar that is narrower still.

The pictures of `docs/visual-proof/linux/` were not renewed: they are renewed
by a run on Linux and by nothing else, and they show the bar without the link
until then.

A run of `npm run proof` after the renewal compares green: *the pictures of
the tree are the ones of this run.*

## 13. The bands of the ribbon and the room of the bar

The cross-audit of the QA for `0b70d9c` found four things no proof measured
(#4, #5, #6, #7): the measure strip ran past the status bar, the progress of an
export stood over the bar, a rule of one dialog moved every dialog on a phone,
and the German bands of the ribbon were named nowhere. `scripts/bands-proof.mjs`
— `npm run proof:bands` — measures the bands and the bar;
`tests/config/bandsProof.test.ts` runs it once beside the suite.

**What it does.** It builds the workbench and counts the lines of the ribbon at
every width from `320` to `2560 px`, at `440`, `844` and `900 px` high, in
`en-US` and in `de-DE`, with one page and with two — `4482` windows in each of
six sweeps — and names the bands where two pages cost a line. They have to be
the bands `BANDS` in the script names, the ones §12 names. Then it opens the
bar at six windows — `360 × 740`, `390 × 844`, `800 × 600`, `960 × 800`,
`1024 × 768` and `1366 × 768` — in both tongues, with a document of `120`
pages, with the cover and a tool armed, with nothing kept and with the work
kept, and asks that nothing lies outside the padding of the bar, that the strip
lies whole, and that no reading gave way after one that stands. Last it writes a
document of `600` pages at three of the windows: the progress has to lie in the
bar, its button has to be reached where it stands, and pressing it has to end
the export.

**What it found before, on the tree of `b05ec80`, measured the same way:**

- **The strip left the bar where the columns stand.** At `800 × 600` in German,
  with the cover and a tool armed, the strip stood `95.2 px` past the padding
  and `83.2 px` out of the window; with the warning beside the hint `362 px`
  past it, `350 px` out. At `960 × 800` the warning cost `202 px`. On the
  phones the strip fitted since the link came (§12) — only at `360 px` in
  German, over kept work, the zoom was cut by `15 px`. Nothing gave way there
  but the name of the document, and it had nothing to give way to.
- **The export stood over the bar.** The progress was `44 px` high in the
  `28 px` bar at `1024 × 768` and `62.6 px` at `800 × 600`; the button is
  `44 px`, for every button is. #5 measured it at `99.8 px` on a phone, with
  the button below the edge of the window.
- **A rule for one dialog moved them all.** The signature dialog got a padding
  of `16px 12px` up to `560 px` in `650bc29`, under the selector of every
  dialog. On a phone every dialog moved from `84 px` to `16 px` from the top,
  and the sheets of the templates and of the OCR, which carry no padding, got
  `14 px` of it. The rule is the signature dialog's own since (the class
  `sigdialog` on its frame); every other dialog hangs from `84 px` again, and
  `kept-sealed-question-phone.png` of Windows was renewed a second time for it.
- **The German band at a desk was `1857–1957 px` wide.** From `1857` to
  `1957 px` the cover shows its icon only in German since; the band that is
  left, `1857–1904 px`, lies under no common width of a screen.

**What it says now:** the bands of §12 in both tongues, *nothing leaves the bar
at 6 windows in both tongues*, and *the progress lies in the bar, and its button
is reached and ends the export* at all three sizes. The order the bar gives way
in is proven a second time in the suite, in a tree that measures by hand
(`tests/ui/statusYield.test.tsx`).

## 14. The document as it is shown

The proofs above look at the page. Whether the file the workbench writes is the
page it shows was read from single steps, in a tree that lays nothing out. The
proof of the shown document (`scripts/shown-document-proof.mjs`) walks one piece
of work in a real browser and reads back every file the workbench writes on the
way: a page is deleted and a word of another page is covered; a bookmark is set
and a header configured; then the document is exported, merged with a second one
and read by the OCR. The three files have to carry the two pages that are shown,
and neither the covered word nor the deleted page. From there the walk turns to
the view: the jump to the first page, at the desk and on a phone; the version
of the build in the bar of a short or narrow window; and the lines of the help
that open a narration and an answer, which a finger taps.

Run it with `node scripts/shown-document-proof.mjs`; `--out <dir>` names where
the pictures go, and without it they go to a directory outside the tree. Nobody
compares them: they show what this run saw, and the tree carries none of them.

| Picture | Window | What it shows |
| :--- | :--- | :--- |
| `desk-covered.png` | 1440 × 900 | three pages in the rail and the third crossed out; the second active, the box of the redaction over the word in the middle of the sheet |
| `desk-ocr.png` | 1440 × 900 | the dialog of the OCR after its run — `2 of 2 pages processed` — and the words of the two pages that are shown in its text area |
| `phone-first-page.png` | 390 × 844 | the first of six pages after a tap on it in the rail, the rail as a strip under the canvas, and the bar reading `Page 1 / 6` |
| `version-852x393.png` | 852 × 393 | the first screen of a phone lying on its side, the version in the bar |
| `version-393x852.png` | 393 × 852 | the first screen of a phone standing up, the version in the bar |
| `version-800x600-document.png` | 800 × 600 | a document open in the narrowest window whose bar names the version |
| `version-1024x768-document.png` | 1024 × 768 | a document open at the width from which the bar always named it |
| `help-desk.png` | 1440 × 900 | the help opened from the first screen in English, the narration of the first video opened under its player and saying that it is in German |
| `help-phone.png` | 393 × 852 | the help in German on a phone after a tap on the first screen, the narration of the first video opened |
| `help-landscape.png` | 852 × 393 | the help on a phone lying on its side: the tabs in a row, the cards in two columns, a narration opened |

What the proof measures and the eye cannot:

- **What the files carry.** The words of every page of the export, of the merge
  and of the searchable file are read back out of the files themselves: the names
  of the two pages that are shown stand in each of them, and the covered word and
  the name of the deleted page in none — in the text area of the dialog of the
  OCR either. The header stands on each of the four pages of the merge, and its
  outline is one bookmark that opens the page its document begins with.
- **The jump to the first page.** Where the canvas stands is read before and
  after the click in the rail, and where the workbench stands with it. In the run
  of this tree the canvas came from `1582 px` to `0 px` at the desk and from
  `2706 px` to `0 px` on the phone, and the workbench stood where it stood
  (`436 px` on the phone). On its way the walk found a second cause of #40: a
  page the pointer had worked on while it was the active one was marked as in
  view, the mark outlived the click, and the next jump to that page was
  swallowed.
- **The version of the build.** The badge is read by its box and by
  `elementFromPoint` in six windows on the first screen and in three with a
  document open, from `800 px` up. In the stacked bar of a phone with a document
  it is hidden on purpose, and the proof demands that it is: the bar has no room
  for it there beside the reading that the work is kept.
- **The lines of the help.** The line that opens the narration of a video and
  the questions of the handbook are measured at the desk, on a phone and on a
  phone lying on its side, in English and in German. Each is `44 px` tall at the
  least — a question that wraps on the phone is taller — where the line of the
  narration was `25.8 px`. The help speaks the language of the session and no
  other, and an open narration says in English, and only there, that it is German.

`tests/config/shownDocumentProof.test.ts` runs the proof once beside the suite
and reads what the walk said: nine of nine checks green, the two jumps arrived,
the version read in the nine windows, the lines of the help as tall as a finger,
and the ten pictures at the sizes above.

The ring in a player of the help pictures is the browser's own sign in the first
moment after the help opens. Six seconds later it is gone, and no video was
asked for: every player waits with `preload="none"`.

What the pictures showed and the proof does not demand: the thumbnail of the rail
paints the page of the source and says by a badge what was done to it, so the
word under the redaction box stays to be read there at the size of the rail. The
sheet covers it and every file leaves it out; whether the rail is to cover it as
well is an open finding (`docs/qa/shown-document-audit.md`).
