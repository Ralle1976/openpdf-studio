# QA batch: issues #99 and #100

Base of the audit: `72b0296`.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #99 | Plain-object reads on `FormValues` (`values[field.name]`) returned inherited `Object.prototype` functions (e.g. `toString`, `constructor`, `valueOf`, `hasOwnProperty`) when a PDF field carried a prototype property name, causing a `TypeError` in `widgetCleared` (`value.trim is not a function`), copying inherited functions in `renameField`, and pushing inherited functions into `typedValues` and the PDF export/UI write paths. | `src/core/formLayout.ts:105`, `src/core/acroform.ts:296`, `src/core/typedValue.ts:39` — plus sibling reads in `src/pdf/formWrite.ts`, `src/pdf/formCreate.ts`, `src/ui/FormPanel.tsx`, `src/state/reducer.ts`, and `src/state/selectors.ts` — indexed plain `FormValues` records without an own-property check. In addition, `src/pdf/export.ts` assigned `values[name] = ''` when clearing redacted fields instead of defining an own property (`__proto__` safety). |
| #100 | A single-block `FlateDecode` `/JS` stream (e.g. 774 KB compressed expanding to 102 MB in one DEFLATE block) fully inflated inside `@cantoo/pdf-lib`'s `FlateStream.readBlock()` before `getBytes(MAX_SCRIPT_BYTES + 1)` could return, bypassing the 256 KB decode cap; chained filters (e.g. `[/FlateDecode /FlateDecode]`) also inflated inner stages inside the outer filter's constructor before any cap could apply. | `DecodeStream.getBytes(length)` calls `FlateStream.readBlock()`, which loops until end-of-block symbol `256` and grows its internal buffer via `ensureBuffer()` without an upper bound. |

## What was changed

- `src/core/acroform.ts` exports `ownFieldValue(values, name)` backed by `Object.prototype.hasOwnProperty.call` and uses it across `fieldValue`, `changedFields`, and `renameField`.
- `src/core/formLayout.ts` (`widgetCleared`) and `src/core/typedValue.ts` (`typedValues`) read `FormValues` exclusively through `ownFieldValue`.
- Sibling `FormValues` accessors in `src/pdf/formWrite.ts` (`fieldValue`), `src/pdf/formCreate.ts`, `src/ui/FormPanel.tsx`, `src/state/reducer.ts`, and `src/state/selectors.ts` (`sameValues`) now use `ownFieldValue`/`fieldValue`; `src/pdf/export.ts` clears hidden redacted fields with `Object.defineProperty`.
- `src/pdf/formScripts.ts` decodes `PDFRawStream` `/JS` streams one filter stage at a time (capped at 8 chained filters, preserving `entry.transform` decryption and `/DecodeParms`), attaching a hard `ensureBuffer` allocation ceiling (`stageLimit + 8 KiB` headroom for filter lookahead) and `readBlock` iteration guard before `readBlock()` executes. Any stream exceeding the decode budget aborts mid-block with `StreamLimitError` and returns the oversized sentinel (`MAX_SCRIPT_LENGTH + 1` characters) so `parseScript` reports the script-length issue without inflating the stream.

## Evidence

All new regression and end-to-end tests failed on the base commit (`72b0296`) and pass after the fix:

- `tests/core/formLayout.test.ts` — `widgetCleared` ignores inherited `Object.prototype` properties (`toString`, `constructor`, `valueOf`, `__proto__`) on source-checked checkboxes and still returns `true` when explicitly cleared via an own value.
- `tests/core/acroform.test.ts` — `renameField` does not copy inherited functions when renaming prototype-named fields with empty `FormValues`, while moving own entries normally.
- `tests/core/typedValue.test.ts` — `typedValues` omits untouched prototype-named checkbox and text fields instead of emitting inherited functions, and includes own edits.
- `tests/ui/pageFormLayer.test.tsx` — `PageFormLayer` and `FormPanel` render prototype-named (`toString`) checkboxes and placed fields cleanly without throwing or leaking functions.
- `tests/pdf/formScripts.test.ts` — proves mid-block abort on a truncated 2 MB single-block RFC 1951 `FlateDecode` stream, fast bounded abort on a complete 32 MB single-block `FlateDecode` stream, first-stage abort on a chained `[/FlateDecode /FlateDecode]` bomb, and intact decoding of legitimate `[/ASCIIHexDecode /FlateDecode]` chains.
- `tests/pdf/formPrototypeAndStreamGuard.test.ts` — closed-loop workflow loading a PDF with prototype-named AcroForm fields (`toString`, `constructor`, `valueOf`), a placed `hasOwnProperty` field, and an 8 MB single-block `FlateDecode` `/JS` stream through `readForm`, `resolveForm`, `widgetCleared`, `typedValues`, `reducer`/`isDirty`, and `exportPdf` round-trip verification.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Production build | `npm run build` | PASS |
| Full test suite | `npm test` | PASS (236 files, 1762 tests; plus verified `tests/ui/pageFormLayer.test.tsx` 5/5 after adding the `#99` UI case) |
| Zero-leak (worktree & history) | `npm run hygiene` | PASS |
| Docs & video drift | `npm run docs:check-drift -- --warn-only` | `Docs=OK`; videos 01–05 stale as at base commit |

No visual layout or styling changed; the existing browser proof suites run as part of `npm test`.
