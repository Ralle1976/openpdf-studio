// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_QUIET_MS, KEEP_WARNING } from '../../src/core/keep';
import { Keeper } from '../../src/state/keeper';
import { isKept, keepWarning, needsLeaveGuard } from '../../src/state/keepRecord';
import { isDirty } from '../../src/state/selectors';
import { signatureVaultStore } from '../../src/state/signatureVaultStore';
import { LOCALE_KEY } from '../../src/ui/words';
import { makeDocState } from './fixture';
import {
  asks,
  breathe,
  count,
  kept,
  later,
  makeSetting,
  makeSlot,
  opening,
  session,
  start,
} from './keepHarness';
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

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
});

describe('a start with the switch off', () => {
  it('AT-T32 asks for the slot and clears it without reading it, and keeps nothing from then on', async () => {
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]));
    storage.files.set(one.document.file, one.blob);

    const view = start(storage, opening(), makeSetting(true).setting);
    running = view.keeper;
    // From the first moment, before the slot has answered.
    expect(view.store.state.keep.status).toBe('off');

    await breathe();
    expect(storage.log).toEqual(['claim', 'clear', 'giveUp']);
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);

    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS);
    expect(storage.log).toEqual(['claim', 'clear', 'giveUp']);
    expect(view.store.state.keep.status).toBe('off');
  });

  it('AT-T40 brings nothing back from a copy that can be read, and shows no notice', async () => {
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]));
    storage.files.set(one.document.file, one.blob);

    const view = start(storage, opening(), makeSetting(true).setting);
    running = view.keeper;
    await breathe();

    expect(view.open).not.toHaveBeenCalled();
    expect(view.store.state.order).toEqual([]);
    expect(view.store.state.notice).toBeNull();
    expect(view.actions).toEqual([{ type: 'keep/set', status: 'off', unkept: [] }]);
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
  });

  it('AT-T40 clears a copy that cannot be read as well, and shows no notice', async () => {
    const storage = makeSlot({ version: 99 });
    const view = start(storage, opening(), makeSetting(true).setting);
    running = view.keeper;
    await breathe();

    expect(view.store.state.notice).toBeNull();
    expect(storage.log).toEqual(['claim', 'clear', 'giveUp']);
    expect(storage.record()).toBeNull();
  });

  it('AT-T33 keeps nothing while the switch is off, and the status bar names the switch', async () => {
    const { storage, store } = await changed(makeSlot(), makeSetting(true).setting);

    expect(storage.log).not.toContain('read');
    expect(count(storage.log, 'commit')).toBe(0);
    expect(store.state.keep.status).toBe('off');
    expect(keepWarning(store.state)).toEqual({ text: KEEP_WARNING, reason: REASON });
    expect(isKept(store.state)).toBe(false);
    // The browser is asked before the page is left.
    expect(needsLeaveGuard(store.state)).toBe(true);
    expect(asks()).toBe(true);
  });
});

describe('throwing the switch in this tab', () => {
  it('AT-T34 discards the kept copy at once and leaves the open documents as they are', async () => {
    const setting = makeSetting();
    const { storage, keeper, store } = await changed(makeSlot(), setting.setting);
    expect(store.state.keep.status).toBe('on');
    expect(count(storage.log, 'commit')).toBe(1);

    const turning = keeper.turnOff();
    expect(setting.writes).toEqual([true]);
    expect(store.state.keep.status).toBe('off');
    await turning;
    await breathe();

    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(storage.log.slice(-3)).toEqual(['claim', 'clear', 'giveUp']);
    expect(store.state.order).toEqual(['doc-1']);
    expect(isDirty(store.state.docs['doc-1'] ?? null)).toBe(true);
    expect(needsLeaveGuard(store.state)).toBe(true);
  });

  it('AT-T34 throws the switch while the slot is still asked for, and discards the copy once the slot is held', async () => {
    let answer = () => undefined as void;
    let claims = 0;
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]), {
      // The first claim answers right behind the switch; the second stays open
      // until the test lets it go.
      slowClaim: () => {
        claims += 1;
        return claims === 1
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              answer = resolve;
            });
      },
    });
    storage.files.set(one.document.file, one.blob);
    const view = start(storage, opening());
    running = view.keeper;
    expect(storage.log).toEqual(['claim']);

    const turning = view.keeper.turnOff();
    await breathe();
    expect(view.store.state.keep.status).toBe('off');
    // The claim that was open no longer counts: the slot was asked for again.
    expect(storage.log).toEqual(['claim', 'giveUp', 'claim']);

    answer();
    await turning;
    await breathe();

    expect(count(storage.log, 'read')).toBe(0);
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(storage.log.slice(-2)).toEqual(['clear', 'giveUp']);
  });

  it('AT-T34 throws a switch that is off already without asking for the slot again', async () => {
    const setting = makeSetting(true);
    const { storage, keeper, store } = await changed(makeSlot(), setting.setting);
    const before = storage.log.length;

    await keeper.turnOff();

    expect(setting.writes).toEqual([]);
    expect(storage.log).toHaveLength(before);
    expect(store.state.keep.status).toBe('off');
  });

  it('AT-T36 writes the work that is unsaved at that moment when the switch is turned on again, changed or not', async () => {
    const setting = makeSetting();
    const { storage, keeper, store } = await changed(makeSlot(), setting.setting);
    await keeper.turnOff();
    await breathe();
    expect(storage.record()).toBeNull();

    keeper.turnOn();
    expect(setting.writes).toEqual([true, false]);
    expect(store.state.keep.status).toBe('checking');

    await breathe();
    expect(store.state.keep.status).toBe('on');
    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sample.pdf']);
    expect(isKept(store.state)).toBe(true);
    expect(needsLeaveGuard(store.state)).toBe(false);
  });

  it('AT-T36 keeps nothing after the switch is turned on again while nothing is unsaved', async () => {
    const setting = makeSetting(true);
    const storage = makeSlot();
    const view = start(storage, opening(), setting.setting);
    running = view.keeper;
    await breathe();
    view.send({ type: 'doc/open', doc: makeDocState() });
    await breathe();
    const before = storage.log.length;

    view.keeper.turnOn();
    await breathe();

    expect(view.store.state.keep.status).toBe('on');
    // The record is read and found empty, and a session with nothing to keep
    // gives the slot back.
    expect(storage.log.slice(before)).toEqual(['claim', 'read', 'giveUp']);
  });

  it('persists the keeping setting to "on" before reloading the signature vault on turnOn()', () => {
    const order: string[] = [];
    let isOff = true;
    const setting = {
      off: () => isOff,
      turn: (off: boolean) => {
        isOff = off;
        order.push(`setting:${off ? 'off' : 'on'}`);
      },
    };
    const reloadSpy = vi.spyOn(signatureVaultStore, 'reload').mockImplementation(() => {
      order.push('vault:reload');
      return signatureVaultStore.getState();
    });
    try {
      const view = start(makeSlot(), opening(), setting);
      running = view.keeper;
      order.length = 0;

      view.keeper.turnOn();
      expect(order).toEqual(['setting:on', 'vault:reload']);
    } finally {
      reloadSpy.mockRestore();
    }
  });
});

describe('the entry of the language goes with the switch (AT-T66)', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('is taken away when the switch is thrown off', async () => {
    window.localStorage.setItem(LOCALE_KEY, 'de');
    const { keeper } = await changed(makeSlot());

    await keeper.turnOff();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });

  it('is taken away by a start that finds the switch off', async () => {
    window.localStorage.setItem(LOCALE_KEY, 'de');
    const view = start(makeSlot(), opening(), makeSetting(true).setting);
    running = view.keeper;

    await breathe();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });

  it('is taken away by a Clear all that finds no keeper', async () => {
    window.localStorage.setItem(LOCALE_KEY, 'de');
    const keeper = new Keeper(makeSlot().slot, { dispatch: () => undefined, open: opening() }, makeSetting(true).setting);

    expect(await keeper.clearAll()).toBe('cleared');
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });
});
