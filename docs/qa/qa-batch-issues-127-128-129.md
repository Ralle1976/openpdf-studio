# QA batch: issues #127, #128 and #129

Base of the batch: `ede911b` (`main`). The audited merge of #129 is `f4efc68`
(PR #120), which carries the batch commit `6a16b45` of #71–#80.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #127 | A signature image the vault accepts — WebP, GIF, BMP, AVIF — or a PNG/JPEG that does not decode made `parseKeptSession` return `null`: `Keeper.freeze()` reported `unreadable: true` and the unsaved work of every open document was lost. `readSessionFile` threw `The session file was refused: record`. | The keeper writes a record its own reader refuses. The vault keeps a signature by its raster type alone (`RASTER_IMAGE_DATA_URL`, no decode); the boundary took the same six types by prefix but then required a decodable PNG/JPEG — and refused the whole record instead of the image. |
| #128 | A form value named `__proto__`, `constructor` or `prototype` was refused whole by the `DANGEROUS_KEYS` check. | The write target is `emptyFormValues()` (`Object.create(null)`), so the three names are plain own keys and cannot touch a prototype. The guard guarded against a path that does not exist, and a PDF field can carry each of the three names (#99 made every reader of form values prototype-safe). |
| #129 | `CHANGELOG.md` `[Unreleased]` named none of the three changes of the audited merge (action-subtype allowlist, Dependabot `npm`, worker CSP under `/assets/`), and five issues the merge fixed were still open. | Documentation and issue reconciliation of the merge were never done. |

### The same cliff, measured

A probe wrote a record through the real reducer (`keptSession`) and read it back
(`JSON.parse(JSON.stringify(record))` → `parseKeptSession`), before the fix:

| Work the studio wrote | Read as |
|---|---|
| form value named `__proto__`, `constructor`, `prototype` | refused whole |
| form value named with `Tab`, `LF` or `BEL` | refused whole |
| form value of 70,000 characters | refused whole |
| signature image: WebP; truncated PNG | refused whole |
| note of 70,000 characters; placed field name of 5,000 characters; bookmark title of 70,000 characters | refused whole — **still open**, tracked in #131 |
| form value named `toString`, `invoice.recipient`; note with a line break; placed field named with a tab; form value name of 5,000 characters | read |

## What was changed

- `src/core/keptRecord.ts`:
  - `parseFormValues` — a value is text or the record is not one the studio wrote (still refused). A name with a control character, a value past `MAX_TEXT_LENGTH` or a name past `MAX_FIELD_NAME_LENGTH` costs that value alone. The `DANGEROUS_KEYS` refusal is gone: the values are their own object without a prototype.
  - `imageDataUrl` — takes every raster type the vault takes. Past `MAX_IMAGE_DATA_URL_LENGTH` or a PNG/JPEG that fails `isValidRasterImageDataUrl` costs the image alone; the layer stays. A scheme that is no raster is still refused.
  - `parseFormTabOrder` — an entry with a control character is skipped like an overlong one.
  - The header names the rule: what the studio wrote outside its bounds costs the value or image, never the record.
- `src/core/keptParse.ts`: `DANGEROUS_KEYS` removed; `RASTER_IMAGE_DATA_URL` (the six types) and `EMBEDDABLE_IMAGE_DATA_URL` (PNG, JPEG) exported — one list for the vault and the boundary.
- `src/core/signatureVault.ts`: reads the shared `RASTER_IMAGE_DATA_URL` instead of its own copy. The acceptance of the vault is not narrowed (#109 is separate).
- `docs/SPEC_WALL.md` §2.13: the rule, and that the export embeds PNG and JPEG only.
- `docs/ACCEPTANCE_TESTS.md`: `AT-T63`.
- `tests/core/keep.test.ts`: the pinned #89 test now expects the image dropped and the record read.
- New `tests/core/keptRecordDegrade.test.ts` (6 tests) and `tests/state/keptBoundaryWorkflow.test.ts` (5 tests).
- `CHANGELOG.md`: entries for #127/#128, for #77/#79/#80/#76, and a `Changed` entry naming #71/#73/#74 as not whole fixes.

### The closed loop the new workflow test walks

1. A PDF with text fields named `__proto__`, `constructor`, `prototype` and
   `invoice.recipient` is read (`readForm`), opened, and every field is typed
   into (`doc/form/set`).
2. The keeper writes the record (`keptSession`); a reload reads it
   (`parseKeptSession`) — not `null`, four values of their own.
3. The session file carries it (`writeSessionFile` → `readSessionFile`).
4. The restore puts the work back (`applyKeptWork` → `session/restore`); the
   values are still an object without a prototype.
5. The export writes every value into its field; the exported PDF reads back
   all four.
6. The same for a signature placed by `signatureLayer` with a WebP, a truncated
   PNG and a corrupt JPEG: record, session file, restore and export all pass.
7. The keeper starts over a slot with two such documents: both come back, the
   notice does not say the record cannot be read, one commit (`AT-T63`).

## #129: reconciliation of the audited merge

- Closed with the merge commit `f4efc68` (PR #120) named: #77, #79, #80, #113,
  #116, and #76 (verified on the built page: the worker path stands in the
  `pdfjs` chunk, which `index.html` carries, so the smoke now reaches it).
- Left open on purpose, because the tree does not fix them whole:
  - #71 — the storage-event half is closed; the broadcast-channel half is not
    (`clear()` still posts `vault-sync`).
  - #74 — the hit area grew to 45 × 35 px; the touch rule asks 44 px in height.
  - #73 — the popover is still anchored `left: 0` (`toolbar.css`), only its rows
    changed.
  - #75 — a deployment matter, not a code fix.
  - #78 — the batch commit says "verified in place", but `FileAttachment` is
    named only in the optional sanitizer; the issue needs its own reproduction.
- #113 and #116 were described by the changelog's wiki entries without their
  numbers; the numbers are in the closing comments, not in a new entry.

## Evidence

- `npm run typecheck` / `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm test`: 250 test files, 1926 tests passed (baseline 248 / 1915).
- `npm run veto`: 87 of 87 checks green.
- `npm run privacy`: 14 of 14 checks green.
- `npm run proof`: "the pictures of the tree are the ones of this run" — no
  picture rewritten, nothing to restore. Looked at by eye: `kept-work.png`
  (desktop) and `mobile-workbench.png` (phone) of `docs/visual-proof/linux/`.
  No layout was changed in this batch.
- `npm run hygiene` (`node scripts/zero-leak-guard.mjs --worktree --history`):
  `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`, run over the tree with this
  file in it.
- `tests/config/acceptanceCoverage.test.ts`: `AT-T63` is named by a test.

## Noted, not changed

Tracked in #131, beside the three parsers above.
- `npm run docs:check-drift` exits 1: the videos 02–06 are stale
  (`watched_source_changed`), as before this batch (#126, #47).
- `src/core/signatureVault.ts` (904 lines), `tests/core/keep.test.ts` (633) and
  `src/core/keptRecord.ts` (450) are past the size the project asks of a file.
  This batch adds no logic to the first two; a split is its own change.
- A WebP/GIF/BMP/AVIF layer is kept and shown, but the export embeds PNG and
  JPEG only — whether the export report names such an image is not measured
  here.
