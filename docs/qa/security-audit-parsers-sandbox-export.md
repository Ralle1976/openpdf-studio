# Security Audit — Parsers, the Sandbox, the Export and the Verdicts (#161–#176)

- **Scope:** the second defensive white-box audit of the trust boundary of the workbench. The workbench has no server, so there is no `401`, `403` or `429` to earn; the equivalents are a refused file, a refused record, a stopped script, a budget that holds, a verdict that tells the truth and a store that stays empty. This pass reads the four places a hostile document reaches after the open: the parsers behind the redaction walk, the interpreter of the form scripts and the layers around it, the path of the export (with and without sanitize), and the inspection of the signatures.
- **Baseline:** `main` at merge commit `3ef2810` (PR #157).
- **Date:** 2027-01-02
- **Method:** static white-box review of `src/` against `SECURITY.md`, by three readers in parallel (the export and the sanitize, the parsers and the verdicts, the sandbox of the form scripts); `npm audit` over the locked tree; the gates of the repository; reproductions inside the repository with the suite of the tree (`vitest`), every temporary file deleted afterwards and nothing committed but this page; read-only HEAD requests against the live host for the headers and the cache policy (no body fetched, nothing changed); the settings and the rulesets of the repository read through the API. No scan left the machine, no offensive tool was used, and no file of `src/` was changed. Every finding below was reproduced by at least one reader, and every finding marked HIGH was reproduced again by the lead before it was filed.

## 1. Gate Summary

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Unit & config tests | `npm test` | 1 FAILED | 2,015 tests: 1,985 passed, 1 failed, 29 skipped on a Windows node. The failure is `AT-Y10` in `tests/config/bookViewProof.test.ts`: two renderings of `book-mixed.png` differ in 43 pixels ("the same way twice"). It fails the same way when the file runs alone, so it is not contention; it belongs to the family of #35 and #160. No file of `src/` was changed by this audit |
| Typecheck | `npm run lint` | PASS | `tsc --noEmit` clean |
| Build | `npm run build` | PASS | the chunk size warning of the engines only |
| Dependency audit | `npm audit` | PASS | 0 vulnerabilities in the locked tree |
| Zero-leak (worktree and history) | `npm run hygiene` | PASS | §7 |
| Sinks in the source | `grep` over `src/` | PASS | no `eval`, no `Function`, no `innerHTML`, no `RegExp` built from input |
| Docs drift | `npm run docs:check-drift` | PASS | all six videos in step |

The previous audit is `docs/qa/security-audit-negative-tests.md` (baseline `38cb92e`). Its named missing test — the sweep of the kept files in the browser slot — is still missing and is now #176.

## 2. What Was Checked and Found Clean

Each row is a behaviour that holds today, with the test or the reading that says so.

| Area | What holds | Where |
| :--- | :--- | :--- |
| The interpreter of the form scripts | no script text reaches `eval`, `Function`, `RegExp` or `setTimeout`; `constructor` refused at parse or at run in every form tried (`this`, `event`, `getField`, a string, `Array`, `Math`, `util.printf`, `app.alert`, computed access); no object literals, `new` is `Array` only; nesting 48, chains 48, 64 KB per script | `tests/core/formScript.test.ts` |
| Prototype pollution | form values live on objects without a prototype; output through `Object.fromEntries` and `Object.defineProperty`; a field named `__proto__` is harmless | `tests/core/formCalc.test.ts` |
| Single-step work in the sandbox | `replace` with `$'` stays lazy and `joined` refuses it; 2,000 tokens end as `RangeError: Invalid string length`, caught as `failure`; printf, numbers (128), split and concat bounded | `src/core/formScriptMembers.ts`, `formScriptHost.ts` |
| Decode cap of streams | applies at every filter stage (`ensureBuffer` of every decode stream is overridden); no predictor wrappers; `/F`-named streams and `/JS` arrays refused | `src/pdf/formScripts.ts`, `attachStreamCap` |
| Scripts are never written back | fields are recreated; no `/AA`, `/A`, `/CO` or `/XFA` is written; XFA is removed at load | `src/pdf/formWrite.ts:97-166` |
| The output catalog | no key is copied from the source; outlines and `/OCProperties` are rebuilt from the model of the app | `src/pdf/export.ts` |
| Actions of a page | page `/AA` and annotation `/A`, `/PA`, `/Next` stripped always; `/GoTo` and an allowlisted `/URI` only | `src/pdf/actions.ts`, `tests/pdf/actions.test.ts` |
| Numbers of a byte range | safe integers, not negative, inside the file; an odd count is not checked; appended bytes are reported; a later holding signature seals | `src/core/signature.ts` |
| Signed attributes | verified over the re-tagged SET; messageDigest compared with the digest of the range, so a transplant fails; the direct signature is sound; SHA-1 is marked weak; MD5, unknown digests and a missing WebCrypto give not checked | `src/pdf/signatureVerify.ts` |
| DER | definite lengths only, indefinite refused, long-form count 1 to 6 and bounded by the buffer, children walked iteratively | `src/pdf/der.ts` |
| No network in the signature modules | tokens are read from the file; no `fetch`, no `XMLHttpRequest` | `src/pdf/signature*.ts`, `src/pdf/timeStamp.ts` |
| The reader of content streams | every reader advances, bounded by the stream, with depth caps | `src/pdf/contentSyntax.ts` |
| Images | `data:` URLs of PNG and JPEG only, no SVG; a kept record refuses an SVG image whole; `MAX_IMAGE_DIMENSION` 1,000,000 | `src/core/imageDataUrl.ts:14-18` |
| Session envelope | magic, version, header length against the file size, JSON in try, entry shape, duplicate keys, payload past the end, the binding of record and files; size re-verified at restore | `src/core/sessionFile.ts:123-183` |
| Names of the ZIP entries | control characters, `\`, drive letters, `.` and `..` sanitised | `src/core/zipStore.ts:36-53` |
| Names of the downloads | every name carries a fixed suffix and derives from the validated name of the document; none from unvalidated content | `src/state/delivery.ts` |
| Links of a page | http, https and mailto only; control characters and a `%` in the scheme refused; `rel="noopener noreferrer"` | `src/pdf/links.ts`, `src/ui/PageSheet.tsx:371-381` |
| Live host | HTTP answers 301 to HTTPS; HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP; the page carries its CSP with `frame-ancestors 'none'`; every worker script carries the worker CSP | HEAD requests, §5 |

### The caps that hold, with their tests

| Where | Cap | Tests |
| :--- | :--- | :--- |
| `src/core/keptParse.ts:30-51` | document name 255, key 256, field name 4,096, text 65,536 (degrades to empty), SVG path 500,000, image data URL 5,000,000, strokes 1,000, points 20,000, coordinate 1,000,000, font size and stroke width 1,000, angle 360, control characters stripped | `tests/core/keptRecordCaps.test.ts`, `keptBoundary.test.ts`, `keptRecordDegrade.test.ts`, `keep.test.ts`, `tests/state/keptBoundaryWorkflow.test.ts`, `keptLongTextWorkflow.test.ts` |
| `src/core/keptRecord.ts` | outline depth; the document name is not `.` or `..`, carries no `/`, `\` or control character, at most 255 | `tests/core/outline.test.ts`, `tests/core/keptRecord.test.ts` |
| `src/state/keepRestore.ts:103` | the stored size must equal `sizeBytes` | `tests/state/keeperRestore.test.ts` |
| `src/pdf/cmap.ts:33`, `:36` | `MAX_USE_CMAP_DEPTH` 5, `MAX_CID` 0xffff | `tests/pdf/cmap.test.ts` |
| `src/pdf/canvasBudget.ts:16-17` | `MAX_PIXELS` 4096², `MAX_SIDE` 32767 (the budget of the pixels itself is #152 and #155) | the callers |

## 3. The Confirmed Findings

Sixteen issues were filed; none of them duplicates #144–#155, #78 or #75. "Lead" marks the findings the lead reproduced a second time before filing.

| Issue | Area | What happens | Root cause | Severity |
| :--- | :--- | :--- | :--- | :--- |
| #161 | redaction walk | the reader of an embedded CMap never returns on a literal string such as `/Registry (Adobe)`; the thread hangs and memory grows until the tab dies | `tokenize` (`src/pdf/cmap.ts:337-375`) loops on a token of length zero; no token cap and no size cap on this path | HIGH |
| #162 | signatures | a byte range that signs 20 bytes of the file shows the intact tone with no bytes outside | `outsideOf` (`src/core/signature.ts:216-225`) exempts the gap before the second span wherever it lies | HIGH |
| #163 | export | a kept button or signature widget carries its `/Parent` chain: the source AcroForm travels with the values of the fields of pages that were not exported | `widgetAnnotsOf` (`src/pdf/formRead.ts:336-347`) keeps the widget; the copier deletes only the `/Parent` of the page | HIGH |
| #164 | form scripts | scripts are read and parsed once per field on every read, with no cap on the fields and no budget on the parse | `readForm` (`src/pdf/formRead.ts:42-97`), `parseFields` (`src/core/formCalc.ts:144-161`) | HIGH |
| #172 | redaction walk | a negative width of a composite font moves the band off the glyph; the walk does not find the text under the box | `readWidths` (`src/pdf/cmap.ts:387-424`) and `/DW` (`src/pdf/redactGlyphs.ts:332`) have no sign check | HIGH if the walk confirms it; the mechanism stands at unit level |
| #165 | form scripts | a resolution that ran out of time is not kept, so every render pays the whole time budget again | `resolveForm` (`src/core/formCalc.ts:121-131`) skips the cache on a timeout, and a test asserts it as a feature | MEDIUM |
| #166 | form scripts | a `/JS` written as a plain string is neither capped nor shared; at 500,000 characters the read of the form ends with a `RangeError` | `textOfJavaScript` (`src/pdf/formScripts.ts:239-241`) takes a string as decoded | MEDIUM |
| #167 | export, sanitize | any reference from a copied page to the source catalog carries `/OpenAction`, the JavaScript name tree and the embedded files into the export, with sanitize on | the action pass strips four keys; sanitize cleans the catalog of the output only (`src/pdf/sanitize.ts:368-399`) | MEDIUM |
| #168 | sanitize | a `/Text` annotation with `/AF` keeps its file and its bytes; RichMedia, Sound, 3D and Screen annotations travel with their assets; the report counts nothing | the annotation pass looks for `/Subtype /FileAttachment` only (`src/pdf/sanitize.ts:420-422`) | MEDIUM |
| #169 | signatures | a time stamp response in the shape RFC 3161 prescribes is never checked; in the one shape accepted the time is not bound to the signature | the content type of the attributes (`src/pdf/signatureVerify.ts:209-213`); `.integrity` dropped (`src/pdf/timeStamp.ts:42-45`) | MEDIUM |
| #170 | signatures | every slot copies and digests its whole byte range at once, before the first `await`, with no cap on the slots | `signedBytes` and `Promise.all` (`src/pdf/signatureInspect.ts:70-79`, `:111`, `:189`) | MEDIUM |
| #171 | signatures | a certificate name in a UniversalString with a value that is no code point makes the whole inspection throw | `String.fromCodePoint(...points)` (`src/pdf/der.ts:198-207`) | LOW |
| #173 | export | the Markdown export writes the text of the document unescaped | `extractDocumentText` (`src/pdf/extractText.ts:61-84`) | LOW |
| #174 | host | the OCR worker, its cores and its language data are served as `public, immutable` for thirty days where the host document says one day and no immutable; the smoke asserts the cache policy of hashed assets only | §5 | LOW |
| #175 | CI | no static analysis gate: no code scanning, `npm audit` not a step | `.github/workflows/` | LOW |
| #176 | tests | the sweep of the kept files in the browser slot has no case | `BrowserSlot.commit` (`src/state/keepStore.ts:105-121`) | LOW; the missing test of both audits |

### What the lead reproduced

- **#161.** `readKeyword` on `(Adobe)` returns `{ end: 0 }` and `skipInsignificant` returns `0`: the loop of `tokenize` cannot end. The end-to-end run was made by a reader in a child with a heap cap; the cap ended it.
- **#162.** A seal with the range `[0 10 <n-10> 10]` over a file of about 17,100 bytes: `{ integrity: holds, signature: holds, chain: holds, outside: null }`.
- **#163.** One page exported, with the `/Parent` on the button field: the output holds `<< /FT /Tx /Kids [ 12 0 R ] /T <FEFF00730065...> /V <FEFF005300450043...> ... >>`, the field of the excluded page with its value; 2,198 bytes against 1,643 without the `/Parent`; the AcroForm of the output is empty.
- **#164.** 40 fields with one 49.5 KB script: 639 ms, and 595 ms again on a second read.
- **#165.** Three calls with the same arguments: 262, 265 and 250 ms.
- **#166.** A `/JS` string of 500,000 characters: `readForm` ends with `RangeError: Maximum call stack size exceeded`.
- **#167.** The page of the output carries `/Foo << /Type /Catalog ... /OpenAction << /S /Launch ... >> /Names << /EmbeddedFiles << /Names [ ... ] >> >> /AF [ ... ] >>`, the embedded stream decodes to its bytes, `attachmentsRemoved: 0` — with sanitize off and on.
- **#168.** The annotation of the output keeps `/AF` and the stream; the report counts `attachmentsRemoved: 0`. In the second case RichMedia, Screen, Sound, 3D and FileAttachment survive a default export, four of them with the asset bytes survive sanitize.
- **#169.** The standard shape: `imprint` and `stampToken` both `not checked / other content`. The swapped content: `checkCms` says `integrity: fails`, the view says `stampToken: holds` and a time of the year 2000.
- **#170.** Twelve slots: twelve calls whose `byteLength` is the file minus the `/Contents` hole.
- **#171.** `RangeError: Invalid code point 4294967295` out of `inspectSignatures`.
- **#172.** `readWidths` returns `-1000`; `covers` is false for a box over the glyph and true with `+1000`.
- **#173.** `# report.pdf`, `## Page 1`, then `<img src=x onerror=alert(1)>`, a fence, `<script>alert(1)</script>` and `# not a heading` verbatim.

## 4. The Negative Tests That Are Missing

| Area | The case that is missing | Issue |
| :--- | :--- | :--- |
| redaction walk | an embedded CMap with a literal string, for each stalling byte | #161 |
| redaction walk | a `/W` and a `/DW` that are not positive | #172 |
| signatures | a gap that is not the place of `/Contents`; a hole wider than `/Contents` | #162 |
| signatures | a time stamp response with signed attributes, in the standard shape and in the accepted one | #169 |
| signatures | N slots on one file, asserting the number of copies of the full size | #170 |
| signatures | a certificate name in a UniversalString with an invalid point | #171 |
| form scripts | many fields sharing one script; a parse that must end in `not run` | #164 |
| form scripts | a hostile script that times out, called three times | #165 |
| form scripts | a `/JS` and a `/T` written as a string beyond the cap | #166 |
| export | a kept widget with a `/Parent` chain: the excluded page and the redaction box, each with its control | #163 |
| export, sanitize | a reference from a page and from an annotation to the source catalog, with its control | #167 |
| sanitize | `/AF` on an annotation of another subtype; one case per media subtype | #168 |
| export | the hostile lines of a document in Markdown | #173 |
| host | the cache policy of an asset without a hash, asserted by the smoke | #174 |
| CI | `npm audit` and a code scanner as required checks | #175 |
| keeping | the sweep of `BrowserSlot.commit` against a real IndexedDB | #176 |

## 5. The Live Host and the Settings of the Repository

Read with HEAD requests only. The values of the headers are those of `docs/HOST_SECURITY_HEADERS.md`, with one exception: the OCR assets, which carry no hash in their name, answer `Cache-Control: public, immutable, max-age=2592000` and an `Expires` thirty days out, where the document says `public, max-age=86400`. The smoke (`scripts/live-smoke.mjs:155-160`) checks the cache policy of the hashed assets only. The `Server` header names the program and its version. Both are #174.

The live build named in `build-meta.json` is a build of 2026-12-31. It contains the security batch of #54–#63 and the fixes of #104–#106, and stands 16 commits behind `main` at this audit. The text of #75 (a build of 2026-12-22, 28 commits behind) describes an earlier state; the issue stands for the remaining distance only.

Read through the API, nothing changed:

| Setting | State |
| :--- | :--- |
| Ruleset of `main` (required checks) | `build-test-hygiene` and `zero-leak-guard` required; strict status checks; no force push; no bypass |
| Ruleset of pull requests | a pull request is required; no approval is required; the role of an administrator may bypass |
| Dependabot | alerts and security updates on |
| Secret scanning | on, with push protection |
| Code scanning | not configured (#175) |
| Workflows | actions pinned; `permissions: contents: read`; `persist-credentials: false` |

The governance relies on one maintainer: no pull request needs an approval, and the administrator may bypass the ruleset. That is a choice, named here so that it is a known one.

## 6. Notes That Did Not Become an Issue

Traced in the code, not reproduced, or below the bar of a finding of this audit:

- Only the first `SignerInfo` of a structure is checked (`src/pdf/signatureVerify.ts:201`, `src/pdf/timeStamp.ts:53`); a further one is ignored silently.
- The entry count of a ZIP is written as an unsigned 16-bit number (`src/core/zipStore.ts:118-119`), so it wraps above 65,535 entries. Output only.
- The count of `files[]` and the length of `key` in a session file have no cap and are bounded by the size of the header only (`src/core/sessionFile.ts:149-161`). The family of #144.
- `Date.UTC` maps a year below 100 to 1900 and up (`src/core/signature.ts:277`). Display of a validity only.
- `escapeXml` (`src/pdf/pdfaXmp.ts:10-13`) replaces `&` and `<`; the characters XML forbids inside a document are not filtered. The writer of PDF/A refuses them elsewhere.
- A title of an outline is trimmed but not capped (`src/pdf/outline.ts:41`).
- Carried by a default export and removed by sanitize: a page `/PieceInfo` with a JavaScript action dictionary, a page `/Metadata` stream. A JavaScript dictionary under a key other than `/A`, `/AA` and `/Next` on a kept widget travels, inert.
- `AT-Y10` fails on this Windows node in isolation (§1): a question of the stability of a picture, in the family of #35 and #160.

## 7. Hygiene of This Evidence

`npm run hygiene` (worktree and history) passes with this page in the tree. The page names no local path, no host name, no identifier of the machine that wrote it; the baseline is named by its merge commit and its pull request; the findings are named by their issues.
