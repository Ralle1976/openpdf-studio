import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it, vi } from 'vitest';

import { writeSessionFile } from '../../src/core/sessionFile';
import type { KeptDocument } from '../../src/core/keep';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { keptOnOpened } from '../../src/state/keepRecord';
import { bringBackRecord } from '../../src/state/keepRestore';
import { nextDocumentId, openDocument } from '../../src/state/opening';
import { initialState, reducer } from '../../src/state/reducer';
import { openSessionFile } from '../../src/state/sessionFile';
import type { SealedWork, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';
import { session } from './keepHarness';

/**
 * The work kept on a sealed file, on the opening path of the workbench.
 *
 * The structure is read by the engine the workbench ships and the viewer by
 * pdf.js — only the build of the viewer is the one that runs in Node. The
 * password logic that decides is the real one.
 */
vi.mock('../../src/pdf/render', async () => {
  const { openDocument: openWithEngine } = await import('../engine');
  return { openViewer: openWithEngine };
});

/** The word the file of these tests is sealed with; a fixture, and no secret of anyone. */
const OPENING = 'open-sesame';

/** A three page file the workbench itself sealed. */
async function sealedThreePages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 300]);
  doc.addPage([200, 300]);
  doc.addPage([200, 300]);
  await doc.encrypt({ userPassword: OPENING, ownerPassword: OPENING });
  return doc.save();
}

/** The record of work on the sealed file: the first page turned, the third one open. */
function keptSealed(bytes: Uint8Array): KeptDocument {
  const page = (index: number, rotation: 0 | 90) => ({
    id: `page-${index}`,
    sourceIndex: index,
    rotation,
    deleted: false,
    markups: [],
    burns: [],
  });
  return {
    name: 'sealed.pdf',
    sizeBytes: bytes.byteLength,
    file: 'file-0',
    active: 2,
    order: [page(0, 90), page(1, 0), page(2, 0)],
    formValues: {},
    metadata: { ...EMPTY_METADATA },
    stripMetadata: false,
  };
}

/** Work that waits for its password, as a start hands it to the session. */
function waitingOn(name: string, inSlot = true): SealedWork {
  const entry = kept(name);
  return {
    kept: entry.document,
    file: new File([entry.blob as unknown as BlobPart], name, { type: 'application/pdf' }),
    inSlot,
  };
}

function kept(name: string): { blob: Blob; document: KeptDocument } {
  const blob = new Blob([`%PDF-1.7 ${name}`], { type: 'application/pdf' });
  const first = { id: 'page-0', sourceIndex: 0, rotation: 90, deleted: false, markups: [], burns: [] };
  return {
    blob,
    document: {
      name,
      sizeBytes: blob.size,
      file: `file-of-${name}`,
      active: 0,
      order: [first, { ...first, id: 'page-1', sourceIndex: 1, rotation: 0 }],
      formValues: {},
      metadata: { ...EMPTY_METADATA },
      stripMetadata: false,
    },
  };
}

describe('work kept on a sealed file', () => {
  it('AT-T51 is not lost work: the bring-back hands it back as waiting for the password', async () => {
    const bytes = await sealedThreePages();
    const entry = keptSealed(bytes);
    const brought = await bringBackRecord(
      session([entry]),
      { fetch: () => Promise.resolve(new Blob([bytes as unknown as BlobPart])) },
      openDocument,
      () => true,
      true,
    );

    expect(brought?.lost).toEqual([]);
    expect(brought?.docs).toEqual([]);
    expect(brought?.sealed.map((waiting) => [waiting.kept, waiting.inSlot])).toEqual([[entry, true]]);
    expect(brought?.sealed[0]?.file.name).toBe('sealed.pdf');
  });

  it('AT-T52 is not lost work in the session file of another machine either', async () => {
    const bytes = await sealedThreePages();
    const entry = keptSealed(bytes);
    const file = writeSessionFile(session([entry]), [{ key: 'file-0', bytes }]);

    const brought = await openSessionFile(file, openDocument);

    expect(brought?.lost).toEqual([]);
    expect(brought?.sealed.map((waiting) => [waiting.kept, waiting.inSlot])).toEqual([[entry, false]]);
  });

  it('AT-E16 comes back with the password, through the opening path of the workbench', async () => {
    const bytes = await sealedThreePages();
    const entry = keptSealed(bytes);
    const file = new File([bytes as unknown as BlobPart], 'sealed.pdf', { type: 'application/pdf' });

    const opened = await openDocument(nextDocumentId('sealed.pdf'), file, OPENING);
    const doc = keptOnOpened(opened, entry)!;

    expect(doc.pageCount).toBe(3);
    expect(doc.order.map((page) => page.rotation)).toEqual([90, 0, 0]);
    expect(doc.active).toBe(2);
    expect(doc).not.toHaveProperty('password');
    expect(JSON.stringify(entry)).not.toContain(OPENING);
  });
});

describe('work that waits for its password, in the session', () => {
  const ask = (state: SessionState, entry: SealedWork) =>
    reducer(state, {
      type: 'password/ask',
      request: { file: entry.file, wrong: false, rest: [], kept: entry },
    });

  it('AT-T57 stands the document there unsaved when the password opened the file, and asks for the one behind it', () => {
    const one = waitingOn('sealed.pdf');
    const other = waitingOn('second.pdf');
    let state: SessionState = { ...initialState, waiting: [one, other] };
    state = ask(state, one);

    const fresh = makeDocState({ id: 'doc-7-sealed.pdf', name: 'sealed.pdf', source: one.file });
    const doc = { ...fresh, order: one.kept.order.map((page) => ({ ...page })) };
    state = reducer(state, { type: 'sealed/settle', waiting: one, doc });

    expect(state.waiting).toEqual([other]);
    expect(state.passwordRequest).toMatchObject({ kept: other, wrong: false });
    expect(state.order).toEqual(['doc-7-sealed.pdf']);
    expect(state.activeDocId).toBe('doc-7-sealed.pdf');
    // The work is unsaved against the file it was laid on, as it was kept.
    expect(state.docs['doc-7-sealed.pdf']?.initial.order).not.toEqual(state.docs['doc-7-sealed.pdf']?.order);
    // Nothing of it is named lost.
    expect(state.notice?.lost ?? []).toEqual([]);
  });

  it('AT-T58 names the work lost when it does not fit the file the password opened', () => {
    const one = waitingOn('sealed.pdf');
    let state: SessionState = ask({ ...initialState, waiting: [one] }, one);

    state = reducer(state, { type: 'sealed/settle', waiting: one, doc: null });

    expect(state.waiting).toEqual([]);
    expect(state.passwordRequest).toBeNull();
    expect(state.notice).toEqual({ restored: [], lost: ['sealed.pdf'], unreadable: false });
    expect(state.order).toEqual([]);
  });

  it('AT-T59 asks for one file after the other while a question is turned down', () => {
    const one = waitingOn('sealed.pdf');
    const other = waitingOn('second.pdf');
    let state: SessionState = ask({ ...initialState, waiting: [one, other] }, one);

    state = reducer(state, { type: 'password/ask', request: null });
    expect(state.passwordRequest).toMatchObject({ kept: other });

    state = reducer(state, { type: 'password/ask', request: null });
    expect(state.passwordRequest).toBeNull();
    // Turned down is not thrown away.
    expect(state.waiting).toEqual([one, other]);
  });

  it('AT-E21 lays nothing down when the work was thrown away while the file opened', () => {
    const one = waitingOn('sealed.pdf');
    // The work was discarded while the file was opening: nothing waits any
    // more, and the run that comes back lays no document down.
    const state: SessionState = { ...initialState, waiting: [] };
    const doc = { ...makeDocState({ id: 'doc-8-sealed.pdf', name: 'sealed.pdf', source: one.file }) };

    const next = reducer(state, { type: 'sealed/settle', waiting: one, doc });

    expect(next).toBe(state);
    expect(next.order).toEqual([]);
    expect(next.notice?.lost ?? []).toEqual([]);
  });

  it('AT-T59 asks nothing twice when the same work arrives from the slot and from a session file', () => {
    const one = waitingOn('sealed.pdf');
    // A session file names its files by their place; the work is the same.
    const fromFile = { ...one, kept: { ...one.kept, file: 'file-0' } };
    const state: SessionState = { ...initialState, waiting: [one], passwordRequest: null };

    const next = reducer(state, {
      type: 'session/restore',
      docs: [],
      activeId: null,
      settings: session([one.kept]).export,
      lost: [],
      sealed: [fromFile],
    });

    expect(next.waiting).toHaveLength(1);
    expect(next.passwordRequest).toBeNull();
  });

  it('AT-T59 asks nothing twice when the same work is brought back again', () => {
    const one = waitingOn('sealed.pdf');
    let state: SessionState = ask({ ...initialState, waiting: [one] }, one);
    state = reducer(state, { type: 'password/ask', request: null });

    state = reducer(state, {
      type: 'session/restore',
      docs: [],
      activeId: null,
      settings: session([one.kept]).export,
      lost: [],
      sealed: [one],
    });

    expect(state.waiting).toEqual([one]);
    expect(state.passwordRequest).toBeNull();
  });
});
