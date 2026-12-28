# Security Audit — the Negative Tests and the Confirmed Findings (#60–#63)

- **Scope:** a defensive white-box audit of the trust boundary of the workbench — what a document can make the workbench do, and what the suite refuses to let it do. The workbench has no server, so there are no `401`, `403` or `429` to earn; the equivalents are a refused file, a refused record, a stopped script, a budget that holds and a store that stays empty. §2 answers what the suite already refuses, §3 names what it does not.
- **Baseline:** `main` at merge commit `38cb92e` (PR #50).
- **Date:** 2026-12-28
- **Method:** static white-box review of `src/` against the trust boundary of `SECURITY.md`; `npm audit` over the locked tree; the gates of the repository itself (`npm run privacy`, `npm run veto`, `npm run hygiene`); reproductions inside the repository with the suite of the tree (`vitest`); one local browser probe with headless Chromium for the question of the content-security policy; and measurements of the two tables that grow with the square. No request went to the live site, no scan left the machine, and no file of `src/` was changed.

## 1. Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Unit & config tests | `npm test` | PASS | 231 test files, 1,643 tests passed on the baseline |
| Privacy & CSP probe | `npm run privacy` | PASS | 14/14 checks green, zero off-origin requests |
| Dependency audit | `npm audit` | PASS | 0 vulnerabilities in 169 dependencies (31 prod, 138 dev) |
| Zero-leak (worktree) | `node scripts/zero-leak-guard.mjs --worktree` | PASS | §5 |
| Typecheck | `npm run typecheck` | PASS | `tsc --noEmit` clean |
| Buyer veto walk | `npm run veto` | 85 of 86 | The one red check is the counter of the export over a reload; it reads no file of `docs/` and is red on the baseline as well (the audit of PR #42 recorded the same 85 of 86) |

## 2. What the Suite Already Refuses — a Clean Bill of Health

The suite is strong where the boundary is sharp. Each row below is a behaviour that is checked today, with the test that holds it.

| Area | What is refused today | Test |
| :--- | :--- | :--- |
| The sandbox of the form script | `eval`, `new Function`, `this.constructor`, an unknown root, a member above the roots, `__proto__`, `constructor`; an endless loop at the step budget; recursion at the call depth; a text or an array past its size | `tests/core/formScript.test.ts` (22 cases) |
| The source of the tree | no file of `src/` calls `eval` or `Function` | `tests/core/formScript.test.ts:115` |
| The envelope of a session file | all six faults: `short`, `word`, `version`, `header` (a length that lies, a header that is no JSON, a header that is no object, a name twice, a length that is negative), `record`, `files` | `tests/core/sessionFile.test.ts:109` |
| The record of a kept session | 38 refusals: a wrong version, an active page out of range, an empty list of documents, a bad enum, a negative size, a fractional source page, a turn that is not one of the four, a malformed crop, quad or stroke, an unknown kind of mark | `tests/core/keep.test.ts:128` |
| The seal of an export | a sealed export above 40 MB is refused by name, with the wait it would take, and nothing is written | `tests/pdf/seal.test.ts:126` |
| The cipher of a seal | AES-256 revision 6; the file does not open without the word; a wrong word and a missing word are told apart; the rights are written as asked | `tests/pdf/seal.test.ts:59`, `tests/pdf/password.test.ts:49` |
| The canvas | a page of 100,000 × 50,000 points, a poster of 14,400 × 14,400 and a strip of 100,000 × 10 are scaled down inside the budget of the browser | `tests/pdf/raster.test.ts:88` |
| The actions of a page | `/Launch`, `/JavaScript`, a chain that ends in a script, a chain that loops back on itself, the script of a field whose widgets lie on another page, `javascript:` and `data:` as an address; the source document is never written | `tests/pdf/actions.test.ts:24` |
| The proof of a picture | the budget of the engine and of a page, a cancellation before the page, the end of the worker, a language file that is not what it claims to be | `tests/pdf/ocrProof.test.ts:149`, `tests/pdf/tesseractClient.test.ts:180` |
| The keeping | nothing is kept while the entry is absent or says anything but `on`; the entry is taken away when the keeping is turned off; a store that cannot be read keeps nothing | `tests/state/keepSetting.test.ts:20` |
| The vault of signatures | a stale vault is discarded at the start while the keeping is off; a save stays in the memory of the tab; the local storage is untouched | `tests/state/privacyVaultAndCounter.test.tsx:30` |
| The counter of the names of the exports | nothing is written to the local storage while the keeping is off; `clearExportCounts` takes it away | `tests/state/privacyVaultAndCounter.test.tsx:30` |
| The size of a file | a file beyond 200 MB is refused by name before it is read | `tests/state/opening.test.ts:32` |

## 3. The Negative Tests That Are Missing

Ranked by the risk of the behaviour they would guard. A row marked *named in #55* is already part of an open issue and is listed here only to show where the gap stands.

| # | Behaviour that is unprotected today | The failing input | Where the test belongs |
| :--- | :--- | :--- | :--- |
| 1 | **The whole IndexedDB layer of the keeping is untested.** `grep -rn "indexedDB" tests/` finds nothing; `fake-indexeddb` is not a dependency. The sweep of the orphan files (`src/state/keepStore.ts:105`) — the mechanism that keeps a file from outliving its record — has no test. | The slot holds `file-0` and `file-1`; a record names only `file-0`; after the commit `file-1` must be gone. | `tests/state/keepStore.test.ts` (the web-lock half is covered there; the storage half is not) |
| 2 | **The address of a link is not checked for a scheme that runs as code.** `isScriptAddress` (`src/pdf/actions.ts:136`) reads the scheme as it is written; a percent escape is not decoded. | A link whose address is `java%73cript:app.alert(1)`: the action must be gone after the export. | `tests/pdf/actions.test.ts` — *named in #60* |
| 3 | **The table of the comparison has no budget.** `lcsMatches` (`src/core/pdfDiff.ts:99`) and the table of the words (`src/core/wordDiff.ts:179`) grow with the square of the lines. | Two pages of 5,000 lines each: the comparison must finish inside the time the workbench allows, or be refused by name. | `tests/core/pdfDiff.test.ts` (the file does not exist) — *named in #61* |
| 4 | **The envelope does not bind the record to its files.** The names the record uses are never checked against the names the envelope carries (`src/core/sessionFile.ts:151`). | A record that names one file for two documents: the envelope must be refused. | `tests/core/sessionFile.test.ts` — *named in #62* |
| 5 | **The database of the vault is never watched.** The promise of the store — nothing is written to `localStorage` or IndexedDB while the keeping is off — is proven for the local storage only; the IndexedDB half rests on code that no test names. | Keeping off: after a start, a save and a clear, the database must not exist. | `tests/state/signatureVaultStore.test.ts` — *named in #63* |
| 6 | **The guard that keeps the assets of the proof on the origin is untested.** `assetUrl` (`src/pdf/ocr/assets.ts:8`) refuses an address that leaves the origin — the one barrier between the engine of the proof and a foreign host. `grep -rn "assetUrl" tests/` finds nothing. | `assetUrl('../engine/worker.min.js')` must throw, and a build whose `BASE_URL` points to another host must throw as well. | `tests/pdf/ocrAssets.test.ts` (the file does not exist) |
| 7 | **The refusal of the sanitiser is untested.** `sanitize.ts:84` throws when a content stream cannot be read; `tests/pdf/sanitize.test.ts` holds one happy path, and the sanitiser is off by default (`src/state/initialState.ts:40`), so it is only ever exercised positively. | A page whose content stream is a `BT … Tj ET` without an `EMC`: the export must refuse by name and write no file. | `tests/pdf/sanitize.test.ts` (the file exists; the refusal cases do not) |
| 8 | **The name of a document reaches the header of a page unbounded.** `normalizeHeaderFooter` (`src/core/headerFooter.ts:78`) clamps the size, the margin and the colour, but not the text of the slot; the name of the file is the name the user gave it. | A document named `invoice\nCONFIDENTIAL.pdf` with a `<<Filename>>` slot: the line break must not land in the written header. | `tests/core/headerFooter.test.ts` (the file does not exist) |
| 9 | **The size of a kept file is not bounded.** `openKept` (`src/state/keepRestore.ts:89`) takes any file whose size is the one the record names; the record is read from the browser or from a session file, and `sizeBytes` is only checked for being a whole number that is not negative. | A record that names a file of 2 GiB: it must be refused by a budget. | `tests/state/keeperRestore.test.ts` (the file exists) |
| 10 | **The floor of the language data is tested only in passing.** `MIN_LANGUAGE_BYTES` and the branch that refuses a `content-length` that lies have no direct test (`src/pdf/ocr/languageData.ts:6`, `:51`). | A response of exactly `MIN_LANGUAGE_BYTES - 1` bytes must be refused by name. | `tests/pdf/ocrLanguageData.test.ts` (the file does not exist) |
| 11 | **The gate of the signs has no test of its own.** `unicodeGate` is imported by no test file; it is reached only through the export. | A burn text that carries a sign no face has must refuse the export and write no file. | `tests/pdf/unicodeGate.test.ts` (the file does not exist) |
| 12 | *named in #55* — the name of a document reaches the entries of a ZIP and the name of a download; the values of the record are not bounded; the counters read the members of `Object.prototype`; a session file of any size is read whole. | A record whose name carries `../`, a NUL or 10,000 characters; `nextExportCount('constructor.pdf')` must answer a number. | `tests/core/zipStore.test.ts` (the file does not exist) |

## 4. The Confirmed Findings

Four findings of this audit were confirmed by a reproduction inside the repository and filed as issues. No file of `src/` was changed.

| Issue | Area | Severity | One line |
| :--- | :--- | :--- | :--- |
| #60 | Export | Low | A script address whose scheme is percent-encoded survives the filter of the export. |
| #61 | Comparison | Medium | The table of the comparison grows with the square of the lines, with no budget; a page of 20,000 lines asks for 400 million cells. |
| #62 | Import | Low | The envelope of a session file does not bind the record to its files; one file may serve two documents. |
| #63 | Privacy | Low | The IndexedDB fallback of the vault of signatures is never called, and no test watches that layer. |

## 5. What Was Checked and Found Clean

- **No sink of a script in the interface.** No `dangerouslySetInnerHTML`, no `innerHTML`, no `eval`, no `new Function`, no `document.write` in `src/`. The texts of a document are written as children of React, which escapes them.
- **The page of the reader cannot run a script from a link.** The content-security policy of `index.html` refuses a script that is not of the origin, and a link of the workbench opens in a new context, where a browser does not run an address of the `javascript:` scheme. Measured in a local browser: no script ran, with the policy and without it.
- **The reader of the engine asks for no evaluation.** `pdfjs-dist` 6.5.438 holds no `eval` at all; the hardening flag of the older lines is gone.
- **The redaction refuses rather than guesses.** The walk of a content stream refuses what it does not follow (`src/pdf/redactWalk.ts:335`), and a refusal falls back to the picture of the page, which takes every pixel under the boxes away at once.
- **The seal of an export is a library, not a cipher of the tree.** The encryption is `PDFDocument.encrypt` of `@cantoo/pdf-lib`; the tree writes no cipher of its own.
- **The inspection of a signature asks no trust list and calls no signer trusted.** It checks the bytes, the signature and the chain of the certificates with WebCrypto, and it names the bytes a signature leaves outside its range (`src/core/signature.ts:216`).
- **The export writes a fresh document.** The catalogue of the source is not carried over, so the actions and the attachments of the source cannot travel into the file that is written; the actions of the pages are removed on their own (`src/pdf/actions.ts:45`).
- **The number of pages is not a lever.** The load of a file of 50,000 pages took 1.6 s and 157 MB; the cost grows with the size of the file, which the 200 MB door already bounds.
- **The dependencies are clean.** `npm audit` reports 0 vulnerabilities over the locked tree; the gate of the tree (`npm run privacy`) is green in 14 of 14 checks, with no request outside the origin.
