// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_QUIET_MS } from '../../src/core/keep';
import type { Keeper } from '../../src/state/keeper';
import { KEEP_SETTING_KEY, openKeepSetting } from '../../src/state/keepSetting';
import {
  createSignatureVaultStore,
  readVaultFromIndexedDb,
  signatureVaultStore,
  SIGNATURE_VAULT_STORAGE_KEY,
  writeVaultToIndexedDb,
} from '../../src/state/signatureVaultStore';
import { LOCALE_KEY } from '../../src/ui/words';
import { makeDocState } from './fixture';
import { breathe, count, kept, later, makeSetting, makeSlot, opening, session, start } from './keepHarness';
import type { Storage } from './keepHarness';
import { installFakeIndexedDb } from './signatureVaultHarness';

let running: Keeper | null = null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  running?.stop();
  running = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

/** One open document with a change, kept by the keeper. */
async function workKept() {
  const setting = makeSetting();
  const storage = makeSlot();
  const view = start(storage, opening(), setting.setting);
  running = view.keeper;
  view.send({ type: 'doc/open', doc: makeDocState() });
  view.send({ type: 'doc/rotate', delta: 90 });
  await breathe();
  return { ...view, storage, setting };
}

/**
 * A slot whose next write of a record, or whose next clear, lands only when
 * the test lets it go. A write that comes after waits for it, the way the
 * browser queues the transactions of one store.
 */
function heldWrite(storage: Storage, kind: 'record' | 'clear') {
  let held = false;
  let release = () => undefined as void;
  let queue = Promise.resolve();
  const commit = storage.slot.commit;
  storage.slot.commit = (next) => {
    const run = queue.then(() => commit(next));
    let answer: Promise<void> = run;
    if (!held && (kind === 'record') === Boolean(next)) {
      held = true;
      answer = new Promise<void>((resolve, reject) => {
        release = () => run.then(resolve, reject);
      });
    }
    queue = answer.catch(() => undefined);
    return answer;
  };
  return { release: () => release(), taken: () => held };
}

describe('a sweep that is owed while the keeper waits for its writes (AT-T68)', () => {
  /** The keeper with a change that is kept, and a second change whose write stays open. */
  async function writing(storage: Storage, setting = makeSetting().setting) {
    const view = start(storage, opening(), setting);
    running = view.keeper;
    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    const open = heldWrite(storage, 'record');
    view.send({ type: 'doc/rotate', delta: 90 });
    await later(KEEP_QUIET_MS);
    expect(open.taken()).toBe(true);
    return { ...view, ...open };
  }

  it('is made although the switch is thrown on again meanwhile, and the copy does not come back', async () => {
    const storage = makeSlot();
    const setting = makeSetting();
    const { keeper, actions, open, release } = await writing(storage, setting.setting);

    const clearing = keeper.clearAll();
    keeper.turnOn();
    await breathe();
    release();
    await clearing;
    await breathe();

    // The enter the switch started swept before it read: nothing was brought back.
    expect(actions.some((action) => action.type === 'session/restore')).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(count(storage.log, 'clear')).toBe(1);
    expect(storage.log.lastIndexOf('clear')).toBeLessThan(storage.log.lastIndexOf('read'));
    // The keeping is on again, and the work as it stands is written, changed or not.
    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sample.pdf']);
    expect(setting.writes).toEqual([true, false]);
    expect(await clearing).toBe('cleared');
  });

  it('is made although the switch is thrown on again while the clear itself is written', async () => {
    const storage = makeSlot();
    const view = start(storage, opening());
    running = view.keeper;
    view.send({ type: 'doc/open', doc: makeDocState() });
    view.send({ type: 'doc/rotate', delta: 90 });
    await breathe();
    expect(storage.record()).not.toBeNull();
    const clear = heldWrite(storage, 'clear');

    const clearing = view.keeper.clearAll();
    await breathe();
    expect(clear.taken()).toBe(true);
    view.keeper.turnOn();
    await breathe();
    clear.release();
    await clearing;
    await breathe();

    expect(await clearing).toBe('cleared');
    // The clear that was written lands, and the enter the switch started sweeps once more before it reads.
    expect(count(storage.log, 'clear')).toBe(2);
    expect(view.actions.some((action) => action.type === 'session/restore')).toBe(false);
    expect(view.open).not.toHaveBeenCalled();
    // The keeping is on again, and the work as it stands is written.
    expect(storage.record()?.documents.map((document) => document.name)).toEqual(['sample.pdf']);
  });

  it('is made by a second Clear all that is asked meanwhile, and both are told so', async () => {
    const storage = makeSlot();
    const { keeper, release } = await writing(storage);
    // The open write of the second change is let go under the first Clear all.
    const first = keeper.clearAll();
    const second = keeper.clearAll();
    release();

    expect(await Promise.all([first, second])).toEqual(['cleared', 'cleared']);
    expect(count(storage.log, 'clear')).toBe(1);
    expect(storage.record()).toBeNull();
  });

  it('empties the browser even where no keeper stands', async () => {
    // The keeper stands no more: the copy in the slot is still the copy the
    // user asked to be gone, and the answer of the clear says what became of it.
    const storage = makeSlot();
    const setting = makeSetting();
    const view = start(storage, opening(), setting.setting);
    running = view.keeper;
    await breathe();
    view.keeper.stop();
    running = null;

    expect(await view.keeper.clearAll()).toBe('cleared');
    expect(count(storage.log, 'clear')).toBe(1);
  });

  it('is named where a stop overtakes it, and a keeper that starts with the switch off makes it', async () => {
    const storage = makeSlot();
    const setting = makeSetting();
    const { keeper, release } = await writing(storage, setting.setting);

    const clearing = keeper.clearAll();
    keeper.stop();
    running = null;
    release();
    expect(await clearing).toBe('sweep-failed');
    expect(count(storage.log, 'clear')).toBe(0);

    const again = start(storage, opening(), setting.setting);
    running = again.keeper;
    await breathe();
    expect(storage.record()).toBeNull();
    expect(again.store.state.order).toEqual([]);
  });
});

describe('the way out of everything', () => {
  it('closes the documents, empties the browser and throws the switch off', async () => {
    const { storage, setting, keeper, store, send } = await workKept();
    expect(storage.record()).not.toBeNull();

    const clearing = keeper.clearAll();

    // The switch is off from this moment: nothing that closes writes again.
    expect(store.state.keep.status).toBe('off');
    expect(setting.writes).toEqual([true]);
    expect(count(storage.log, 'clear')).toBe(0);

    // What actions.clearAll dispatches: the documents close while the sweep
    // of the switch runs, and nothing of them is written.
    send({ type: 'doc/close', id: 'doc-1' });
    await clearing;
    await breathe();

    expect(store.state.order).toEqual([]);
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(storage.log.slice(-3)).toEqual(['claim', 'clear', 'giveUp']);
  });

  it('asks for the slot once more where the keeping stands off, and empties it', async () => {
    const setting = makeSetting(true);
    const one = kept('notes.pdf');
    const storage = makeSlot(session([one.document]));
    storage.files.set(one.document.file, one.blob);
    const view = start(storage, opening(), setting.setting);
    running = view.keeper;
    await breathe();

    // The start with the switch off already swept the slot: nothing of the
    // copy is left, and the log notes one sweep.
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);

    await view.keeper.clearAll();
    await breathe();

    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(storage.log.slice(-4)).toEqual(['giveUp', 'claim', 'clear', 'giveUp']);
  });

  it('throws a record away that cannot be read, and takes the notice of it away', async () => {
    const setting = makeSetting();
    const storage = makeSlot({ version: 99 });
    const view = start(storage, opening(), setting.setting);
    running = view.keeper;
    await breathe();

    expect(view.store.state.notice).toEqual({ restored: [], lost: [], unreadable: true });

    await view.keeper.clearAll();
    await breathe();

    expect(view.store.state.notice).toBeNull();
    expect(storage.record()).toBeNull();
    expect(setting.writes).toEqual([true]);
  });

  it('Issue #54: reports accurate ClearOutcome for cleared, held-by-other-tab, sweep-failed, and unsupported', async () => {
    // held-by-other-tab
    const takenSetting = makeSetting();
    const takenStorage = makeSlot();
    takenStorage.slot.claim = async () => 'taken';
    const takenView = start(takenStorage, opening(), takenSetting.setting);
    running = takenView.keeper;
    await breathe();
    expect(await takenView.keeper.clearAll()).toBe('held-by-other-tab');
    takenView.keeper.stop();

    // sweep-failed
    const failSetting = makeSetting();
    const failStorage = makeSlot();
    failStorage.slot.commit = async () => {
      throw new Error('commit failed');
    };
    const failView = start(failStorage, opening(), failSetting.setting);
    running = failView.keeper;
    await breathe();
    expect(await failView.keeper.clearAll()).toBe('sweep-failed');
    failView.keeper.stop();

    // unsupported
    const unsupSetting = makeSetting();
    const unsupStorage = makeSlot();
    unsupStorage.slot.claim = async () => 'unsupported';
    const unsupView = start(unsupStorage, opening(), unsupSetting.setting);
    running = unsupView.keeper;
    await breathe();
    expect(await unsupView.keeper.clearAll()).toBe('unsupported');
    unsupView.keeper.stop();

    // synchronous storage event during setting.turn(true) must not race switchOff() into sweep-failed
    let syncOff = false;
    const syncStorage = makeSlot();
    const syncSetting = {
      off: () => syncOff,
      turn: (next: boolean) => {
        syncOff = next;
        window.dispatchEvent(new StorageEvent('storage', { key: 'openpdf-studio-keeping' }));
      },
    };
    const syncView = start(syncStorage, opening(), syncSetting);
    running = syncView.keeper;
    await breathe();
    expect(await syncView.keeper.clearAll()).toBe('cleared');
    syncView.keeper.stop();

    // slot.claim() rejection resolves cleanly to sweep-failed instead of throwing unhandled
    const rejectSetting = makeSetting();
    const rejectStorage = makeSlot();
    rejectStorage.slot.claim = async () => {
      throw new Error('locks unavailable');
    };
    const rejectView = start(rejectStorage, opening(), rejectSetting.setting);
    running = rejectView.keeper;
    await breathe();
    expect(await rejectView.keeper.clearAll()).toBe('sweep-failed');
  });

  it('Issue #97: clearAll removes non-"on" keeping entries and openpdf-studio-locale', async () => {
    window.localStorage.setItem(KEEP_SETTING_KEY, 'off');
    window.localStorage.setItem(LOCALE_KEY, 'de');
    const storage = makeSlot();
    const view = start(storage, opening(), openKeepSetting());
    running = view.keeper;
    await breathe();

    const outcome = await view.keeper.clearAll();
    expect(outcome).toBe('cleared');
    expect(window.localStorage.getItem(KEEP_SETTING_KEY)).toBeNull();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });

  it('Issue #93: clearAll surfaces blocked/failed vault IndexedDB delete, retries on second clearAll, and preserves persistError', async () => {
    const idb = installFakeIndexedDb();
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    signatureVaultStore.reload();
    const saved = signatureVaultStore.save({ name: 'Sig', kind: 'signature', mode: 'type', text: 'Alice' });
    await vi.advanceTimersByTimeAsync(50);
    await writeVaultToIndexedDb({ version: 1, items: [saved] });

    const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
      ignoreVersionChange: true,
    });

    const storage = makeSlot();
    const view = start(storage, opening(), openKeepSetting());
    running = view.keeper;
    await breathe();

    const clearingPromise = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await clearingPromise).toBe('held-by-other-tab');
    expect(signatureVaultStore.getPersistError()).not.toBeNull();

    // RAM-only save while keeping is off must not erase persistError from blocked clear
    signatureVaultStore.save({ name: 'Temp', kind: 'signature', mode: 'type', text: 'Bob' });
    expect(signatureVaultStore.getPersistError()).not.toBeNull();

    // Unblock and retry clearAll(): must succeed and return 'cleared'
    stuckPeer.close();
    await vi.advanceTimersByTimeAsync(50);
    const retryPromise = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(50);
    expect(await retryPromise).toBe('cleared');
    expect(await readVaultFromIndexedDb()).toBeNull();

    // Failed IDB delete surfaces 'sweep-failed'
    idb.state.failDeletes = true;
    const failPromise = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(50);
    expect(await failPromise).toBe('sweep-failed');
    expect(signatureVaultStore.getPersistError()).not.toBeNull();
    idb.state.failDeletes = false;
    await view.keeper.clearAll();
  });

  it('Issue #93: shipped createSignatureVaultStore() writes zero bytes when keeping is off and discards IDB mirror on startup', async () => {
    installFakeIndexedDb();
    await writeVaultToIndexedDb({
      version: 1,
      items: [
        {
          id: 'stale-1',
          name: 'Stale',
          kind: 'signature',
          mode: 'type',
          text: 'Stale',
          inkColor: '#000000',
          strokes: [],
          aspectRatio: 1,
          createdAt: 1,
          updatedAt: 1,
          isDefault: false,
        },
      ],
    });
    window.localStorage.removeItem(KEEP_SETTING_KEY);

    const store = createSignatureVaultStore();
    try {
      await vi.advanceTimersByTimeAsync(50);
      expect(await readVaultFromIndexedDb()).toBeNull();
      expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();

      store.save({ name: 'RamOnly', kind: 'signature', mode: 'type', text: 'RamOnly' });
      expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();
      expect(await readVaultFromIndexedDb()).toBeNull();
    } finally {
      store.dispose();
    }
  });
});
