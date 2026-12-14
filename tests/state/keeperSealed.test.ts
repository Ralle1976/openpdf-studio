// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_QUIET_MS } from '../../src/core/keep';
import type { Keeper } from '../../src/state/keeper';
import { nextDocumentId } from '../../src/state/opening';
import { PdfError } from '../../src/pdf/document';
import { isDirty } from '../../src/state/selectors';
import { makeDocState, makeOrder } from './fixture';
import { breathe, count, kept, later, makeSetting, makeSlot, session, start } from './keepHarness';

let running: Keeper | null = null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

/**
 * The opening path of the workbench for files that stay closed until their
 * password comes; every other file opens as the fixture document of its name.
 */
function openingOf(sealed: readonly string[]) {
  return vi.fn((id: string, file: File) => {
    if (sealed.includes(file.name)) {
      return Promise.reject(new PdfError('password-required', 'This PDF is sealed.'));
    }
    return Promise.resolve({ doc: makeDocState({ id, name: file.name, sizeBytes: file.size }), outline: [] });
  });
}

/** The slot of a browser that kept the work of the sealed files, and nothing else. */
function slotWith(...names: string[]) {
  const entries = names.map((name) => kept(name));
  const storage = makeSlot(session(entries.map((entry) => entry.document)));
  for (const { document, blob } of entries) storage.files.set(document.file, blob);
  return { storage, entries };
}

describe('work kept on a sealed file, at a start', () => {
  it('AT-T53 asks for its password instead of naming the work lost', async () => {
    const { storage, entries } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;
    await breathe();

    const [waiting] = view.store.state.waiting;
    expect(view.store.state.waiting).toHaveLength(1);
    expect(waiting).toMatchObject({ kept: entries[0]!.document, inSlot: true });
    expect(waiting?.file.name).toBe('sealed.pdf');
    expect(view.store.state.passwordRequest).toMatchObject({ wrong: false, rest: [], kept: waiting });
    expect(view.store.state.notice).toEqual({ restored: [], lost: [], unreadable: false });
    expect(view.store.state.order).toEqual([]);
    expect(view.open).toHaveBeenCalledTimes(1);
  });

  it('AT-T54 names the waiting work in every record written, and holds the slot while it waits', async () => {
    const { storage, entries } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;
    await breathe();

    // Nothing else is kept: the record carries the waiting work alone.
    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sealed.pdf']);
    expect(storage.record()?.active).toBeNull();
    expect(count(storage.log, 'commit')).toBe(1);
    expect(storage.log).not.toContain('giveUp');
    expect(view.store.state.keep.status).toBe('on');

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS * 2);
    await breathe();

    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sample.pdf', 'sealed.pdf']);
    // The sealed file stays in the slot: the record names it still.
    expect(storage.files.has(entries[0]!.document.file)).toBe(true);
    expect(storage.log).not.toContain('clear');
  });

  it('AT-T55 throws the waiting work away with its file when it is asked to', async () => {
    const { storage, entries } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;
    await breathe();

    view.send({ type: 'sealed/clear' });
    await breathe();

    expect(view.store.state.waiting).toEqual([]);
    expect(view.store.state.passwordRequest).toBeNull();
    await later(KEEP_QUIET_MS * 2);
    await breathe();
    expect(storage.record()).toBeNull();
    expect(storage.files.has(entries[0]!.document.file)).toBe(false);
    // Nothing is kept any more: an idle tab does not stand in the way of another one.
    expect(storage.log).toContain('giveUp');
  });

  it('AT-T56 throws the waiting work away when the keeping is turned off', async () => {
    const { storage } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']), makeSetting().setting);
    running = view.keeper;
    await breathe();

    await view.keeper.turnOff();
    await breathe();

    expect(view.store.state.waiting).toEqual([]);
    expect(view.store.state.passwordRequest).toBeNull();
    expect(storage.record()).toBeNull();
  });

  it('AT-T57 keeps the document the password opened, unsaved, in the record', async () => {
    const { storage, entries } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;
    await breathe();

    // What the answer to the question lays down: the file as its password
    // opened it, with the kept work on it.
    const [waiting] = view.store.state.waiting;
    const opened = makeDocState({ id: nextDocumentId('sealed.pdf'), name: 'sealed.pdf', source: waiting!.file });
    const doc = {
      ...opened,
      order: entries[0]!.document.order.map((page) => ({ ...page })),
      initial: { ...opened.initial, order: makeOrder(3) },
    };
    view.send({ type: 'sealed/settle', waiting: waiting!, doc });
    await later(KEEP_QUIET_MS * 2);
    await breathe();

    expect(view.store.state.waiting).toEqual([]);
    expect(isDirty(view.store.state.docs[doc.id]!)).toBe(true);
    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sealed.pdf']);
    expect(storage.files.get(storage.record()!.documents[0]!.file)).toBe(waiting!.file);
    expect(view.store.state.keep.status).toBe('on');
  });

  it('AT-T57 carries the stored file over when the browser has no room to store it again', async () => {
    const entry = kept('sealed.pdf');
    // The browser is full for the sealed file: storing its bytes a second time
    // would fail, and a record without the waiting entry would sweep the copy.
    const storage = makeSlot(session([entry.document]), { full: (file) => file.name === 'sealed.pdf' });
    storage.files.set(entry.document.file, entry.blob);
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;
    await breathe();

    const [waiting] = view.store.state.waiting;
    const opened = makeDocState({ id: nextDocumentId('sealed.pdf'), name: 'sealed.pdf', source: waiting!.file });
    const doc = {
      ...opened,
      order: entry.document.order.map((page) => ({ ...page })),
      initial: { ...opened.initial, order: makeOrder(3) },
    };
    // The opening path of the workbench hands the key over before it settles.
    view.keeper.adoptFile(doc.id, waiting!.kept.file);
    view.send({ type: 'sealed/settle', waiting: waiting!, doc });
    await later(KEEP_QUIET_MS * 2);
    await breathe();

    // The document's file is the one that was already in the slot: the only
    // copy of the work is not swept by the write that follows the password.
    expect(storage.record()?.documents.map((document) => document.file)).toEqual([entry.document.file]);
    expect(storage.files.has(entry.document.file)).toBe(true);
    expect(storage.log).not.toContain('clear');
    expect(view.store.state.keep.status).toBe('on');
  });

  it('brings the waiting work back once when the start is repeated, as a strict mount does', async () => {
    const { storage } = slotWith('sealed.pdf');
    const view = start(storage, openingOf(['sealed.pdf']));
    running = view.keeper;

    view.keeper.stop();
    view.keeper.start();
    await breathe();

    // The start that was stopped on the way lays nothing down: the work is
    // handed over once, by the start that ran on.
    expect(view.actions.filter((action) => action.type === 'session/restore')).toHaveLength(1);
    expect(view.actions.filter((action) => action.type === 'password/ask')).toHaveLength(0);
    expect(view.store.state.waiting).toHaveLength(1);
    expect(view.store.state.passwordRequest?.kept).toBe(view.store.state.waiting[0]);
  });
});
