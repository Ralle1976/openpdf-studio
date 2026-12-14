// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_WARNING } from '../../src/core/keep';
import type { Keeper } from '../../src/state/keeper';
import { keepWarning } from '../../src/state/keepRecord';
import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import { makeDocState } from './fixture';
import { asks, breathe, count, makeSetting, makeSlot, opening, start } from './keepHarness';
import type { Storage } from './keepHarness';

let running: Keeper | null = null;

const REASON = 'Nothing is kept in this browser, and a reload or a closed tab loses the unsaved work.';

/** The keeper with one open document that carries a change. */
async function changed(storage: Storage, setting = makeSetting().setting) {
  const view = start(storage, opening(), setting);
  running = view.keeper;
  view.send({ type: 'doc/open', doc: makeDocState() });
  view.send({ type: 'doc/rotate', delta: 90 });
  await breathe();
  return { ...view, storage };
}

/** What the browser fires in this tab when another tab changes the entry. */
function changedElsewhere() {
  window.dispatchEvent(new StorageEvent('storage', { key: KEEP_SETTING_KEY, newValue: 'off' }));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

describe('another tab throws the switch', () => {
  it('AT-T38 turns the keeping off here too, and this tab writes no entry', async () => {
    const setting = makeSetting();
    const { storage, store } = await changed(makeSlot(), setting.setting);

    setting.put(true);
    changedElsewhere();
    expect(store.state.keep.status).toBe('off');

    await breathe();
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(storage.log.slice(-4)).toEqual(['giveUp', 'claim', 'clear', 'giveUp']);
    expect(setting.writes).toEqual([]);
    expect(keepWarning(store.state)).toEqual({ text: KEEP_WARNING, reason: REASON });
    expect(asks()).toBe(true);
  });

  it('AT-T39 turns the keeping back on here too, and this tab writes no entry', async () => {
    const setting = makeSetting();
    const { storage, keeper, store } = await changed(makeSlot(), setting.setting);
    await keeper.turnOff();
    await breathe();
    const cleared = storage.log.length;

    setting.put(false);
    changedElsewhere();
    await breathe();

    expect(store.state.keep.status).toBe('on');
    expect(storage.record()?.documents).toHaveLength(1);
    expect(storage.log.slice(cleared)).toEqual(['claim', 'read', 'store sample.pdf', 'commit']);
    expect(setting.writes).toEqual([true]);
  });

  it('AT-T38 reads the entry again rather than the message', async () => {
    const { storage, store } = await changed(makeSlot());

    // The entry of another storage, and a message that names the entry but
    // does not say what stands there.
    window.dispatchEvent(new StorageEvent('storage', { key: 'another-entry', newValue: 'x' }));
    changedElsewhere();
    await breathe();

    expect(store.state.keep.status).toBe('on');
    expect(count(storage.log, 'clear')).toBe(0);
  });
});
