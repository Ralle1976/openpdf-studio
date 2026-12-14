// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_QUIET_MS } from '../../src/core/keep';
import type { Keeper } from '../../src/state/keeper';
import { keepWarning } from '../../src/state/keepRecord';
import { nextDocumentId } from '../../src/state/opening';
import { isDirty } from '../../src/state/selectors';
import { makeDocState } from './fixture';
import { asks, breathe, count, event, kept, later, makeSlot, session, start } from './keepHarness';

let running: Keeper | null = null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

describe('bringing the kept work back', () => {
  it('AT-T17 brings the documents back through the opening path, unsaved, with the export settings', async () => {
    const one = kept('kept.pdf', {
      formValues: { 'invoice.recipient': 'ACME' },
      metadata: { title: 'Q3', author: '', subject: '', keywords: '', creator: '', producer: '' },
      stripMetadata: true,
      active: 1,
    });
    const storage = makeSlot(
      session([one.document], {
        export: { batesEnabled: true, batesScope: 'selection', watermarkEnabled: true },
      }),
    );
    storage.files.set(one.document.file, one.blob);
    const view = start(storage);
    running = view.keeper;
    await breathe();

    const [id] = view.store.state.order;
    const doc = view.store.state.docs[id ?? '']!;
    expect(view.store.state.order).toHaveLength(1);
    expect(doc.id).toMatch(/^doc-\d+-kept\.pdf$/);
    // A document opened later gets an id of its own.
    expect(nextDocumentId('kept.pdf')).not.toBe(doc.id);
    expect(view.open).toHaveBeenCalledWith(doc.id, expect.any(File));
    expect(isDirty(doc)).toBe(true);
    expect(doc.past).toEqual([]);
    expect(doc.future).toEqual([]);
    expect(doc.active).toBe(1);
    expect(doc.order.map((page) => page.rotation)).toEqual([90, 0]);
    expect(doc.formValues).toEqual({ 'invoice.recipient': 'ACME' });
    expect(doc.metadata.title).toBe('Q3');
    expect(doc.stripMetadata).toBe(true);
    expect(view.store.state.activeDocId).toBe(doc.id);
    expect(view.store.state.batesEnabled).toBe(true);
    expect(view.store.state.batesScope).toBe('selection');
    expect(view.store.state.watermarkEnabled).toBe(true);

    // The file is already in the slot: the record is written, the file is not stored again.
    expect(count(storage.log, 'commit')).toBe(1);
    expect(storage.log.some((entry) => entry.startsWith('store '))).toBe(false);
    expect(view.store.state.keep.status).toBe('on');
    expect(asks()).toBe(false);
  });

  it('brings the work back once when the start is repeated, as a strict mount does', async () => {
    const one = kept('kept.pdf');
    const storage = makeSlot(session([one.document]));
    storage.files.set(one.document.file, one.blob);
    const view = start(storage);
    running = view.keeper;

    view.keeper.stop();
    view.keeper.start();
    await breathe();

    expect(view.store.state.order).toHaveLength(1);
    expect(view.actions.filter((action) => action.type === 'session/restore')).toHaveLength(1);
  });

  it('AT-T21 asks again when the work changes while another tab holds the slot, and brings back what the slot holds first', async () => {
    let taken = true;
    const one = kept('kept.pdf');
    const storage = makeSlot(session([one.document]), { taken: () => taken });
    storage.files.set(one.document.file, one.blob);
    const view = start(storage);
    running = view.keeper;
    await breathe();

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(storage.log).not.toContain('read');
    expect(storage.log).not.toContain('commit');

    const claims = count(storage.log, 'claim');
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'claim')).toBe(claims + 1);

    taken = false;
    event('visibilitychange');
    await breathe();

    expect(view.actions.some((action) => action.type === 'session/restore')).toBe(true);
    expect(view.store.state.order).toHaveLength(2);
    expect(storage.log.indexOf('read')).toBeLessThan(storage.log.indexOf('commit'));
    // The open document stays the active one (AT-T08).
    expect(view.store.state.activeDocId).toBe('doc-1');
    expect(count(storage.log, 'commit')).toBe(1);
  });

  it('AT-T22 leaves out a stored file that is not the one the record names, or that cannot be opened', async () => {
    const fine = kept('quarterly-report.pdf');
    const other = kept('a.pdf');
    const sized = kept('b.pdf', { sizeBytes: 999 });
    const broken = kept('c.pdf');
    const storage = makeSlot(session([sized.document, broken.document, fine.document, other.document]));
    for (const { document, blob } of [fine, other, sized, broken]) {
      storage.files.set(document.file, blob);
    }
    const view = start(storage);
    running = view.keeper;
    view.open.mockRejectedValueOnce(new Error('The PDF could not be read.'));
    await breathe();

    expect(view.store.state.order.map((id) => view.store.state.docs[id]?.name)).toEqual([
      'quarterly-report.pdf',
      'a.pdf',
    ]);
    expect(view.store.state.notice?.restored.map((entry) => entry.name)).toEqual([
      'quarterly-report.pdf',
      'a.pdf',
    ]);
    expect(view.store.state.notice?.lost).toEqual(['b.pdf', 'c.pdf']);
    // The files of the lost documents are dropped with the next record.
    expect([...storage.files.keys()]).toEqual(
      expect.arrayContaining([fine.document.file, other.document.file]),
    );
    expect(storage.files.has(broken.document.file)).toBe(false);
  });

  it('AT-T24 keeps the others when the browser has no room for a file, and the warning names the one left out', async () => {
    const storage = makeSlot(null, { full: (file) => file.name === 'notes.pdf' });
    const view = start(storage);
    running = view.keeper;

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({
      type: 'doc/open',
      doc: makeDocState({
        id: 'doc-2',
        name: 'notes.pdf',
        source: new File(['%PDF-1.7 notes'], 'notes.pdf'),
      }),
    });
    view.send({ type: 'doc/rotate', delta: 90 });
    view.send({ type: 'doc/activate', id: 'doc-1' });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();

    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sample.pdf']);
    expect(view.store.state.keep.unkept).toEqual(['doc-2']);
    view.send({ type: 'doc/activate', id: 'doc-2' });
    expect(keepWarning(view.store.state)?.reason).toContain('notes.pdf');
    expect(storage.log.filter((entry) => entry.startsWith('store '))).toEqual([
      'store sample.pdf',
      'store notes.pdf',
    ]);
  });

  it('AT-T24 leaves out a document whose file can no longer be read, without storing it', async () => {
    const storage = makeSlot();
    const view = start(storage);
    running = view.keeper;
    const gone = makeDocState({ id: 'doc-2', name: 'gone.pdf' });
    gone.source = {
      name: 'gone.pdf',
      size: 9,
      slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }),
    } as unknown as File;

    view.send({ type: 'doc/open', doc: gone });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();

    expect(storage.log.some((entry) => entry.startsWith('store '))).toBe(false);
    expect(storage.record()).toBeNull();
    expect(view.store.state.keep.unkept).toEqual(['doc-2']);
    expect(view.store.state.keep.status).toBe('on');
  });
});

describe('a record that cannot be read', () => {
  it('AT-T20 is left as it is, said in the notice, and keeps the work of the session not', async () => {
    const storage = makeSlot({ version: 99, documents: [] });
    const view = start(storage);
    running = view.keeper;
    await breathe();

    expect(view.store.state.notice?.unreadable).toBe(true);
    expect(view.store.state.keep.status).toBe('unavailable');
    expect(storage.log).toContain('giveUp');

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS * 2);
    await breathe();

    expect(count(storage.log, 'commit')).toBe(0);
    expect(count(storage.log, 'clear')).toBe(0);
    expect(storage.record()).toEqual({ version: 99, documents: [] });
    expect(asks()).toBe(true);
  });

  it('AT-T25 is discarded on request, and from then on the work is kept again', async () => {
    const storage = makeSlot({ version: 99 });
    const view = start(storage);
    running = view.keeper;
    await breathe();

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.keeper.discardUnreadable();
    await breathe();

    expect(view.store.state.notice).toBeNull();
    expect(storage.record()).toBeNull();
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(1);
    expect(view.store.state.keep.status).toBe('on');
  });

  it('is not discarded once another tab wrote a record the studio can read', async () => {
    const one = kept('kept.pdf');
    const storage = makeSlot({ version: 99 });
    const view = start(storage);
    running = view.keeper;
    await breathe();

    storage.put(session([one.document]));
    storage.files.set(one.document.file, one.blob);
    view.keeper.discardUnreadable();
    await breathe();

    expect(view.store.state.order.map((id) => view.store.state.docs[id]?.name)).toEqual([
      'kept.pdf',
    ]);
    expect(count(storage.log, 'clear')).toBe(0);
  });
});
