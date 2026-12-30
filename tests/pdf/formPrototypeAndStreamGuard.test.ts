/**
 * Closed-loop E2E workflow tests for #99 (FormValues prototype-name reads and
 * sibling routes) and #100 (bounded single-block FlateDecode /JS decode).
 */
import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { resolveForm } from '../../src/core/formCalc';
import { widgetCleared } from '../../src/core/formLayout';
import { typedValues } from '../../src/core/typedValue';
import type { PlacedField } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import { makeDocState } from '../state/fixture';
import { exportPage } from './support';

/** Builds an RFC 1951 single-block fixed-Huffman zlib stream expanding to `totalBytes` of 'a'. */
function singleBlockDeflate(totalBytes: number): Uint8Array {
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
  pushLsb(1, 1);
  pushLsb(1, 2);
  pushMsb(97 + 48, 8);
  let remaining = totalBytes - 1;
  while (remaining >= 258) {
    pushMsb(197, 8);
    pushMsb(0, 5);
    remaining -= 258;
  }
  for (let i = 0; i < remaining; i += 1) pushMsb(97 + 48, 8);
  pushMsb(0, 7);
  if (bitCount > 0) out.push(bitBuf & 0xff);
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < totalBytes; i += 1) {
    s1 = (s1 + 97) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  out.push((s2 >>> 8) & 0xff, s2 & 0xff, (s1 >>> 8) & 0xff, s1 & 0xff);
  return new Uint8Array(out);
}

describe('E2E workflow: prototype-named AcroForm fields & single-block /JS stream cap (#99, #100)', () => {
  it('reads, resolves, lays out, edits and exports a PDF with prototype-named fields and a single-block /JS bomb', async () => {
    // 1. Author a source PDF carrying:
    //    - a source-checked checkbox named "toString"
    //    - a text field named "constructor" with a single-block 8 MB deflate /JS stream
    //    - a text field named "valueOf" with initial text "keep-me"
    const source = await PDFDocument.create();
    const page = source.addPage([595, 842]);
    const form = source.getForm();

    const cb = form.createCheckBox('toString');
    cb.check();
    cb.addToPage(page, { x: 72, y: 720, width: 18, height: 18 });

    const calc = form.createTextField('constructor');
    calc.setText('42');
    calc.addToPage(page, { x: 72, y: 680, width: 160, height: 20 });
    const bombStream = source.context.stream(singleBlockDeflate(8 * 1024 * 1024), {
      Filter: 'FlateDecode',
    });
    calc.acroField.dict.set(
      PDFName.of('AA'),
      source.context.obj({
        C: source.context.obj({ S: 'JavaScript', JS: source.context.register(bombStream) }),
      }),
    );

    const val = form.createTextField('valueOf');
    val.setText('keep-me');
    val.addToPage(page, { x: 72, y: 640, width: 160, height: 20 });

    const loaded = await PDFDocument.load(await source.save());

    // 2. Read form + resolve calculations with plain {} values:
    //    - single-block /JS stream must be capped and reported as "not run" (too long)
    //    - prototype-named fields must keep their source values
    const read = readForm(loaded)!;
    expect(read.fields.map((f) => f.name)).toEqual(['toString', 'constructor', 'valueOf']);

    const resolved = resolveForm(read.fields, {});
    expect(resolved.issues).toHaveLength(1);
    expect(resolved.issues[0]).toMatchObject({ field: 'constructor', kind: 'not run' });
    expect(resolved.issues[0]!.detail).toContain('65536');

    // 3. Layout & overlay checks with plain {} values must never throw or emit inherited functions.
    const toStringField = read.fields.find((f) => f.name === 'toString')!;
    expect(widgetCleared(toStringField, resolved.values)).toBe(false);
    expect(typedValues(read.fields, resolved.values, 0)).toEqual([]);

    // 4. Reducer + selector workflow: add placed field named "hasOwnProperty", rename it without
    //    copying inherited Object.prototype.hasOwnProperty, and verify undo/dirty state on "toString".
    const placed: PlacedField = {
      id: 'placed-proto',
      kind: 'text',
      name: 'hasOwnProperty',
      options: [],
      defaultValue: 'default-text',
      rect: { x: 72, y: 580, width: 160, height: 20 },
    };
    let state = reducer(initialState, {
      type: 'doc/open',
      doc: makeDocState({ formFields: read.fields }),
    });
    state = reducer(state, { type: 'doc/field/add', pageId: 'page-0', field: placed });
    state = reducer(state, {
      type: 'doc/field/update',
      id: 'placed-proto',
      patch: { name: 'safePlaced' },
    });
    expect(Object.prototype.hasOwnProperty.call(state.docs['doc-1']!.formValues, 'safePlaced')).toBe(false);

    // Edit "toString" checkbox to Off -> dirty becomes true; reset -> dirty becomes false.
    state = reducer(state, { type: 'doc/form/set', name: 'toString', value: 'Off' });
    expect(widgetCleared(toStringField, state.docs['doc-1']!.formValues)).toBe(true);
    expect(isDirty(state.docs['doc-1']!)).toBe(true);

    // 5. Export with untouched prototype-named source fields AND a placed field named "hasOwnProperty":
    //    writeFormFields & writePlacedFields must NOT inject inherited prototype functions!
    const placedProto: PlacedField = {
      id: 'placed-proto-2',
      kind: 'text',
      name: 'hasOwnProperty',
      options: [],
      defaultValue: 'placed-default',
      rect: { x: 72, y: 540, width: 160, height: 20 },
    };
    const exported = await exportPdf(
      [{ docId: 'doc', document: loaded }],
      [{ ...exportPage('doc', 0), fields: [placedProto] }],
      { formValues: { doc: {} } },
    );

    const reopened = readForm(await PDFDocument.load(exported.bytes))!;
    const byName = Object.fromEntries(reopened.fields.map((f) => [f.name, f.value]));
    expect(byName.toString).toBe('Yes');
    expect(byName.constructor).toBe('42');
    expect(byName.valueOf).toBe('keep-me');
    expect(byName.hasOwnProperty).toBe('placed-default');
  });
});
