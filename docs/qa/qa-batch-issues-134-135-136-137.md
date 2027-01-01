# QA batch: issues #134, #135, #136 and #137

Base of the audit: `8c49ee3`. The four issues were audited apart from each other on `ede911b`;
they were reproduced together on the base. They share no cause — a test that pinned a code and
not a cause, a guard without a rule, a search for scripts that read a destination as one, and a
chunk that carried fonts — and no fix touches a route of another.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #134 | The two cases that stand for "a repository address that carries a password is refused" passed with the refusal deleted from `scripts/wiki-publish/repository.mjs` and from `scripts/wiki-publish/desktop.mjs`: git was asked and failed on its own with the same `failed` status and the same exit code 1. Nothing asserted that git was never asked or that the password stood in no line. | The cases pinned a status and a code, not the cause. `NOT_FOUND` does not match the localized message of git, so no path told "refused before git" from "git was asked and failed". The refusal in the browser of the machine had no case at all. |
| #135 | `npm run hygiene` passed a commit message with a repository address that carried a user and a password before a host that exists; the fixture line that PR #130 had fixed by hand passed the history scan as well. | The `secret-*` rules key on names of secrets and on token shapes. None of them looked at the userinfo of a URL. |
| #136 | Since PR #120 the export strips a `/GoTo` link whose destination is written as a dictionary (`/S /XYZ /P …`, ISO 32000-1 Table 151); the same jump written as an array stays. Internal links of an imported file disappear silently. | `carriesScript` ran `isScriptAction` over every entry of an action but `/Next`. Since #120 that returns `true` for every subtype that is neither `/GoTo` nor `/URI` — and the `/S` of a destination names a fit (`/XYZ`, `/Fit`), not an action, so the destination read as a script. |
| #137 | The entry chunk carried the five packed faces as base64 data URLs: 2 818 kB raw and 1 690 kB gzip, four fifths of it fonts. On a phone on a line of 1.6 Mbit/s and 150 ms the first screen was usable after 12.5 s. | `src/pdf/unicodeFont.ts` imported the `?gzip` faces statically and was reached from the entry through `faces.ts`, `unicodeGate.ts`, `textEdits.ts` and `fieldBake.ts`. The application had no dynamic import. |

## What was changed

### The refusal of a password is pinned (#134)

- `scripts/wiki-publish/repository.mjs`: `passwordInAddress(address)` — whether an address names
  a user or a password before its host — is an export of its own; `validateRepositoryTarget`
  asks it where the inline comparison stood.
- `scripts/wiki-publish.mjs`: `wikiAddresses` refuses such an address with a word of its own,
  *repository address must not carry a password*, instead of the generic message. The message
  names the password and never the address.
- `tests/config/wikiHardening.test.ts` (AT-H24, in process) and `tests/config/wikiPublishLine.test.ts`
  (AT-H24, on the line): both set `GIT_TRACE2_EVENT` to a file in a room of their own. Git writes
  that file as soon as it runs, and it inherits the variable from the publisher — a file that was
  never written is a git that was never asked. Each test runs a control first, a clean address of a
  local bare repository, and sees the trace; then the refused address: status `failed` with the
  message that names the password, or exit code 1 with the `FAILED —` line of the manifest, the
  browser stub not run, the password in no line of the output, and no trace.
- `tests/config/wikiPublishCommand.test.ts`: `browserCommand` refuses the credentialed address on
  Windows and on Linux — the case the issue named as missing for `desktop.mjs`.
- `tests/config/wikiFirstPage.test.ts`: the credentialed address is one more address the first
  page of the wiki refuses (Linux).

### The zero-leak guard sees a password in an address (#135)

- `scripts/zero-leak-guard.mjs`: rule group 6, `credentials-in-url` — a scheme, `://`, a user
  that may be empty, a password, `@`, and a host that is not a reserved one (`example.com`,
  `example.net`, `example.org`, `example`, `invalid`, `test`, `localhost` and their subdomains:
  RFC 6761 names them, and that is where a sample of such an address is written — the fixtures of
  the publisher). `KNOWN_HISTORY_DIFF_EXCEPTIONS` exempts, by full SHA and by rule, the one commit
  of the published history that carried the fixture under a host that exists. The walk of the
  history read the added lines of every commit before; it only had no rule for the class.
- `tests/config/zeroLeakGuard.test.ts`: the file on disk (twice: with a user and with the
  password alone), the message of a commit, and a password committed and renamed to an example
  host afterwards — the history names the commit and the file, and never the password.
- `CONTRIBUTING.md`: the paragraph of the hygiene gate names the class.

### A jump stays however its place is written (#136)

- `src/pdf/actions.ts`: `carriesScript` does not read the `/D` of a `/GoTo` as an action, as it
  does not read `/Next`: a destination names its fit in `/S`, not an action. A `/Launch`, a
  `/JavaScript` or a script hidden in any other entry beside the destination still removes the
  whole action.
- `tests/pdf/actionFixtures.ts`: `place(context, page)` writes a destination as a dictionary; the
  chain link and the link under the cursor of `documentWithActions()` carry it beside the array
  form, so AT-X14 and AT-X15 ask both forms.
- `tests/pdf/actions.test.ts`: `Issue #136: AT-X14 …` — five links. Both forms stay with their
  fit and their page; a `/Launch` beside the place, a script action beside the place and a `/JS`
  beside the place go with the whole action.

### The faces travel in a chunk of their own (#137)

- `src/pdf/faces.ts` holds `needsUnicodeFont` and `unencodable` now — they ask the table of the
  families and `winAnsi`, not the bytes of a face — and imports `encodable` from `./winAnsi`
  instead of the module of the faces.
- `src/pdf/unicodeGate.ts` loads `./unicodeFont` through `import()`, once per export that needs a
  face. A chunk that does not arrive refuses with `PdfError('unsupported', …)`: *Loading the page
  anew mends it.* The gate returns before any face is loaded when the export is not PDF/A, draws
  no sign outside the standard fonts and writes no value into a field.
- `src/pdf/fieldBake.ts`, `src/pdf/textEdits.ts`: import `needsUnicodeFont` and `carriedFor` from
  `./faces`.
- `vite.config.ts`: the comment of `manualChunks` names the exception to the static imports.
- `tests/config/packedFaces.test.ts` (AT-U157): one chunk carries the five faces, it is not the
  entry, the page does not name it, the entry carries no data URL and no static import of the
  module of the faces, asks for the chunk with `import()`, and stays under 340 kB gzipped. The
  bundle the test builds is built with `NODE_ENV=production`, the way the workbench ships: a
  bundle built in the test environment keeps the development branches of its libraries and is a
  quarter heavier.
- `docs/SPEC_WALL.md` §2.6 and §8, `docs/ACCEPTANCE_TESTS.md` (AT-X14, AT-H02, AT-H13, AT-H24,
  AT-U06, AT-U157) and `CHANGELOG.md` say what changed.

## Evidence

Every new test fails on the base commit and passes on the fixed tree:

- **#136**: with the `/D` skipped no longer, 3 tests of `tests/pdf/actions.test.ts` fail — the new
  case, AT-X14 and AT-X15, since the fixture carries the dictionary form now. With it, 7 of 7 pass.
- **#134**: with both refusals deleted, 3 tests fail — the two AT-H24 cases and the case of
  `browserCommand`. Restored, all pass. The control runs of the AT-H24 cases see the trace for a
  clean address, so the detector is awake on the same input path.
- **#135**: the guard of the base commit passes a message with two credentialed addresses before a
  host that exists (`PASS (--commit-msg)`); the changed guard blocks it with two findings of
  `credentials-in-url`, and `npm run hygiene` passes over the worktree and the history. The guard
  refused its own first documentation draft — a `user:password@` literal before a host that is not
  reserved, in `CONTRIBUTING.md` and in the changelog — until the samples named a reserved host.
- **#137**: the AT-U157 test fails on the base tree (`expected true to be false`: the chunk that
  carries the faces is the entry) and passes on the fixed tree.

The bundle, built on this node, gzip as zlib measures it:

| chunk | before | after |
|---|---|---|
| `index-*.js` (entry) | 2 817.94 kB / 1 690.20 kB | 970.64 kB / 295.46 kB |
| `unicodeFont-*.js` (five faces, asked for late) | — | 1 849.77 kB / 1 391.80 kB |
| `pdf-lib-*.js` | 938.52 kB / 399.00 kB | unchanged |
| `pdfjs-*.js` | 443.07 kB / 132.14 kB | unchanged |

The first screen, on a local preview of the build: Chromium headless, a phone of 393 × 851, cache
off, throttled to 1.6 Mbit/s, 150 ms and CPU ×4, the median of three runs (6 592 / 6 482 /
6 247 ms after the change).

| | before | after |
|---|---|---|
| first screen usable (the open button present) | 13 557 ms | 6 482 ms |
| `DOMContentLoaded` / `load` | 12 496 ms / 12 496 ms | 5 409 ms / 5 410 ms |
| transferred before any document is opened (gzip) | 2 312.9 kB | 920.8 kB |
| decoded | 4 361.4 kB | 2 514.1 kB |
| opening the six-page sample afterwards | +4 370 ms | +4 628 ms |

The sample draws nothing outside the standard fonts, so the chunk of the faces is never asked for
in the run; the 258 ms between the two numbers of the sample are less than the spread of the
three runs of the first screen above.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Unit, PDF, UI & config proof suite | `npm test` | PASS (249 files, 1895 passed, 29 skipped — Linux-only cases, on a Windows node) |
| Zero-leak hygiene (worktree and history) | `npm run hygiene` | PASS |
| Buyer veto E2E walk | `npm run veto` | PASS (87 of 87 checks green, among them *the faces of the export come out of the bundle, and not from the network*) |
| Privacy probe (offline & storage) | `npm run privacy` | PASS (14 of 14 checks green) |
| Docs & video drift | `npm run docs:check-drift` | OK for the docs and the six videos |
| Visual proof | `npm run proof` | Ends with the code 1 on this node: all 23 pictures differ from the Windows baselines of the tree. The run of the base commit differs from the same baselines in the same 23 pictures with the same pixel counts, and the run of the changed tree against the run of the base commit shows 0 differences in all 23. The change moves no pixel; the baselines are not renewed from this node. |

The batch changes no layout, no word of the interface and no picture: the proof of the tree draws
the same 23 pictures at the desk, on a phone, on a tablet and in half a window with and without
the change.

## Left open

- A jump that survives the export names a page that is not the page of the page tree:
  `copyPDFPage` clones the leaf of a page for every copy, so the `/P` of a destination on one
  exported page points at a clone that stands nowhere. This is so for the array form as well and
  predates the batch; whether a reader follows such a jump was not measured.
- `src/pdf/exportLoss.ts` reads a destination as an array only: a jump to a page that is not
  exported, written as a dictionary, is not named in the report of the losses.
- `README.md` and `docs/RELEASE_CHECKLIST.md` name Chrome 80 and Firefox 113 for the unpacker of
  the faces, `docs/SPEC_WALL.md` §8 names Chrome 97 and Firefox 102.
- `vite.config.ts` and `tests/config/engineSplit.test.ts` name `docs/QA_GATE.md`, which the tree
  does not carry.
- `pdf-lib` and `pdfjs` are still named by the page at its load, by a documented decision that
  `engineSplit.test.ts` guards: 399 kB and 132 kB gzip that the first screen waits for. Loading
  them late, the second direction of #137, is a decision of its own.
- The case of `openInBrowser` that refuses a credentialed address runs on Linux only; it is
  skipped on a Windows node.
- `tests/config/wikiFirstPage.test.ts` reached 300 lines.
- The Windows baselines of the visual proof were recorded on another machine: the gate ends with
  the code 1 on this node before and after the change. Which machine records them is a decision
  of its own.
