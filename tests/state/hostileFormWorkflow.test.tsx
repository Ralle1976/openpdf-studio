// @vitest-environment jsdom
/**
 * A form written to hurt the reader (#164, #165, #166), from the file to the
 * export: the workbench opens it without ending in a stack overflow, says how
 * many fields it did not read, draws its rules as often as it likes without
 * paying a stalled script again, cuts the name of an issue, and names the
 * fields it left behind when it writes the file.
 */
import { PDFArray, PDFDocument, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib';
import type { PDFObject, PDFRef } from '@cantoo/pdf-lib';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { exportLossMessage } from '../../src/core/exportLoss';
import { FORM_TIME_BUDGET_MS, resolveForm } from '../../src/core/formCalc';
import { exportPdf } from '../../src/pdf/export';
import { MAX_FORM_FIELDS, readForm } from '../../src/pdf/formRead';
import { DocumentPanels } from '../../src/ui/DocumentPanels';
import { LocaleProvider } from '../../src/ui/locale';
import { openDocument } from '../../src/state/opening';
import { initialState, reducer } from '../../src/state/reducer';
import type { DocumentState, SessionState } from '../../src/state/types';
import { annotations, exportPage } from '../pdf/support';
import { fakeViewer } from './fixture';

// The viewer shows the file; its pages are not what this workflow is about.
vi.mock('../../src/pdf/render', () => ({
  openViewer: () => Promise.resolve({ ...fakeViewer(1), getOutline: async () => [] }),
}));

/** The shape of a dictionary as `PDFContext.obj` takes it. */
interface Entries {
  [key: string]: PDFObject | string | number | Entries | number[];
}

/** A script that runs out of time on every call. */
const STALLED = `var s = "${'1'.repeat(40_000)}";s = s + s;s = s + s;s = s + s;s = s + s;for (;;) { parseInt(s); }`;

/** A name longer than the reader reads. */
const LONG_NAME = 'n'.repeat(250_000);

/** A field of the form written the way the file likes, not the workbench. */
function raw(doc: PDFDocument, entries: Entries): PDFRef {
  return doc.context.register(doc.context.obj(entries));
}

/**
 * One page whose form holds what the issues name: a healthy field, one whose
 * script stalls, one whose script is too long to read, one with a long name
 * that must be filled in, one whose name is too long to read, and more fields
 * than the reader reads.
 */
async function hostileFile(): Promise<File> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  form.createTextField('given.name').addToPage(page, { x: 72, y: 700, width: 160, height: 20 });

  const listed = form.acroForm.dict.get(PDFName.of('Fields'));
  const fields = listed instanceof PDFArray ? listed : PDFArray.withContext(doc.context);
  if (listed !== fields) form.acroForm.dict.set(PDFName.of('Fields'), fields);
  const push = (entries: Entries) => fields.push(raw(doc, entries));
  const calculating = (script: PDFString): Entries => ({ S: 'JavaScript', JS: script });
  const onPage = (entries: Entries): Entries => ({
    ...entries,
    Subtype: 'Widget',
    Rect: [72, 600, 232, 620],
    P: page.ref,
  });
  // The field with the long name stands on the page as its own widget, the way
  // pdf-lib writes a field of one widget.
  const longNamed = raw(doc, onPage({ T: PDFHexString.fromText(LONG_NAME), FT: 'Tx' }));

  const named = (name: string): Entries => ({ T: PDFString.of(name), FT: 'Tx' });
  push({ ...named('stalled'), AA: { C: calculating(PDFString.of(STALLED)) } });
  push({ ...named('long.script'), AA: { C: calculating(PDFString.of('x'.repeat(500_000))) } });
  push(onPage({ ...named('r'.repeat(300)), Ff: 2 }));
  fields.push(longNamed);
  for (let index = 0; index < MAX_FORM_FIELDS - 4; index += 1) push(named(`extra-${index}`));
  page.node.Annots()!.push(longNamed);

  // The look of the widgets is not painted on the way: a field without one
  // would end the writing of the fixture, not the reading of the workbench.
  return new File([new Uint8Array(await doc.save({ updateFieldAppearances: false }))], 'hostile.pdf', {
    type: 'application/pdf',
  });
}

const panels = (state: SessionState, doc: DocumentState) => (
  <LocaleProvider storage={{ getItem: () => 'en', setItem: () => undefined }} languages={[]}>
    <DocumentPanels
      state={state}
      doc={doc}
      onFieldChange={() => undefined}
      onFieldReset={() => undefined}
      onRenameField={() => undefined}
      onFieldOptions={() => undefined}
      onRemoveField={() => undefined}
      onFlattenForms={() => undefined}
      onBatesConfig={() => undefined}
      onBatesEnabled={() => undefined}
      onBatesScope={() => undefined}
      onWatermarkConfig={() => undefined}
      onWatermarkEnabled={() => undefined}
      onMetadataChange={() => undefined}
      onStripMetadata={() => undefined}
      onRestoreMetadata={() => undefined}
      onOpenOutline={() => undefined}
    />
  </LocaleProvider>
);

/** Every entry of the list by the name of its field: the word of its kind and the hint of its rule. */
function entries(): Record<string, [string | null, string | null]> {
  return Object.fromEntries(
    screen.getAllByRole('listitem').map((item) => [
      item.querySelector('.formcheck__field')?.textContent,
      [item.querySelector('.formcheck__kind')?.textContent ?? null, item.querySelector('.formcheck__hint')?.textContent ?? null],
    ]),
  );
}

afterEach(() => {
  cleanup();
});

describe('a form written to hurt the reader, from the file to the export (AT-J09, AT-J10)', () => {
  it('opens, is said by its count, is drawn without paying the stall again, and names what it left behind', async () => {
    const { doc } = await openDocument('doc-1', await hostileFile());

    // The reader reads up to its count; the field whose name is too long and
    // the one beyond the count are not read, and the count says so.
    expect(doc.formFields).toHaveLength(MAX_FORM_FIELDS - 1);
    expect(doc.formUnread).toBe(2);
    expect(doc.formFields[0]!.name).toBe('given.name');
    expect(doc.formFields.some((field) => field.name === LONG_NAME)).toBe(false);

    let state = reducer(initialState, { type: 'doc/open', doc });
    const opened = state.docs['doc-1']!;
    expect(opened.formUnread).toBe(2);

    // Every panel that asks for the rules of this form gets the resolution
    // that ran out of time: the stalled script is paid once, not per asking.
    const started = performance.now();
    for (let asking = 0; asking < 4; asking += 1) resolveForm(opened.formFields, opened.formValues);
    expect(performance.now() - started).toBeLessThan(3 * FORM_TIME_BUDGET_MS);

    render(panels(state, opened));
    expect(screen.getByText(/2 fields of the form were not read/)).toBeTruthy();
    expect(entries()).toEqual({
      stalled: ['Not run', `The script of this field did not run: the form took longer than ${FORM_TIME_BUDGET_MS} ms.`],
      // The entry names the last part of the name of the field, the way every panel does.
      script: ['Not run', 'The script of this field did not run: the script is longer than 65536 signs.'],
      ['r'.repeat(199) + '…']: ['Empty', 'This field must be filled in.'],
    });

    // A value the user types asks for a new run, and the file is written: the
    // field that was not read stays on its page the way the file drew it.
    state = reducer(state, { type: 'doc/form/set', name: 'given.name', value: 'Ada' });
    const typed = state.docs['doc-1']!;
    const result = await exportPdf(
      [{ docId: 'doc-1', document: typed.pdf }],
      [exportPage('doc-1', 0)],
      { formValues: { 'doc-1': typed.formValues } },
    );

    expect(result.losses).toContain('fields-not-read');
    expect(exportLossMessage(result.losses)).toContain(
      'Fields of a form were not read: the export carries them as the file drew them, not as fields.',
    );
    const out = await PDFDocument.load(result.bytes);
    const exported = readForm(out)!;
    expect(exported.fields.find((field) => field.name === 'given.name')?.value).toBe('Ada');
    expect(exported.unread).toBe(0);
    const orphan = annotations(out, 0)
      .map((annotation) => annotation.get(PDFName.of('T')))
      .find((name) => name instanceof PDFHexString && name.decodeText().length === LONG_NAME.length);
    expect(orphan).toBeTruthy();
  });
});
