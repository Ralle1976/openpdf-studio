# QA batch: issues #101, #102 and #103

Base of the audit: `72b0296` (the tree of the QA batch of #92–#98).

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #101 | A field of a PDF may be named `__proto__`, `constructor` or `toString`. Read on a plain object, such a name hands out a member of `Object.prototype` instead of the value of the field: a placed field threw on the way out, an unedited field was dropped from the export, and the undo of the panel compared two members of the prototype. | The values of a form were read as `values[field.name]` and copied as `{ ...values }` — plain objects that inherit from `Object.prototype`. |
| #101 (the way out) | The redaction blanking of the export wrote into a plain object: `values['__proto__'] = ''` calls the setter of the prototype and is dropped without a word. The field kept the value of the file, and the export wrote it blank only because the write threw and the reader was asked to draw the field itself. | The copy of the values in `src/pdf/export.ts` was a plain object; the guard that reads the value of a field was missing beside it. |
| #102 | *Clear all* waited forever when another tab held the `openpdf-studio-vault` database open. The promise of the clearing never settled, the documents never closed and the workbench stood still until the other tab let go. | A delete request that was still alive was followed by a second one. The browser queues the second request behind the first, and a queued request is never told that it is blocked — the wait for it never ended. |
| #103 | A clearing of the vault that failed was never tried again: the next *focus* set the state to "cleared" and every later focus returned early. The copy stayed in the browser although the word on the first screen promised that it would go. | The keeper held one flag for the copy in the slot and for the copy in the vault; the sweep of the slot set it, so the vault was never asked again. |
| #103 (the button) | The button *Clear all* disappeared as soon as a clearing failed, so the user had no way to try again by hand. | The button was shown only when something was open; a copy that could not be discarded is nothing that is open. |
| #103 (the dead export) | `clearStoredLocale()` was exported and called by nobody, while the keeper removed the locale entry with its own copy of the line. | A helper that was written for one caller and never wired to it. |

## What was changed

### The values of a form (#101)

- `src/core/formValues.ts` (new) carries the values of a form: `emptyFormValues()`,
  `cloneFormValues()`, `ownFormValue()`. The values live on objects that inherit nothing from
  `Object.prototype`, so a field named `__proto__` is a name and a value and never a member of the
  prototype.
- `src/core/acroform.ts` reads, writes, drops and renames the values through the helpers. The
  `FormValues` type moved with them; `acroform.ts` re-exports it, so every other reader of the
  type keeps its import.
- `src/core/typedValue.ts`, `src/core/formLayout.ts`, `src/core/formCalc.ts`,
  `src/pdf/formWrite.ts`, `src/pdf/formCreate.ts`, `src/ui/FormPanel.tsx`, `src/state/reducer.ts`
  and `src/state/selectors.ts` read the value of a field through `ownFormValue()`.
- `src/pdf/export.ts` copies the values of the export onto an object that inherits nothing
  before the redaction blanking writes into it. A field named `__proto__` under a redaction box
  now carries its own blank value, and the export writes the field blank instead of asking the
  reader to draw it.
- `src/state/opening.ts`, `src/state/document.ts`, `src/state/keepRecord.ts` and
  `src/core/keptRecord.ts` keep the values of a document on objects that inherit nothing.

The two reads of #99 (`src/core/formLayout.ts` and `src/core/typedValue.ts`) are covered by the
same helper; the issue itself is not closed by this batch.

### The way out of the browser (#102, #103)

- `src/state/signatureVaultStore.ts` never follows a delete request that is still alive with a
  second one: it waits for the first one instead, and the wait of a request the browser never
  tells anything about is bounded. The queue of the tab cannot wedge any more.
- `src/state/keeper.ts` holds the copy of the slot and the copy of the vault apart. A clearing
  that failed is remembered, and the copy in the vault is tried again when the tab comes back
  into view. A start that finds the keeping off tries the same way. One clearing of the vault
  runs at a time: a second one waits for the first.
- `src/state/actions.ts` asks the keeper for the sweep of the browser alone. A second clearing
  of the vault would have queued a second delete request behind the first one.
- `src/ui/Workbench.tsx` keeps the button *Clear all* where the user can reach it while the
  browser still holds a copy that could not be discarded, and the word of a failed clearing
  stands until the copy in the vault is gone.
- `src/state/keeper.ts` calls `clearStoredLocale()` of `src/ui/locale.tsx` instead of holding a
  copy of the line.

## Evidence

Unit and integration tests (`npx vitest run`): 239 files, 1772 tests, all green. The new tests
fail on the code of the base commit and pass on the fixed code:

- `tests/core/formPrototypeNames.test.ts` — a field named `__proto__`, `constructor` or
  `toString` carries its own value; the values are written, dropped and renamed as values; the
  prototype of the values stays untouched.
- `tests/pdf/formPrototypeNames.test.ts` — a field under a redaction box exports blank and does
  not ask the reader to draw it; a field that carries such a name exports with the value it has;
  a field the workbench placed under such a name exports without throwing.
- `tests/state/vaultClearRetry.test.ts` — a clearing that meets a blocked delete settles instead
  of waiting forever, and the browser is asked for one delete request only; a second clearing
  while the delete is blocked settles too; a clearing that failed is tried again when the tab
  comes back into view, and the copy goes with it; a start that finds the keeping off tries to
  discard the copy in the vault.
- `tests/ui/clearAllVault.test.tsx` — the button *Clear all* stays where the user can reach it
  after a sweep that failed, and it goes away again once the browser holds nothing.

`tests/state/signatureVaultHarness.ts` models the queue of the delete requests of the browser:
a request that waits behind a blocked one is told nothing until the queue is free.

The proof of the tree (`npm run proof`) writes the same pictures with and without the change: 23
pictures at the desk, on a phone, on a tablet and in half a window, 0 visible pixels of
difference in each of them. OmniParser V2 (DirectML) reads the toolbar of the picture of the
desk and of the phone: the button *Clear all* stands in the toolbar, no two boxes of the toolbar
stand on each other, no box leaves the window, and every button of the phone is at least 44
points wide and high.

Type check (`npx tsc --noEmit`), build (`npm run build`) and the zero-leak gate
(`npm run hygiene`) are green.

## Left open

- `src/pdf/export.ts` (741 lines), `src/state/signatureVaultStore.ts` (2056 lines),
  `src/state/keeper.ts` (530 lines) and `src/ui/Workbench.tsx` (565 lines) stand over the limit
  of 500 lines the code guard names. The split of these files is a change of their own and does
  not belong to a batch of three defects.
- The values of a kept record refuse the names `__proto__`, `constructor` and `prototype` whole
  (`src/core/keptRecord.ts`): a record that carries such a field is not readable. The refusal is
  safe, but it is a cliff for a document that carries such a field.
