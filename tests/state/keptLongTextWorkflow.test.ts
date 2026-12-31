// @vitest-environment jsdom
/**
 * Closed-loop E2E workflow tests for #131 (a text the studio wrote past its
 * cap): from the PDF and the sheet, through the keeper, the record, the
 * session file and the restore, to the export — and no other work is lost on
 * the way.
 */
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { UNTITLED_BOOKMARK } from '../../src/core/outline';
import { renameOutlineEntry } from '../../src/core/outlineEdit';
import { MAX_TEXT_LENGTH, parseKeptSession } from '../../src/core/keptRecord';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { readSessionFile, writeSessionFile } from '../../src/core/sessionFile';
import type { Markup } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { applyKeptWork, keptSession } from '../../src/state/keepRecord';
import type { Keeper } from '../../src/state/keeper';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { annotations, annotationSubtype, annotationText, exportPage } from '../pdf/support';
import { makeDocState, makeOrder } from './fixture';
import { breathe, count, kept, makeSlot, session, start } from './keepHarness';

const USUAL_NAME = 'invoice.recipient';
const LONG = MAX_TEXT_LENGTH + 1;
const rect = { x: 200, y: 700, width: 20, height: 20 };

const note: Markup = { id: 'note-1', kind: 'note', rect, color: '#ffd54a', opacity: 1, text: '', author: '', quads: [] };
const bookmark = { id: 'bm-1', title: 'Chapter 1', pageIndex: 0, children: [] };

/** The text of a dictionary entry, whatever its string form. */
function textOf(dict: PDFDict, key: string): string {
  const value = dict.lookupMaybe(PDFName.of(key), PDFString, PDFHexString);
  return value ? value.decodeText() : '';
}

/** A PDF with one text field, as the sheet opens it. */
async function aPdfWithAField(): Promise<PDFDocument> {
  const source = await PDFDocument.create();
  const page = source.addPage([595, 842]);
  source.getForm().createTextField(USUAL_NAME).addToPage(page, { x: 72, y: 700, width: 160, height: 20 });
  return PDFDocument.load(await source.save());
}

/** The document the field is opened as: one page, the field of the file on it. */
function openedDoc(fields: FormField[]) {
  const base = makeDocState({ id: 'doc', formFields: fields, pageCount: 1 });
  return { ...base, order: [makeOrder(1)[0]!], active: 0, selection: [] };
}

describe('a text past its cap, from the sheet to the export (#131)', () => {
  it('is typed beside a form value, kept, written into the session file, brought back and exported', async () => {
    const loaded = await aPdfWithAField();
    const fields = readForm(loaded)!.fields;

    let state: SessionState = reducer(initialState, { type: 'doc/open', doc: openedDoc(fields) });
    state = reducer(state, { type: 'doc/form/set', name: USUAL_NAME, value: 'ACME' });
    state = reducer(state, { type: 'doc/markup/add', pageId: 'page-0', markup: note });
    state = reducer(state, { type: 'doc/markup/update', id: 'note-1', patch: { text: 'x'.repeat(LONG) } });
    state = reducer(state, { type: 'doc/outline/edit', outline: [bookmark] });
    const doc = state.docs[state.activeDocId!]!;
    state = reducer(state, { type: 'doc/outline/edit', outline: renameOutlineEntry(doc.outline, 'bm-1', 'x'.repeat(LONG)) });
    state = reducer(state, { type: 'doc/metadata/set', patch: { title: 'x'.repeat(LONG) } });

    // The keeper writes the record, and a reload reads it: the texts are gone, the work is not.
    const record = keptSession(state, [], () => 'file-1')!;
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();
    const written = parsed!.documents[0]!;
    expect(written.order[0]!.markups[0]!.text).toBe('');
    expect(written.outline![0]!.title).toBe(UNTITLED_BOOKMARK);
    expect(written.metadata.title).toBe('');
    expect(written.formValues[USUAL_NAME]).toBe('ACME');

    // The session file carries the same record and reads it.
    const fromFile = readSessionFile(writeSessionFile(record, [{ key: 'file-1', bytes: await loaded.save() }])).record;
    expect(fromFile.documents[0]!.order[0]!.markups).toHaveLength(1);
    expect(fromFile.documents[0]!.outline![0]!.title).toBe(UNTITLED_BOOKMARK);

    // The restore puts the work back onto the opened document.
    const restored = applyKeptWork(openedDoc(fields), fromFile.documents[0]!)!;
    const back = reducer(initialState, {
      type: 'session/restore',
      docs: [restored],
      activeId: restored.id,
      settings: fromFile.export,
      lost: [],
      sealed: [],
    });
    const restoredDoc = back.docs[back.activeDocId!]!;
    expect(restoredDoc.order[0]!.markups[0]).toMatchObject({ id: 'note-1', kind: 'note', text: '' });
    expect(restoredDoc.outline![0]!.title).toBe(UNTITLED_BOOKMARK);
    expect(restoredDoc.metadata.title).toBe('');
    expect(restoredDoc.formValues[USUAL_NAME]).toBe('ACME');

    // The export writes the page, the note, the bookmark and the value.
    const result = await exportPdf([{ docId: 'doc', document: loaded }], [exportPage('doc', 0, 0, restoredDoc.order[0]!.markups)], {
      formValues: { doc: restoredDoc.formValues },
      outlines: restoredDoc.outline,
      metadata: restoredDoc.metadata,
    });
    const exported = await PDFDocument.load(result.bytes);
    expect(exported.getPageCount()).toBe(1);
    const notes = annotations(exported, 0).filter((annotation) => annotationSubtype(annotation) === 'Text');
    expect(notes).toHaveLength(1);
    expect(annotationText(notes[0]!, 'Contents')).toBe('');
    expect(readForm(exported)!.fields.find((field) => field.name === USUAL_NAME)?.value).toBe('ACME');
    const outlines = exported.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
    expect(outlines && textOf(outlines.lookup(PDFName.of('First'), PDFDict), 'Title')).toBe(UNTITLED_BOOKMARK);
    expect(exported.getTitle() ?? '').toBe('');
  });
});

describe('the keeper over a record the studio wrote with such text', () => {
  let running: Keeper | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    running?.stop();
    running = null;
    vi.useRealTimers();
  });

  it('AT-T64 brings the work of every document back and does not call the record unreadable', async () => {
    const long = 'x'.repeat(LONG);
    const one = kept('noted.pdf', {
      outline: [{ ...bookmark, title: long }],
      metadata: { ...EMPTY_METADATA, title: long },
    });
    one.document.order[0] = { ...one.document.order[0]!, markups: [{ ...note, text: long }] };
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
    const noted = view.store.state.docs[first!]!;
    expect(noted.order[0]!.markups[0]!.text).toBe('');
    expect(noted.outline![0]!.title).toBe(UNTITLED_BOOKMARK);
    expect(noted.metadata.title).toBe('');
    expect(view.store.state.docs[second!]!.formValues.terms).toBe('accepted');
    expect(count(storage.log, 'commit')).toBe(1);
  });
});
