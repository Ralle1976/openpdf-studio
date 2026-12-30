# Security Audit — the Second Pass and its Seven Confirmed Findings (#92–#98)

- **Scope:** a defensive white-box audit of the trust boundary of the workbench — what a document can make the workbench do, and what the suite refuses to let it do. The workbench has no server, so there are no `401`, `403` or `429` to earn; the equivalents are a refused file, a refused record, a stopped script, a budget that holds and a store that stays empty. §2 answers what the suite already refuses, §3 names what it does not.
- **Baseline:** `main` at `cc7f316`.
- **Date:** 2026-12-30
- **Method:** static white-box review of `src/` against the trust boundary of `SECURITY.md`, with the changes since the first audit (`38cb92e`, the batch #54–#63) as the primary target; `npm audit` over the locked tree; the gates of the repository itself (`npm test`, `npm run typecheck`); and reproductions read out of the code, not run against a host. No request went to the live site, no scan left the machine, and no file of `src/` was changed.

## 1. Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Unit & config tests | `npm test` | PASS | 234 test files, 1,745 tests passed on the baseline |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Dependency audit | `npm audit` | PASS | 0 vulnerabilities in 169 dependencies (31 prod, 138 dev) |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | §5 |

## 2. What Was Checked and Found Clean

Each row is a control that was read, and the reason it holds. The rows marked *(first audit)* were already clean in `docs/qa/security-audit-negative-tests.md` and were re-read against the current tree.

| Area | What holds, and why | Where |
| :--- | :--- | :--- |
| Script sinks in the interface | No `dangerouslySetInnerHTML`, no `innerHTML`, no `outerHTML`, no `insertAdjacentHTML`, no `document.write`, no `eval`, no `new Function` anywhere in `src/`. The texts of a document are written as children of React, which escapes them. | grep over `src/` |
| The address of a link on the page | `pageLinks` reads `annotation.url`, and pdf.js fills that field only through `createValidAbsoluteUrl`, whose `_isValidProtocol` admits `http`, `https`, `ftp`, `mailto` and `tel` alone; anything else lands in `unsafeUrl`, which the workbench never reads. A `javascript:` or `data:` address therefore never reaches `href`. | `src/pdf/links.ts:48`, `src/ui/PageSheet.tsx:370`, `node_modules/pdfjs-dist/build/pdf.worker.mjs:360-371`, `:42144-42152` |
| The filter of the export actions | Every exported page passes `attachAnnotations`, in both branches of the page loop, and that is the single caller of `removeUnsafeActions`. The address check is an allow-list of four schemes and refuses a percent-encoded, malformed or unknown one. | `src/pdf/export.ts:355`, `:400`, `src/pdf/annotation.ts:136-142`, `src/pdf/actions.ts:18`, `:139-147` |
| XMP of a PDF/A export | `escapeXml` escapes `&`, `<`, `>`, `"` and `'` before a title, author, subject, keyword, producer or creator enters the packet, so a document cannot close a tag or open an entity. | `src/pdf/pdfaXmp.ts:10-17`, `:51-62` |
| The envelope of a session file | A 200 MB door stands in front of the read; the header length, the payload sum, the duplicate keys and the binding of every `doc.file` to a listed key are all refused before an engine sees a byte. | `src/state/openingActions.ts:52`, `src/core/sessionFile.ts:121-171` |
| The values of an imported record | `documentName` refuses `/`, `\`, control characters, `.`, `..` and more than 255 signs; `imageDataUrl` is restricted to `^data:image/(png\|jpe?g\|webp\|gif\|bmp\|avif);` with no control characters and is consumed only as `<img src>` and as an SVG `<image href>`, neither of which runs a script; `sizeBytes`, `active`, `sourceIndex` and `pageIndex` are non-negative integers. | `src/core/keptRecord.ts:74`, `:98-122`, `src/ui/BurnShape.tsx:45`, `src/ui/SignatureDialog.tsx:72` |
| The budget of the comparison | The identical prefix and suffix are trimmed before a table is allocated, the middle falls back to a linear greedy alignment above `DIFF_LCS_CELL_BUDGET`, and a page above `MAX_DIFF_LINES_PER_PAGE` is refused by name. The word table has a cell budget of its own. | `src/core/pdfDiff.ts:166-220`, `src/core/wordDiff.ts:54`, `:179`, `:240`, `:308-309` |
| The counter of the export names | The counts are read into an `Object.create(null)` map and read back with `hasOwnProperty`, so a file named `constructor.pdf` or `toString.pdf` answers a number; every write goes through `profile()`, which re-reads the switch. | `src/state/exportCounter.ts:45-60`, `:94-114` |
| The proof assets | `assetUrl` builds the address and throws when it leaves the origin; the language codes are a fixed constant; the assets themselves are pinned by SHA-256 at fetch time. | `src/pdf/ocr/assets.ts:8-17`, `src/pdf/ocr/tesseract.ts:39`, `scripts/fetch-ocr-assets.mjs:69-90` |
| The picture of an uploaded signature | The raster is bounded to 1,200 px on its longer side before a canvas is allocated, and the data URL is bounded before it is returned. | `src/ui/signatureImageClean.ts:24-25`, `:73-89`, `:188-190` |
| The workflows | Both workflows pin their actions by SHA, set `persist-credentials: false`, carry a `permissions: contents: read` block and a concurrency group. | `.github/workflows/ci.yml:7-23`, `.github/workflows/zero-leak-hygiene.yml:7-23` |
| The sandbox of the form script *(first audit)* | Every member table is read through `Object.hasOwn`; a host `get` returns only a member of the `Value` union; `writeMember` requires a host `set`, which exists on `event` alone; no getter, no `this`, no `arguments`, no `caller` and no real object is reachable from a script value. | `src/core/formScriptAst.ts:71-73`, `src/core/formScriptPlaces.ts:20-61`, `src/core/formScriptMembers.ts:87-114` |
| The step budget *(first audit)* | `tick` runs on every `execute`, every `evaluate`, every loop iteration and every `charge`; the loop has no uncounted path; the wall-clock deadline latches and is checked before every rule and every validation; the document-wide budget reaches the only production call site. | `src/core/formScriptRun.ts:242-247`, `src/core/formCalc.ts:224` |
| ReDoS in the number parse *(first audit, #51)* | `parseFormNumber` bounds the text at 128 signs before any regex runs, and the remaining regexes of the sandbox are anchored, sticky or disjoint. The fix is complete and not bypassable. | `src/core/formScriptBuiltins.ts:116-126`, `src/core/formScriptPrintf.ts:15`, `src/core/formScriptBuiltins.ts:138`, `:158`, `:191` |
| The size caps and the output bounds *(first audit)* | `joined`, `itemsText`, `emptyArray`, `newArray`, `setArrayPlace`, `split`, `concat` and the `printf` width and precision checks all refuse **before** building; an alert is bounded at 500 signs and 20 alerts, a message argument at 200, an issue detail at 1,000. | `src/core/formScriptValues.ts`, `src/core/formScriptLex.ts:44-68`, `src/core/formScriptHost.ts:24` |

## 3. The Negative Tests That Are Missing

Ranked by the risk of the behaviour they would guard. A row marked *filed* became an issue of this batch and is described in §4.

| # | Behaviour that is unprotected today | The failing input | Where the test belongs |
| :--- | :--- | :--- | :--- |
| 1 | **The guard that keeps the proof assets on the origin is untested.** `grep -rn "assetUrl" tests/` finds nothing. | `assetUrl('../engine/worker.min.js')` must throw, and a build whose `BASE_URL` points at another host must throw as well. | `tests/pdf/ocrAssets.test.ts` — *filed as #98* |
| 2 | **The floor of the language data has no direct test.** `MIN_LANGUAGE_BYTES` and the branch that refuses a `content-length` that lies are reached only in passing. | A response of exactly `MIN_LANGUAGE_BYTES - 1` bytes must be refused by name. | `tests/pdf/ocrLanguageData.test.ts` |
| 3 | **The gate of the signs has no test of its own.** `unicodeGate` is imported by no test file; it is reached only through the export. | A burn text that carries a sign no face has must refuse the export and write no file. | `tests/pdf/unicodeGate.test.ts` |
| 4 | **The refusal of the sanitiser is untested.** `stripHiddenLayerSpans` (`src/pdf/sanitize.ts:84-87`) throws when a content stream cannot be read, and the sanitiser is off by default (`src/state/initialState.ts:40`), so it is only ever exercised positively. | A page whose content stream is a `BT … Tj ET` without an `EMC`: the export must refuse by name and write no file. | `tests/pdf/sanitize.test.ts` |
| 5 | **The name of a document reaches the header of a page unbounded.** `normalizeHeaderFooter` clamps the size, the margin and the colour, but not the text of the slot. | A document named `invoice\nCONFIDENTIAL.pdf` with a `<<Filename>>` slot: the line break must not land in the written header. | `tests/core/headerFooter.test.ts` |
| 6 | **The shipped configuration of the vault store is never exercised.** Every test passes an explicit storage, which turns the IndexedDB branch off, and jsdom has no `indexedDB` global. | Keeping off: after a start, a save and a clear, no database and no key of the origin may exist. | `tests/state/signatureVaultStore.test.ts` — *filed as #93* |
| 7 | **The sandbox's refusals are asserted for `new Function` only.** No test names `document`, `window`, `globalThis`, `fetch` or `XMLHttpRequest`; none covers a computed bracket access to a prototype (`Math["constructor"]`), `arguments`, `caller` or `prototype`; none covers writing a member of a root; none covers `with`, `delete`, `in` or `instanceof`; none covers the `MOST_ALERTS` cap or the 129-sign bound of a number. | Each of those must be refused by name, with the script stopped. | `tests/core/formScript.test.ts` |
| 8 | **A script that writes another field's value is never run.** The suite compares the script as a string and asserts that a keystroke script is read; nothing asserts that it never executes. | `this.getField("x").value = 7` in a `/K` script: the value of `x` must not change. | `tests/pdf/formScripts.test.ts` |

## 4. The Confirmed Findings

Seven findings of this audit were confirmed by reading the code and filed as issues. No file of `src/` was changed.

| Issue | Area | Severity | One line |
| :--- | :--- | :--- | :--- |
| #92 | Sandbox | Medium | The names of a calculation circle are joined once per member, outside the step budget and the wall-clock deadline; a 20,000-field circle asks for ~2.8e9 character operations, and the pass repeats on every keystroke. |
| #93 | Privacy | Medium | *Clear all* can report `cleared` and print "Nothing is kept in this browser" while the signature-vault IndexedDB mirror survives; a blocked delete is never retried and `getPersistError()` has no caller. |
| #94 | Sandbox | Low | A field named `__proto__` or `constructor` hands `Object.prototype` or `Object` into the sandbox as `eventValue`, which breaks the `Value` union and the sandbox's own message path. |
| #95 | Sandbox | Low | The 64 KB bound of a form script is applied after its `/JS` stream is fully inflated, and the decoder of the library has no output cap. |
| #96 | Privacy | Low | `hasExportCounts()` reads and parses the export-count entry while the switch is off, before the keeper removes it. |
| #97 | Privacy | Low | *Clear all* leaves a non-`'on'` keeping entry and the locale entry behind, against the sentence it prints and against `SECURITY.md`. |
| #98 | Supply chain | Low | `assetUrl` — the only barrier that keeps the proof assets on the origin — is named by no test. |

## 5. Zero-Leak

`node scripts/zero-leak-guard.mjs --worktree` is green on the tree of this batch. The audit documents carry no absolute path, no private host name, no private address, no secret and no identifier of a runner; they name a file of the tree by its relative path and a commit by its short SHA.
