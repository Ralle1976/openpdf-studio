// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_QUIET_MS, KEEP_SLOW_MS } from '../../src/core/keep';
import { snapshot } from '../../src/state/document';
import type { Keeper } from '../../src/state/keeper';
import { isDirty } from '../../src/state/selectors';
import { makeDocState } from './fixture';
import { asks, breathe, count, event, later, makeSlot, start } from './keepHarness';

let running: Keeper | null = null;

/** The keeper with one open document that carries a change. */
async function changed(options: Parameters<typeof makeSlot>[1] = {}) {
  const storage = makeSlot(null, options);
  const view = start(storage);
  running = view.keeper;
  view.send({ type: 'doc/open', doc: makeDocState() });
  view.send({ type: 'doc/rotate', delta: 90 });
  await breathe();
  return { ...view, storage };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

describe('the keeper of the unsaved work', () => {
  it('AT-T15 writes the first change at once and the changes that follow within the quiet time as one write', async () => {
    const storage = makeSlot();
    const view = start(storage);
    running = view.keeper;

    view.send({ type: 'doc/open', doc: makeDocState() });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(0);

    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(1);

    view.send({ type: 'doc/rotate', delta: 90 });
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS - 1);
    expect(count(storage.log, 'commit')).toBe(1);

    await later(1);
    expect(count(storage.log, 'commit')).toBe(2);
    expect(view.store.state.keep.status).toBe('on');
  });

  it('AT-T16 stores the file of a document once, before the record that names it', async () => {
    const storage = makeSlot();
    const view = start(storage);
    running = view.keeper;
    const source = new File(['%PDF-1.7 sample'], 'sample.pdf', { type: 'application/pdf' });

    view.send({ type: 'doc/open', doc: makeDocState({ source }) });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS);
    await breathe();

    const stored = storage.log.filter((entry) => entry.startsWith('store '));
    expect(stored).toEqual(['store sample.pdf']);
    expect(storage.log.indexOf(stored[0] ?? '')).toBeLessThan(storage.log.indexOf('commit'));
    expect([...storage.files.values()]).toEqual([source]);
    expect(storage.record()?.documents[0]?.file).toBe(storage.files.keys().next().value);
  });

  it('AT-T02 and AT-T23 clear the slot and give it up when the last unsaved document is saved or closed', async () => {
    const storage = makeSlot();
    const view = start(storage);
    running = view.keeper;

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(1);

    // An export of the working document saves it.
    view.send({ type: 'doc/saved', id: 'doc-1', saved: snapshot(view.store.state.docs['doc-1']!) });
    await breathe();
    expect(storage.log.slice(-2)).toEqual(['clear', 'giveUp']);
    expect(storage.record()).toBeNull();
    expect(isDirty(view.store.state.docs['doc-1'] ?? null)).toBe(false);

    // An undo takes the document back out of the file: the slot is taken again.
    view.send({ type: 'doc/undo' });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(2);

    view.send({ type: 'doc/close', id: 'doc-1' });
    await breathe();
    expect(storage.log.slice(-2)).toEqual(['clear', 'giveUp']);
  });

  it('AT-T18 starts a pending write at once when the page is left or hidden', async () => {
    const { storage, send } = await changed();

    send({ type: 'doc/rotate', delta: 90 });
    send({ type: 'doc/rotate', delta: 90 });

    event('pagehide');
    await breathe();
    expect(count(storage.log, 'commit')).toBe(2);

    // The other way round: a fourth turn would put the page back where it started.
    send({ type: 'doc/rotate', delta: -90 });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    event('visibilitychange');
    await breathe();
    expect(count(storage.log, 'commit')).toBe(3);
  });

  it('AT-T31 writes the page the user goes to as a change is written: at once, and the pages that follow within the quiet time together', async () => {
    const { storage, send } = await changed();
    await later(KEEP_QUIET_MS);
    expect(count(storage.log, 'commit')).toBe(1);

    // Not put off until the page is left: a write that starts there does not
    // land in a browser, which tears the page down first.
    send({ type: 'doc/active', position: 1 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(2);
    expect(storage.record()?.documents[0]?.active).toBe(1);

    send({ type: 'doc/active', position: 2 });
    send({ type: 'doc/active', position: 0 });
    await later(KEEP_QUIET_MS - 1);
    expect(count(storage.log, 'commit')).toBe(2);

    await later(1);
    expect(count(storage.log, 'commit')).toBe(3);
    expect(storage.record()?.documents[0]?.active).toBe(0);
  });

  it('AT-T19 lets the keeping not stand until a write works again', async () => {
    let broken = true;
    const { storage, send, store } = await changed({ fails: () => broken });

    expect(count(storage.log, 'commit')).toBe(1);
    expect(store.state.keep.status).toBe('unavailable');
    expect(asks()).toBe(true);

    broken = false;
    send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(2);
    expect(store.state.keep.status).toBe('on');
    expect(asks()).toBe(false);
  });

  it('says that the work is kept only once the first write of a document is done', async () => {
    let release = () => undefined as void;
    const { store } = await changed({ slow: () => new Promise<void>((resolve) => { release = resolve; }) });

    // The file is still being stored: nothing of this document stands yet.
    expect(store.state.keep.status).toBe('on');
    expect(asks()).toBe(true);

    await later(KEEP_SLOW_MS);
    expect(store.state.keep.status).toBe('storing');

    release();
    await breathe();
    expect(store.state.keep.status).toBe('on');
    expect(asks()).toBe(false);
  });
});

describe('the guard of the page', () => {
  it('AT-T13 asks while another tab holds the slot, and no longer when that tab gives it up', async () => {
    let taken = true;
    const { storage, store } = await changed({ taken: () => taken });

    expect(store.state.keep.status).toBe('blocked');
    expect(storage.log).not.toContain('read');
    expect(storage.log).not.toContain('commit');
    expect(asks()).toBe(true);

    taken = false;
    event('focus');
    await breathe();
    expect(store.state.keep.status).toBe('on');
    expect(count(storage.log, 'commit')).toBe(1);
    expect(asks()).toBe(false);
  });

  it('AT-T13 asks when the browser has no lock for tabs, and keeps nothing', async () => {
    const { storage, store } = await changed({ noLocks: () => true });

    expect(storage.log).not.toContain('read');
    expect(storage.log).not.toContain('commit');
    expect(store.state.keep.status).toBe('unavailable');
    expect(asks()).toBe(true);
  });

  it('AT-T13 asks for a change while the slot is still asked for', async () => {
    let release = () => undefined as void;
    const storage = makeSlot(null, { slowClaim: () => new Promise<void>((resolve) => { release = resolve; }) });
    const view = start(storage);
    running = view.keeper;
    await breathe();
    expect(asks()).toBe(false);

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(count(storage.log, 'commit')).toBe(0);
    expect(asks()).toBe(true);

    release();
    await breathe();
    expect(count(storage.log, 'commit')).toBe(1);
    expect(asks()).toBe(false);
  });

  it('AT-T13 asks for nothing while no document carries a change', async () => {
    const storage = makeSlot(null, { taken: () => true });
    const view = start(storage);
    running = view.keeper;

    view.send({ type: 'doc/open', doc: makeDocState() });
    await breathe();

    expect(view.store.state.keep.status).toBe('blocked');
    expect(asks()).toBe(false);
  });
});
