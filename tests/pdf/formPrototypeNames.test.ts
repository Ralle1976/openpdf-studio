/**
 * The names a PDF may carry: `__proto__`, `constructor`, `toString`.
 *
 * A field of the source may carry such a name, and the workbench keeps it a
 * name: a field under a redaction box exports blank — never the value it
 * carried — and a field the workbench placed exports with the value it has,
 * without throwing on the way out.
 */
import { PDFBool, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { PlacedField } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { threePages } from '../fixtures';
import { exportPage, fileText, loadDocument, makeBurn } from './support';

const NAMES = ['__proto__', 'constructor', 'toString'];

/** A document with a text field whose name is the name of a member of the prototype. */
async function namedFieldDocument(name: string, value: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const field = doc.getForm().createTextField(name);
  field.setText(value);
  field.addToPage(page, { x: 72, y: 700, width: 240, height: 30 });
  return doc.save();
}

/** The box that stands over the field of the source. */
const BOX = { x: 60, y: 690, width: 260, height: 50 };

describe('a field named after a member of the prototype', () => {
  it('#101 writes no value into a field under a redaction box', async () => {
    for (const name of NAMES) {
      const source = await loadDocument(await namedFieldDocument(name, 'SECRET VALUE'));
      const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
        {
          ...exportPage('doc', 0),
          burns: [makeBurn({ kind: 'redaction', rect: BOX })],
        },
      ]);

      const written = await PDFDocument.load(bytes);
      const form = readForm(written)!;
      expect(form.fields[0]?.name).toBe(name);
      // The redacted value never reaches the file.
      expect(form.fields[0]?.value).toBe('');
      expect(fileText(bytes)).not.toContain('SECRET VALUE');
      // The field is written blank, not left to the reader: the value of a
      // field the workbench cannot write is a field the reader draws.
      expect(
        written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
      ).toBeUndefined();
    }
  });

  it('#101 writes the value of a field that carries the name of its own', async () => {
    for (const name of NAMES) {
      const source = await loadDocument(await namedFieldDocument(name, 'KEEP ME'));
      const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [exportPage('doc', 0)], {
        formValues: { doc: { [name]: 'Globex' } },
      });

      const form = readForm(await PDFDocument.load(bytes))!;
      expect(form.fields[0]?.name).toBe(name);
      expect(form.fields[0]?.value).toBe('Globex');
    }
  });

  it('#101 writes a field the workbench placed under the name of a member of the prototype', async () => {
    const kinds: PlacedField['kind'][] = ['text', 'checkbox', 'dropdown', 'radio'];
    for (const name of NAMES) {
      for (const kind of kinds) {
        const source = await PDFDocument.load(await threePages());
        const field: PlacedField = {
          id: 'field-1',
          kind,
          name,
          options: kind === 'radio' ? ['Yes', 'No'] : [],
          rect: { x: 72, y: 500, width: 200, height: 40 },
        };
        const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
          { ...exportPage('doc', 0), fields: [field] },
        ]);

        const written = readForm(await PDFDocument.load(bytes))!;
        expect(written.fields.map((entry) => entry.name)).toContain(name);
      }
    }
  });

  it('#101 keeps the value a placed field carries under such a name', async () => {
    const source = await PDFDocument.load(await threePages());
    const field: PlacedField = {
      id: 'field-1',
      kind: 'text',
      name: 'constructor',
      options: [],
      rect: { x: 72, y: 500, width: 200, height: 40 },
    };
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), fields: [field] }],
      { formValues: { doc: { constructor: 'Globex' } } },
    );

    const written = readForm(await PDFDocument.load(bytes))!;
    expect(written.fields.find((entry) => entry.name === 'constructor')?.value).toBe('Globex');
  });
});
