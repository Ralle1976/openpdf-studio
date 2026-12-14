// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Keeper } from '../../src/state/keeper';
import { KEEP_SETTING_KEY, openKeepSetting } from '../../src/state/keepSetting';
import { makeDocState } from './fixture';
import { breathe, makeSlot, opening, start } from './keepHarness';

let running: Keeper | null = null;

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the switch in the local storage of the origin', () => {
  it('keeps nothing while the entry is absent, or while it says anything but "on"', () => {
    // The storage of a first visitor holds nothing: nothing is kept.
    expect(openKeepSetting().off()).toBe(true);

    window.localStorage.setItem(KEEP_SETTING_KEY, 'off');
    expect(openKeepSetting().off()).toBe(true);

    window.localStorage.setItem(KEEP_SETTING_KEY, '');
    expect(openKeepSetting().off()).toBe(true);

    // Only the word "on" keeps.
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    expect(openKeepSetting().off()).toBe(false);
  });

  it('is written as "on" for the keeping, and taken away when the keeping is turned off', () => {
    openKeepSetting().turn(false);
    expect(window.localStorage.getItem(KEEP_SETTING_KEY)).toBe('on');
    expect(openKeepSetting().off()).toBe(false);

    // Turning the keeping off leaves no entry behind: an entry that said "off"
    // would still be an entry of the browser about its user.
    openKeepSetting().turn(true);
    expect(window.localStorage.getItem(KEEP_SETTING_KEY)).toBeNull();
    expect(openKeepSetting().off()).toBe(true);
  });

  it('keeps nothing where the entry cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    expect(openKeepSetting().off()).toBe(true);
  });

  it('AT-T37 outlives a start: the next start keeps nothing, until the switch is turned on again', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const first = start(makeSlot(), opening(), openKeepSetting());
    running = first.keeper;
    first.send({ type: 'doc/open', doc: makeDocState() });
    first.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    await first.keeper.turnOff();
    await breathe();
    running?.stop();
    running = null;

    // The next start of the origin: another tab, or this one after a reload.
    const storage = makeSlot();
    const next = start(storage, opening(), openKeepSetting());
    running = next.keeper;
    expect(next.store.state.keep.status).toBe('off');
    await breathe();
    expect(storage.log).toEqual(['claim', 'clear', 'giveUp']);
    running?.stop();
    running = null;

    openKeepSetting().turn(false);
    const again = start(makeSlot(), opening(), openKeepSetting());
    running = again.keeper;
    await breathe();
    expect(again.store.state.keep.status).toBe('on');
  });

  it('AT-T42 holds the switch for the tab alone where the entry cannot be written', async () => {
    vi.useFakeTimers();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const storage = makeSlot();
    const view = start(storage, opening(), openKeepSetting());
    running = view.keeper;
    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();

    view.keeper.turnOn();
    await breathe();

    // This tab keeps the unsaved work.
    expect(view.store.state.keep.status).toBe('on');
    expect(storage.record()).not.toBeNull();
    // The entry could not be written: the next start keeps nothing, as the
    // browser of the origin says.
    expect(openKeepSetting().off()).toBe(true);
  });
});
