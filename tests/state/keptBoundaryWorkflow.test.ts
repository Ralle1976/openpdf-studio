// @vitest-environment jsdom
/**
 * Closed-loop E2E workflow tests for #127 (a signature image the vault takes)
 * and #128 (a form value named like a member of Object.prototype): from the
 * PDF and the sheet, through the keeper, the record, the session file and the
 * restore, to the export — and no other work is lost on the way.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ownFormValue } from '../../src/core/formValues';
import { keptNoticeText } from '../../src/core/keep';
import { MAX_STROKES, parseKeptSession } from '../../src/core/keptRecord';
import { readSessionFile, writeSessionFile } from '../../src/core/sessionFile';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { applyKeptWork, keptSession } from '../../src/state/keepRecord';
import type { Keeper } from '../../src/state/keeper';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { signatureLayer } from '../../src/ui/sheetInk';
import { exportPage } from '../pdf/support';
import { A4 } from '../ui/sheetFixture';
import { makeDocState, makeOrder } from './fixture';
import { breathe, count, kept, makeSlot, session, start } from './keepHarness';

const PROTOTYPE_NAMES = ['__proto__', 'constructor', 'prototype'];
const USUAL_NAME = 'invoice.recipient';

/** Images the vault keeps by their type alone, which the kept boundary used to refuse whole. */
const VAULT_IMAGES: [string, string][] = [
  ['webp', 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA=='],
  ['truncated PNG', 'data:image/png;base64,iVBORw0KGgo='],
  ['corrupt JPEG', 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
];

/** A PDF with one text field per name. */
async function aPdfWithFields(names: string[]): Promise<PDFDocument> {
  const source = await PDFDocument.create();
  const page = source.addPage([595, 842]);
  names.forEach((name, index) => {
    source.getForm().createTextField(name).addToPage(page, { x: 72, y: 700 - index * 30, width: 160, height: 20 });
  });
  return PDFDocument.load(await source.save());
}

/** A document with a typed value and a signature placed on its first page carrying `image`. */
function signedWith(image: string): SessionState {
  const layer = signatureLayer(
    { x: 300, y: 400 },
    { strokes: [], text: '', kind: 'signature', imageDataUrl: image, aspectRatio: 4 },
    { pageId: 'page-0', box: A4, rotation: 0 },
  );
  const base = makeDocState({ id: 'doc' });
  const doc = { ...base, pageCount: 1, order: [{ ...makeOrder(1)[0]!, burns: [layer] }], active: 0, selection: [] };
  const state: SessionState = { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
  return reducer(state, { type: 'doc/form/set', name: USUAL_NAME, value: 'ACME' });
}

describe('a form value named like a member of Object.prototype, from the PDF to the export (#128)', () => {
  it('is typed, kept, written into the session file, brought back and exported', async () => {
    const loaded = await aPdfWithFields([...PROTOTYPE_NAMES, USUAL_NAME]);
    const fields = readForm(loaded)!.fields;
    const names = [...PROTOTYPE_NAMES, USUAL_NAME];
    expect(fields.map((field) => field.name)).toEqual(names);

    let state = reducer(initialState, { type: 'doc/open', doc: makeDocState({ id: 'doc', formFields: fields }) });
    for (const name of names) state = reducer(state, { type: 'doc/form/set', name, value: `signed for ${name}` });

    // The keeper writes the record, and a reload reads it.
    const record = keptSession(state, [], () => 'file-1')!;
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.documents[0]!.formValues)).toEqual(names);

    // The session file carries the same record and reads it back.
    const bytes = writeSessionFile(record, [{ key: 'file-1', bytes: await loaded.save() }]);
    const fromFile = readSessionFile(bytes).record;
    expect(Object.keys(fromFile.documents[0]!.formValues)).toEqual(names);

    // The restore puts the work back onto the opened document.
    const restored = applyKeptWork(makeDocState({ id: 'doc', formFields: fields }), fromFile.documents[0]!)!;
    const back = reducer(initialState, {
      type: 'session/restore',
      docs: [restored],
      activeId: restored.id,
      settings: fromFile.export,
      lost: [],
      sealed: [],
    });
    const doc = back.docs[back.activeDocId!]!;
    expect(Object.getPrototypeOf(doc.formValues)).toBeNull();
    for (const name of names) expect(ownFormValue(doc.formValues, name), name).toBe(`signed for ${name}`);

    // The export writes every value into its field.
    const result = await exportPdf([{ docId: 'doc', document: loaded }], [exportPage('doc', 0)], {
      formValues: { doc: doc.formValues },
    });
    const exported = readForm(await PDFDocument.load(result.bytes))!;
    for (const name of names) {
      expect(exported.fields.find((field) => field.name === name)?.value, name).toBe(`signed for ${name}`);
    }
  });
});

describe('a signature image the vault takes, from the sheet to the export (#127)', () => {
  it.each(VAULT_IMAGES)('%s: the session is read, the value beside it kept, and the file exports', async (_, image) => {
    const state = signedWith(image);

    const record = keptSession(state, [], () => 'file-1')!;
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();
    expect(parsed!.documents[0]!.formValues[USUAL_NAME]).toBe('ACME');
    expect(parsed!.documents[0]!.order[0]!.burns).toHaveLength(1);

    const fromFile = readSessionFile(writeSessionFile(record, [{ key: 'file-1', bytes: new Uint8Array([1]) }]))
      .record;
    const restored = applyKeptWork(makeDocState({ id: 'doc' }), fromFile.documents[0]!)!;
    expect(restored.order[0]!.burns).toHaveLength(1);

    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const result = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0, 0, [], restored.order[0]!.burns)],
      { formValues: { doc: restored.formValues } },
    );
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(1);
  });
});

describe('the keeper over a record the studio wrote with such work', () => {
  let running: Keeper | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    running?.stop();
    running = null;
    vi.useRealTimers();
  });

  it('AT-T63 brings the work of every document back and does not call the record unreadable', async () => {
    const webp = VAULT_IMAGES[0]![1];
    const truncatedPng = VAULT_IMAGES[1]![1];
    const one = kept('signed.pdf', {
      formValues: {
        ['__proto__']: 'value of __proto__',
        constructor: 'value of constructor',
        [USUAL_NAME]: 'ACME',
      },
    });
    const place = (image: string) =>
      signatureLayer(
        { x: 300, y: 400 },
        { strokes: [], text: '', kind: 'signature', imageDataUrl: image, aspectRatio: 4 },
        { pageId: 'page-0', box: A4, rotation: 0 },
      );
    one.document.order[0] = { ...one.document.order[0]!, burns: [place(webp), place(truncatedPng)] };
    const two = kept('other.pdf', { formValues: { terms: 'accepted' } });
    const storage = makeSlot(session([one.document, two.document]));
    storage.files.set(one.document.file, one.blob);
    storage.files.set(two.document.file, two.blob);

    const view = start(storage);
    running = view.keeper;
    await breathe();

    expect(view.store.state.notice?.unreadable).not.toBe(true);
    expect(view.store.state.keep.status).toBe('on');
    expect(view.store.state.order).toHaveLength(2);
    const [first, second] = view.store.state.order;
    const signed = view.store.state.docs[first!]!;
    expect(ownFormValue(signed.formValues, '__proto__')).toBe('value of __proto__');
    expect(ownFormValue(signed.formValues, 'constructor')).toBe('value of constructor');
    expect(signed.formValues[USUAL_NAME]).toBe('ACME');
    expect(signed.order[0]!.burns.map((burn) => burn.imageDataUrl)).toEqual([webp, undefined]);
    expect(view.store.state.docs[second!]!.formValues.terms).toBe('accepted');
    expect(count(storage.log, 'commit')).toBe(1);
  });
});

describe('a signature the boundary could not keep whole, from the slot to the export (#140, #142)', () => {
  let running: Keeper | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    running?.stop();
    running = null;
    vi.useRealTimers();
  });

  it('AT-T65 names the ink that did not come back and the image that did not travel', async () => {
    const webp = VAULT_IMAGES[0]![1];
    const strokes = Array.from({ length: MAX_STROKES + 1 }, () => [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    const one = kept('signed.pdf', { formValues: { terms: 'accepted' } });
    const place = (patch: Parameters<typeof signatureLayer>[1]) =>
      signatureLayer({ x: 300, y: 400 }, patch, { pageId: 'page-0', box: A4, rotation: 0 });
    one.document.order[0] = {
      ...one.document.order[0]!,
      burns: [
        place({ strokes: [], text: '', kind: 'signature', imageDataUrl: webp, aspectRatio: 4 }),
        place({ strokes, text: '', kind: 'signature', aspectRatio: 4 }),
      ],
    };
    const storage = makeSlot(session([one.document]));
    storage.files.set(one.document.file, one.blob);

    const view = start(storage);
    running = view.keeper;
    await breathe();

    // The notice names what the boundary could not keep: the ink of the layer
    // past its cap is not back, and the user learns of it.
    const notice = view.store.state.notice;
    expect(notice?.unreadable).not.toBe(true);
    expect(notice?.dropped).toContain('ink');
    expect(keptNoticeText(notice!)).toContain('The ink of a layer past its cap was not kept');

    // The layer keeps its place without its strokes; the image beside it is still there.
    const doc = view.store.state.docs[view.store.state.order[0]!]!;
    const burns = doc.order[0]!.burns;
    expect(burns).toHaveLength(2);
    expect(burns[0]!.imageDataUrl).toBe(webp);
    expect(burns[1]!.strokes).toEqual([]);

    // The export writes the page and names the image that is not in the file.
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const result = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0, 0, [], burns)],
      { formValues: { doc: doc.formValues } },
    );
    expect(result.losses).toContain('signature-images');
    expect(result.losses).toContain('signatures-without-ink');
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(1);
  });
});
