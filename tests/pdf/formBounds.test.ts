/**
 * What a form of a third party may hold, and what the reader reads of it
 * (#164, #166).
 *
 * A script written as a plain string gets the bound of a stream, and every
 * string is decoded in pieces, once per object: the decoder of pdf-lib
 * spreads the signs of a string as arguments, and a hundred and twenty-five
 * thousand of them end the read of the form in a stack overflow. The name of
 * a field is read within a depth and a length, and a form is read to a count
 * of fields; what lies beyond is not read, and the form says how many.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFObject,
  PDFRef,
  PDFString,
} from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveForm } from '../../src/core/formCalc';
import { MAX_SCRIPT_LENGTH } from '../../src/core/formScriptLex';
import { loadPdf } from '../../src/pdf/document';
import { MAX_FIELD_NAME_SIGNS } from '../../src/pdf/formNames';
import { MAX_FORM_FIELDS, readForm } from '../../src/pdf/formRead';
import { signatureSlots } from '../../src/pdf/signatureRead';

/** The shape of a dictionary as `PDFContext.obj` takes it. */
interface Entries {
  [key: string]: PDFObject | string | number | Entries | number[];
}

/** A new document with one page and a form without a field yet. */
async function newForm(): Promise<{ doc: PDFDocument; fields: PDFArray }> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const fields = PDFArray.withContext(doc.context);
  doc.getForm().acroForm.dict.set(PDFName.of('Fields'), fields);
  return { doc, fields };
}

/** A field the reader can walk, without a widget to draw: the model asks for none. */
function rawField(doc: PDFDocument, entries: Entries): PDFRef {
  return doc.context.register(doc.context.obj(entries));
}

/** The document read anew from its bytes: what the workbench opens. The look of the widgets is not painted on the way. */
const reopened = async (doc: PDFDocument): Promise<PDFDocument> =>
  loadPdf(await doc.save({ updateFieldAppearances: false }));

const calculating = (script: PDFString | PDFRef): Entries => ({
  FT: 'Tx',
  AA: { C: { S: 'JavaScript', JS: script } },
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a script written as a plain string (AT-I38)', () => {
  it('AT-I38 reads two hundred thousand signs in pieces, and the field says that the script does not run', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { T: PDFString.of('long'), ...calculating(PDFString.of('x'.repeat(200_000))) }));

    const form = readForm(await reopened(doc))!;
    expect(form.fields.map((field) => field.name)).toEqual(['long']);
    expect(form.fields[0]!.script!.calculate).toBe('x'.repeat(200_000));
    const resolved = resolveForm(form.fields, {});
    expect(resolved.issues).toHaveLength(1);
    expect(resolved.issues[0]).toMatchObject({ field: 'long', kind: 'not run' });
    expect(resolved.issues[0]!.detail).toContain(String(MAX_SCRIPT_LENGTH));
  });

  it('AT-I38 reads no string beyond the bound of a stream, and the field says so', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { T: PDFString.of('huge'), ...calculating(PDFString.of('x'.repeat(500_000))) }));

    const form = readForm(await reopened(doc))!;
    expect(form.fields[0]!.script!.calculate).toHaveLength(MAX_SCRIPT_LENGTH + 1);
    expect(resolveForm(form.fields, {}).issues[0]).toMatchObject({ field: 'huge', kind: 'not run' });
  });

  it('AT-I38 decodes a string once per object, whatever number of fields share it', async () => {
    const { doc, fields } = await newForm();
    const shared = doc.context.register(PDFString.of('x'.repeat(200_000)));
    for (let index = 0; index < 200; index += 1) {
      fields.push(rawField(doc, { T: PDFString.of(`f${index}`), ...calculating(shared) }));
    }

    const opened = await reopened(doc);
    const spy = vi.spyOn(PDFString.prototype, 'asBytes');
    const form = readForm(opened)!;
    expect(form.fields).toHaveLength(200);
    expect(form.fields.every((field) => field.script?.calculate?.length === 200_000)).toBe(true);
    // Decoded per field, the shared string would hand over its bytes two hundred times.
    const taken = spy.mock.contexts.filter(
      (string): string is PDFString => string instanceof PDFString && string.asString().length === 200_000,
    ).length;
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(200);
  });
});

describe('the name of a field (AT-I39)', () => {
  it('AT-I39 reads a field under a name of at most 4096 signs, and none under a longer one', async () => {
    const { doc, fields } = await newForm();
    fields.push(
      rawField(doc, { FT: 'Tx', T: PDFHexString.fromText('n'.repeat(MAX_FIELD_NAME_SIGNS)), V: 'kept' }),
    );
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('l'.repeat(250_000)), V: 'never read' }));

    const form = readForm(await reopened(doc))!;
    expect(form.fields.map((field) => field.name)).toEqual(['n'.repeat(MAX_FIELD_NAME_SIGNS)]);
    expect(form.unread).toBe(1);
  });

  it('AT-I39 reads no field whose name is written in another shape, and reads the rest of the form', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('first') }));
    // pdf-lib throws over a name that is neither a string nor a hex string.
    fields.push(rawField(doc, { FT: 'Tx', T: PDFName.of('aName'), V: 'never read' }));
    fields.push(rawField(doc, { FT: 'Tx', T: 12, V: 'never read either' }));
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('last') }));

    const form = readForm(await reopened(doc))!;
    expect(form.fields.map((field) => field.name)).toEqual(['first', 'last']);
    expect(form.unread).toBe(2);
  });

  it('AT-I39 joins the names of the parents in front, and reads no field whose chain is deeper than the walk', async () => {
    const { doc, fields } = await newForm();
    const link = (name: string, parent?: PDFRef): PDFRef =>
      rawField(doc, { FT: 'Tx', T: PDFString.of(name), ...(parent ? { Parent: parent } : {}) });
    fields.push(link('name', link('b', link('a'))));

    // Forty-one links: one more than the walk takes.
    let deep = link('d40');
    for (let index = 39; index >= 0; index -= 1) deep = link(`d${index}`, deep);
    fields.push(link('deep', deep));

    const form = readForm(await reopened(doc))!;
    expect(form.fields.map((field) => field.name)).toEqual(['a.b.name']);
    expect(form.unread).toBe(1);
  });

  it('AT-I39 reads no field of a form that names a field as its own ancestor, and says how many it lists', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('first') }));

    // The walk of pdf-lib climbs the chain of the parents without an end.
    const loop = rawField(doc, { FT: 'Tx', T: PDFString.of('loop') });
    (doc.context.lookup(loop) as PDFDict).set(PDFName.of('Parent'), loop);
    fields.push(loop);

    const opened = await reopened(doc);
    const form = readForm(opened)!;
    expect(form.fields).toEqual([]);
    expect(form.unread).toBe(2);
    expect(signatureSlots(opened)).toBeNull();
  });

  it('AT-I39 inspects a signature under a name too long to read, and names it by nothing', async () => {
    const { doc, fields } = await newForm();
    fields.push(
      rawField(doc, {
        FT: 'Sig',
        T: PDFString.of('s'.repeat(250_000)),
        V: { ByteRange: [0, 10, 20, 10], SubFilter: 'adbe.pkcs7.detached', Contents: PDFHexString.of('00') },
      }),
    );

    const slots = signatureSlots(await reopened(doc))!;
    expect(slots).toHaveLength(1);
    expect(slots[0]!.name).toBe('');
  });
});

describe('a field the reader cannot hand over (AT-I40)', () => {
  it('AT-I40 reads a field whose widget has no rectangle, and gives it no place', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('nowhere'), V: PDFString.of('kept') }));

    const form = readForm(await reopened(doc))!;
    expect(form.unread).toBe(0);
    expect(form.fields).toHaveLength(1);
    expect(form.fields[0]).toMatchObject({ name: 'nowhere', value: 'kept', widgets: [] });
  });

  it('AT-I40 leaves a field out whose value does not decode, and says so by its count', async () => {
    const { doc, fields } = await newForm();
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('fine'), V: PDFString.of('read') }));
    // Half a million signs: the decoder of pdf-lib spreads them as arguments and overflows.
    fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of('wide'), V: PDFString.of('v'.repeat(500_000)) }));

    const form = readForm(await reopened(doc))!;
    expect(form.fields.map((field) => field.name)).toEqual(['fine']);
    expect(form.unread).toBe(1);
  });
});

describe('the count of the fields of a form (AT-J09)', () => {
  it('AT-J09 reads two thousand fields and says how many more the form holds', async () => {
    const { doc, fields } = await newForm();
    for (let index = 0; index < MAX_FORM_FIELDS + 1; index += 1) {
      fields.push(rawField(doc, { FT: 'Tx', T: PDFString.of(`f${index}`) }));
    }

    const form = readForm(await reopened(doc))!;
    expect(form.fields).toHaveLength(MAX_FORM_FIELDS);
    expect(form.fields.at(-1)!.name).toBe(`f${MAX_FORM_FIELDS - 1}`);
    expect(form.unread).toBe(1);
  });
});
