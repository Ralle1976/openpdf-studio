# Security Audit — 2026-12-29 (defensive, white-box)

- **Scope:** the trust boundary of the workbench as it stands on `main`: what a document can make the workbench do, what the workbench writes into a file and into the browser profile, what leaves the origin, and what the host sends. Defensive only: static review, the gates of the tree, reproductions inside the repository and read-only GET/HEAD requests against the public origin.
- **Baseline:** `main` at merge commit `35d29c8` (PR #69).
- **Date:** 2026-12-29
- **Method:** `npm audit`, `npm audit signatures`, `npm outdated`, `npm run lint`, `npm run build`, `npm test`, `npm run hygiene`; static review of the sandbox of the form scripts, the export path, the persistence of the browser profile, the workers, the help page, the build and CI configuration and the reference host configuration; four temporary probes inside the repository (removed after the run, no file of `src/` was changed); one loopback nginx that carries the blocks of the reference configuration; the live headers read from the public origin.

## 1. Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Unit & config tests | `npm test` | PASS | 233 files, 1,723 tests, 0 failed (353 s) |
| Typecheck | `npm run lint` | PASS | `tsc --noEmit` clean |
| Production build | `npm run build` | PASS | entry bundle 2.8 MB, a size warning only |
| Dependency audit | `npm audit`, `npm audit --omit=dev` | PASS | 0 vulnerabilities |
| Registry signatures | `npm audit signatures` | PASS | 135 of 135 packages verified, 52 with attestations |
| Zero-leak | `npm run hygiene` | PASS | worktree and history |
| Repository settings | API, read only | — | secret scanning, push protection and Dependabot security updates on; no code-scanning analysis |

Not run in this audit: `npm run privacy`, `npm run veto`, `npm run proof` and `npm run live:smoke`. The first three need a browser installation the auditing machine does not carry; the header half of the live smoke was reproduced read-only instead (§5), and its worker half cannot run at all today (#76).

## 2. What the Checklist Meets Here

The workbench has no server: there is no `401`, `403` or `429` to earn. The equivalents are a refused file, a refused record, a stopped script, a budget that holds and a store that stays empty.

| Area | Server equivalent | What stands here | Verdict |
| :--- | :--- | :--- | :--- |
| Auth, RBAC, tenant isolation | sessions, roles | no account, no upload; the boundary is the browser profile; tabs of the origin coordinate through a Web Lock and a `BroadcastChannel` ping whose payload is never read | n/a, by design |
| SQL injection | queries | none; IndexedDB object stores; every JSON read of the profile is parsed and validated (`parseSignatureVault`, the prototype-free map of the export counter) | clean |
| XSS | templates | no `innerHTML`, `dangerouslySetInnerHTML`, `eval` or `Function` in `src/` or `public/hilfe.js`; every `_blank` link carries `noopener noreferrer`; CSP in the page and in the help page | clean |
| SSRF | outbound requests | no request leaves the origin (`assetUrl` origin check, `connect-src 'self'`); language data is fetched by the page and handed to the worker | clean |
| Path traversal | file system | no File System Access API; `sanitizeDocumentName` replaces separators and control characters; the font middleware of the dev server refuses `..` | clean |
| CSRF | cookies, forms | no cookies, no endpoint; `form-action 'none'` | n/a |
| Rate limits | request budgets | steps, depth and wall clock of the sandbox; canvas budget; 200 MB door; start and page budget of the proof; comparison budget | clean |
| Security headers | HSTS, CSP, XFO, nosniff | page CSP in the meta tag and as a header; worker CSP on both worker scripts; measured live (§5) | clean live; reference defect #79, gate defect #76 |
| GDPR delete / archive | export and erasure of user data | keeping is opt-in and off by default; a start with the switch off discards what the profile holds; *Clear all* removes vault, counters, the password and the kept slot in one click | clean in design; the open #70-#73 track the vault reliabilities |

## 3. The Confirmed Findings

Six findings were confirmed by a reproduction or a measurement and filed as issues. No file of `src/` was changed.

| Issue | Area | Severity | One line |
| :--- | :--- | :--- | :--- |
| #75 | Deploy | Medium | The live build `b4c6103` (2026-12-22) predates the security batch #54-#63 and the vault fixes of PR #69: 28 commits behind `main`, the old export filter among them. |
| #76 | Headers | Low | The live smoke looks for the pdf.js worker in the entry bundle; the path stands in the `pdfjs` chunk, so the reader-worker CSP assertion is unreachable. |
| #77 | Export | Low | The action filter removes `/Launch` and `/JavaScript` only; `/SubmitForm`, `/ImportData`, `/GoToR`, `/GoToE`, `/Rendition`, `/Sound`, `/Movie` and five more survive, a string-typed `/S` among them. |
| #78 | Export | Low | Embedded files of `FileAttachment` annotations travel with every export; the export report names "attachments" only for catalogue-level names. |
| #79 | Headers | Low | In the reference nginx configuration `location ^~ /assets/` suppresses the regex location that adds the worker CSP. |
| #80 | CI | Low | `dependabot.yml` covers `github-actions` only; the npm tree has no update configuration. |

## 4. The Probes of This Audit

### 4.1 The sandbox of the form scripts — 48 scripts, no escape

Every script was parsed and run with the document budget of the host (250,000 steps, 250 ms). 29 were refused by the parser or by the member rules, 5 stopped at a limit, 14 ran — and every one of the 14 left a number, a string or nothing as the value of the field.

| Attempted | Answer of the sandbox |
| :--- | :--- |
| `this.constructor.constructor("return 1")()`, `new Function`, `Object.prototype`, `globalThis`, a function expression | refused before a statement ran |
| `event["constructor"]`, `event["get"]`, `event["host"]`, `event["call"]`, `Math["get"]`, `app["call"]`, the members of a lent function, of a user function, of a field | "no member … is offered here" |
| `event["\u0063onstructor"]` (an escaped name) | the same refusal: the member is checked as it stands at run time |
| `a["constructor"]`, `a["__proto__"]` on an array | read as a place of the array: `undefined` |
| writes to `a["__proto__"]`, `a["length"]`, `a[-1]`, `a[1.5]`, `Math["PI"]`, `this["getField"]`, the value of a field | "cannot be written in the sandbox" |
| `(1).toFixed(200)` (an error of the platform) | reported as a failure of the script, in one word |
| a loop that nests an array 4,900 deep; `util.printf("%,f", 1e308)` 6,000 times; a text that doubles in a loop | the step budget, after 11 to 36 ms |
| `util.printf("%999999d", 1)` then `concat` or `split("")` | the string limit, the array limit |

Two observations without an issue: a value that is a root or a field is handed out as its text (`"function"`, the name of the field), and `event["value"] = …` with brackets is refused while `event.value = …` is not — a gap of the subset, not of the boundary.

### 4.2 The actions a page carries into the export

One link per action type, exported and read back: `/Launch` and `/JavaScript` are gone; the twelve other types, the string-typed `/S`, the action array and the entry behind `/AA` are kept (#77).

### 4.3 Embedded files

A `FileAttachment` annotation on a page and a file at the level of the catalogue, exported: the page-level file is in the exported bytes, the catalogue-level file is not (#78).

### 4.4 The reference host configuration

The two location blocks of `docs/HOST_SECURITY_HEADERS.md`, in their documented order, on a loopback nginx 1.24: the worker path is served by the prefix block without a CSP; without the `^~` modifier the regex block answers with the worker CSP (#79).

### 4.5 The discovery of the reader worker

`extractReaderWorkerPath` on the entry bundle of a build of `main` and on the live entry bundle: `null`; on the `pdfjs` chunk of both: the path (#76).

## 5. The Live Origin, Read Only (2026-12-29)

| Resource | HSTS | nosniff | Referrer-Policy | CSP | Other |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/` | `max-age=31536000; includeSubDomains` | yes | `no-referrer` | the page policy and `frame-ancestors 'none'` | Permissions-Policy, `X-Frame-Options: DENY`, `Cache-Control: no-cache` |
| `/hilfe.html` | yes | yes | `no-referrer` | the same | Permissions-Policy, `X-Frame-Options: DENY` |
| `/ocr/engine/worker.min.js` | — | yes | — | `default-src 'none'; script-src 'self' 'wasm-unsafe-eval';` | immutable cache |
| `/assets/pdf.worker.min-<hash>.mjs` | — | yes | — | `default-src 'none'; script-src 'self' 'wasm-unsafe-eval';` | immutable cache |
| `http://` → `https://` | 301 | | | | |

The build the origin carries: version 0.23.0, sha `b4c6103`, built 2026-12-22 — an ancestor of `main`, 28 commits behind (#75).

## 6. The Negative Tests That Are Missing

| # | Behaviour that is unprotected today | The failing input | Where the test belongs |
| :--- | :--- | :--- | :--- |
| 1 | The live smoke never reaches the CSP of the reader worker (#76). | A built entry bundle that imports `./pdfjs-<hash>.js`: the worker must be found through that import, and a tree without a worker must fail by name. | `tests/config/privacyPolicy.test.ts` — today a synthetic string is handed to `extractReaderWorkerPath` |
| 2 | Twelve action types survive the export (#77). | `/SubmitForm` with an `/F` address, inside `/A`, an array and `/AA`; a `/S` written as a string; a subtype the fixture has never seen. | `tests/pdf/actionFixtures.ts`, `tests/pdf/actions.test.ts` |
| 3 | Embedded files of page annotations are never named (#78). | A page with a `FileAttachment`: the export report must name it; with the sanitizer on the stream must be gone. | `tests/pdf/exportReport.test.ts` (names "attachments" for the catalogue only) |
| 4 | Nothing holds the reference host configuration to its promise (#79). | A `^~` prefix that covers the worker path: the document must be refused. | `tests/config/privacyPolicy.test.ts` — reads the document for its directives since #58, not for its semantics |
| 5 | The npm tree has no update configuration (#80). | A `dependabot.yml` without the npm ecosystem must fail. | `tests/config/governanceAndDco.test.ts` |

The suite is strong where the boundary is sharp: the sandbox (`tests/core/formScript.test.ts`), the envelope of a session file, the record of a kept session, the seal, the canvas budget, the actions of a page for the two types it knows, the proof budgets, the keeping and the vault of signatures while the switch is off, the size of a file. `docs/qa/security-audit-negative-tests.md` lists them with their tests.

Of the twelve gaps that audit named, this one verified as closed: the percent-encoded address of a link (#60, read in the code), the comparison budget and the envelope (#61, #62 — `tests/core/pdfDiff.test.ts` and `tests/core/zipStore.test.ts` exist). Still open on this baseline, by the files of the tree: no test names `assetUrl`, the one barrier between the proof and a foreign host; `tests/pdf/sanitize.test.ts` holds its happy path alone; the IndexedDB layer of the kept slot has no test and `fake-indexeddb` is not a dependency (the word appears in one test file only, the vault store); and no test file of the header and footer, of the language data or of the gate of the signs exists under the names that audit proposed. They are carried over here rather than filed again.

## 7. What Was Checked and Found Clean

- **No sink of a script.** No `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `Function`, `document.write` or `srcdoc` in `src/` or in `public/hilfe.js`; the help page carries `connect-src 'none'` and toggles classes only.
- **The reader asks for no evaluation.** `pdfjs-dist` 6.5.438 (the current release) holds no `eval` and no `Function` constructor; `getDocument` is called with `data`, `password` and `standardFontDataUrl` only.
- **The engine of the writer is strict where it matters.** `PDFDocument.load` with `ignoreEncryption: false` and `updateMetadata: false` at every call; the export writes a fresh document and builds its form anew, so `/XFA` and the scripts of the source fields do not travel.
- **The addresses of links are an allowlist.** `isScriptAddress` keeps `http`, `https`, `mailto` and `ftp` and drops everything else, percent signs in the scheme included (the fix of #60).
- **The assets of the proof are pinned and verified.** `scripts/fetch-ocr-assets.mjs` pins the commit of the language data, verifies SHA-256, counts every patch of the worker file and stops when a line moved.
- **The pipeline is hardened.** Actions pinned by SHA, `permissions: contents: read`, `persist-credentials: false`, DCO and zero-leak gates, no `pull_request_target`.
- **The persistence is opt-in.** The switch is on only for the entry `on`; every write of the vault stands behind `canPersist()`; the export counter stores names only while the switch is on; the kept slot is swept at a start with the switch off and its orphan files are deleted inside the commit transaction.
- **The workers speak only to the page that made them.** The crop worker is a dedicated worker whose messages come from the page; the `BroadcastChannel` of the vault is used as a ping.
- **The inspection of a signature** walks at most eight hops of byte ranges through WebCrypto and asks no list.

## 8. Notes Without an Issue

- `style-src 'unsafe-inline'` stays in the page policy: the interface writes style attributes. Narrowing it would need a nonce or a hash per attribute.
- The live smoke does not assert `Permissions-Policy` and `Cross-Origin-Opener-Policy`, although the reference and the live host send them.
- `src/state/signatureVaultStore.ts` is 1,906 lines — far above the block of the file-size governance — and it is the module the open #70-#73 land in.
- `engines` asks for Node `^22.22.2`; the audit ran on 22.22.1 with a warning and every gate green.
