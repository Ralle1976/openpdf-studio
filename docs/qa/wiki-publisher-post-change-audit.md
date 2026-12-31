# QA audit: the wiki publisher after PR #112 (merge commit `8b515f1`)

Base of the audit: `main` at `8b515f1` ("feat(wiki): carry the pages of the tree into the wiki of the project", PR #112).
Kind: the closed-loop audit after the change. Nothing in the product was changed; every confirmed finding is an issue with the label `qa-audit`.

## Scope

- The publisher (`scripts/wiki-publish.mjs`, `scripts/wiki-publish/`) and the neighbours it touches: `scripts/sync-wiki.mjs`, `docs/help-manifest.json`, `docs/wiki/`, `docs/help-sync-state.json`, `docs/ACCEPTANCE_TESTS.md` (AT-H19, AT-H20), `.github/workflows/ci.yml`, the hygiene gate.
- The built bundle at the viewports of the layout rule (1920×1080, 2560×1440, 820×1180, 1180×820, 393×852, 852×393), under both schemes of the operating system, with the error case of a file that is no PDF.
- The live wiki of the project on GitHub.

## Result

| Issue | Finding | Measured | Where |
|---|---|---|---|
| #113 | An unknown flag of `wiki:publish` is ignored: `--dry-run` and `--chek` publish | exit 0, `PUSHED`, the HEAD of the wiki moved | `scripts/wiki-publish.mjs:218-227` |
| #114 | A ledger-only difference says "added: none; changed: none; removed: none"; a manifest that is no JSON is not named | exit 1 and exit 0 with empty lists; `FAILED — Expected property name …` | `scripts/wiki-publish.mjs:129-134, 228, 255` |
| #115 | The rule of a link (AT-H19) reads inline links only | 7 shapes pass that must be refused; 2 shapes are refused that are text | `scripts/wiki-publish/links.mjs` |
| #116 | `wiki:publish:check` ends with 1, not 2, on a machine without a stored GitHub credential | `FAILED — fatal: could not read Username …` | `scripts/wiki-publish/repository.mjs:13, 83` |
| #117 | The public wiki of the project has no page; three places link to it | `ls-remote`: `Repository not found`; `--check` exit 2; `/wiki` ends at the home of the repository | `README.md:14`, `public/hilfe.html`, `src/ui/HelpCenterModal.tsx:100` |
| #118 | Every anchor of the online help lands under the sticky top bar | top of the target 0 against a bar of 72 px (desk) and 162 px (telephone); `scroll-margin-top: 0px` | `scripts/sync-wiki.mjs:279-284` |
| #119 | Fields on the page are 10 × 10 px (check, radio) and 14 px tall (text) on a telephone | 13 of 14 fields under 44 px in a side at 393×852 and at 820×1180 | `src/styles/workbench/canvas.css:437-445` |

Comment on #47: `npm run docs:check-drift` reports all six videos stale at `8b515f1`; the issue names video 05 only.

A measurement that looked like a tenth finding was withdrawn: at 852×393 the field "Schlüsselwörter" seemed to stay under the status bar at the end of every scroll. The field belongs to the section "Eigenschaften", which is closed when a document opens (9 of 15 sections of the inspector are); its content keeps a layout box and is not drawn. With every section opened, every control stands free.

## What stood the test

### The tree

- `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm test`: 240 files passed, 1843 tests passed, 25 skipped. The 25 are the desktop cases of `--open` (`tests/config/wikiFirstPage.test.ts`: 20, `tests/config/wikiPublishCommand.test.ts`: 5); they are skipped on every machine that is not Linux, and CI runs on `ubuntu-latest` only.
- `npm run hygiene`: `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`.
- `node scripts/sync-wiki.mjs` over the tree: every generated page of `docs/wiki/` and every file of `public/hilfe.*` is the one the tree carries; only the time stamp of `docs/help-sync-state.json` moves.
- `npm run docs:check-drift`: `Docs=OK`, the stamp of PR #112 is current; six videos stale (the comment on #47).

### The publisher against a wiki on the disk (Windows 11, git 2.51, Node 24.15; 25 runs)

| Case | Result |
|---|---|
| A wiki with only the first page; `--check` | exit 1, `OUT OF SYNC`, the HEAD unchanged |
| The first run | exit 0, `PUSHED`; every page byte for byte as in the tree (umlauts, dashes, an emoji); the ledger beside them |
| The second run; then `--check` | exit 0, `CURRENT` |
| A page a person wrote and a picture | both stay; a changed page moves on; a page the tree no longer generates goes and stays in the history |
| A hand edit of a generated page | announced as `changed:` by `--check`, overwritten by the run |
| A page with a relative `*.md` link and with a `blob/<branch>` link | exit 1, `REFUSED`, both named with page and line; the HEAD unchanged |
| A wiki without a page | exit 2 with the address of the form; `--check --open --wait=0` waits for nothing |
| The wiki moves between the clone and the push (a `post-checkout` hook writes a page) | exit 1, "the wiki moved since it was cloned; a run is repeated and never forced"; the page of the other hand stands |
| A machine without an identity of its own | exit 1, `FAILED — Author identity unknown` |
| A tree with carriage returns | the wiki carries line feeds; the second run is `CURRENT` |
| A temporary folder with a space and a sign outside ASCII | exit 0; no room left behind |
| Outside the tree; a manifest that is no JSON; `--wait=soon`; `--wait` | exit 1, one line each, no stack |
| A manifest whose `repoUrl` is `file://` or a path of the disk | refused before git or a browser is asked, as PR #112 means it |
| Rooms of the publisher in the temporary folder | 0 before, 0 after |

### The commands of the desktop on Windows

`copyToClipboard` of the module put the page on the clipboard of the machine (`copied`, 460 ms); read back with `Get-Clipboard -Raw` it was the page byte for byte. `Start-Process -FilePath <address>` ended with 0. A cold Windows PowerShell 5.1 that loads the cmdlet of the clipboard takes 330–405 ms; the publisher ends a tool that is still there after 5000 ms.

### The built bundle (headless Chromium; six viewports under `dark`; `light` at 1920×1080 and at 393×852)

- 0 errors of the console, 0 errors of the page, 0 requests to a host other than the bundle, at every viewport.
- 0 px of horizontal overflow; 0 labels cut; the two schemes of the operating system give the same pixels.
- Touch targets under 44 × 44 px: the link of the status bar (#74) and the fields on the page (#119); nothing else.
- Every control of the open document, with every section of the inspector opened, brought into view by `scrollIntoView`, stands free above the status bar: 0 unreachable at every viewport (136 controls with the sample, 223 with the demo form at 1920×1080).
- The help centre: `aria-modal="true"`, the page behind it `aria-hidden`; Tab and Shift+Tab stay in the dialog (45 looks each); Escape closes it and the focus returns to the button that opened it.
- A file that is no PDF: the banner "Dieses PDF konnte nicht gelesen werden — die Datei sieht beschädigt aus." with a way to close it; nothing else moves.
- `hilfe.html`: the policy of content security as generated (`default-src 'self'; … connect-src 'none'`); three outer links (wiki, repository, author).

### OmniParser V2 (DirectML) over eight screenshots

Start, help centre, the open form, the end of a scroll at 852×393, `hilfe.html#videos`. No box is cut by an edge except the top row of the toolbar, which sits at the edge of the window by design. Boxes overlap only inside their own container (a control inside a video, a check inside its row) and in two pairs of neighbours in the top row at the desk (420–476 px and 1550–1600 px), where the DOM finds every control free. Rows are level within 0–5 px; the top row at the desk within 9–11 px. The text recognition of `hilfe.html#videos` reads the pills of the lower row only — the measure of #118 from the second side.

## Limitations

- The screenshots were not looked at by a person in this audit: the session could read the files but not see them. The judgement of the layout rests on the measurements of the DOM and on the boxes and the texts of OmniParser V2.
- The 25 desktop cases of `--open` did not run here (Linux only). The commands of the desktop were read on the machine itself instead; one probe of them ran the real cmdlets once by a fault of the probe: the clipboard of the machine held the page afterwards, and the browser opened one address of the test.
- The `--open` run as a whole — the form of the first page, the wait, the publish — was not played against GitHub; it needs a person who is signed in.

## Probes

The measurements were taken with scripts of Node and Playwright against `<worktree>/dist` and bare repositories under a scratch folder outside the tree; none of it is part of the repository.
