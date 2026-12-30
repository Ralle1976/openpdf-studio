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

  it('aborts single-block FlateDecode /JS inflation before exceeding the 256 KB decode cap (#100)', async () => {
    /**
     * Builds an RFC 1951 single-block fixed-Huffman zlib stream expanding to
     * `totalBytes` copies of 'a'. When `terminate` is false, the block is left
     * truncated without an EOB symbol so any decoder that inflates the whole
     * block before enforcing the byte budget fails with a bad-encoding error.
     */
    function singleBlockDeflate(totalBytes: number, terminate: boolean): Uint8Array {
      const out: number[] = [0x78, 0x01];
      let bitBuf = 0;
      let bitCount = 0;
      const pushLsb = (val: number, bits: number) => {
        bitBuf |= val << bitCount;
        bitCount += bits;
        while (bitCount >= 8) {
          out.push(bitBuf & 0xff);
          bitBuf >>>= 8;
          bitCount -= 8;
        }
      };
      const pushMsb = (val: number, bits: number) => {
        for (let i = bits - 1; i >= 0; i -= 1) pushLsb((val >>> i) & 1, 1);
      };
      // BFINAL=1, BTYPE=01 (fixed Huffman)
      pushLsb(1, 1);
      pushLsb(1, 2);
      // Literal 'a' (97 -> 8-bit fixed code 145)
      pushMsb(97 + 48, 8);
      let remaining = totalBytes - 1;
      while (remaining >= 258) {
        pushMsb(197, 8); // length 258 (symbol 285)
        pushMsb(0, 5); // distance 1 (symbol 0)
        remaining -= 258;
      }
      for (let i = 0; i < remaining; i += 1) pushMsb(97 + 48, 8);
      if (terminate) {
        pushMsb(0, 7); // EOB (symbol 256)
        if (bitCount > 0) out.push(bitBuf & 0xff);
        let s1 = 1;
        let s2 = 0;
        for (let i = 0; i < totalBytes; i += 1) {
          s1 = (s1 + 97) % 65521;
          s2 = (s2 + s1) % 65521;
        }
        out.push((s2 >>> 8) & 0xff, s2 & 0xff, (s1 >>> 8) & 0xff, s1 & 0xff);
      } else if (bitCount > 0) {
        out.push(bitBuf & 0xff);
      }
      return new Uint8Array(out);
    }

    // 1. Truncated 2 MB single-block stream proves readBlock aborts mid-block at the cap
    //    (if readBlock inflated the whole block first, it would hit truncation and return undefined).
    const docTruncated = await PDFDocument.create();
    docTruncated.addPage([200, 200]);
    const f1 = docTruncated.getForm().createTextField('truncatedBomb');
    f1.addToPage(docTruncated.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
    const truncStream = docTruncated.context.stream(singleBlockDeflate(2 * 1024 * 1024, false), {
      Filter: 'FlateDecode',
    });
    f1.acroField.dict.set(
      PDFName.of('AA'),
      docTruncated.context.obj({
        C: docTruncated.context.obj({ S: 'JavaScript', JS: docTruncated.context.register(truncStream) }),
      }),
    );
    const truncScripts = await read(await docTruncated.save());
    expect(truncScripts.truncatedBomb?.calculate).toBeDefined();
    expect(truncScripts.truncatedBomb!.calculate!.length).toBe(64 * 1024 + 1);

    // 2. Complete 32 MB single-block deflate stream (~211 KB compressed) aborts fast and stays capped.
    const doc32Mb = await PDFDocument.create();
    doc32Mb.addPage([200, 200]);
    const f2 = doc32Mb.getForm().createTextField('singleBlock32Mb');
    f2.addToPage(doc32Mb.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
    const bigStream = doc32Mb.context.stream(singleBlockDeflate(32 * 1024 * 1024, true), {
      Filter: 'FlateDecode',
    });
    f2.acroField.dict.set(
      PDFName.of('AA'),
      doc32Mb.context.obj({
        C: doc32Mb.context.obj({ S: 'JavaScript', JS: doc32Mb.context.register(bigStream) }),
      }),
    );
    const saved32Mb = await doc32Mb.save();
    const start = performance.now();
    const bigScripts = await read(saved32Mb);
    const elapsedMs = performance.now() - start;
    expect(bigScripts.singleBlock32Mb?.calculate).toBeDefined();
    expect(bigScripts.singleBlock32Mb!.calculate!.length).toBe(64 * 1024 + 1);
    expect(elapsedMs).toBeLessThan(1_000);

    // 3. Chained [/FlateDecode /FlateDecode] nested bomb aborts in the first stage before outer inflate.
    const docChained = await PDFDocument.create();
    docChained.addPage([200, 200]);
    const f3 = docChained.getForm().createTextField('nestedBomb');
    f3.addToPage(docChained.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
    const innerTrunc = singleBlockDeflate(2 * 1024 * 1024, false);
    const chainedStream = PDFRawStream.of(
      docChained.context.obj({ Filter: ['FlateDecode', 'FlateDecode'] }) as PDFDict,
      innerTrunc,
    );
    f3.acroField.dict.set(
      PDFName.of('AA'),
      docChained.context.obj({
        C: docChained.context.obj({ S: 'JavaScript', JS: docChained.context.register(chainedStream) }),
      }),
    );
    const chainedScripts = await read(await docChained.save());
    expect(chainedScripts.nestedBomb?.calculate).toBeDefined();
    expect(chainedScripts.nestedBomb!.calculate!.length).toBe(64 * 1024 + 1);

    // 4. Legitimate chained filter [/ASCIIHexDecode /FlateDecode] still decodes normally.
    const docLegitChain = await PDFDocument.create();
    docLegitChain.addPage([200, 200]);
    const f4 = docLegitChain.getForm().createTextField('hexFlate');
    f4.addToPage(docLegitChain.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
    const flated = new Uint8Array(deflateSync(new TextEncoder().encode(CALCULATE)));
    const hex = Array.from(flated, (b) => b.toString(16).padStart(2, '0')).join('') + '>';
    const hexFlateStream = PDFRawStream.of(
      docLegitChain.context.obj({ Filter: ['ASCIIHexDecode', 'FlateDecode'] }) as PDFDict,
      new TextEncoder().encode(hex),
    );
    f4.acroField.dict.set(
      PDFName.of('AA'),
      docLegitChain.context.obj({
        C: docLegitChain.context.obj({ S: 'JavaScript', JS: docLegitChain.context.register(hexFlateStream) }),
      }),
    );
    const legitScripts = await read(await docLegitChain.save());
    expect(legitScripts.hexFlate?.calculate).toBe(CALCULATE);
  });
});
