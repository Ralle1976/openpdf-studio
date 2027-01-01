# Security Policy

## The trust boundary

OpenPDF Studio runs entirely in the browser tab. A document is read from the
disk of the machine it runs on, held in memory, and written back to the disk of
that same machine. There is no server, no account, no upload and no telemetry:
after the bundle is loaded the code makes no request to a host outside its own
origin, and a test proves it (`AT-U06`). What it asks of its own origin is the
worker of the reader when the first document opens and, when a proof of a
picture runs, the worker that cuts the picture out of the page and the worker,
the core and the language data of the proof — files of the same tree, the engine
named in `public/ocr/NOTICE.md`.

That makes the trust boundary the machine the workbench runs on. A document you
open is a document you can edit — including its redactions, its signatures and
its properties. Two rules follow from it:

- The tool protects the *file*, not the *reader*. A redaction removes the text
  under a box from the exported file; it does not remove it from the file that
  was opened. Keep the original.
- The tool trusts the machine it runs on. It does not defend against a hostile
  operating system, a hostile browser extension or a hostile PDF that exploits
  the rendering engine.

Since v0.5 a document that carries unsaved work is also **kept in the browser
profile**: a copy of its file and a record of the work are written to the storage
of this site in the browser. Nothing leaves the machine, but the copy outlives
the tab and it is not encrypted. It goes away when the last unsaved document is
exported, closed or discarded, or when the site data of the browser is cleared. Until
then everybody who can read the browser profile can read it — a redaction that
was not exported included.

Since v0.6 a switch turns the keeping off: *Keep unsaved work in this browser*,
on the first screen and at the end of the inspector. Since the same version the
keeping is **opt-in**: a first visitor of the browser stores nothing of a
document, and the switch stands as off until it is thrown on. While it is off nothing is
written — not the choice of a language, and no empty database of the store is made — and
the copies in the profile, the one in the signature vault among them, are discarded
without being read — when the switch is thrown, and at every start that finds it off. A record that an older version of
the studio left behind is thrown away at the start instead of being brought back.
The switch stands in the local storage of this site and outlives a reload; a tab
with unsaved work then asks before it is left, and a reload loses the work. On a
browser profile that others can read, leave the keeping off and export to save.
*Clear all* — in the toolbar, where a document is open or the browser holds a
kept copy — closes every document, discards the copy and the entry of the switch
at one click, and says so on the first screen.

Since v0.22 a form may carry **calculation and validation scripts**. They are
not handed to the engine of the browser: the workbench reads them with a
parser and an interpreter of its own, which know a subset of the language and
refuse the rest before a statement runs — no `eval`, no `Function`, no member
above the roots the sandbox offers, and no way to the page, the network or the
file system. A run stops at a budget of steps, a depth of calls and a size of
text and arrays; a whole form resolution also stops at a document-wide budget
of steps and a wall-clock deadline, number parsing runs in linear time with a
length bound, and every text that leaves the sandbox (alerts, error arguments
and issue details) is bounded in length. A field whose script stopped keeps
its value (§11.1 of `docs/SPEC_WALL.md`; a test proves that no file of `src`
calls `eval` or `Function`).

Since the same version the workbench **inspects the signatures** a document
carries. It hashes the bytes the byte range names and verifies the signature
with the public key of a certificate in the file, both through WebCrypto. It
asks no trust list and no revocation list — no request leaves the machine — and
it never calls a signer *trusted*: a check ends in *intact*, *broken* or *not
checked*, with its reason beside the word.

## Supported versions

| Version | Supported |
| :--- | :--- |
| 0.23.x | yes |
| < 0.23 | no |

Only the current minor release receives fixes. A report against an older
version is still welcome, but it will not be patched.

## The content-security policy

The page carries a `Content-Security-Policy` in its own HTML, so the rule
holds wherever the bundle is served — the built file needs no header from the
host. The policy allows only what the workbench does: scripts, styles, fonts,
images and requests of its own origin (`default-src 'self'`), the WebAssembly
of the PDF engines (`'wasm-unsafe-eval'`, no `eval` of scripts), inline style
attributes of the interface, blob and data resources the engines render from,
and the worker the reader starts from its own origin. Plugins, base URLs and
form submissions are refused outright, and nothing may embed the workbench
that the host does not allow — `frame-ancestors` is a header's directive and
cannot travel in the meta tag, so a host that serves the bundle to the public
adds it (`frame-ancestors 'none'`) beside its TLS.

**A worker is not under the policy of its page.** The policy in the meta tag
governs the page. A worker started from a script of the origin carries the
policy of the *response* that delivered that script — and a plain file answer
carries none, as was measured against the built bundle: a fetch and an
`importScripts` to another host ran inside the worker. The workbench starts
three such workers: the reader's, the proof's, and the one that cuts the
picture of a page out before the proof reads it — the studio's own, built from
`src/workers/ocrCrop.worker.ts`, which asks for nothing and answers with the
picture it cut. All three are built from sources that name no other host
(`AT-U06`); the proof speaks to its engine through the
worker file of its own origin only (`AT-V05`). That file is the library's own,
corrected in three places by `scripts/fetch-ocr-assets.mjs`: it hands the bytes
of a language entry to the start of the engine where it must hand the code, and
the two addresses a start without its core or its language data falls back to —
a public CDN upstream — are a path beside the worker where nothing lies. Every
match is counted, so a line that moved in a new build stops the script instead
of slipping through. A proof that was handed nothing says what it did not find;
the client of the proof names every file. A host that serves the bundle
to the public closes the gap with a header on the worker scripts. Measured with

    Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'

on every worker script, the workbench wrote its files, the proof included: the
proof run of the probe was held against the bundle served with the whole
header set of the reference host. Without `'wasm-unsafe-eval'` in that header
the engine of the proof never starts, and the export refuses with a word about
the 30 seconds it waited.

The studio stands as a demo at <https://openpdf.ralle1976.cloud/>. The
reference nginx configuration lives in
[`docs/HOST_SECURITY_HEADERS.md`](docs/HOST_SECURITY_HEADERS.md): it carries
the page policy beside its TLS — `frame-ancestors 'none'` among its
directives —, a `Permissions-Policy` that closes the camera, the microphone
and the location of the machine to the page, a `Cross-Origin-Opener-Policy:
same-origin` that cuts the window off from other origins, and the measured
header on every worker script, so the reader, the cut and the proof are held
to their own origin. The smoke of a live target (`npm run live:smoke --
<address>`) reads the target the way a buyer does, asserts these headers on
the root page, reads every bundle the page names and asserts the worker CSP on
every worker script a bundle names — a worker a build adds is covered without
the smoke being told —, and asserts the HTTP-to-HTTPS redirect; it names the
build the target carries beside the build of this tree, and changes nothing
on the target.

The probe (`npm run privacy`) drives the built bundle and holds the policy
against the browser: every request of the work stays on the origin the page
came from, no WebSocket opens, no service worker registers, no beacon is sent
(`scripts/privacy-probe.mjs`).

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories for `Ralle1976` instead of opening a public issue.

Include:
- Affected component and version/commit
- Minimal reproduction steps
- Impact assessment

We will acknowledge receipt and coordinate a fix before public disclosure.

## What is not a security report

These belong in an issue, and they are handled faster there:

- A defect in the behaviour of the workbench
- A document that is refused, misread or written incorrectly
- A missing feature
- A concern about the privacy of the document you opened

## What counts as a vulnerability

- Code that reaches the network without the user asking for it
- A path that lets a document escape the folder it was opened from
- An injection into the exported file that the tool did not intend
- A defect that lets a document read or write beyond the file it was given
- A kept copy of a document that outlives the documents it belongs to, or that
  another site of the browser can read
- A copy of a document that is written, or left in the profile, while the
  keeping is turned off

## The dependencies

The workbench builds on `pdfjs-dist` (Apache-2.0), `@cantoo/pdf-lib` (MIT),
the `@fontsource/*` fonts (OFL-1.1) and `tesseract.js` (Apache-2.0) with its
core and language data (Apache-2.0). The engine of the proof travels as files
of the origin and not inside the bundle; `public/ocr/NOTICE.md` names every
file. A vulnerability in one of them is reported upstream first; report it here
as well so that the dependency can be pinned or replaced.
