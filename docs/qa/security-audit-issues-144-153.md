# Security Audit — the Trust Boundary of the Workbench, Second Pass (#144–#153)

- **Scope:** a defensive white-box audit of the trust boundary `SECURITY.md` draws: what a document can make the workbench do, what the export writes that the user did not ask for, what the browser profile keeps while the switch is off, and what a host must add beside the bundle. The workbench has no server, no account and no upload, so there is no authentication, no role model, no tenant isolation and no rate limit to audit — and no `401`, `403` or `429` to earn. Their equivalents here are a refused file, a refused record, a stopped script, a budget that holds and a store that stays empty.
- **Baseline:** `main` at merge commit `fcd4ec3` (PR #139).
- **Date:** 2027-01-01
- **Method:** static white-box review of `src/` against `SECURITY.md`; `npm audit` over the locked tree; the gates of the repository itself (`npm test`, `npm run typecheck`, `npm run hygiene`, `npm run privacy`); reading of the two worker pipelines, the persistence layer, the export path and the CI workflows. No request left the machine, no scan went to a foreign host, and no file of `src/` was changed.
- **Outcome:** ten confirmed findings, filed as #144–#153. The four findings of the first pass (#60–#63) were re-checked on this baseline and are closed in the code.

## 1. Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Unit & config tests | `npm test` | PASS | 256 test files, 1,986 tests passed |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Dependency audit | `npm audit` | PASS | 0 vulnerabilities in 169 dependencies (31 prod, 138 dev) |
| Zero-leak (worktree + history) | `npm run hygiene` | PASS | `scripts/zero-leak-guard.mjs --worktree --history` |
| Privacy & CSP probe | `npm run privacy` | PASS | 14 of 14 checks green; zero off-origin requests, no WebSocket, no service worker, no beacon |
| CI hardening | review of `.github/workflows/*.yml` | PASS | actions pinned by SHA, `permissions: contents: read`, `persist-credentials: false`, no `pull_request_target`, no secret in a workflow |

## 2. What Was Checked and Found Clean

- **No script sink in the interface.** No `dangerouslySetInnerHTML`, no `innerHTML`, no `outerHTML`, no `insertAdjacentHTML`, no `document.write`, no `eval` and no `new Function` in `src/`; the texts of a document are children of React, which escapes them.
- **A link of a page cannot run a script.** `sanitizeLinkUrl` (`src/pdf/links.ts:29-49`) rejects control characters before any parsing, rejects a `%` in the scheme, lowercases, allows `http:`, `https:` and `mailto:` only, and re-checks the protocol of the parsed address. It runs twice — in `pageLinks` and again at render (`src/ui/PageSheet.tsx:368`) — and the anchor opens with `rel="noopener noreferrer"`. No percent-decoding happens before the scheme check.
- **The export filter of the actions holds.** Everything whose `/S` is not `/GoTo` or `/URI` is removed on every written page, `/Next` chains are followed, and the scheme check of the export (`src/pdf/actions.ts:166-174`) rejects a percent-encoded scheme — the finding of #60 stays closed.
- **No catalogue of the source travels.** The output is a fresh document with `updateMetadata: false` and a copier that takes page nodes only, so `/OpenAction`, `/Names/JavaScript` and the source `/Info` cannot reach the written file.
- **The object walk cannot be turned into a loop.** `walk` (`src/pdf/walk.ts:17-43`) is iterative with a `seen` set; `sweepUnreachable` and `leadToPagesOfFile` inherit that.
- **The sandbox of the form script holds.** No `eval`, no `Function`, no member above the roots, no prototype walk, a step budget, a call depth, a size of text and arrays, a linear `util.printf` and a length cap on every text that leaves the sandbox — 24 cases in `tests/core/formScript.test.ts`. A platform error thrown by a built-in is caught and reported as a failure of the script (`src/core/formScriptRun.ts:160-165`).
- **A hostile `/JS` stream cannot inflate the tab.** `decodeRawStreamBounded` (`src/pdf/formScripts.ts:97-148`) caps every filter stage before it can allocate and refuses a chain of more than eight filters.
- **The reader asks for no evaluation.** `pdfjs-dist` 6.5.438 holds no `eval`; the one `new Function` of the vendored OCR worker is the webpack `globalThis` fallback inside a `try`, unreachable in a browser or a worker.
- **The OCR assets stay on the origin.** `assetUrl` (`src/pdf/ocr/assets.ts:8`) throws when the resolved address leaves the origin, the language codes are a constant list, and the patched worker names no CDN — `grep` over `public/ocr/engine` finds no host but the upstream comment.
- **No cross-origin path to the kept copy.** No `message` listener on the window, no `window.opener`, no `parent`, no `document.domain`; every `target="_blank"` carries `rel="noopener noreferrer"`.
- **A signature image cannot carry a script.** The vault and the kept record accept raster data URLs only — `data:image/svg+xml` is refused before storage — and an uploaded SVG file is re-encoded to a canvas PNG.
- **A password is kept nowhere.** The word that opens a sealed file lives in the request of the question and in the arguments of the opening; the export password lives in the state of the tab only. The probe proves that no store holds it.
- **The names that are written are sanitized.** `sanitizeDocumentName` (`src/core/keptRecord.ts:94-109`) strips control characters, turns slashes into underscores and caps the length; `sanitizeZipEntryName` (`src/core/zipStore.ts:36-53`) drops drive letters, `.`, `..` and empty segments. `tests/core/zipStore.test.ts:21-31` covers the traversal cases.
- **A session file is bound to its record.** `readSessionFile` refuses a record that names one file for two documents — the finding of #62 stays closed.
- **The comparison has a budget.** `MAX_DIFF_LINES_PER_PAGE` refuses a page of more than 10,000 lines by name — the finding of #61 stays closed.
- **The content-security policy of the page is strict where it matters.** The meta tag is the second element of `<head>`, `script-src` carries no `'unsafe-inline'` and no `'unsafe-eval'`, `object-src`, `base-uri` and `form-action` are `'none'`, and the build emits no inline script and no source map.

## 3. The Confirmed Findings

Every row was verified in the code at the named place before it was filed. No file of `src/` was changed.

| Issue | Area | Severity | One line |
| :--- | :--- | :--- | :--- |
| #144 | Record | Medium | The lists of a kept record have no count cap and no size cap before the parse; a hostile session file is parsed whole. |
| #145 | Sanitize | Medium | A hidden layer whose `BDC` operand is an inline dictionary is not stripped, and `/OCProperties` is dropped, so the hidden text is drawn. |
| #146 | Sanitize | Medium | An indirect `/F` or `/Subtype` reads as no entry: a hidden annotation is neither stripped nor counted, and a `FileAttachment` survives sanitize. |
| #147 | Export | Medium | Sanitize together with a PDF/A target writes the metadata of the source into `/Info` and XMP and reports nothing cleared. |
| #148 | Sanitize | Medium | An annotation hidden by a layer (`/OC` on the annotation) is never read, and dropping `/OCProperties` makes it visible. |
| #149 | Privacy | Low | Three deviations from "nothing is written while the switch is off": the locale entry, an empty IndexedDB database, a vault value read before it is deleted. |
| #150 | Host | Low | The workbench starts three worker scripts; the crop worker is named neither in `SECURITY.md` nor in the host document, and the smoke asserts two. |
| #151 | Export | Low | A long `/Next` chain and an oversized dictionary end the export of a hostile document with a platform error instead of a refusal. |
| #152 | Burn | Low | Black-ink export allocates a canvas from the decoded signature image with no budget. |
| #153 | Privacy | Low | A *Clear all* that races with the switch being thrown on again skips the sweep, and the kept copy stays. |

## 4. The Negative Tests That Are Still Missing

Ranked by the risk of the behaviour they would guard. Each belongs to the file named; none is filed as an issue, because the behaviour behind it is already covered by a finding above or is a defect rather than a security report.

| # | Behaviour that is unprotected today | Where the test belongs |
| :--- | :--- | :--- |
| 1 | An indirect `/F`, `/Subtype` and `/OC` on an annotation — the direct forms are covered, the indirect ones are not. | `tests/pdf/hiddenFlags.test.ts`, `tests/pdf/sanitize.test.ts` (#146, #148) |
| 2 | An inline `/OC` dictionary as the operand of `BDC`. | `tests/pdf/sanitize.test.ts` (#145) |
| 3 | `sanitize` together with `pdfa` — the combination is never exported in a test. | `tests/pdf/sanitize.test.ts` (#147) |
| 4 | A count cap on the lists of a kept record; `tests/core/keptRecordCaps.test.ts` covers the per-value caps only. | `tests/core/keptRecordCaps.test.ts` (#144) |
| 5 | "No write while the switch is off" for the locale entry and for the database itself; the probe counts records, not databases. | `tests/state/keepSetting.test.ts`, `scripts/privacy-probe/registers.mjs` (#149) |
| 6 | `sanitizeNextChain` and the spread of `walk`; neither function has a test of its own. | `tests/pdf/sanitize.test.ts`, `tests/pdf/sweep.test.ts` (#151) |
| 7 | A pixel budget for a signature canvas; `tests/core/imageDataUrl.test.ts` covers the structure, not the size. | `tests/core/imageDataUrl.test.ts` (#152) |
| 8 | A *Clear all* that races with the switch; the four outcomes are covered, the race is not. | `tests/state/keeperClearAll.test.ts` (#153) |
| 9 | The worker CSP of the third worker script, and the `Permissions-Policy` and `Cross-Origin-Opener-Policy` headers the host document sets and the smoke never asserts. | `tests/config/liveSmoke.test.ts` (#150) |
| 10 | The table of the language data floor and the refusal of a `content-length` that lies — covered only in passing. | `tests/pdf/ocrAssets.test.ts` |
| 11 | `unicodeGate` is imported by no test file; it is reached only through the export. | a new `tests/pdf/unicodeGate.test.ts` |
| 12 | The name of a document reaches the header and footer slot unbounded; `normalizeHeaderFooter` clamps the size, the margin and the colour, not the text of the slot. | a new `tests/core/headerFooter.test.ts` |

## 5. Observations That Are Not Security Reports

Found while reading, verified in the code, and left to the ordinary issue flow:

- **A PDF/A XMP packet can be written as invalid XML.** `escapeXml` (`src/pdf/pdfaXmp.ts:10-17`) escapes the five XML specials; `normalizeMetadata` (`src/core/metadata.ts:83-85`) collapses whitespace but leaves the C0 controls XML 1.0 forbids, and the values come from the `/Info` of the opened document. XML *injection* is prevented; the packet is merely not well-formed.
- **A bookmark title is written unbounded.** `src/pdf/outline.ts:41` trims the title of the document and caps the depth (`src/core/outline.ts:12`), not the length; `src/pdf/writeOutlines.ts:34` writes it as a hex string, four bytes per character. A sanitized export writes no outline.
- **The allowlist of the sanitiser is looser than the filter of the export.** `SAFE_ACTION_TYPES` (`src/pdf/sanitize.ts:224`) lists `Named`, while `src/pdf/actions.ts:111-112` removes it. Unreachable today, because the export filter runs first on every page-reachable dictionary; it becomes reachable the day a writer attaches an action after `attachAnnotations`.
- **An action dictionary inside a `/D` array stays in the file.** `carriesScript` (`src/pdf/actions.ts:130-141`) skips the non-dictionary entries of an array, so a script dictionary written as an element of a destination array is not removed. Readers treat `/D` elements as destination components, so it does not run — but the text is in a "sanitized" file.
- **Resource-level metadata survives sanitize.** `PRIVATE_PAGE_KEYS` (`src/pdf/sanitize.ts:40-51`) covers the page, and nothing walks the resource dictionaries, so a `/Metadata` or `/PieceInfo` on a Form XObject, an image or a font descriptor is copied verbatim.
- **The ZIP writer does not de-duplicate.** Two entries that sanitize to the same name are both written (`src/core/zipStore.ts:64-110`); the names are never document-derived, so the effect is a silent overwrite on extraction.
