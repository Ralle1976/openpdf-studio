// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Keeper } from '../../src/state/keeper';
import { isDirty } from '../../src/state/selectors';
import { makeDocState } from './fixture';
import {
  breathe,
  count,
  event,
  kept,
  makeSetting,
  makeSlot,
  opening,
  session,
  start,
} from './keepHarness';
import type { Storage } from './keepHarness';

let running: Keeper | null = null;

/** The keeper with one open document that carries a change. */
async function changed(storage: Storage, setting = makeSetting().setting) {
  const view = start(storage, opening(), setting);
  running = view.keeper;
  view.send({ type: 'doc/open', doc: makeDocState() });
  view.send({ type: 'doc/rotate', delta: 90 });
  await breathe();
  return { ...view, storage };
}

/** A slot whose store of a file stays open until the test lets it go. */
function slowStore() {
  let release = () => undefined as void;
  const storage = makeSlot(null, {
    slow: () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  });
  return { storage, release: () => release() };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

describe('a copy that cannot be discarded', () => {
  it('AT-T41 stands off while another tab holds the slot, and clears the copy when the tab comes into view', async () => {
    let taken = true;
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]), { taken: () => taken });
    const view = start(storage, opening(), makeSetting(true).setting);
    running = view.keeper;
    await breathe();

    expect(view.store.state.keep.status).toBe('off');
    expect(view.store.state.order).toEqual([]);
    expect(view.store.state.notice).toBeNull();
    expect(count(storage.log, 'clear')).toBe(0);

    taken = false;
    event('focus');
    await breathe();

    expect(storage.record()).toBeNull();
    expect(view.store.state.keep.status).toBe('off');
    expect(count(storage.log, 'read')).toBe(0);
  });

  it('AT-T41 stands off while the write fails, and clears the copy when the tab comes into view', async () => {
    let failing = true;
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]), { fails: () => failing });
    const view = start(storage, opening(), makeSetting(true).setting);
    running = view.keeper;
    await breathe();

    expect(view.store.state.keep.status).toBe('off');
    expect(count(storage.log, 'clear')).toBe(1);
    expect(storage.record()).not.toBeNull();

    failing = false;
    event('focus');
    await breathe();

    expect(count(storage.log, 'clear')).toBe(2);
    expect(storage.record()).toBeNull();
    expect(view.store.state.keep.status).toBe('off');
  });

  it('AT-T41 clears the copy of a tab that threw the switch while another tab held the slot', async () => {
    let taken = false;
    const setting = makeSetting();
    const storage = makeSlot(null, { taken: () => taken });
    const { keeper, store } = await changed(storage, setting.setting);

    // The other tab takes the slot before it is asked for again.
    taken = true;
    await keeper.turnOff();
    await breathe();
    expect(store.state.keep.status).toBe('off');
    expect(storage.record()).not.toBeNull();

    taken = false;
    event('focus');
    await breathe();
    expect(storage.record()).toBeNull();
  });
});

describe('a write that is open', () => {
  it('AT-T44 stores nothing after the switch is off, and the file whose store was open goes with the copy', async () => {
    const { storage, release } = slowStore();
    const setting = makeSetting();
    const view = start(storage, opening(), setting.setting);
    running = view.keeper;
    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(storage.log).toContain('store sample.pdf');
    expect(count(storage.log, 'commit')).toBe(0);

    const turning = view.keeper.turnOff();
    expect(setting.writes).toEqual([true]);
    expect(view.store.state.keep.status).toBe('off');
    // The copy is discarded once the open write has ended.
    expect(count(storage.log, 'clear')).toBe(0);

    release();
    await turning;
    await breathe();

    expect(count(storage.log, 'commit')).toBe(0);
    expect(storage.files.size).toBe(0);
    expect(storage.record()).toBeNull();
    expect(storage.log.slice(-2)).toEqual(['clear', 'giveUp']);
  });

  it('AT-T44 asks for no second file after the switch is off', async () => {
    const { storage, release } = slowStore();
    const view = start(storage, opening(), makeSetting().setting);
    running = view.keeper;
    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    // The store of the first file is open while a second document changes.
    view.send({
      type: 'doc/open',
      doc: makeDocState({
        id: 'doc-2',
        name: 'second.pdf',
        source: new File(['%PDF-1.7 second'], 'second.pdf', { type: 'application/pdf' }),
      }),
    });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(storage.log.filter((entry) => entry.startsWith('store '))).toEqual(['store sample.pdf']);
    expect(isDirty(view.store.state.docs['doc-2'] ?? null)).toBe(true);

    const turning = view.keeper.turnOff();
    release();
    await turning;
    await breathe();

    expect(storage.log.filter((entry) => entry.startsWith('store '))).toEqual(['store sample.pdf']);
    expect(storage.files.size).toBe(0);
  });
});
