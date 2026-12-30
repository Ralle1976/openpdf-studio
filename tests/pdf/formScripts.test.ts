import { deflateSync } from 'node:zlib';

import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { FormScripts } from '../../src/core/acroform';
import { readForm } from '../../src/pdf/formRead';

const CALCULATE = 'AFSimple_Calculate("SUM", ["amount", "count"]);';
const VALIDATE = 'AFRange_Validate(true, 0, true, 100);';
const FORMAT = 'AFNumber_Format(2, 0, 0, 0, "", true);';
const KEYSTROKE = 'AFNumber_Keystroke(2, 0, 0, 0, "", true);';

/** A JavaScript action whose script stands as it is given: a string, a stream, or a file it names. */
function action(doc: PDFDocument, script: PDFString | PDFRawStream | PDFDict): PDFDict {
  return doc.context.obj({ S: 'JavaScript', JS: script }) as PDFDict;
}

function compressed(doc: PDFDocument, text: string): PDFRawStream {
  const bytes = new Uint8Array(deflateSync(new TextEncoder().encode(text)));
  return PDFRawStream.of(doc.context.obj({ Filter: 'FlateDecode' }) as PDFDict, bytes);
}

/** A form whose fields carry their scripts as a string, as a Flate stream, as a plain stream and on the widget. */
async function scriptedDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const added = (name: string, y: number) => {
    const field = form.createTextField(name);
    field.addToPage(page, { x: 72, y, width: 200, height: 20 });
    return field.acroField;
  };
  const total = added('total', 700);
  const amount = added('amount', 670);
  const count = added('count', 640);
  const net = added('net', 610);
  const plain = added('plain', 580);

  total.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: action(doc, PDFString.of(CALCULATE)), V: action(doc, compressed(doc, VALIDATE)) }),
  );
  count.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: action(doc, compressed(doc, 'this.getField("plain").value = 7;')) }),
  );
  net.getWidgets()[0]!.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ F: action(doc, PDFString.of(FORMAT)), K: action(doc, PDFString.of(KEYSTROKE)) }),
  );
  plain.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: action(doc, doc.context.stream('event.value = 1 + 1;') as PDFRawStream) }),
  );
  // A stream that names a file of its own is not read: the workbench opens no file but the one the user chose.
  amount.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: action(doc, doc.context.obj({ F: PDFString.of('elsewhere.js') }) as PDFDict) }),
  );
  form.acroForm.dict.set(PDFName.of('CO'), doc.context.obj([total.ref, count.ref]));

  return doc.save();
}

async function scriptsOf(): Promise<Record<string, FormScripts | undefined>> {
  const doc = await PDFDocument.load(await scriptedDocument());
  return Object.fromEntries(readForm(doc)!.fields.map((field) => [field.name, field.script]));
}

describe('AT-J01 the scripts a form carries are read as text', () => {
  it('a script stands as a string, as a Flate stream, as a plain stream and on the widget', async () => {
    const scripts = await scriptsOf();
    expect(scripts.total).toEqual({ calculate: CALCULATE, validate: VALIDATE, order: 0 });
    expect(scripts.count).toEqual({ calculate: 'this.getField("plain").value = 7;', order: 1 });
    expect(scripts.net).toEqual({ format: FORMAT, keystroke: KEYSTROKE });
    expect(scripts.plain).toEqual({ calculate: 'event.value = 1 + 1;' });
  });

  it('a field whose script names a file carries none, and the others of a field stay', async () => {
    const scripts = await scriptsOf();
    expect(scripts.amount).toBeUndefined();
    expect(Object.keys(scripts.net!)).toEqual(['format', 'keystroke']);
    expect(scripts.plain).not.toHaveProperty('validate');
  });

  it('a field without a script carries none', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const form = doc.getForm();
    form.createTextField('alone').addToPage(doc.getPage(0), { x: 72, y: 700, width: 200, height: 20 });
    const fields = readForm(await PDFDocument.load(await doc.save()))!.fields;

    expect(fields.map((field) => field.name)).toEqual(['alone']);
    expect(fields[0]!.script).toBeUndefined();
  });
});

/** A form whose entries around the scripts are of the wrong sort, the way a broken file carries them. */
async function brokenDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const added = (name: string, y: number) => {
    const field = form.createTextField(name);
    field.addToPage(page, { x: 72, y, width: 200, height: 20 });
    return field.acroField;
  };

  // The script stands under its letter without the action around it.
  const bare = added('bare', 700);
  bare.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: PDFString.of(CALCULATE), V: action(doc, PDFString.of(VALIDATE)) }),
  );
  // The actions of the field are a name; the widget carries the ones that count.
  const named = added('named', 670);
  named.dict.set(PDFName.of('AA'), PDFName.of('JavaScript'));
  named
    .getWidgets()[0]!
    .dict.set(PDFName.of('AA'), doc.context.obj({ C: action(doc, PDFString.of(CALCULATE)) }));
  // The actions stand behind a reference, and behind one that leads nowhere.
  const referred = added('referred', 640);
  referred.dict.set(
    PDFName.of('AA'),
    doc.context.register(doc.context.obj({ F: action(doc, PDFString.of(FORMAT)) })),
  );
  const dangling = added('dangling', 610);
  dangling.dict.set(PDFName.of('AA'), PDFRef.of(9999));
  // Streams that cannot be decoded: a filter pdf-lib does not decode, and broken flate bytes.
  const odd = added('odd', 580);
  odd.dict.set(
    PDFName.of('AA'),
    doc.context.obj({
      C: action(doc, PDFRawStream.of(doc.context.obj({ Filter: 'DCTDecode' }) as PDFDict, new Uint8Array([1]))),
      V: action(doc, PDFRawStream.of(doc.context.obj({ Filter: 'FlateDecode' }) as PDFDict, new Uint8Array([255]))),
      F: action(doc, PDFString.of(FORMAT)),
    }),
  );
  // The order names a string among the fields.
  form.acroForm.dict.set(PDFName.of('CO'), doc.context.obj([bare.ref, PDFString.of('no field'), named.ref]));
  return doc.save();
}

describe('AT-J01 an entry the file wrote wrong names no script', () => {
  const read = async (bytes: Uint8Array) =>
    Object.fromEntries(readForm((await PDFDocument.load(bytes))!)!.fields.map((field) => [field.name, field.script]));

  it('a script without the action around it names none, and the others of a field stay', async () => {
    const scripts = await read(await brokenDocument());
    expect(scripts.bare).toEqual({ validate: VALIDATE, order: 0 });
  });

  it('the widget is asked where the actions of the field are no dictionary', async () => {
    const scripts = await read(await brokenDocument());
    expect(scripts.named).toEqual({ calculate: CALCULATE, order: 2 });
  });

  it('a reference to the actions is followed, and one that leads nowhere names none', async () => {
    const scripts = await read(await brokenDocument());
    expect(scripts.referred).toEqual({ format: FORMAT });
    expect(scripts.dangling).toBeUndefined();
  });

  it('a stream that cannot be decoded names no script, and the others stay', async () => {
    const scripts = await read(await brokenDocument());
    expect(scripts.odd).toEqual({ format: FORMAT });
  });

  it('a calculation order that is no array names no place', async () => {
    const doc = await PDFDocument.load(await brokenDocument());
    doc.getForm().acroForm.dict.set(PDFName.of('CO'), PDFName.of('JavaScript'));
    const scripts = await read(await doc.save());
    expect(scripts.bare).toEqual({ validate: VALIDATE });
  });

  it('bounds inflation of oversized compressed /JS streams before lexer (#95)', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const form = doc.getForm();
    const field = form.createTextField('huge');
    field.addToPage(doc.getPage(0), { x: 10, y: 10, width: 100, height: 20 });

    // 400 KB of repeating text compresses to a few KB with FlateDecode,
    // exceeding MAX_SCRIPT_LENGTH * 4 (256 KB) when inflated.
    const { deflateSync } = await import('node:zlib');
    const rawBytes = new TextEncoder().encode(`event.value = "${'a'.repeat(400_000)}";`);
    const compressed = deflateSync(rawBytes);
    const stream = doc.context.stream(compressed, { Filter: 'FlateDecode' });
    field.acroField.dict.set(
      PDFName.of('AA'),
      doc.context.obj({ C: doc.context.obj({ S: 'JavaScript', JS: doc.context.register(stream) }) }),
    );

    const scripts = await read(await doc.save());
    expect(scripts.huge?.calculate).toBeDefined();
    expect(scripts.huge!.calculate!.length).toBeGreaterThan(64 * 1024);
    expect(scripts.huge!.calculate!.length).toBeLessThan(400_000);
  });
});
