# Changelog

All notable changes to OpenPDF Studio are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The versions below describe the states of the tree that carry the version in
`package.json`. A version is done when its acceptance criteria in
[`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md) are green — not when a
calendar says so.

No version has been tagged yet. The tag `v0.5.0` will carry the tree of the
`[0.5.0]` section with it. The split of the bundle and the colour well of the
watermark were written under `Unreleased` by the third wave and stand under
`[0.6.0]` here, the first version that names them: the notes of the `v0.5.0`
release carry those two entries beside the `[0.5.0]` section when its tag is
cut on a tree that holds them.

## [Unreleased]

### Added

- **The Live Smoke Is Held to the Chunk Graph of a Real Build (#76)**
  (`scripts/live-smoke.mjs`, `scripts/live-smoke.d.mts`,
  `tests/config/liveSmoke.test.ts`): since the merge of PR #120 the smoke finds
  the path of the reader worker in every bundle the page names, because pdf.js
  writes it into a chunk of its own and not into the entry. The discovery
  stands in a function of its own now, `readerWorkerPathOf`, and four tests
  hold it: a page whose entry names no worker is read up to the chunk that
  does, a page where no bundle names a worker fails by name, a bundle without
  long-lived caching or without an answer fails, and the chunk graph of a real
  build gives the path of a file the build made. The test the issue asked for
  at its closing was not added then; this is it.

- **The Handbook Reaches the Wiki of the Project** (`AT-H19`, `AT-H20`,
  `scripts/wiki-publish.mjs`, `scripts/wiki-publish.d.mts`,
  `scripts/wiki-publish/`, `tests/config/wikiPages.test.ts`,
  `tests/config/wikiPublish.test.ts`, `tests/config/wikiPublishCommand.test.ts`,
  `tests/config/wikiFirstPage.test.ts`, `tests/config/wikiRepository.ts`):
  - *The publisher* (`npm run wiki:publish`): the pages of `docs/wiki/` travel
    into the wiki repository of the project on GitHub — `<repository>.wiki.git` —
    so the handbook stands beside the code, where a reader finds it. The run
    clones the wiki as it stands, writes the pages of the tree, commits what
    changed and pushes; the push is a fast-forward or it fails, and it is never
    forced. A page a person wrote in the web interface stands: the publisher
    writes down which pages it manages (`.openpdf-pages.json`) and only those go
    when the tree stops generating them.
  - *The first page, in one run* (exit code 2): GitHub makes the wiki
    repository with the first page, and the first page is written in the web
    interface by a person who is signed in — no API writes into a wiki that has
    none. `npm run wiki:publish -- --open` does everything beside it: the page
    stands on the clipboard — PowerShell on Windows, `pbcopy` on macOS,
    `wl-copy`, `xclip` or `xsel` on Linux — the form of the first page opens in
    the browser, and the run looks again until GitHub has made the repository;
    then it publishes by itself. It waits up to ten minutes, or as long as
    `--wait=<seconds>` says, and ends with the code 2 when the page did not
    stand in time. A run that only looks (`--check`) opens no form and touches
    no clipboard, whatever else stands on the line.
  - *The rule of a link* (`AT-H19`): a page of the wiki is rendered beside the
    code repository and never inside it, so a link to a relative `*.md` file or
    to a file under `blob/<branch>/` dangles at the first rename. The publisher
    refuses such a page before it touches the wiki, names the page and the line,
    and the page of the tree is checked by the suite. The page of the security
    policy in `docs/wiki/Datenschutz-und-Sicherheit.md` now leads to the
    policy of the repository instead of to a file under `blob/main/`.
  - *The run that only looks* (`npm run wiki:publish:check`): the wiki is read
    and nothing is written; the run ends with the code 1 when the wiki carries
    other pages than the tree does, and with the code 0 when it carries the
    same ones.

- **The Page for the Crawlers and the Link to the Source** (`docs/SPEC_WALL.md`
  §13, `AT-H18`, `AT-U162`, `tests/config/searchEngineFiles.test.ts`,
  `tests/ui/workbench.test.tsx`, `tests/ui/helpCenter.test.tsx`):
  - *Files for the crawlers* (`public/robots.txt`, `public/sitemap.xml`): the
    robots file lets every crawler in and names the sitemap; the sitemap names
    the workbench and `hilfe.html` on the canonical origin. Both travel with
    every build into `dist/`. Before, a host that falls back to the page
    answered a crawler with the workbench itself.
  - *Head of the page* (`index.html`): `<link rel="canonical">`, the tags of
    the Open Graph, `twitter:card`, a block of JSON-LD (a free
    `SoftwareApplication` with repository and author) and a `<noscript>`
    notice with a style of its own that leads to the online help, to the
    repository and to the author.
  - *Link to the source* (`src/ui/StatusBar.tsx`,
    `src/styles/workbench/shell.css`, `src/styles/workbench/narrow.css`): the
    status bar ends in a link to the repository, outside the live region of the
    bar. Up to the width of a large phone the measure strip keeps the page and
    the zoom alone and lies whole before the link, as the proof measures; the
    warning that nothing is kept gets the whole bar. The help center gains a
    link to the author; the manifest gains `authorUrl`
    (`docs/help-manifest.json`), and `hilfe.html` — written by
    `scripts/sync-wiki.mjs` — gains its canonical address, the tags of the
    Open Graph and the link to the author.
  - *Live check* (`scripts/live-smoke.mjs`): the smoke of the live target asks
    for `robots.txt` and `sitemap.xml` and fails when the target answers
    either one with the page.

- **Wave P8 Statusbar Spread-Indicator, Windows Visual-Proof Baseline & DE Ribbon Check**
  (`docs/SPEC_WALL.md` §12, `AT-Y12`, `tests/core/spread.test.ts`,
  `tests/ui/workbench.test.tsx`):
  - *Status bar spread indicator* (`src/core/spread.ts`, `src/ui/StatusBar.tsx`,
    `src/ui/Workbench.tsx`, `src/ui/germanWords.ts`, `src/styles/workbench/narrow.css`):
    in two-page book view, `active-page` reports `Pages {a}–{b} / {m}` (DE
    `Seiten {a}–{b} von {m}`) when two pages lie side by side and `Page {n} / {m}`
    (DE `Seite {n} von {m}`) when a cover or trailing page stands alone, excluding
    deleted pages; `spread-indicator` shows `Spread {n} / {m}` (DE
    `Doppelseite {n} von {m}`) while the three columns stand and the stacked
    layout hides it — below `800 px`, in a portrait window up to `1023 px` and
    in a flat landscape window up to `960 × 500 px`. (The entry said *at desktop
    widths and hides cleanly below `800 px`*; the QA batch of #8 aligned it with
    the rule.)
  - *Windows visual-proof & DE ribbon check* (`docs/visual-proof/windows/`,
    `docs/visual-proof-book/`, `docs/VISUAL_PROOF.md` §11): renewed the 23
    Windows baseline screenshots via `npm run proof:commit` and the 4 book-view
    screenshots. Its other two claims — *verified German ribbon wrap counts
    (`390–1920 px`)* and *zero status-bar overflow* — said more than was
    measured: seventeen widths were sampled in German by a script that is not
    in the tree, and the bar was measured on the six-page sample alone against
    the outer edge of the bar. The QA batch of #4–#8 replaced both by a command
    (`npm run proof:bands`) and corrected the numbers (§12).

### Changed

- **The Packed Faces Travel in a Chunk of Their Own, and the First Screen
  Waits for Nothing of Them (#137)** (`src/pdf/faces.ts`, `src/pdf/unicodeFont.ts`,
  `src/pdf/unicodeGate.ts`, `src/pdf/fieldBake.ts`, `src/pdf/textEdits.ts`,
  `vite.config.ts`, `tests/config/packedFaces.test.ts`, `docs/SPEC_WALL.md`,
  `AT-U06`, `AT-U157`): the five faces of the export stood inside the entry
  chunk, and four fifths of what the first screen fetched on the wire were
  fonts that only an export drawing a sign outside the standard fonts asks
  for. The faces now travel in a chunk of their own that the page does not
  name at its load; the gate of the export asks for it when the first text
  needs a face, and whether a text needs one is known before any face is
  loaded (`needsUnicodeFont` lives beside the families in `faces.ts`). The
  entry chunk went from 2 818 kB to 971 kB, from 1 688 kB to 295 kB gzipped;
  on a line of 1.6 Mbit/s and 150 ms the first screen went from 12.5 s to
  5.5 s (§2.6 of the wall). The budget is a test: the entry chunk stays under
  340 kB gzipped, carries no face and asks for the chunk of the faces, and
  the bundle a test builds is built the way the workbench ships. A chunk that
  does not arrive when the export asks for it — the line went away, the site
  was built anew under an open tab — refuses the export with a word that
  names what mends it, and ink inside the standard fonts never asks for the
  chunk (`tests/pdf/facesLate.test.ts`, `AT-X69`).

- **The words of the later tools in a table of their own**
  (`src/ui/germanWordsTools.ts`, `tests/ui/wordTables.ts`): the German words
  the workbench gained after the inspector panels moved unchanged out of
  `src/ui/germanWordsPanels.ts`, which had grown past 700 lines. The merged
  dictionary is the same; the gate of the words reads the new table beside the
  others.

- **Three Smaller Steps of a Batch That Are Not Whole Fixes Yet (#71, #73, #74)**
  (`src/state/signatureVaultStore.ts`, `src/styles/workbench/signature-pad.css`,
  `src/styles/workbench/status.css`): the vault store writes to the storage of
  the browser at its start only while the storage holds the vault key (#71 — the
  path over the broadcast channel stays open); the rows of the saved signatures
  clip their content and wrap their actions on a narrow screen (#73 — the
  popover is still anchored at `left: 0`); the hit area of the repository link
  reaches 4 px further up and down (#74 — the audit of the merge measures the
  area still under 44 px in height). The three issues stay open.

### Fixed

- **A Page Does Not Lead the Export to the Catalog of Its Source (#167)**
  (`src/pdf/sweep.ts`, `src/pdf/annotation.ts`, `tests/pdf/sanitizeCarry.test.ts`,
  `docs/SPEC_WALL.md` §4.11, `AT-T69`): the engine copies what a copied page
  names. Behind a private entry of a page stood the catalog of the document the
  page came from, and behind that catalog everything the document holds — the
  tree of names with its attachments, the action it opens with, its metadata.
  No pass of the export saw a second catalog; each of them reads the catalog of
  the file. An export asked to take attachments out wrote them out behind the
  page. The export now takes every entry of a page that leads to a catalog
  other than the one of the file, and the sweep takes the copy with it — in an
  export that was not asked to sanitize as well as in one that was.

- **An Annotation That Carries a File Goes with the File (#168)**
  (`src/pdf/sanitize.ts`, `src/pdf/sanitizeLayers.ts`, `tests/pdf/sanitizeMedia.test.ts`,
  `tests/pdf/sanitizeFormLayers.test.ts`, `docs/SPEC_WALL.md` §4.11, `AT-T70`,
  `AT-T71`, `AT-T72`, `AT-T88`): the pass that takes attachments out knew one
  subtype, `FileAttachment`. An annotation of `RichMedia`, `Sound`, `Movie`,
  `Screen` or `3D` stayed in the file with its asset, and so did the file of an
  associated-file entry (`/AF`) on an annotation that stays — on the annotation,
  on the catalog, on a page or on a field of the form. Every type that carries a
  file is taken out whole and counted as an attachment; an annotation that stays
  loses its files. The subtype is read where it stands behind a reference. The
  strip of the hidden layers read the stream of the page alone: a form that
  drew a block of a hidden layer — with a property of its own resources or of
  those of the page, nested or not — kept the block. The form loses the block
  and keeps the rest; the strip moved into a module of its own.

- **A Time Stamp Is Checked for What It Signs (#169)**
  (`src/pdf/signatureVerify.ts`, `src/pdf/timeStamp.ts`, `tests/pdf/timeStamp.test.ts`,
  `docs/SPEC_WALL.md` §11.5, `AT-T73`, `AT-T74`): the check of a signature
  compares the content type named in the signed attributes with the one the
  structure holds — and it held every structure to the content of a document.
  A token of RFC 3161 signs `id-ct-TSTInfo`, so its signature was never
  checked, and a token whose stamped information was swapped after the signing
  was told apart from none. The token is compared with the content type it
  carries now: it holds where the authority signed its attributes and their
  digest is the digest of the stamped information, it fails where the
  information it carries is not the one the authority digested, and nothing is
  checked of a token whose attributes name the content of a document.

- **The Signatures Are Checked One at a Time, and the Number Past the Cap Is
  Named (#170)** (`src/pdf/signatureInspect.ts`, `src/core/signature.ts`,
  `src/ui/signatureWords.ts`, `src/ui/germanWordsRules.ts`,
  `tests/pdf/signatureSlots.test.ts`, `tests/ui/signatureWords.test.ts`,
  `docs/SPEC_WALL.md` §11.5, `AT-T76`, `AT-T77`): every slot of a document
  copied and digested its byte range at the same time; a document of many
  signatures held one copy of the signed bytes per signature in memory, and
  nothing bounded the number. The slots are checked one after the other now,
  and a document with more than 64 signatures lists the slots past the cap and
  checks none of them: each says *The document carries more signatures than
  are checked.*

- **A Code Point Without a Character Does Not Cost the Inspection Its Other
  Signatures (#171)** (`src/pdf/der.ts`, `tests/derFixture.ts`,
  `tests/pdf/signatureSlots.test.ts`, `docs/SPEC_WALL.md` §11.5, `AT-T78`,
  `AT-T79`): a name of a certificate written as a UniversalString that carries
  a code point no character has — beyond the last plane, or between the two
  halves of a pair — threw out of the reading, and the inspection of the whole
  document failed. The code point reads as the replacement sign. A check that
  throws for any other reason says that its slot is unreadable, and the other
  signatures of the document are checked all the same.

- **A Width Below Zero Moves No Word out of the Box (#172)**
  (`src/pdf/cmap.ts`, `src/pdf/redactGlyphs.ts`, `tests/pdf/cmap.test.ts`,
  `tests/pdf/redactFonts.test.ts`, `docs/SPEC_WALL.md` §2.6, `AT-T80`,
  `AT-T81`): a glyph whose width is below zero steps back, and the band the cut
  measures for its run lies away from the glyph: a width below zero in the
  `/W` array or in the `/DW` of a composite font left the word readable beside
  the box. Such a width is refused now — in the `/W`, in the `/DW` and in the
  `/Widths` of a simple font — and the page is written as its picture, the way
  a page with a pattern is. A width of zero is measured as the width it is.

- **The Markdown of a Document Is Escaped (#173)** (`src/pdf/markdown.ts`,
  `src/pdf/extractText.ts`, `src/pdf/diffReport.ts`,
  `tests/pdf/extractTextMarkdown.test.ts`, `tests/pdf/diffReport.test.ts`,
  `docs/SPEC_WALL.md` §4.21 and §11, `AT-T82`, `AT-T83`): the export of the
  text as Markdown wrote the title and every line of the document as they
  stood — a line that began with `#` became a heading of the export — and the
  report of the word compare wrote the names of the documents and every
  passage as they stood. Every sign of punctuation is escaped in both, and no
  line of a document becomes markup. The export as plain text carries the words
  as they are.

- **The Files of the Proof Are Held to a Day, and the Server Names No Version
  (#174)** (`scripts/live-smoke.mjs`, `scripts/live-smoke.d.mts`,
  `docs/HOST_SECURITY_HEADERS.md`, `tests/config/liveSmoke.test.ts`,
  `docs/SPEC_WALL.md` §8, `AT-T85`): the engine of the proof, its cores and its
  languages carry no hash in their names, and the reference configuration
  served them `immutable` for thirty days: a file replaced on the host stayed
  in the browser for a month. The reference configuration holds every file
  under `/ocr/` to a day at most and takes the version out of the `Server`
  header; the smoke of a live target fails on a host that does neither. The
  host of the demo carries the change when its operator applies the reference
  configuration.

- **CI Audits the Dependencies and Reads the Code (#175)**
  (`.github/workflows/ci.yml`, `.github/workflows/codeql.yml`,
  `tests/config/governanceAndDco.test.ts`, `SECURITY.md`, `README.md`,
  `docs/SPEC_WALL.md` §8, `AT-T84`): continuous integration built, tested and
  read the tree for leaks, and never read the lock file or the code: a
  dependency with a known flaw passed every gate. The install is followed by
  `npm audit --audit-level=high`, and CodeQL reads the code on every push to
  `main`, every pull request and every week; the actions of both workflows are
  pinned by commit.

- **The Sweep of the Browser Slot Is Proved Against IndexedDB (#176)**
  (`tests/state/keepStoreSweep.test.ts`, `package.json`, `AT-T86`): the sweep
  of `BrowserSlot.commit` was tested against a store written by hand, and
  never against IndexedDB itself. Three cases run it against the real one now
  (`fake-indexeddb`): a record that names fewer files than before, a record
  that was cleared, and a record with a key that is no string. No line of the
  source changed; without the sweep the three fail.

- **A Stream the Workbench Drew Is Read by Its Operators, and One It Rewrote
  Is an Object of Its Own** (`src/pdf/redactPatch.ts`,
  `tests/pdf/hostileWorkflow.test.ts`, `docs/SPEC_WALL.md` §4.11, `AT-T87`):
  two defects the guided test of this batch found in the export of a hostile
  document, older than the batch. (1) A stream the workbench drew itself — a
  box of a redaction, a layer of ink — holds operators and hands out its
  encoded form as its contents; the cut and the strip of the hidden layers
  read compressed bytes as operators, and an export with a redaction and a
  hidden layer to strip was refused (*Sanitize could not parse a content
  stream with hidden layers*). Its operators are read now. (2) A stream the
  cut rewrote was written into the page itself when the old one stood there
  directly — a file that keeps to the format has none, but a reader may meet
  one. A stream is an indirect object, and one written into the page is read
  by a reader once and never again. Every rebuilt stream is registered before
  it is put back.

- **A Signature the Vault Keeps Is in the File, or the Export Says So (#140)**
  (`src/pdf/burnImage.ts`, `src/pdf/burn.ts`, `src/pdf/export.ts`,
  `src/core/exportLoss.ts`, `src/ui/words.ts`,
  `tests/pdf/signatureImageTypes.test.ts`, `tests/state/keptBoundaryWorkflow.test.ts`,
  `docs/SPEC_WALL.md` §2.13 and §4.11, `AT-T65`, `AT-T68`): the vault keeps a
  signature image of any raster type — PNG, JPEG, WebP, GIF, BMP or AVIF — and
  the export embedded PNG and JPEG only. A WebP was drawn in the workbench and
  was not in the exported file, and the report of the losses named nothing: a
  signature that left without a word. The export writes a raster of another
  type again as a PNG where the browser can draw it, and names the loss where
  it cannot: the image is not in the file, and the layer stands without it. A
  signature layer that carries no ink at all is written without one, and that
  is named too.

- **The Cap of the Strokes Bounds the Read, Not Only the Result (#141)**
  (`src/core/keptRecord.ts`, `tests/core/keptBoundary.test.ts`,
  `docs/SPEC_WALL.md` §2.13, `AT-T66`): the boundary of a kept record read the
  points of a stroke and noticed afterwards that the stroke was past its cap.
  A record with a stroke of a million points was read point by point into
  memory and thrown away afterwards — 695 ms and 86 MB of heap for the nothing
  it left, measured on the machine of the batch. The length of a stroke and
  the number of strokes are looked at before a single point is read, as the
  name of a placed field was looked at before the field was parsed.

- **The Ink That Did Not Come Back Is Named (#142)** (`src/core/keptParse.ts`,
  `src/core/keptRecord.ts`, `src/core/keep.ts`, `src/core/keptExport.ts`,
  `src/state/keeper.ts`, `src/state/keepRestore.ts`, `src/state/keepReducer.ts`,
  `src/state/sessionFile.ts`, `src/state/openingActions.ts`, `src/ui/words.ts`,
  `tests/core/keptBoundary.test.ts`, `tests/state/keptBoundaryWorkflow.test.ts`,
  `docs/SPEC_WALL.md` §2.13, `AT-T65`): a layer whose ink was past a cap kept
  its place and lost every stroke. The Sign panel of the page listed the
  signature, the page drew nothing, and neither the notice nor the report of
  the export said so. The boundary now says what it could not keep — the ink
  of a layer, the image of a layer, a text — and the notice over the page
  names it.

- **The Title of a Bookmark of the Kept Record Is Trimmed (#143)**
  (`src/core/keptRecord.ts`, `tests/core/keptBoundary.test.ts`,
  `docs/SPEC_WALL.md` §2.13, `AT-T67`): the reader of a file trims the title of
  a bookmark, the reader of the kept record did not. The same bookmark was
  named two ways: a title of nothing but spaces stayed three spaces in the
  kept record and was `Untitled` in the file. Both readers use the word of
  `src/core/outline.ts` the same way now.

- **A Jump Leads to the Page the File Carries, and No Copy of a Page Travels
  Behind It (#136)** (`src/pdf/sweep.ts`, `src/pdf/copyPage.ts`,
  `src/pdf/export.ts`, `tests/pdf/jumpPages.test.ts`, `docs/SPEC_WALL.md` §4.11,
  `AT-X106`): a jump names the page it leads to, and the engine copies what a
  copied page names. Behind the destination of every link that jumps within
  the document the export wrote a second copy of the page it named, outside
  the pages of the file and as the page stood in its document: a page that
  was not exported travelled with its text behind a link of an exported page,
  and the words a redaction had cut off a page stayed readable in the copy a
  link of another page — or of the page itself — kept of it. The jump itself
  led to that copy and to no page a reader shows. The export now leads every
  reference to a page to the sheet it wrote of it — under a link, behind a
  chain of jumps, under a trigger of the page, whether the destination is an
  array or a dictionary — and takes out a reference to a page the file does
  not carry, so the sweep takes the copy with everything it held. A jump that
  lost its page is written without its target and named after the download
  (*A link on an exported page is written without its target*), for every
  form of a destination and not only for the array a link holds itself. A
  jump on a page whose words were cut named the page before the cut and is
  written without its target as well. The finding came out of the audit of
  the fix below: a jump with a dictionary as its destination, once it stays,
  would have carried the copy too.

- **A Jump Whose Place Is a Dictionary Stays in the Export (#136)**
  (`src/pdf/actions.ts`, `tests/pdf/actionFixtures.ts`, `tests/pdf/actions.test.ts`,
  `AT-X14`): since #120 the export dropped a `/GoTo` whose destination is
  written as a dictionary — `/S /XYZ /P …`, the form PDF 1.1 defined —
  because its `/S` names a fit and not an action, and the destination read as
  a script; the same jump written as an array stayed. The destination of a
  jump is now asked as a destination and not as an action: a dictionary that
  names a fit under `/S`, or none, is a place, and a program or a script
  hidden beside the destination — or written where the destination stands —
  still goes with the whole action. The fixture of the actions carries both
  forms of a destination.

- **The Refusal of a Password in the Address Is Pinned (#134)**
  (`scripts/wiki-publish.mjs`, `scripts/wiki-publish/repository.mjs`,
  `tests/config/wikiHardening.test.ts`, `tests/config/wikiPublishLine.test.ts`,
  `tests/config/wikiPublishCommand.test.ts`, `AT-H24`): the two cases that
  stood for the refusal passed with it deleted, because git then failed on
  its own with the same status and the same code. They now ask git itself
  whether it was asked (`GIT_TRACE2_EVENT` names a file that git writes as
  soon as it runs): the refused run leaves no trace, the password of the
  fixture stands in no line of the output, and the message of the run names
  the password. The refusal in the browser of the machine has its case. The
  publisher refuses the address with a word of its own — *repository address
  must not carry a password* — in process and on the line.

- **The Zero-Leak Guard Sees a Password in an Address (#135)**
  (`scripts/zero-leak-guard.mjs`, `tests/config/zeroLeakGuard.test.ts`,
  `CONTRIBUTING.md`, `AT-H13`): the guard had no rule for credentials inside
  a URL, and the class PR #130 fixed by hand stayed unprotected: a message
  with a repository address that carried a user and a password passed. The
  rule `credentials-in-url` refuses an address that names a user and a
  password before its host — the `[userinfo "@"] host` of RFC 3986 — before
  every host but the reserved ones (`example.com`, `localhost` and
  their kind, where the samples of the publisher live), in the staged files,
  in the message of a commit and in the lines the walk of the history reads.
  The one commit that carried a sample under a host that exists is excepted
  by its full SHA (`KNOWN_HISTORY_DIFF_EXCEPTIONS`), the way the messages of
  older commits are.

- **The Videos of the Academy Take Every Step, Keep the Take of a Release, and
  the Target Is Asked for Them (#126, #47)** (`scripts/produce-videos.py`,
  `scripts/video-tape.py`, `scripts/video-voice.py`,
  `scripts/video-scenarios.py`, `scripts/docs-video-drift.mjs`,
  `scripts/live-smoke.mjs`, `tests/config/docsDrift.test.ts`,
  `tests/config/liveVideos.test.ts`, `docs/help-sync-state.json`):
  - *A step is not left out in silence*: the scenarios take their steps through
    `step()`, which writes down a step the narration speaks about when the
    control is not there. `npm run videos:rehearse` walks every scenario
    against the built bundle, without a track and without a tape, names every
    step that did not happen and every scenario that raised, and ends with the
    code 1 (`AT-H23`). The producer stamps a video only when its scenario took
    every step: a video with a step that did not happen is written, named and
    not stamped, and the guard stays red for it.
  - *Three walkthroughs showed less than they said*: video 02 never edited a
    line, because its selectors named classes the sheet does not have — a text
    block carries its text as its name and not as text; the walkthrough now
    corrects the cell of the handover date on the sheet, sets it in bold,
    makes it larger and applies the edit. Video 06 opened no help since the
    button was named `Hilfe` and not `Tastenkürzel`. Video 05 waited a fixed
    time for the OCR; it now waits for the recognized text, on a slow desk as
    on a fast one.
  - *The take of a release*: `--voice-from <tag>` takes the track of a video
    from the assets of the release `<tag>` for every video whose stamp in that
    release names the digest of the narration of today, and the studio voice
    speaks the others; the client of the TTS API is loaded only when it is to
    speak (`AT-H21`: the JSON report of the guard names both digests). A video
    without a track does not keep the other videos from theirs.
  - *The target is asked for the videos*: `npm run live:smoke` asks with `HEAD`
    for every video of the manifest in both of its containers and fails on one
    that is not answered as a video with a body (`AT-H22`). The live target
    answered `404` for all twelve files, and every run before was green.
  - *The producer in three parts*: `video-tape.py` starts the preview of the
    build, walks a scenario and keeps the tape; `video-voice.py` speaks or
    takes the track; `produce-videos.py` puts the two together and stamps.
  - *Videos 01, 02, 03, 05 and 06* were produced against this tree with the
    tracks of `v0.21.0` and stamped. The narration of video 04 changed since
    that release, and no release speaks it: the video is produced when the
    studio voice can.

- **A Form Value Named Like `__proto__`, and a Signature Image the Vault Takes,
  No Longer Cost the Whole Kept Session (#127, #128)** (`src/core/keptRecord.ts`,
  `src/core/keptParse.ts`, `src/core/signatureVault.ts`,
  `docs/SPEC_WALL.md` §2.13, `AT-T63`, `tests/core/keptRecordDegrade.test.ts`,
  `tests/state/keptBoundaryWorkflow.test.ts`):
  - *A field is a field*: the keeper wrote a form value named `__proto__`,
    `constructor` or `prototype` — names a field of a PDF can carry — and the
    boundary refused the whole record on reload: the notice said the kept work
    could not be read, and the work of every open document was lost. The values
    are their own object without a prototype, so the three names are read like
    any other.
  - *An image costs the image*: a signature the vault keeps by its type alone —
    WebP, GIF, BMP, AVIF — or a PNG or JPEG that does not decode made the record
    unreadable the same way. The boundary now takes every raster type the vault
    takes; a PNG or JPEG that does not decode costs the image and keeps the layer.
  - *A value costs the value*: a form value past 65 536 characters or named with
    a control character, and an entry of the tab order of that kind, cost the
    record before; they now cost the value or the entry alone.
  - *One list of the raster types* (`src/core/keptParse.ts`): the vault and the
    boundary read the same list instead of a copy each.

- **Export Actions by an Allowlist, Dependabot for npm and the Worker CSP of the
  Assets Location (#77, #79, #80)** (`src/pdf/actions.ts`, `tests/pdf/actions.test.ts`,
  `.github/dependabot.yml`, `docs/HOST_SECURITY_HEADERS.md`):
  - *The export keeps two action subtypes only*: `/GoTo`, and a `/URI` the
    allowlist of the export takes. `/Launch`, `/JavaScript`, `/SubmitForm`,
    `/ImportData`, `/ResetForm` and every subtype the workbench does not know are
    stripped — before, only `/Launch` and `/JavaScript` were taken out and an
    action without a recognised subtype travelled on.
  - *Dependabot for the packages*: `.github/dependabot.yml` names the `npm`
    ecosystem beside `github-actions`, weekly.
  - *The worker CSP under `/assets/`*: the reference configuration of the host
    carries the worker CSP and `nosniff` on `location ^~ /assets/` as well. The
    prefix location wins over the block of the worker, so the pdf.js worker was
    served without them.

- **The Live Smoke Reads Every Bundle for the Reader Worker (#76)**
  (`scripts/live-smoke.mjs`): the path of the pdf.js worker stands in the chunk
  of pdf.js since the split of the bundle, not in the entry. The smoke now reads
  every hashed asset the page carries for it and asserts the cache headers of
  each; before, the check of the worker CSP could not run on a current build.

- **A Text, a Stroke or a Placed Field Past Its Cap No Longer Costs the Whole
  Kept Session (#131)** (`src/core/keptParse.ts`, `src/core/keptRecord.ts`,
  `src/core/outline.ts`, `src/pdf/outline.ts`, `docs/SPEC_WALL.md` §2.13,
  `AT-T64`, `tests/core/keptRecordCaps.test.ts`,
  `tests/state/keptLongTextWorkflow.test.ts`):
  - *A text costs the text*: the studio wrote what a person typed or a file
    carried — the note of 70 000 characters, the title of a bookmark, a
    property of the metadata, the words of a layer, of a text edit, of a
    placed field, of the watermark, of the numbering and of the header and
    footer — and the boundary refused the whole record on reload for one text
    past 65 536 characters: the notice said the kept work could not be read,
    and the work of every open document was lost. A text past its cap is now
    read as empty. A bookmark, which never stands without a title, is read as
    `Untitled`, the title the studio gives a bookmark a file carries without
    one.
  - *Ink costs the ink*: a layer or a drawing with a stroke of more than
    20 000 points, with more than 1 000 strokes or with a path past 500 000
    characters keeps its place and costs the strokes or the path.
  - *A field past its cap costs the field*: a placed field whose name is
    longer than 4 096 characters is dropped, and the fields beside it stay. The
    inspector cuts a name to 256 characters before it is written, so this
    stands for a record written another way.
  - *What the studio never writes is refused as before*: a text that is a
    number, strokes that are not a list, a point that is not a point — a
    record of a shape the studio does not know is still refused whole.
  - *The loss is silent*: a text past its cap comes back empty without a
    word. The inputs of the inspector take any length today; a limit where
    the text is typed would make this plain, and it is not part of this fix.

- **The Publisher of the Wiki Against What a Repository, an Environment or a
  Line of the Command Can Bring** (`scripts/wiki-publish.mjs`,
  `scripts/wiki-publish/repository.mjs`, `scripts/wiki-publish/desktop.mjs`,
  `scripts/wiki-publish/first-page.mjs`, `scripts/wiki-publish.d.mts`,
  `tests/config/wikiHardening.test.ts`, `tests/config/wikiPublishLine.test.ts`,
  `tests/config/wikiPublish.test.ts`, `tests/config/wikiPublishCommand.test.ts`):
  - *The index of the clone*: a page that changes its case alone (`faq.md` →
    `FAQ.md`) is committed under its new name on every disk. Before, a disk that
    tells names apart by nothing kept the old name in the index of the clone and
    the run added the page anew at every run; the index is now told what went
    and what came before `git add` reads.
  - *A link is not a page*: a link in the wiki repository where a page goes is
    written over as a file of its own — the clone is read without links, a page
    and the ledger are taken away before they are written, and the kind of the
    entry is rebuilt — so nothing is written through it. A link under
    `docs/wiki/` is not read as a page.
  - *The environment of a hook*: the run asks git without `GIT_DIR`,
    `GIT_WORK_TREE` and the other variables that name a repository, so a run
    that starts inside a hook of another repository stages nothing into it.
  - *The address of the repository*: a password in the address and plain
    `http` are refused before git or a browser is asked, and the form of the
    first page is named from the root of the address — without a query or a
    fragment, which would else stand in its middle;
    `file://localhost/…` is read as a network path and refused.
  - *The line of the command*: a flag the run does not know ends the run with
    the code 1 instead of a run that looks or waits past it, and `--wait` takes
    up to an hour and no more.

- **Angles, Magnitudes and Signature Images Cannot Stop an Export (#88, #89, #90) and Linux Visual-Proof Baselines Renewed (#91)**
  (`src/core/frame.ts`, `src/core/imageDataUrl.ts`, `src/core/keptParse.ts`,
  `src/core/keptRecord.ts`, `src/core/bates.ts`, `src/pdf/burn.ts`,
  `src/pdf/burnShapes.ts`, `src/pdf/burnImage.ts`, `src/pdf/textEdits.ts`,
  `src/pdf/shapedInk.ts`, `src/pdf/drawMarkups.ts`, `src/pdf/redactBoxes.ts`,
  `src/pdf/formCreate.ts`, `src/pdf/annotation.ts`, `src/ui/BurnList.tsx`,
  `src/ui/BurnTools.tsx`, `docs/visual-proof/linux/`,
  `tests/core/keep.test.ts`, `tests/pdf/burn.test.ts`,
  `tests/pdf/burnImage.test.ts`, `tests/pdf/waveP4Pdf.test.ts`,
  `tests/ui/wave2Ui.test.tsx`):
  - *Angles near `Number.MAX_VALUE` (#88)*: `parseBurn` and `parseTextEdit`
    now bound `angle` to `-360 … 360`; `foldAngle` in `core/frame.ts` folds
    degrees into `(-360, 360)` before multiplying by `Math.PI` in
    `rotateVector`, `drawBurns`, `drawTextEdits`, and `drawShaped`; and
    `BurnList` / `BurnTools` now use `NumberField` so typing `1e308` into the
    angle or size field clamps cleanly into bounds instead of poisoning the
    session.
  - *Invalid signature `imageDataUrl` payloads (#89)*: `core/imageDataUrl.ts`
    validates base64 PNG and JPEG container structure (`IHDR`, zlib-framed
    `IDAT`, `IEND` for PNG; `SOI`, `SOF`, `SOS` for JPEG) at the kept-record
    boundary so truncated or non-image data URLs are refused consistently, and
    `embedBurnImages` guards `embedPng` / `embedJpg` against corrupt bytes so
    one unreadable signature never stops the export of the document.
  - *Extreme rectangles, strokes and font sizes (#90)*: `keptParse` bounds
    coordinates/dimensions (`±1_000_000`), font sizes (`<= 1_000`), and stroke
    widths (`<= 1_000`), `normalizeBates` caps Bates font sizes (`4 … 200`),
    and the PDF drawing layers verify corner sums and mapped points stay
    finite so `Infinity` / `NaN` can never reach SVG path parsing or `pdf-lib`
    assertions.
  - *Linux visual-proof baselines (#91)*: inspected and renewed the three
    Linux screenshots (`first-run.png`, `kept-sealed-notice.png`,
    `kept-sealed-question.png`) whose `KeepSwitch` copy changed in `062cb9d`;
    `npm run proof` passes on Linux with zero pixel differences across all 23
    pictures.
- **A Field Named `__proto__` Keeps Its Own Value (#101)**
  (`src/core/formValues.ts`, `src/core/acroform.ts`, `src/core/typedValue.ts`,
  `src/core/formLayout.ts`, `src/core/formCalc.ts`, `src/core/keptRecord.ts`,
  `src/pdf/export.ts`, `src/pdf/formWrite.ts`, `src/pdf/formCreate.ts`,
  `src/ui/FormPanel.tsx`, `src/state/reducer.ts`, `src/state/selectors.ts`,
  `src/state/document.ts`, `src/state/keepRecord.ts`, `src/state/opening.ts`,
  `tests/core/formPrototypeNames.test.ts`,
  `tests/pdf/formPrototypeNames.test.ts`): the values of a form live on
  objects that inherit nothing from `Object.prototype`, and every read of the
  value of a field asks for its own entry. A field may be named `__proto__`,
  `constructor` or `toString`: before, such a name handed out a member of the
  prototype instead of the value of the field — a placed field threw on the
  way out, an unedited field was dropped from the export, and the panel
  compared two members of the prototype when it undid a change. The redaction
  blanking of the export writes into the copy that inherits nothing, so a
  redacted field named `__proto__` exports blank instead of asking the reader
  to draw it.
- **Clear All Does Not Wait Forever for a Blocked Delete (#102)**
  (`src/state/signatureVaultStore.ts`, `src/state/keeper.ts`,
  `src/state/actions.ts`, `tests/state/signatureVaultHarness.ts`,
  `tests/state/vaultClearRetry.test.ts`): a delete request that is still alive
  is never followed by a second one. The browser queues the second request
  behind the first and never tells it that it is blocked, so the wait for it
  never ended: *Close everything and clear this browser* stood still until the
  other tab let go of the database. The clearing of the browser is asked of
  the keeper alone, and the wait of a request the browser says nothing about
  is bounded.
- **A Clearing That Failed Is Tried Again (#103)**
  (`src/state/keeper.ts`, `src/state/actions.ts`, `src/ui/Workbench.tsx`,
  `src/ui/locale.tsx`, `tests/state/vaultClearRetry.test.ts`,
  `tests/ui/clearAllVault.test.tsx`): the copy of the slot and the copy of the
  vault are kept apart, and a copy in the vault that could not be discarded is
  tried again when the tab comes back into view, as the word on the first
  screen promises. Before, the first *focus* set the state to "cleared" and
  every later focus returned early, so the copy stayed in the browser for
  good. The button *Clear all* stays where the user can reach it while the
  browser holds a copy that could not be discarded, so a manual try is
  possible.
- **A Record Cannot Stop an Export With an Opacity Outside 0 … 1 (#86)**
  (`src/core/keptParse.ts`, `src/core/keptRecord.ts`, `src/core/color.ts`,
  `src/pdf/drawMarkups.ts`, `src/pdf/burn.ts`, `src/pdf/annotation.ts`,
  `tests/core/keep.test.ts`, `tests/pdf/waveP4Pdf.test.ts`,
  `tests/pdf/burn.test.ts`): the boundary of a kept record reads the opacity
  of a drawing and of a burned layer inside `0 … 1` and the stroke width of a
  drawing as a positive number, and the PDF layer draws every mark with the
  nearest opacity the format takes. Before, a crafted `.opsession` file — or a
  record in the browser slot — could carry an opacity of `5`, and the export
  of the whole file stopped at the assertion of the engine. The strokes of a
  layer are read within a cap (`MAX_STROKES`, `MAX_STROKE_POINTS`), and the
  one `clampOpacity` of the PDF layer lives in `core/color.ts`.
- **Drawings and Measurements Kept Across a Reload and a Session File (#83)**
  (`src/core/keptRecord.ts`, `src/core/keptParse.ts`, `src/state/keepRecord.ts`,
  `tests/core/keep.test.ts`, `tests/core/sessionFile.test.ts`,
  `tests/state/keepRecord.test.ts`, `tests/state/keptSessionPersistence.test.ts`,
  `tests/state/sessionFile.test.ts`): the boundary of a kept record now reads
  the `drawings` and the `measurements` of a page (`parseDrawing`,
  `parseMeasurement`) instead of dropping them as undeclared properties, and
  `fits()` checks the ids of both for uniqueness as it does for marks, ink,
  fields and text edits. Before, every vector drawing and every calibrated
  measurement was silently lost on a reload with *Keep unsaved work in this
  browser* on and on the import of a `.opsession` file, while inline text
  edits survived. The parser toolkit moved into `keptParse.ts`, so the module
  of the record stays inside its size.
- **Every Measurement Scale Preset Selectable (#84)** (`src/core/measure.ts`,
  `tests/ui/toolbarBatchFixes.test.tsx`): `1 cm = 1 m` and `1:100 (m)` were
  the same scale (`100:m`) and gave two options of the selector one value, so
  the last preset snapped back to the first one and could not be selected. One
  preset named `1 cm = 1 m (1:100)` stands for both now, and every option of
  the selector carries a value of its own.
- **Touch Target of the Video Links of the Online Help (#85)**
  (`scripts/sync-wiki.mjs`, `public/hilfe.css`,
  `tests/ui/dialogsMobileShortcutsStatus.test.tsx`): the `MP4 direkt öffnen`
  link of a video card measures 44 px of height at the desk and on a phone
  (before 20.3 px); the rule is written by the generator, so the online help
  and the drift stamp stay in one step.

- **First IndexedDB Fallback Write Under Full Quota (#68)**
  (`src/state/signatureVaultStore.ts`, `tests/state/signatureVaultFirstRmw.test.ts`,
  `tests/state/signatureVaultHarness.ts`): the first read-modify-write of
  `finalizeIdbWrite` now aborts inside its transaction when another tab wrote
  or cleared `localStorage` after the fallback snapshot (the guard the merge
  RMW already had) instead of writing the stale snapshot back, treats a
  missing IndexedDB record that existed when the fallback was decided as a
  deletion by a peer instead of re-seeding it from `fallbackBase`, and keeps
  the `localStorage` snapshot whenever it was not merged. Before, a signature
  deleted in a second tab while `localStorage` was full could come back. The
  IndexedDB fake moved out of the vault store test file into
  `signatureVaultHarness.ts` so the regression tests have their own file.
- **Rename and Create Kept When a Peer Retires the IndexedDB Mirror (#68)**
  (`src/state/signatureVaultStore.ts`, `tests/state/signatureVaultFirstRmw.test.ts`):
  the first read-modify-write of `finalizeIdbWrite` now aborts when the
  IndexedDB record is missing but `localStorage` holds data, keeps the pending
  operations and the storage error, and lets the next pass re-read both
  stores. Before, a record removed by `retireIdbMirror` (a second tab moved
  the vault to `localStorage`) was taken for a peer-deleted vault: on a
  size-capped `localStorage` the tab showed an empty vault or only the new
  signature without any error, and the rename was lost for good.

- **Form Script Sandbox Hardening & Multi-Tab Signature Vault Sync** (#51, #52, #53):
  - *Linear number parsing and `util.printf` mask scan* (`src/core/formScriptBuiltins.ts`,
    `src/core/formScriptPrintf.ts`, `tests/core/formScript.test.ts`): replaced the
    quadratic regexes in `parseFormNumber()` with linear character scans plus a
    length cap (`MAX_NUMBER_TEXT_LENGTH = 128`), and switched `util.printf` to a
    sticky non-backtracking conversion regex with disjoint flag/width classes.
  - *Document-wide step budget, wall-clock deadline and output caps*
    (`src/core/formScriptRun.ts`, `src/core/formCalc.ts`,
    `src/core/formScriptHost.ts`, `src/core/formScriptLex.ts`,
    `src/core/formScriptValues.ts`, `src/ui/germanWordsRules.ts`,
    `tests/core/formCalc.test.ts`, `tests/ui/formCheck.test.tsx`): shared a
    document-wide step budget (`FORM_STEP_BUDGET = 250_000`) and wall-clock
    deadline (`FORM_TIME_BUDGET_MS = 250`) across all calculation and validation
    passes, skipped rules that already failed in pass 1, avoided caching
    timed-out resolutions so transient stalls recover on retry, and bounded
    every text leaving the sandbox (`MAX_ALERT_LENGTH = 500`,
    `MAX_MESSAGE_ARG_LENGTH = 200`, `MAX_ISSUE_DETAIL_LENGTH = 1_000`) in both
    English and German UI hints.
  - *Multi-tab signature vault synchronization* (`src/state/signatureVaultStore.ts`,
    `src/state/keeper.ts`, `tests/state/signatureVaultStore.test.ts`,
    `tests/state/keepSwitch.test.ts`, `tests/ui/keepSwitch.test.tsx`): added
    read-modify-write against `localStorage` and single-transaction `readwrite`
    RMW against the IndexedDB fallback on every vault mutation (`save`,
    `rename`, `remove`, `setDefault`) without out-of-transaction
    `deleteDatabase` races on empty vaults, tracked pending creates, edits,
    deletion tombstones, pre-clear-scoped clear tombstones, and default
    selections until persistence is confirmed (preventing rollbacks on
    `QuotaExceededError` or during async IDB writes while discarding edits to
    entries deleted in another tab), executed `clear()` unconditionally in FIFO
    queue order while waiting through transient `onblocked` events so follow-up
    mutations, reloads, or subsequent peer saves behave cleanly, distinguished
    confirmed-empty IndexedDB from read errors during hydration (fail-closed on
    unreadable or permanently broken IDB while `useIndexedDb` is enabled:
    keeping existing `localStorage` entries readable, retaining pending
    operations in RAM, and reporting read errors without shadowing an
    unreadable IDB vault), reconciled dual-store divergence before retiring the
    IDB key inside a `readwrite` transaction gated on matching `localStorage`
    (with separate `localBeforeVault` and fallback bases plus `mergedIdb`
    fallback on absent IDB records), checked IndexedDB on startup and
    `reload()` even when `localStorage` is present or pending local operations
    exist, ensured `Keeper.turnOn()` persists `'on'` before reloading the
    vault, and subscribed to cross-tab `storage` events plus feature-guarded
    `BroadcastChannel` notifications.

- **Security Hardening Batch (#54–#63)** (`src/ui/Workbench.tsx`,
  `src/ui/KeepSwitch.tsx`, `src/ui/EmptyState.tsx`, `src/state/actions.ts`,
  `src/state/keeper.ts`, `src/state/reducer.ts`, `src/state/confirmQuestions.ts`,
  `src/state/signatureVaultStore.ts`, `src/state/exportCounter.ts`,
  `src/state/openingActions.ts`, `src/core/keptRecord.ts`, `src/core/zipStore.ts`,
  `src/core/sessionFile.ts`, `src/core/pdfDiff.ts`, `src/core/wordDiff.ts`,
  `src/pdf/actions.ts`, `.github/workflows/`, `scripts/check-branch-protection.mjs`,
  `scripts/live-smoke.mjs`, `scripts/fetch-ocr-assets.mjs`, `public/hilfe.html`,
  `docs/HOST_SECURITY_HEADERS.md`):
  - *Clear all & signature vault privacy (#54, #63)*: offer *Clear all* on the
    start screen whenever keeping is on, signatures exist in the vault, or
    export counters exist; name saved signatures in the keeping switch hint and
    confirmation prompts; clear `exportPassword` on `clearAll` and `doc/close`;
    report `All documents were closed. Nothing is kept in this browser.` only
    after the keeper sweep confirms the slot was cleared; wire and test the
    IndexedDB fallback when `localStorage` refuses writes while ensuring the
    vault database is never created when keeping is off.
  - *Import, session-file, export & comparison boundaries (#55, #60, #61, #62)*:
    validate document names, `imageDataUrl` schemes, string length caps, and
    strip unknown properties at the `parseKeptSession` boundary; strip `..`,
    drive letters, and backslashes in `buildZipArchive`; use prototype-free
    storage in `exportCounter`; enforce `MAX_FILE_BYTES` before reading
    `.opsession` files; bind record document file keys uniquely to the session
    envelope file list; allowlist `http`/`https`/`mailto`/`ftp` URI schemes on
    export (rejecting percent-encoded script schemes); enforce `DIFF_LCS_CELL_BUDGET`
    linear fallback and `MAX_DIFF_LINES_PER_PAGE` refusal in `pdfDiff` and
    `wordDiff`.
  - *CI, branch protection, live headers & OCR supply chain (#56, #57, #58, #59)*:
    pin workflow actions by full commit SHA with `permissions: contents: read`,
    `persist-credentials: false`, `concurrency`, `timeout-minutes`, `env:`-safe
    shell variables, `origin/main..HEAD` new-branch DCO fallback, and Dependabot
    updates; add read-only `scripts/check-branch-protection.mjs` and enable
    `main` rulesets; add strict CSP + `Referrer-Policy` to `public/hilfe.html`,
    `Referrer-Policy` to `index.html`, nginx host reference in
    `docs/HOST_SECURITY_HEADERS.md`, and live security-header assertions in
    `scripts/live-smoke.mjs`; pin `tessdata_fast` to commit
    `87416418657359cb625c412a48b6e1d6d41c29bd` with SHA-256 verification across
    `scripts/fetch-ocr-assets.mjs` and `public/ocr/NOTICE.md`.

- **The Document as it is Shown, the Jump to the First Page, the Version in
  the Bar, the Video Guides and the Lines of the Help** (#37, #38, #39, #40,
  #41; `docs/qa/shown-document-audit.md`, `tests/config/shownDocumentProof.test.ts`):
  - *The OCR reads the pages that are shown* (`src/state/ocr.ts`,
    `src/ui/OcrDialog.tsx`, `src/ui/WorkbenchDialogs.tsx`,
    `src/pdf/ocr/recognizePage.ts`, `src/core/textFrame.ts`,
    `tests/state/ocr.test.ts`, `tests/ui/ocrDialog.test.tsx`,
    `tests/pdf/ocrTextLayer.test.ts`): the pages are
    written first — turned, marked up, in the order of the rail, without the
    deleted ones and without the words under a redaction — and the reader opens
    the written file. The searchable file is built on the same bytes, and its
    invisible text follows the words of a page that stands turned or cut: the
    words are carried into the frame of the page, and the line of a word is
    found there. Before, the OCR read the file as it was opened, and a deleted
    page and a covered word came back in the recognized text and in the
    searchable PDF.
  - *The merge carries what one export carries* (`src/state/delivery.ts`,
    `src/pdf/exportTypes.ts`, `src/pdf/writeOutlines.ts`,
    `tests/state/mergeSettings.test.ts`): the header and the footer, the name
    of the file, the date and the bookmarks of every document in the file. The
    marks a written file carries are assembled in one place. Before, the
    options of the merge were built by hand and named none of them.
  - *The jump to the first page arrives* (`src/ui/useActivePage.ts`,
    `src/ui/usePageNavigation.ts`, `src/state/selectors.ts`,
    `src/core/scroll.ts`, `tests/ui/canvasScroll.test.tsx`,
    `tests/ui/navigation.test.tsx`): the canvas sends its own port to the page
    — the first page to the top edge, any other under the middle — and writes
    nothing to the scroll position after the call; before, that write cut the
    smooth scroll off, and `scrollIntoView` took the workbench along where the
    zones stack. A page the pointer worked on while it was the active one is
    jumped to again; the mark that kept the canvas still outlived the click and
    swallowed the jump back. A bookmark whose page was deleted goes to a live
    copy of it, or nowhere. A page wider than the port that hangs over its left
    edge comes back by its right edge, as the wording of the helper had always
    said.
  - *The version of the build stands in the bar*
    (`src/styles/workbench/status.css`, `src/styles/workbench/narrow.css`,
    `tests/ui/zoneStyles.test.ts`): on the start screen at every width and with
    a document wherever the zones lie beside each other; where they stack, a
    bar with a document gives its room to the reading that the work is kept.
    Before, the bar hid the version under `1024 px`, and a start screen under
    `540 px` high hid its chip as well: a phone lying on its side named no
    version at all. The padding of the header of the toolbar keeps the safe
    area in a short window too.
  - *The video guides speak the language of the session*
    (`src/ui/VideoGuidesTab.tsx`, `docs/help-manifest.json`): the category, the
    length and the summary of every video are named in English on an English
    page, which says that the narration is German. The online help gives its
    folded sections a target of `44 px`, and its sheet is the one the sync
    writes.
  - *The lines of the help are as tall as a finger*
    (`src/styles/panels/helpCenter.css`, `tests/ui/zoneStyles.test.ts`): the
    line that opens the narration of a video and the question that opens an
    answer, in the help of the workbench, were `25.8 px` and the height of a
    line of text. Each is `44 px` tall at the least, and the question takes
    the padding of its entry with it, so the entry barely grows.
  - *The walk of the shown document* (`scripts/shown-document-proof.mjs`,
    `scripts/shown-document/`, `npm test`): in a real browser a page is deleted
    and a word covered, a bookmark set and a header configured, and the file,
    the merge and what the OCR read are read back; then the jump to the first
    page at the desk and on a phone, the version in nine windows, and the
    lines of the help in three windows and two languages. The walk
    found the mark that outlived the click of the pointer on its way.
- **QA Batch 5: The Room of the Status Bar, the Export Progress, the Dialogs on
  a Phone and the German Band of the Ribbon** (#4, #5, #6, #7, #8;
  `docs/SPEC_WALL.md` §12, `docs/VISUAL_PROOF.md` §13, `AT-Y13`, `AT-Y14`,
  `tests/ui/statusYield.test.tsx`, `tests/config/bandsProof.test.ts`):
  - *The readings of the bar give way in a fixed order*
    (`src/ui/useStatusBarYield.ts`, `src/ui/StatusBar.tsx`,
    `src/styles/workbench/status.css`): the hint, the privacy note, the spread
    indicator, the geometry, the weight and the zoom of the strip, and the
    reading that the work is kept — measured in the page, hidden whole and back
    with the room; the warning never gives way. Every rule of the bar stands in
    `status.css` now, a sheet of its own. Before, only the name of the document
    could give way, and at `800 × 600` in German the strip stood `362 px` past
    the padding with the warning beside the hint.
  - *The progress of an export fits the bar* (`src/ui/StatusBar.tsx`,
    `src/styles/workbench/status.css`): one
    line, a button of the height of the bar whose target is the height of the
    bar, and on a phone the export gets the whole bar. Before, the progress was
    `44` to `62.6 px` high in a `28 px` bar and its button was cut by the edge
    of the window.
  - *The padding of the signature dialog is its own*
    (`src/styles/workbench/signature-pad.css`, `src/ui/SignatureDialog.tsx`):
    the rule of `650bc29` up to `560 px` took every dialog on a phone to `16 px`
    from the top and gave the sheets of the templates and of the OCR a padding
    they do not carry. Every other dialog hangs from `84 px` again, and
    `docs/visual-proof/windows/kept-sealed-question-phone.png` was renewed for
    it.
  - *The German band at a desk moved off `1920 px`*
    (`src/styles/workbench/narrow.css`): from `1857` to `1957 px` the cover
    shows its icon only in German, and the ribbon keeps its line at `1920 px`
    when two pages are switched on. The band that is left is `1857–1904 px`.
  - *The numbers of the ribbon come out of a command* (`scripts/bands-proof.mjs`,
    `scripts/visual-proof/ribbon-bands.mjs`, `scripts/visual-proof/status-room.mjs`,
    `npm run proof:bands`): the lines of the ribbon at every width from `320` to
    `2560 px`, in both tongues and at three heights, the bands compared with
    the ones §12 names, and the room of the bar at six windows and during an
    export. The English bands of §12 were measured against `v0.22.0` and had
    moved (`1484–1700` became `1593–1700 px` at a desk); §12 names both tongues
    now. `statusCheck` of the book view measures against the padding of the bar.
  - *The sentences of the docs* (`CHANGELOG.md`, `docs/VISUAL_PROOF.md` §11,
    `docs/help-manifest.json`): *hides cleanly below `800 px`*, *zero status-bar
    overflow* and *verified German ribbon wrap counts* said more than was
    measured; the help said the fit takes *the spread of the active page*, and
    it takes every spread of the document.

## [0.23.0] - 2026-12-15

### Added

- **Wave P7 The Book View: Two Pages Beside Each Other** (`docs/SPEC_WALL.md` §12,
  `tests/core/spread.test.ts`, `tests/ui/bookView.test.tsx`,
  `tests/config/bookViewProof.test.ts`):
  - *The way the pages lie* (`src/core/spread.ts`, `src/ui/Canvas.tsx`,
    `src/ui/useActivePage.ts`, `src/styles/workbench/canvas.css`). The pages lie two
    beside each other as in an open book, or one under the other; a spread is one
    line of the stack, centred as a whole, and the stack is as wide as its widest
    spread (`AT-Y02`). With the cover switched on the first page stands alone and the
    pages after it lie in pairs; a page without a page beside it stands in the
    middle, and a page marked deleted takes no place (`AT-Y01`). The pages stay one
    list: a sheet is not built anew when the way changes. Two pages beside each other
    share the middle of the canvas — the active page keeps it, and a spread reached
    by scrolling names its left page (`AT-Y11`).
  - *The zoom of a spread* (`src/ui/useViewport.ts`, `src/ui/useCanvasSize.ts`,
    `src/ui/usePageBoxes.ts`). A fit takes every spread of the document: the widest
    gives the width — both widths with the gap of the stack — and the tallest page
    the height; a page that stands alone is measured as two of itself, and the zoom
    is never rounded over the canvas, so no spread makes it scroll sideways
    (`AT-Y04`). The way and the zoom that fits it are set in one step (`AT-Y05`),
    and the active page is brought back under the middle at once (`AT-Y06`). A
    sheet takes the size of the new zoom the moment the zoom changes and not the
    size of a paint that is over (`src/ui/usePagePaint.ts`): with the old size it
    kept, the proof found the first spread seated 310 px too low.
  - *The keys and the ribbon* (`src/ui/ToolbarLayoutGroup.tsx`, `src/ui/shortcuts.ts`,
    `src/styles/workbench/narrow.css`). *Two pages* and *Cover page* in the group of
    the layout on *Home*, pressed as long as they are on, `44 × 44 px` at the least,
    in German *Zwei Seiten* and *Deckblatt* (`AT-Y07`); `Ctrl+2` changes the way and
    nothing else (`AT-Y08`). The two are offered from the first open document on:
    from 1024 px on they print their name, below it the cover shows its icon only,
    and below 600 px the way does too. The ribbon needs the lines it needed on the
    first screen, at 1440 × 900 and at 390 × 844; in six bands of window widths,
    measured and named in §12, it needs one line more with a document.
  - *The proof* (`scripts/book-view-proof.mjs`, `docs/visual-proof-book/`,
    `docs/VISUAL_PROOF.md` §11): four pictures at 1440 × 900 and at 390 × 844, and
    the measurement of where every page lies in a real browser — at a desk, on a
    phone, and among pages of two shapes (`AT-Y10`).

## [0.22.0] - 2026-12-15

### Added

- **Wave P6 Forms That Calculate, Word Compare & Signature Inspection**
  (`docs/SPEC_WALL.md` §11, `tests/core/formScript.test.ts`,
  `tests/core/wordDiff.test.ts`, `tests/pdf/signatureVerify.test.ts`):
  - *AcroForm calculation and validation scripts* (`src/core/formScript*.ts`,
    `src/core/formCalc.ts`, `src/core/formOrder.ts`, `src/ui/FormCheckPanel.tsx`).
    The `/AA/C` and `/AA/V` scripts of a document run as a field is filled and
    once more for the export: `AFSimple_Calculate` (`SUM`, `AVG`, `MIN`, `MAX`,
    `PRD`), `AFNumber_Format`, `AFPercent_Format`, arithmetic over other fields
    and a required field or a range a validation names. They run in a parser
    and an interpreter of the workbench's own — no `eval`, no `Function`
    (`AT-J02`) — and a run without an end stops at a budget of steps, a depth
    of calls and a size of text and arrays, the length of a text or an array
    it asks for counted before it is built (`AT-J03`). The order of the fields
    is built without a stack of its own, a circle is named and the fields that
    read it are not run (`AT-J05`). The *Form rules* group names a field that
    must be filled, a value out of its range, a script that stopped and a field
    that does not come to rest, in English and German (`AT-J06`–`AT-J08`).
  - *Word-by-word text compare and its report* (`src/core/wordDiff.ts`,
    `src/pdf/compareWords.ts`, `src/pdf/diffReport.ts`, `src/ui/TextDiffView.tsx`).
    *Compare PDFs* gains a third way beside *Side by side* and *Pixel overlay*:
    *Word by word* aligns the words of every page by their longest common
    subsequence inside equal lines (`AT-Z01`), marks the passages as added,
    removed or changed with the similarity of the page, stays under its budget
    of cells on pages that share nothing (`AT-Z02`), and exports the passages
    as a report of Markdown, JSON or PDF written in the language of the page
    (`AT-Z03`). A chosen passage is marked on the sheet (`AT-Z04`).
  - *Inspection of signatures* (`src/core/signature.ts`, `src/pdf/der.ts`,
    `src/pdf/cmsRead.ts`, `src/pdf/signatureVerify.ts`, `src/pdf/timeStamp.ts`,
    `src/ui/SignaturesPanel.tsx`). The `/ByteRange` and `/Contents` of every
    signature are read by a DER reader of the workbench's own; the digest of
    the signed bytes is computed and the signature over the signed attributes
    verified with the key of the certificate in the file, through WebCrypto
    and without a request (`AT-A01`, `AT-A02`). The outcome of every check is
    *intact*, *broken* or *not checked* with its reason — a digest among signed
    attributes proves the bytes only where the signature over them holds, and
    the imprint of a time stamp only where its token holds (`AT-A05`); no
    signer is ever called *trusted* and no trust list and no revocation list is
    asked (`AT-A03`, `AT-A04`, `AT-A06`).

### Fixed

- A document whose entries around the scripts of its form are of the wrong
  sort did not open: a script written without the action around it, a field
  whose actions are a name, a reference that leads nowhere or a stream that
  cannot be decoded made the reader throw where the document was opened
  (`src/pdf/formScripts.ts`, `AT-J01`). Every such entry names no script now,
  the other scripts of the field stay, and the document opens.
- Why a script did not run stood in the *Form rules* group in English under a
  German session. The sandbox throws every sentence with its gaps as a word
  of the workbench now, the group fills the gaps in the language of the
  session — a value a sentence names spoken as a word of its own — and the
  gate of the words reads the sentences where the sandbox throws them
  (`src/core/formScript*.ts`, `src/core/formCalc.ts`, `AT-J08`, `AT-U152`).
- The walk of the buyer veto dropped a file at the centre of the first sheet.
  On a platform where the sheet stands taller than the window that centre lies
  below the fold, where the browser delivers no drop, and three checks of the
  walk failed on a tree that had not changed. A drop goes to the part of the
  sheet a hand reaches (`scripts/buyer-veto/harness.mjs`, `AT-U129`,
  `AT-U132`).

### Changed

- The hint of *Compare PDFs* in the shortcuts sheet and the handbook name the
  word-by-word compare and its report; `SECURITY.md` states what the sandbox of
  the form scripts offers and what the inspection of a signature says; the
  version of `package-lock.json` follows `package.json` again.

## [0.21.0] - 2026-12-14

### Added

- **Wave P4 Acrobat Pro Parity** (`Organize Pro`, `Header/Footer Pro`, `Bookmarks Authoring`, `Drawing & Measure`, `Export Suite Pro` & cancellation):
  - Multi-page Organize Bar (`Insert blank before/after`, `Insert images`, `Reverse page order`, `Split by equal chunks / max size / bookmarks` with `.zip` bundle output).
  - Enhanced 6-slot Header & Footer modal (`Top Left/Center/Right`, `Bottom Left/Center/Right`, font size, color, horizontal margin, page-range targeting, dynamic `<<Page>>`, `<<Total>>`, `<<Date>>`, `<<Filename>>` placeholders, live preview card).
  - Full interactive PDF `/Outlines` bookmark authoring (`Add`, `Rename`, `Delete`, `Reorder up/down`, `Indent/Outdent` hierarchy) preserved in exported PDFs.
  - Vector Drawing (`Line`, `Arrow`, `Ellipse`, `Freehand`), calibrated `Measure` distance/perimeter tool with custom scale, and `Stamp` / `Highlight` / `Sticky Note` presets.
  - Export Suite with granular PDF permissions, `Space Audit` (`dedupeIdenticalStreams`, `pruneUnusedResources`), PDF/A preflight audit, and live cancel control (`AbortController`).
- **Living Help Center, `/hilfe.html`, Multi-Page German Wiki & Voice-Guided Orus Video Academy (`v0.21.0`)**:
  - Tabbed in-app `HelpCenterModal` (`Quickstart`, `Video Academy (6 Clips)`, `Handbook & FAQ`, `Keyboard Shortcuts`) with deep links (`?help=1`, `?tab=videos`) alongside existing `ShortcutsSheet`.
  - Standalone offline/CSP-safe online help (`/hilfe.html`, `/hilfe.css`, `/hilfe.js`), multi-page German Wiki (`docs/wiki/*.md`, pushed to GitHub Wiki), and 6 Playwright walkthrough videos voiced with studio voice **Gemini Orus** (`de-DE`, `48kHz -16 LUFS`).
  - Automated source/docs/video drift guard (`npm run wiki:sync`, `npm run docs:check-drift`, `npm run videos:refresh-stale`).

### Kept from Unreleased

- **The pictures of the visual proof are carried per platform**
  (`scripts/visual-proof/pictures.mjs`, `tests/config/proofPictures.test.ts`).
  The proof drew the letters of the interface with the faces that travel in
  the bundle and without the text stack of the operating system (`AT-H15`),
  but the rasteriser under those flags is the one of the platform: Linux draws
  its letters with FreeType, Windows draws them with DirectWrite, and the two
  draw the same letterforms with a different weight — measured on the tree of
  `8479bd2`, where a Linux worker without a system face of IBM Plex drew all
  twenty-three pictures differently from the committed ones, every differing
  pixel on the edge of a glyph, the layout standing still (`AT-H08`, issue #1).
  A run reads and renews the pictures of its own platform now —
  `docs/visual-proof/linux/`, `windows/` — and the gate keeps every promise it
  made on each of them: two runs write the same pictures, the tree stays
  clean, and the pictures are renewed by `npm run proof:commit` and by nothing
  else.

- **Interactive AcroForm filling directly on the page** (`src/core/formLayout.ts`,
  `src/ui/PageFormLayer.tsx`, `src/ui/FormPanel.tsx`, `src/pdf/formWrite.ts`,
  `src/ui/PasswordDialog.tsx`). A document that opens with AcroForm fields now
  unfolds the *Form* panel by default (`AT-I35`) and highlights interactive
  widgets on the rendered sheets in visual reading order (`AT-I32`, `AT-I33`).
  Text fields, multiline boxes, checkboxes, radio groups and dropdowns can be
  filled, toggled, selected and Tab-traversed directly on the page while
  syncing live with the inspector, jumping between panel rows and page widgets
  (`AT-I36`), masking unchecked source checkboxes (`AT-I34`), preserving
  multi-select option lists on editable export (`AT-I37`), and submitting the
  seal prompt on Enter (`AT-U161`).

The page that shows what was typed, the redaction that is proven on every path
that writes a file, the password of a file, the choice of a radio group that
travels into the export, a field that keeps the face its look names, the value
the page wraps at its box, the words that stay while the pictures of the
export shrink, the mark of a field the document hides, the background a
field names behind the value the user typed, the three flags that keep a
widget off the screen, the session that carries the unsaved work to another
machine, the keeping that stores nothing until the user turns it on, the
crop that keeps the part of a page the written file carries, the redaction on
a picture page that is proven before the file is given out, the export that
bakes its ink in black only, the count of what a file hides, and the work
kept on a sealed file, which waits for its password instead of being lost.

- **The walk of the P2 blueprint** (`src/pdf/export.ts` with `src/pdf/copyPage.ts`
  and `src/pdf/budget.ts`, the folding of pictures in `src/pdf/compressImages.ts`,
  the redaction of `src/pdf/redact*.ts`, and the proof of `src/pdf/ocrVerify.ts`
  and `src/pdf/ocr/`; the gate `tests/config/acceptanceCoverage.test.ts`). The
  export walks its pages and writes a compact file: object streams and a
  cross-reference stream on every write (AT-P2-A08), the pictures of the pages
  folded smaller when the walk's codec can (AT-P2-A03), and a picture two pages
  name is carried once — the copier of the rail is one per source document, so a
  page the rail holds twice carries its picture once and the two sheets stand
  apart (AT-P2-A06). A sealed export writes AES-256 (AT-P2-C01) with every
  permission bit granted back (AT-P2-C06), refuses above the door of 40 MB by
  name, with the wait the seal is measured to take named beside the size
  (AT-P2-C08). The redaction takes the words of a note with its popups and
  replies (AT-P2-B10), keeps a choice field's list out of the file with its
  value (AT-P2-B11), takes the alternate text of glyphs away with them
  (AT-P2-B12), keeps a hidden layer hidden and counted (AT-P2-B13), takes the
  thumbnails and private keys of a redacted page away (AT-P2-B14), and places
  every run of a line where the page draws it — consecutive `Tj`/`TJ` runs and
  a form XObject reading its font from the page (AT-P2-B19/B20). The proof of
  picture pages reads every page the cut cannot follow; the assets of the proof
  stay on the origin and are weighed by the gate of the tree (AT-P2-D03), a run
  asks for nothing before it starts and keeps nothing when it ends (AT-P2-D04),
  and the gate of the ledger reads the `AT-P2-…` rows the way it reads every
  row: a row without its named test fails the gate.

- **The redaction that is proven on its picture** (`src/pdf/ocrVerify.ts`,
  `src/pdf/bakePlan.ts`, `src/pdf/ocr/`, `src/workers/ocrCrop.worker.ts`,
  `src/pdf/export.ts`, `src/pdf/raster.ts`, `src/state/exportRun.ts`,
  `src/state/exportReport.ts`, `src/state/exportActions.ts`,
  `src/state/delivery.ts`, `src/ui/ExportWarning.tsx`, `public/ocr/`,
  `scripts/fetch-ocr-assets.mjs`). A page the cut cannot follow — a scan, a
  picture under the box, a font the walker cannot measure — was written as
  its picture and given out unread. Before anything leaves the export now, a
  local engine reads the picture the page is written as — the bytes the file
  embeds, unchanged — in every box the redaction painted, and each box alone:
  a word the engine believes inside a box refuses the export and names the
  word. That the engine reads the page at all is shown by what it reads
  beside the boxes; a page whose bands beside the boxes all read nothing gets
  one look at the whole page, and a page that cannot be shown to be read
  anywhere is refused as inconclusive instead of waved through. A page may
  take twenty seconds and the start of the engine thirty; an engine that does
  not start, language data that did not arrive whole, or an export with no
  proof to run refuses by name, and nothing is written. The engine is
  `tesseract.js` with the fast language data of English and German, laid
  under `public/ocr/` as files of the origin — 10,849,335 bytes in six
  files, fetched when a proof first needs them and from no other host; the
  worker file carries three corrections, applied and counted by the script
  that lays the files down. The message after the download names every page
  that was read and at what scale, and the pull of the signal of the export
  ends the proof, its engine and the crop worker — no control of the panel
  pulls it yet. The reading gives no page a text layer, and the words it
  reads are shaped into the spans the search reads by a seam that nothing of
  the workbench calls (`AT-V01` through `AT-V09`, `AT-V05` by the privacy
  probe; the seam `PL-S01` through `PL-S03`).

- **Black ink only** (`src/pdf/inkVerify.ts`, `src/pdf/bakePlan.ts`,
  `src/pdf/export.ts`, `src/pdf/formWrite.ts`, `src/state/types.ts`,
  `src/state/commands.ts`, `src/state/delivery.ts`, `src/state/reducer.ts`,
  `src/state/selectors.ts`, `src/ui/ExportPanel.tsx`,
  `src/ui/ExportWarning.tsx`, `src/ui/germanWordsPanels.ts`). An export baked
  every layer in the colour it was given; nothing could ask for a file that
  carries no ink but black. The box *Black ink only* of the export panel
  bakes text, stamp, watermark, signature and redaction in the one black now,
  the value of a form field with them; a layer the user asked for translucent
  stays translucent, in black, and the message after the download says how
  many. Before the file is given out the written file is rendered back and
  measured: the interior of every redaction fill and every stroke of an
  opaque signature must be black — with the tolerance of a JPEG where the page
  was written as its JPEG picture, and nearly none where the page stayed a
  page — and a fill that did not survive the crop or the edge band is refused
  by name. Text, stamps and watermarks are made black and are not measured.
  Without a verifier the option refuses (`AT-L01` through `AT-L04`).

- **What the file hides** (`src/pdf/hiddenFlags.ts`, `src/pdf/export.ts`,
  `src/state/exportReport.ts`, `src/state/exportActions.ts`,
  `src/state/types.ts`, `src/ui/ExportWarning.tsx`,
  `src/ui/germanWordsPanels.ts`). An export kept every annotation the source
  carried, the ones flagged Invisible, Hidden or NoView among them, and said
  nothing about it. An export counts them now in every file it wrote — a
  split and an extract over all their files together — and the message after
  the download says how many. They are not removed. A caller of the export can
  ask for the strip, which takes the hidden annotations out of the written
  file, and a hidden signature field without anything being signed; the panel
  offers no switch for it (`AT-G01` through `AT-G03`).

- **The cut refuses a page it cannot follow** (`src/pdf/redactPatterns.ts`,
  `src/pdf/redact.ts`, `src/pdf/redactPatch.ts`). A pattern that reaches a
  page by another way than its own resources — inside a form the page draws,
  in a form or a pattern of its own, in the stroke pattern of an extended
  graphics state — kept its words in a page that was cut, because the walk
  does not follow a pattern. A page that draws one form more than once
  carries the words of that form in one stream, so a cut per drawing left a
  word under its box or took one the box does not cover. Both pages are
  written as their picture now, where the words under the box are gone
  (`AT-X104`, `AT-X105`).

- **The privacy probe drives a proof** (`scripts/privacy-probe.mjs`,
  `scripts/privacy-probe/proof-run.mjs`, `scripts/privacy-probe/registers.mjs`).
  The probe held the promise of the workbench against the browser, but a run
  that never writes a picture measured nothing of the one part that asks its
  origin for something after the bundle is loaded. The probe makes a page
  that is only a picture now, covers a line of it the way a hand does and
  writes the file: every request of the proof stays on the origin, and a
  first visitor who never throws the switch of the keeping leaves nothing
  behind after a proof as after any other work. The reading of the network
  and of the stores lives apart from the walks (`AT-V05`).

- **The proofs start their browser silently and without a window**
  (`scripts/visual-proof/pictures.mjs`, `scripts/visual-proof/pictures.d.mts`,
  `scripts/visual-proof.mjs`, `scripts/buyer-veto.mjs`,
  `scripts/buyer-veto/harness.mjs`, `scripts/live-smoke.mjs`,
  `scripts/shaped-proof.mjs`, `scripts/wrap-proof.mjs`). The buyer veto, the
  shaped proof, the wrap proof and the smoke of a live target started a
  browser with a window on the desk the proof ran on, and a page that played
  a sound was heard in the room. Every start of a browser of the proofs is
  headless now and takes `--mute-audio`; `tests/config/browserLaunch.test.ts`
  holds every start to it. A download that proves its pages by reading them
  back may name its own wait.

- **The work that waits for its password** (`src/state/keepRestore.ts`,
  `src/state/keepRecord.ts`, `src/state/keepWrite.ts`, `src/state/keeper.ts`,
  `src/state/sessionFile.ts`, `src/state/types.ts`, `src/state/waiting.ts`,
  `src/state/keepReducer.ts`, `src/state/initialState.ts`,
  `src/state/openingActions.ts`, `src/state/actions.ts`,
  `src/state/confirmQuestions.ts`, `src/state/describeError.ts`,
  `src/core/keep.ts`, `src/ui/PasswordDialog.tsx`, `src/ui/KeptNotice.tsx`,
  `src/ui/WorkbenchNotice.tsx`, `src/ui/Workbench.tsx`,
  `src/ui/WorkbenchDialogs.tsx`, `src/ui/EmptyState.tsx`,
  `src/ui/Inspector.tsx`, `src/ui/words.ts`, `src/ui/germanWords.ts`,
  `src/styles/workbench/shell.css`, `src/styles/workbench/narrow.css`).
  The kept work of a document that opens only with its password was lost at
  the next start: the record holds no password (§2.13), so the file could not
  be opened to lay the work over it, and the notice named lost work that was
  still in the browser. The work **waits** now: the start asks for the word,
  one sealed file after the other, with *Not now* as its way out — and a
  question turned down loses nothing. A notice names the file whose work
  waits and says where it stands — *still kept in this browser* or *still in
  the session file* — offers *Enter password*, which asks again, and
  *Discard*, which asks first and names the file; where the copy in this
  browser is the only place the work stands, the notice cannot be waved away.
  Every record names the waiting work behind the changed documents, the tab
  holds the slot of the keeping while it waits, and the session file is
  written for waiting work alone, under the name of its file, carrying the
  sealed file and never the password. The password that opens the file lays
  the kept work over it, unsaved as it was kept, in front; a password that
  does not open it holds the question; a file that fails for another reason
  still names the work lost — and closes the question, which no longer stands
  over a page that cannot open. The questions of *Clear all* and of turning
  the keeping off name the waiting work as well (`AT-T51` through `AT-T62`,
  `AT-E16` through `AT-E27`, `AT-U160`).

- **The crop of a page** (`src/core/crop.ts`, `src/core/types.ts`,
  `src/core/keptRecord.ts`, `src/state/types.ts`, `src/state/document.ts`,
  `src/state/commands.ts`, `src/state/selectors.ts`, `src/pdf/pageCrop.ts`,
  `src/pdf/export.ts`, `src/ui/useSheetDrag.ts`, `src/ui/PageSheet.tsx`,
  `src/ui/PageOverlay.tsx`, `src/ui/Canvas.tsx`, `src/ui/WorkbenchPages.tsx`,
  `src/ui/Inspector.tsx`, `src/ui/InspectorPage.tsx`,
  `src/ui/WorkbenchInspector.tsx`, `src/ui/shortcuts.ts`,
  `src/ui/workbenchKeys.ts`, `src/ui/PageRail.tsx`,
  `src/ui/germanWordsPanels.ts`, `src/styles/workbench/canvas.css`,
  `src/styles/workbench/rail.css`). The workbench could turn a page but not
  frame it: a scanned sheet with a wide margin went to the reader as it was,
  and a page written by the workbench kept its whole sheet. `C` arms the crop
  tool now, and the *Crop* button of the page panel does too; a drag on a
  sheet keeps the rectangle it draws, narrowed to the sheet the source
  carries, and a rectangle smaller than 12 pt or one that covers the whole
  sheet is no crop. Every path that writes a PDF writes the crop box of the
  slot — the export of the document, of a selection and of a range, the
  extract, the split, the merge, an export with the form flattened and the
  print — in the user space of the source for a copied page and in the frame
  of the picture for a page written as its picture, with the turn of the page
  kept. A crop is a view of the page, not a cut: the words and the content
  outside the box stay in the file, and the panel says so beside the box
  under a sentence that names the redaction as the tool that takes content
  out. The slot carries its crop through undo, redo, a duplicate and the kept
  record (`AT-X100` through `AT-X103`, `AT-T50`); the bench veils the part of
  the sheet the file does not keep and frames the box, the rail marks a
  cropped page, the panel names the kept size, and *Reset crop* puts the whole
  sheet back (`AT-U158`, `AT-U159`). The export of a page as a PNG or JPG
  picture still writes the whole sheet of the source.

- **The keeping of unsaved work is opt-in, and the browser empties at one click**
  (`src/state/keepSetting.ts`, `src/state/keeper.ts`, `src/state/actions.ts`,
  `src/ui/Toolbar.tsx`, `src/ui/Workbench.tsx`, `src/ui/EmptyState.tsx`,
  `src/ui/KeepSwitch.tsx`, `src/ui/germanWords.ts`,
  `src/styles/workbench/toolbar.css`, `src/styles/workbench/narrow.css`,
  `src/styles/theme.css`). The studio used to keep the unsaved work of every
  document in the browser profile unless the switch was thrown off: a user who
  never found the switch carried confidential documents on their disk without
  knowing it. Now nothing is stored until *Keep unsaved work in this browser*
  is turned on — a first visitor of the browser leaves no record, the entry of
  the switch says `on` only while the keeping stands, and a record that an
  older version left behind is thrown away at the start instead of being
  brought back. *Clear all* — in the toolbar, where a document is open or the
  browser holds a kept copy — closes every document, discards the copy of the
  record and the file of every document of it, and throws the switch off, at
  one click behind a question that names what it throws away; the first screen
  then says that nothing is kept. The word of the switch and the first screen
  say what is stored and what is not.

- **The session that carries the work to another machine**
  (`src/core/sessionFile.ts`, `src/state/sessionFile.ts`, `src/state/keepRestore.ts`,
  `src/state/delivery.ts`, `src/state/actions.ts`, `src/ui/Inspector.tsx`,
  `src/ui/WorkbenchInspector.tsx`, `src/ui/Toolbar.tsx`, `src/ui/EmptyState.tsx`,
  `src/ui/germanWords.ts`). The unsaved work lived in one browser profile: another
  machine, another browser or cleared site data lost it, and since the switch of the
  keeping a profile that holds none carries nothing to bring back. The inspector
  carries *Save the session* beside the switch of the keeping now: it writes the
  record of the unsaved work (§2.13) and the file of every document of the record
  into one envelope (§2.17), named after the active document —
  `report-session.opsession`. While no document carries a change the button stands
  switched off, and nothing is written (`AT-T47`, `AT-T49`). A session file opened
  on any machine brings the document back with its work, the active document of
  the record in front, the settings of the export back with it; a document of the
  session whose file does not come back whole is lost work, named (`AT-T48`). The
  word a file speaks decides over its kind, not its name (`AT-T45`): a session
  among the files of a drop brings the work back and the documents around it open
  as documents, and a file that is too short, that speaks another word or version,
  whose header lies about its length or is no header, whose record is of another
  shape, or whose files name a key twice or run past the end of the file is refused
  before any engine sees a byte of it (`AT-T46`).
- **The three flags that keep a widget off the screen**
  (`src/pdf/widgetVisibility.ts`, `src/pdf/formRead.ts`, `src/pdf/formWrite.ts`,
  `src/pdf/formRadioWrite.ts`, `src/pdf/formFlatten.ts`, `src/core/acroform.ts`).
  A file can mark a widget Invisible, Hidden or NoView; the workbench knew only
  Hidden, so a box the document kept off the screen stood in the panel as an
  ordinary field, the page drew the value the user typed into it, and the
  export turned the box visible. The three flags are one answer now (`AT-I30`):
  the page writes no typed value into such a box (`AT-X91`), the flattening
  draws nothing for it (`AT-X90`), and the export keeps the flag that hid it —
  a box kept off the screen stays off it, a box kept off the screen alone keeps
  its place on paper (`AT-X89`).
- **The mark of a field the document hides**
  (`src/ui/FormPanel.tsx`, `src/styles/panels/form.css`, `src/ui/germanWords.ts`).
  A field the document hides stood in the panel like any other: the user typed
  into a box the page never draws and the export kept it hidden. The word
  *hidden* stands beside the name of the field now, and the sentence under it
  names what the document hides — the whole field, or one box of it (`AT-X87`).
- **The background a field names**
  (`src/pdf/formRead.ts`, `src/core/acroform.ts`, `src/ui/TypedFieldShape.tsx`).
  A field whose box names a background of its own (/MK /BG) showed the paper of
  the workbench under what the user typed. The paper carries the colour the box
  names now — a grey of one, a colour of three, a printing colour of four,
  turned the way ink turns into light (`AT-I29`) — and the wash of the
  workbench stands only where the box names none (`AT-X88`).
- **The words that stay while the pictures shrink**
  (`src/core/compression.ts`, `src/pdf/compressImages.ts`,
  `src/pdf/imageCodec.ts`, `src/pdf/export.ts`, `src/ui/ExportPanel.tsx`). The
  compression of an export was one trade: every page became a picture and the
  words of the page were gone. The export takes the other road on demand now:
  from *Low* up the panel asks *Keep the words*, and on it the export walks the
  pictures the copied pages carry — the ones a page names in its resources and
  the ones its form boxes carry — and writes each of them again at the
  resolution the sheet asks for, while the pages stay pages and the words stay
  findable and copyable (`AT-X81`). A picture the walk cannot write honestly
  stays as it is — one with a mask of its own, one whose decoding the file
  speaks, one behind a predictor, one carried by two filters, a fax, one of a
  colour space the codec cannot read, a stamp of 128 × 128 pixels or less — and
  the file never grows by the writing of a picture (`AT-X82`). The panel hands
  the preset at the mode of images to the caller (`AT-X83`), asks nothing about
  the words at *Off* (`AT-X84`) and keeps the mode when the strength changes
  (`AT-X85`).
- **The value the page wraps**
  (`src/ui/fieldLines.ts`, `src/ui/TypedFieldShape.tsx`, `src/ui/measure.ts`,
  `src/styles/theme.css`, `src/styles/workbench/canvas.css`). A value of more
  lines than one ran past its box: the page cut it off at the edge where a
  reader wraps it at the width. The page wraps the value now — a line breaks
  where a word ends, a word wider than the box breaks where a letter no longer
  fits (`AT-X75`) — and a field that names no size of its own sinks the value
  to the size the block of its lines needs to fit the box, while a field that
  names a size keeps it and the box cuts what does not fit (`AT-X76`). The
  paper under what the user typed, ticked or chose is washed with the accent of
  the workbench while the box holds it, so a filled field is found at a glance —
  the wash is the screen's own: the file carries the value, not the wash
  (`AT-X77`).
- **A field keeps the face its look names**
  (`src/pdf/formRead.ts`, `src/pdf/formWrite.ts`, `src/pdf/faces.ts`,
  `src/pdf/export.ts`, `src/ui/TypedFieldShape.tsx`). A field whose look
  names a face of its own drew its value in the face of the writer: the
  default appearance said `/TiRo`, and the export said `/Helv`. The model
  reads the face the resources of the form answer with — the BaseFont behind
  the name the look speaks — or the bare word itself when it is the name of a
  face of the alphabet and no resource answers. The export embeds the times
  and the courier face beside the helvetica ones, draws the value with the
  face the field asked for, speaks that face in the look of the written field
  and carries it in the `/DR` of the form — a reader that draws the field
  itself finds the face the word names (`AT-I28`). The page of the workbench
  shows the family of the face while the user types: serif for times,
  monospace for courier (`AT-X74`). A look no resource answers and no face of
  the alphabet carries keeps the face of the writer, the way it did before.
- **The choice of a radio group travels into the export**
  (`src/pdf/formRadioWrite.ts`, `src/pdf/formWrite.ts`, `src/pdf/export.ts`).
  The workbench read a radio group, let the user choose in the panel and drew
  the dot on the page — but the exported file kept the radio the way the source
  carried it: the choice stood in the panel and on the page of the workbench,
  and the file a reader opens asked again. The group is written into the form
  of the export now: every widget at the place of its source, on every page of
  the export that came from it, with the word its look spoke as the on state
  and the choice of the field as the chosen one — a reader reads the choice
  back out of the file (`AT-I25`), a flattened form bakes the dot of the chosen
  option into its page, the panel offers the words of the group as a choice the
  way a dropdown does (`AT-I26`), and the report names the choice only when it
  does not travel: no widget of the group on a page the export keeps, or a
  choice no kept widget speaks (`AT-I27`).
- A value the user typed into a field of the source is **shown on the page**
  (`src/core/typedValue.ts`, `src/ui/TypedFieldShape.tsx`). The look the source
  drew carries the value of the file, so the workbench wrote the typed value into
  the export but never showed it: the page kept saying what the file said. The
  value now stands in the box of its widget, on the page the widget stands on,
  turned with the page and cut off at the box; a ticked box carries its check
  (`AT-X71`, `AT-X72`), and a radio group carries its dot inside the widget the
  user chose (`AT-X73`).
- A **radio group is read out of its looks** (`src/pdf/formRead.ts`). A file of
  a foreign writer often leaves the export values of a radio group out: its
  options and its value are then the on states the looks of the widgets name,
  and the widgets spoke words the field never said. The on state of every widget
  is read out of its `/AP` now and spoken in the words the field speaks its
  options — the export value it maps to when the file carries them, the on
  state itself when it does not (`AT-I23`, `AT-I24`).
- An export can be **sealed with a password** (`src/pdf/export.ts`,
  `src/ui/ExportPanel.tsx`). A password written in the settings of the export
  seals the file: a reader asks for the password before it shows a page. The same
  password opens the file for reading and for changing, and no right is taken
  from the reader. The seal follows every path that writes a PDF — the document,
  the selection, the range, the split, the extract and the merge; the pictures
  of the pages and the print stand unsealed (`AT-E08`).
- A **sealed file asks on the screen** (`src/ui/PasswordDialog.tsx`,
  `src/state/actions.ts`). A file that asks for its password is not a refusal:
  the workbench asks with the name of the file in the question (`AT-E11`), a
  password that does not open the file is said and asked again (`AT-E12`), the
  files that wait behind the question follow when it is answered (`AT-E13`) and
  are opened anyway when it is turned down (`AT-E14`). A wrong password is told
  from the missing one (`AT-E09`), and the two reasons of the engine of the
  reader become the words of the workbench (`AT-E10`).

### Changed

- The engine that writes the files is the fork `@cantoo/pdf-lib` now, with the
  fork `@cantoo/fontkit` beside it — both carry the MIT licence of their
  sources, and the fork of the writer carries the encryption of a document. The
  reader stays the engine it was. The files the workbench writes are measured
  the same way as before: the suite, the pictures of the proof and the walk of
  the buyer veto read them back and find the files the tree wrote before. The
  scripts of the proof and the veto stay on the upstream `pdf-lib`, so the
  instruments do not stand on the engine they measure.

### Fixed

- **A checked box is no longer flattened with the ink of the Off state.** A
  file can carry a checkbox whose appearance stream names the Off state alone
  — the look of the on state the file forgot. The bake drew that Off look over
  a box the file ticked, and took the field away: the page of the exported
  file showed an unticked box where the file said ticked, and the field was
  gone, so no reader could draw it either. The bake now refuses a widget that
  holds the value of its field with no look of its own: the field stays in the
  form, fillable, the file asks the reader to draw it, and the export names
  the loss (`AT-X86`).
- The value the page wraps **no longer measures and draws apart**. The page
  measured the typed value with the sans of the standard fonts — the family
  the export writes — and drew it with the face of the interface, and the two
  families share no widths: a line that measured inside its box could stand
  wider than the box and be cut at the edge, and a field the wrap sank stood at
  a size the drawing would not keep. The value is drawn with the family the
  measure asks of now, every face of the field included: times draws serif,
  courier draws mono, and a field that names no face draws the sans of the
  standard fonts — the lines the page breaks are the lines the drawing keeps
  (`AT-X74`). The burned ink, measured with the same sans, is drawn with it
  too.
- A word of one letter wider than the box **no longer stands the page in the
  break forever** (`src/ui/fieldLines.ts`). A field of more lines than one
  whose box leaves no letter room cut at nothing and stood in the break with
  the same letter again — the overlay hung. Every letter that cannot fit
  leaves the line now, a field of a point holds the probe of the mend
  (`tests/ui/fieldLines.test.ts`), the fit of a sinking value is asked of the
  size the drawing tells, and the picture of the wrap says itself that the
  value sank (`scripts/wrap-proof.mjs`).
- The word the radio writer invents **no longer shares a word a widget holds**
  (`src/pdf/formRadioWrite.ts`). A source whose look carries `Option 1` as a
  state of its own, beside a widget whose look names no state, stood both under
  the same invented word — one word would have switched two widgets. The word
  is invented anew now until no placed widget holds it, the options of the
  written group are held apart by a test (`tests/pdf/formRadio.test.ts`), the
  flattening is held to the dot of the chosen option, and a radio the document
  hid stays hidden in the written group.
- A redaction is proven to leave **no word of the text layer under its box on
  every path that writes a file** — the export of the document, of a selection,
  of a range, the extract, the split, the merge and an export with the form
  flattened — and the words beside the box are proven to stay words on the same
  page (`AT-X70`). The walk reads every written file back with the engine of the
  reader; before, the cut was proven on the export of one page only.
- A file whose cross-reference table is gone was opened as an empty shell under
  the new engine: the engine rebuilds what it can read and answers with a
  document of no pages. The workbench refuses such a file as damaged instead of
  opening nothing (§4.1).

### Security

- **The page carries its content-security policy in its own HTML**
  (`index.html`). The policy allows only what the workbench does — the
  resources of its own origin, the WebAssembly of the PDF engines, the inline
  style attributes of the interface, the worker of the reader — and refuses
  plugins, base URLs and form submissions outright. The rule holds wherever
  the bundle is served, with no header asked of the host; only
  `frame-ancestors`, which a meta tag cannot carry, stays the host's (§
  *The content-security policy* of `SECURITY.md`). The defensive probe
  (`scripts/privacy-probe.mjs`, `npm run privacy`) drives the built bundle
  against the browser: every request stays on the origin, no WebSocket
  opens, no service worker registers, no beacon is sent, a first visitor
  leaves nothing in the browser, the word of a sealed file stands in no
  store, and the way out of everything empties the registers over a reload.
  The policy itself is held by a test of the tree (`tests/config/
  privacyPolicy.test.ts`): the page names it, scripts come from the origin
  alone, and no plugin, base URL or form leaves the page.

## [0.12.0]

The form that is baked and the faces that travel packed: a flattened form
carries a value of the alphabet whose letters join, a hidden field stays
hidden, and the bundle is a third smaller than it was.

### Added

- The export bakes a form **field by field** (`src/pdf/formFlatten.ts`)
  instead of handing the form to the engine. The engine stops at the first
  widget without a look, and a value whose letters join has none; it also
  takes the look off the page rather than the widget, which leaves the page
  with annotations that lead nowhere. Now the look of every widget is drawn
  where the widget stood and the widget itself leaves the page (`AT-X63`).
- A value in Arabic, in a form that is flattened, stands on the page as ink:
  shaped, one line, from the right edge of its widget, cut off at the widget —
  and the file names the face that joins (`AT-X62`, `AT-X65`).
- A value the export cannot bake — one of more lines than one — stays in the
  form, fillable; the form asks the reader to draw it, and the report of the
  export names the loss (`AT-X64`).
- `npm run live:smoke -- <address>` asks a live target whether it works and
  changes nothing there: it opens the target the way a buyer does, opens a
  document, writes it out and reads it, asks what the page asked of the
  network, and names the build the target carries beside the build of this
  tree. `--expect-this-build` fails a target on an older tree — the check for
  after a bundle was put there.
- The walk of the buyer veto asks two things more: that an Arabic value stands
  on a flattened page with its face, and that the faces of the export come out
  of the bundle and not from the network.

### Fixed

- A field the document hid was shown by the exported file. The export rewrites
  every field, and the hidden flag did not travel with the widget. It is read
  into the model and written back now, and under flattening a hidden widget
  leaves neither its look nor its value on the page (`AT-X66`, `AT-X67`).

### Changed

- The faces of the export travel **gzipped inside the bundle**. A face
  imported with `?gzip` is packed by the build into the bundle as a data URL
  of its gzipped bytes, and the browser unpacks it when the export first asks
  for it (`src/pdf/packed.ts`, `AT-X68`, `AT-X69`, `AT-U157`). The entry
  bundle went from 3.72 MB to 2.31 MB, and from 1.81 MB to 1.53 MB gzipped.
  It takes a browser with the unpacker of the platform — Chrome 80, Firefox
  113, Safari 16.4 or newer. An older browser, or a face that arrived damaged,
  refuses the export with a word about what mends it.

## [0.11.0]

The alphabet whose letters join: the ink of the workbench can be written in
Arabic, shaped and drawn the way the letters join.

### Added

- The **face of the Arabic alphabet**, OpenPDF Arabic — the cut of IBM Plex
  Sans Arabic under the name of the workbench, which the licence of the face
  asks for. The face travels whole and the export cuts it to the glyphs it
  draws, because the engine of the export cannot cut a cut of it: measured, a
  file written from such a cut draws no glyph at all.
- The **shaper of the line** (`src/pdf/shaped.ts`): a line whose letters join
  is laid out by the face, glyph by glyph, from the right, and every glyph is
  written where the shaping says — the shape a letter takes from its
  neighbours, the marks it carries, and the sign that forbids or asks for a
  join (`AT-X58`).
- The **order of a line** (`src/core/bidi.ts`): the direction of a line is the
  direction of its first letter, a number keeps the order of its digits, the
  signs between two directions follow the line, and a bracket opens towards
  what it holds (`AT-X59`).
- The **voice of the line** (`src/pdf/shapedInk.ts`): the typed line, marks
  included, stands as the actual text of the drawing, and every glyph of the
  file names the letter it stands for — so the words stand in the file the
  engine reads, and a reader that honours the actual text copies the line as
  it was typed (`AT-X60`).
- A line of **two alphabets** is drawn with the one face that carries every
  sign of it: the families the signs ask for are tried in the order the signs
  stand, so the gate, the measure and the drawing make the same choice.
- The **value of a form** in an alphabet whose letters join keeps its text and
  the form asks the reader to draw it (`AT-X61`): the look of a widget is one
  run of glyphs, and a shaped line is not one run.

### Fixed

- A span of marked content that carries no properties is begun with `BMC`:
  `BDC` takes two operands, and a reader skips a `BDC` that carries one.
- The **picture of the shaped ink** (`scripts/shaped-proof.mjs`): the mark the
  workbench writes is opened in the workbench again, the page is compared with
  the same page written without the mark, and the two pictures are shot at a
  desk and on a phone.

## [0.10.0]

The faces beyond the Latin cut: the ink of the workbench can be written in
Chinese, and a typed signature in a foreign alphabet keeps its slant.

### Added

- The **oblique face** of Noto Sans travels beside the regular and the bold
  one. A typed signature in Cyrillic or Greek is drawn with the face of the
  slant it asks for now (`AT-X55`); before, such ink drew in the regular face.
- The **face of the Chinese alphabet**, Noto Sans SC, cut to the 3,755 hanzi
  of the first level of GB2312 — the characters that carry almost every word
  of a modern Chinese text — beside the punctuation and the fullwidth forms
  of the Chinese blocks. A stamp, a watermark, a signature and a value of a
  form can be written in Chinese now, and the words stand in the file the
  engine reads (`AT-X53`, `AT-X56`).
- A line of ink is drawn with **one face** — the face that carries every sign of it.
  A line of two alphabets keeps one typeface and stays one text in the file
  (`AT-X54`); the gate refuses a line no carried face can draw, so the question
  of which face draws a line always has an answer.
- The wall (§2.6) names the faces, their cuts and the rule of the runs, and
  the table of the acceptance criteria grew the rows `AT-X53` … `AT-X57`.

### Changed

- A sign of the Chinese alphabet **outside the cut** — a kana, a hangul, a
  hanzi of the second level — refuses the export with the sign and its place
  in Unicode named, the way a sign of the Latin cut does (`AT-X57`).
- `AT-X38` no longer names the Chinese alphabet among the signs that are
  refused: the Chinese face carries them now. The Arabic alphabet is still
  refused, and the reason is named in the handover of the wave.
- The **price of the faces** is named, not hidden. The workbench chunk of the
  built bundle measures **1,254.77 kB → 3,392.67 kB** raw (gzip 526.35 kB →
  1,665.63 kB): the two new faces are 301 kB and 1,301 kB, and the bundle
  carries them as base64 beside the two faces it already had. The engines
  are untouched — pdf-lib 1,130.82 kB and pdf.js 443.06 kB, as before.
  A face that travelled compressed inside the bundle would cost about
  400 kB less of gzip; the price of that route is named in the wave
  handover, and it was not taken here.
- The suite grew the rows of the faces: **922 of 922 tests green, in 114
  files**; the walk of the buyer holds its 47 checks.

## [0.9.0]

The faces of the foreign alphabet: the ink that reaches past the Latin alphabet
keeps the weight it asks for, and the faces the export embeds are cut to the
promise the wall names — no wider, no narrower.

### Added

- A **bold face** of Noto Sans travels beside the regular one. A stamp or a
  watermark in Cyrillic or in Greek is drawn by the face of its weight now
  (`AT-X51`); before, such ink drew in the regular face whatever weight it had
  asked for. Both faces are cut to the same signs, and the question whether a
  face can draw a word is asked of each face itself, never of the other: a
  bold line that carries a sign only the regular face has is drawn by the
  regular face, not by a hole.
- The cut of the faces is **named in the wall (§2.6) and pinned by a gate**
  (`AT-X52`): the faces carry Latin and its extensions, monotonic Greek,
  Cyrillic and its combining marks, punctuation, currency and letterlike
  signs — and they refuse IPA, polytonic Greek, Latin Extended Additional and
  the historic Cyrillic ranges. A sign outside the cut refuses the export and
  names itself, as before.
- `scripts/subset-noto.mjs` regenerates the vendored faces from the hinted
  TTFs of the Noto Project (OFL-1.1); the ranges of the cut are named in the
  header of the script, so the next wave rebuilds the faces instead of
  guessing at them.

### Changed

- The vendored regular face shrank from 614 kB to 291 kB, and the new bold
  face travels beside it at 297 kB — both together are lighter than the one
  full face of the waves before. The workbench chunk of the built bundle
  measures **1,290.78 kB → 1,254.77 kB** raw (gzip 511.07 kB → 526.35 kB):
  the raw bundle is lighter, the compressed one is heavier, because the cut
  subsets compress worse than the full faces did. The price is named, not
  hidden.
- The suite grew the two rows of the faces: **909 of 909 tests green, in 113
  files**; the walk of the buyer holds its 46 checks.

## [0.8.0]

The fields the workbench authors: a radio group and a signature field are
drawn onto the page with the drag of a hand and stay interactive in the
exported file.

### Added

- The tools of the inspector grew two entries: **Radio group** and
  **Signature field**. A drag on the page lays the field where the hand
  drew it (`AT-X44`); a radio group stands as its options from the top
  down, a signature field carries a dashed border as its look (`AT-X41`).
  The fields of a turned picture page stand where the user drew them
  (`AT-X45`), and a duplicated page carries the fields of its own beside
  the fields of the page it came from, under names of their own (`AT-X46`).
- The panel of the form lists the created fields beside the fields of the
  source: a field is named, its options are laid as a comma list, its value
  is chosen like the value of a field of the source, and it is taken off
  the page again (`AT-X44`).
- The export writes the fields as a form the reader can click: a radio
  group is written with its options and the value the panel chose
  (`AT-X40`), a signature field is written as a field a reader can sign
  (`AT-X41`). A field built on the name of a field of the source is written
  under the next free name of its base (`AT-X42`), and a field under a
  redaction leaves the page with the words under the box, named in the
  losses of the export (`AT-X43`). Flattening the form closes the created
  fields like the fields of the source. The walk of the buyer grew the flow
  with the fields of the hand (`npm run veto`, 46 checks now).

### Fixed

- The choice of a radio group stays with the field when the field is
  renamed: the value goes with the field, not with the name it was written
  under (`AT-X47`). Before, a rename dropped the choice the user had made.
- A field that is renamed into a name another field carries already keeps
  the name it had (`AT-X48`). Two fields under one name would have shared
  one value in the panel and one value in the file.
- The name of a created field is taken in when the input leaves, the way
  the options of a radio group are (`AT-X49`). A rename is one change and
  not one per keystroke, and a half-written name never reaches the page.
- The delete of a created field and the reset of a field of the source are
  targets of 44 × 44 px again (`AT-X50`). The gate of the layout measured
  them at 47 × 20 px.
- The proof and the walk of the buyer draw the fields where the window
  shows them: a page stands taller than the window, and a rectangle below
  the fold was drawn by nothing at all — the gate of the pictures was red
  over it.

## [0.7.0]

The language of the workbench: the user decides whether the studio speaks
English or German — beside the cut of the redaction and the ink of a foreign
alphabet the waves before this one wrote.

### Added

- The workbench speaks **German**: the switch **EN | DE** in the toolbar turns
  the words of the whole workbench in place — the toolbar, the panels, the
  dialogs, the commands of the keys and the word the `Ctrl+G` prompt asks
  (`AT-U146`). English is the identity of the words: every English word
  answers itself, and a workbench that speaks no other language draws the
  pixels the tree has always drawn (`AT-U155`).
- The choice is one entry in the local storage of the origin, beside the
  switch of the keeping: it outlives a reload and wins over the language of
  the browser (`AT-U147`). The first start speaks the first language of the
  browser that names one the workbench speaks (`AT-U148`), English where no
  language names one (`AT-U149`). The page names its language to the reader
  of a screen from the first start on (`AT-U150`), and where the choice
  cannot be written it holds for the tab that made it (`AT-U153`).
- A gate holds the words of the table against the sources: every word a
  component asks for is in the table, the table holds no word no component
  asks for, and every key answers itself (`AT-U152`, `AT-U154`, `AT-U155`).
  The tables of the kept work, the report of the export and the notice of a
  brought-back document speak the language of the session (`AT-U151`).

### Changed

- A redaction takes the words under its box **out of the page** instead of
  flattening the page into a picture. The exported page stays a page: the
  words under the box are cut out of its content stream and are gone from the
  file, and the words beside the box stay words (`AT-X27`). A page the cut
  cannot follow — a picture under the box, a font whose codes name other
  glyphs — falls back to the picture of the page as before, and the words
  under the box are gone from that picture too (`AT-X28`). An annotation of
  the source that lies under the box goes with the words it holds
  (`AT-X29`), and the value of a field of the form whose widget lies under
  the box is not written into the file (`AT-X30`). A form that is drawn with a
  matrix of its own is measured where the page shows it (`AT-X31`), and a
  page whose resources carry a pattern that draws words is written as a
  picture (`AT-X32`). The wall (§2.6), the README and the walk of the buyer
  veto say the same thing now.
- A redaction now measures the words of a **composite font** the way its
  file measures itself: the CMap of a Type 0 font cuts the bytes of a string
  into codes and names their CIDs, and the widths of those CIDs are read
  from the /W array of the descendant font, with the /DW of the font for
  the codes it does not name. Identity-H and an embedded CMap are carried
  (`AT-X33`, `AT-X34`); an encoding that renames glyphs through /Differences
  is measured by the widths of the file (`AT-X35`). A named CMap the walker
  does not carry and vertical writing still fall back to the picture of the
  page (`AT-X36`), which takes every pixel under the box with it.
- The visual proof draws its pictures without the text stack of the operating
  system — no subpixel antialiasing, no hinting, no subpixel position — so a
  picture is a function of the letter shapes of the fonts that travel with the
  bundle and not of the machine that draws it (`AT-H15`)
- `npm run proof` writes its pictures into a scratch directory and compares
  them with the pictures of the tree. The tree stays clean, and a run cannot
  pass by having rewritten the pictures it compares itself with
  (`AT-H08`, `AT-H14`)
- `npm run proof:commit` renews the pictures of the tree, and nothing else
  does (`AT-H14`)
- The walk of the buyer veto lives in the tree and is run by `npm run veto`:
  it drives the built bundle with real drops, real keys and real downloads,
  and reads every file it wrote back with the engine
- The walk reads nine flows more: what the written file carries — the rotation
  of a page, the ink of a markup as a real annotation, the properties of the
  panel, the value of a form field, the flattening of the form, the stamp of
  the export and the scope it is limited to — and the ways a user moves
  through a file: a hit of the find and a page dragged in the rail

- The export draws the **ink of a foreign alphabet**: a burned word, a
  watermark, a Bates prefix and a form value written in Cyrillic or in Greek
  are drawn from a subset of **Noto Sans** the export embeds, so the words
  survive the file as words the reader reads back (`AT-X37`). A sign neither
  the standard fonts nor the embedded face carries refuses the export before
  anything is written, and the sign and its place in Unicode are named
  (`AT-X38`). A form value the carried faces draw completely keeps a look of
  its own from the embedded face; a value whose sign no carried face has
  keeps its value and its place in the form and lets the reader draw it, as
  before (`AT-X39`, `AT-I21`). The walk of the buyer grew the flow with the
  watermark of Проверено and the Bates prefix of Π- (`npm run veto`, 42
  checks now). The face is vendored from the Noto Project under OFL-1.1 and
  travels inside the bundle, because `AT-U06` promises no network request
  after the initial load.
- The banner of the workbench shows the **words of a refusal** of the export:
  the engine writes its refusals in the words of the workbench already, but
  the banner said `That PDF cannot be processed.` and dropped them — the sign
  the buyer wrote would never have been named (`AT-E06` keeps its words).
- The walk of the buyer veto carries the redaction (`npm run veto`, 35
  checks now): the tool takes the drag of a hand, the words under the box are
  gone from the written file — the engine reads the exported cover and finds
  no word of the covered line on it —, the redacted page keeps the words
  beside the box and stays a page and not a picture, and the rest of the
  document keeps its words.
- The effect column of §3 of [`SPEC_WALL.md`](docs/SPEC_WALL.md) is a gate:
  every one of the 43 commands of the specification is triggered the way the
  workbench triggers it — its key on the window, its gesture on a thumbnail —
  and the session shows what the wall says the command does (`AT-U140`). The
  proofs are the commands of the registry, so a command without a proof fails
  the gate (`AT-U141`), and the key a proof presses reads back as the key the
  registry writes (`AT-U142`). A change of the words of the wall is a red gate
  with the command, the quoted words and the cell of the wall in the message.

### Fixed

- The gate of the proof pictures grew its budgets: the import of the
  comparison carries two minutes instead of the five seconds every test gets,
  a proof run carries five minutes, and a run that fails names what it
  printed instead of a plain `Command failed` — the gate lost both races
  beside a hundred other workers of the suite.
- A PDF dropped on the open workbench is opened, the way the first screen and
  *Open document* open it; while a dialog stands open the drop opens nothing,
  and the tab does not leave for the file (`AT-U129`, `AT-U132`)
- A file that is not a PDF is reported when it is dropped on the first screen
  or chosen through its button, and it is still reported when a PDF is opened
  in the same go (`AT-U130`, `AT-U133`)
- The keys of the workbench run after a check box, a radio button or the
  colour well of the inspector was used (`AT-U131`)
- `F3` and `Shift+F3` walk the hits while the caret stands in the field of the
  find (`AT-F07`)
- A second export of the working document is named `<name>-edited-2.pdf` and a
  third `-edited-3.pdf`, as §4.11 says (`AT-U134`)
- The counter of the export is kept in the profile of the browser, so a second
  export of the same file after a reload of the page carries the counter as
  well and the browser never names a file by its own rules (`AT-U143`)
- A hit of the find brings its page into view and lets the user go again: the
  workbench answers the search and not the document, so a click on another
  thumbnail is not undone by the hit (`AT-F08`)
- A page that is dragged downwards in the rail lands where the drop line
  stands, and not one slot lower (`AT-S11`)
- A file larger than 200 MB is refused before it is read, and the message names
  the limit (`AT-E04`)
- A page the viewer cannot show stands as an empty placeholder labelled
  *page unavailable*, and the rest of the document stays usable (`AT-E05`)
- An export that fails says itself in the banner; no file is written silently
  (`AT-E06`)
- A merge writes the pages the rail shows: a page the user deleted is in no
  merged file, a duplicated page is written as often as the rail shows it, and
  the pages stand in the order of the rail. The range of a document names the
  slots of the rail, the way extract and split count them, and a range that
  cannot be read writes no file at all (`AT-X21`, `AT-X22`)
- No file is written without a page: a part of a split, a range of an extract,
  a merge, a selection and the field of the inspector whose pages are all
  deleted write nothing, and the workbench says which pages are gone
  (`AT-X23`)
- The parts of a split carry the settings of the export — the Bates stamps, the
  watermark, the values of the form, the flattening of the form and the strip
  of the properties — the way the export of the document does (`AT-X24`)
- The split dialog names a part that holds no page and counts the files it
  writes; the merge dialog counts the pages that will be written and marks the
  slots that are deleted (`AT-K17`, `AT-X22`)
- The `Delete` key takes the markup the inspector holds before it takes the
  pages of the selection; without a markup held it still deletes the pages
  (`AT-U144`)
- `Alt+↑` and `Alt+↓` move a selection that is not contiguous as blocks: each
  block swaps with the page above or below it, the pages of a block keep their
  order among themselves, and a block that reaches the edge of the document
  stands still (`AT-S12`, `AT-S13`)
- `Ctrl+G` goes to the page its number names, and an answer that is no number
  changes nothing instead of putting a broken page into the view (`AT-U145`)
- A PDF that its owner restricted but left readable says what it restricts and
  no longer asks for a password it does not need; a file the viewer cannot open
  either stays a password request (`AT-E07`)
- A note is drawn in the accent teal at every colour the swatch holds — the ink
  of the swatch is for the strokes, the note is its own thing on the page
  (`AT-M10`)
- The note a hand just drew stands open in the inspector: its body field is
  there, and the user does not hunt for the note in the list (`AT-M11`)
- The hits of the find belong to the document they were found in: opening,
  activating another document, or closing the active one takes the hits away,
  and a document closed in the background leaves the search of the active one
  standing (`AT-F09`)
- A drag that lays a markup down is measured in the pixels of the screen: at
  200 % zoom five pixels are a markup, and three pixels of height are a click
  (`AT-M09`)

## [0.6.0]

The switch of the keeping: the user decides whether this browser holds a copy
of the unsaved work.

### Added

- The switch of the keeping, *Keep unsaved work in this browser*: on the first
  screen, under the drop box, and at the end of the inspector. Its word says
  what the keeping does and what the switch costs, and its row is a target of
  at least 44 × 44 px (`AT-T43`)
- While the switch is off nothing is written, and the copy in the browser
  profile is discarded without being read — when the switch is thrown, and at
  every start that finds it off (`AT-T32`, `AT-T34`, `AT-T40`, `AT-T44`). The
  switch asks before it discards kept work, and not where a tab keeps nothing
  (`AT-T35`); a copy that cannot be discarded at once goes when the tab comes
  into view (`AT-T41`), and where the entry cannot be written the switch holds
  for that tab only (`AT-T42`)
- The switch outlives the reload, and every tab of the origin follows it
  (`AT-T36` to `AT-T39`)
- The status bar names the switch as the reason when the work is not kept
  (`AT-T33`)

### Changed

- The bundle travels in three chunks: the workbench, the pdf.js engine and
  pdf-lib, each of its own. The chunk of the workbench fell from 1,216.98 kB
  to 352.66 kB — 356.72 kB with the switch — and the build no longer warns. The
  imports stay static, so the promise of `AT-U06` — no network request after
  the bundle is loaded — still holds

### Fixed

- The colour well of the watermark stands on paper: the default ink of the mark
  is the colour of the dark panel, so the well showed a square with a border
  and no colour that anybody could read (`AT-U128`)

## [0.5.0]

The kept work: a document that carries a change is kept in the browser profile
and brought back by a reload.

### Added

- The kept work: a document that carries a change is kept in the profile of the
  browser and brought back by a reload — on the page the user was on, with its
  ink, its properties and the settings of the export, and with a notice that
  names the document
- The status bar says whether the work is kept, and says why it is not where
  the browser cannot keep it
- A twelfth picture of the proof: the kept work as a reload brings it back

### Changed

- The tab of the browser asks before it carries work away only while that work
  is not kept: work the browser keeps is not lost, and the workbench no longer
  asks for it (`AT-T13`)
- The visual proof is reproducible: two runs write the same twelve pictures, and
  the layout is measured at 375 px, 412 px, 667 px, 800 px, 820 px, 960 px and
  1024 px before a shot is taken

### Fixed

- The proof asks the system for a port of its own and checks that the answer
  carries the title of the application, so a gate cannot measure a page that is
  not the workbench (`AT-H12`)
- The ink of the workbench has one spelling: the six annotation colours are
  written once, in the core, and the accent is asked for by name (`AT-U124`)
- A tab with unwritten work asks before it closes (`AT-U125`)

## [0.4.0]

The watermark settings (text, size, opacity, angle, colour, page scope), the
extraction and the splitting by a range expression, the properties of a
document, and the governance of a public project.

### Added

- The governance of a public project: a contribution guide with a DCO
  sign-off, issue and pull-request templates, a security policy, a roadmap, and
  three Git hooks that run the zero-leak gate themselves (`pre-commit`,
  `commit-msg`, `pre-push`)
- A changelog and a release checklist: `docs/RELEASE_CHECKLIST.md` names the
  gates that run before a tag, the steps of the release and the limits that are
  known and accepted
- A `.mailmap`, so that the addresses the history was signed with are shown as
  the one of the GitHub account
- The first screen of the workbench: a way in before a document is opened, and
  an inspector that says it has nothing to show
- The watermark panel draws a preview of the mark, the way the export draws it
- The report of the last run of the gates (`docs/QA_GATE.md`) and what the
  pictures showed (`docs/VISUAL_PROOF.md`)
- The watermark settings: text, size, opacity, angle, colour and the pages that
  carry the mark — all of them, a range, only the even or only the odd ones
- Extraction of the pages of a range expression (`1-3, 5, 8-10`) into one file,
  and the splitting of a document into one file per range
- The properties of a document: title, author, subject and keywords are read
  from the file, changed in the inspector and written into the export, with one
  button that strips them all

### Changed

- The workbench, the inspector, the page overlay, the page sheet and the
  stylesheets are split into modules with one responsibility each
- The acceptance criteria and the test suite are kept in step: every criterion
  in `docs/ACCEPTANCE_TESTS.md` has a test that proves it
- The repository now names the gate that runs in CI, and the gates that do not

### Fixed

- A number field keeps the digits it was written with
- A modal closes with the escape key again
- The pages of the thumbnail strip keep their proportions
- The export stays in the row of the document name
- The dev server stays inside the font directory
- A page range that names no page is reported
- The workbench stacks instead of leaving the page a sliver where three
  columns no longer fit
- The pages the document does not have are named as such, and the stray rules
  are dropped
- The visual proof writes the same picture twice, so a clean tree stays clean
- The findings of the buyer veto are mended
- The suite reads the standard fonts of pdf.js and logs no warning about them

## [0.3.0]

The interactive forms, the Bates numbering and the outline of a document with a
jump to the page.

### Added

- Interactive forms: text fields, checkboxes and dropdowns are read, changed and
  written into the export — flat or still fillable
- Bates numbering: prefix, start number, digits, place on the sheet and an
  optional footer line, on all pages or on the selection
- The outline of a document is shown as a tree, and a bookmark jumps to its page

### Fixed

- A whole name is taken back when a form field is undone

## [0.2.0]

The markup and the burned ink.

### Added

- Annotations and burned ink: highlights, underlines, strikeouts, boxes and
  sticky notes, with one quad per text line
- Free text, a framed stamp, a diagonal watermark, a drawn or a typed signature,
  and redaction boxes that remove the text underneath them for good
- Search in the document: the hits are counted, marked on the page and jumped
  through with `F3`

### Fixed

- The workbench is sharpened after the visual review

## [0.1.0]

The workbench itself.

### Added

- Open a PDF from disk or by dropping it on the window
- Inspect it: a continuous page canvas, a thumbnail rail and a measure strip
  with the real page geometry
- Select and reorder pages, rotate, duplicate and delete them, undo and redo
- Export the document, a page range, the selection or the markup sidecar
- Merge several documents and split one

## The license

MIT — see [`LICENSE`](LICENSE).
