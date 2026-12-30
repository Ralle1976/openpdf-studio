// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Keeper } from '../../src/state/keeper';
import { KEEP_SETTING_KEY, openKeepSetting } from '../../src/state/keepSetting';
import {
  readVaultFromIndexedDb,
  signatureVaultStore,
  writeVaultToIndexedDb,
} from '../../src/state/signatureVaultStore';
import { makeSlot, opening, start } from './keepHarness';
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

/** A vault with one saved signature in the browser. */
async function vaultWithSignature(): Promise<void> {
  window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
  signatureVaultStore.reload();
  const saved = signatureVaultStore.save({
    name: 'Alice',
    kind: 'signature',
    mode: 'type',
    text: 'Alice',
  });
  await vi.advanceTimersByTimeAsync(50);
  await writeVaultToIndexedDb({ version: 1, items: [saved] });
}

/** The keeper over a slot, with the keeping on. */
async function keeperWithVault() {
  const view = start(makeSlot(), opening(), openKeepSetting());
  running = view.keeper;
  await vi.advanceTimersByTimeAsync(50);
  return view;
}

/** The delete requests the browser was asked for. */
const deleteRequests = (idb: ReturnType<typeof installFakeIndexedDb>) =>
  idb.deletedNames.filter((name) => name === 'openpdf-studio-vault');

describe('the way out of the browser', () => {
  it('#102: a Clear all that meets a blocked delete settles instead of waiting forever', async () => {
    const idb = installFakeIndexedDb();
    await vaultWithSignature();
    const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
      ignoreVersionChange: true,
    });
    const view = await keeperWithVault();

    const clearing = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(2_500);
    // The wait is bounded: the other tab holds the storage, the copy stays.
    expect(await clearing).toBe('held-by-other-tab');
    // One delete request only: a second one would wait in the queue of the
    // browser behind the first one and never be told that it is blocked.
    expect(deleteRequests(idb)).toHaveLength(1);

    // The other tab lets go: the copy goes with it.
    stuckPeer.close();
    await vi.advanceTimersByTimeAsync(50);
    expect(await readVaultFromIndexedDb()).toBeNull();
  });

  it('#102: a second Clear all while the delete is blocked settles too', async () => {
    const idb = installFakeIndexedDb();
    await vaultWithSignature();
    const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
      ignoreVersionChange: true,
    });
    const view = await keeperWithVault();

    const first = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await first).toBe('held-by-other-tab');

    const second = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await second).toBe('held-by-other-tab');
    // Still one request: the second clear waits for the first one.
    expect(deleteRequests(idb)).toHaveLength(1);

    stuckPeer.close();
    await vi.advanceTimersByTimeAsync(50);
  });

  it('#103: a failed clear of the vault is tried again when the tab comes back into view', async () => {
    const idb = installFakeIndexedDb();
    await vaultWithSignature();
    const view = await keeperWithVault();

    idb.state.failDeletes = true;
    const clearing = view.keeper.clearAll();
    await vi.advanceTimersByTimeAsync(50);
    expect(await clearing).toBe('sweep-failed');
    expect(signatureVaultStore.getPersistError()).not.toBeNull();

    // The tab comes back into view: the copy in the vault is tried again.
    const before = deleteRequests(idb).length;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(50);
    expect(deleteRequests(idb)).toHaveLength(before + 1);

    // The storage works again: the next return discards the copy for good.
    idb.state.failDeletes = false;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(50);
    expect(deleteRequests(idb)).toHaveLength(before + 2);
    expect(await readVaultFromIndexedDb()).toBeNull();
  });

  it('#103: a start that finds the keeping off tries to discard the copy in the vault', async () => {
    const idb = installFakeIndexedDb();
    await vaultWithSignature();
    // The keeping stands off: the copy in the vault goes with it.
    window.localStorage.setItem(KEEP_SETTING_KEY, 'off');
    const before = deleteRequests(idb).length;

    await keeperWithVault();
    await vi.advanceTimersByTimeAsync(50);

    expect(deleteRequests(idb)).toHaveLength(before + 1);
    expect(await readVaultFromIndexedDb()).toBeNull();
  });
});
