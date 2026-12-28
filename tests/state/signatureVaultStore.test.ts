// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import {
  createSignatureVaultStore,
  isKeepingEnabled,
  SIGNATURE_VAULT_STORAGE_KEY,
} from '../../src/state/signatureVaultStore';
import type { VaultStorage } from '../../src/state/signatureVaultStore';

function makeMemoryStorage(): VaultStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('signatureVaultStore', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('persists save, rename, default, delete, and clear operations across reloads', () => {
    const storage = makeMemoryStorage();
    const store = createSignatureVaultStore(storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const saved = store.save({
      name: 'Primary',
      kind: 'signature',
      mode: 'type',
      text: 'Dr. Ada',
      inkColor: '#1a3e7a',
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(true);

    const second = store.save({
      name: 'Initials',
      kind: 'initials',
      mode: 'draw',
      strokes: [[{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.8 }]],
    });

    store.rename(saved.id, 'Dr. Ada Lovelace');
    store.setDefault(second.id);

    // Reload into a fresh store reading from the same storage
    const reloaded = createSignatureVaultStore(storage);
    expect(reloaded.getState().items).toHaveLength(2);
    expect(reloaded.getState().items.find((x) => x.id === saved.id)?.name).toBe('Dr. Ada Lovelace');
    expect(reloaded.getState().items.find((x) => x.id === second.id)?.isDefault).toBe(true);

    store.remove(saved.id);
    expect(store.getState().items).toHaveLength(1);

    store.clear();
    expect(store.getState().items).toHaveLength(0);
    expect(storage.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    unsubscribe();
  });

  it('recovers gracefully from corrupt storage JSON and quota errors', () => {
    const storage = makeMemoryStorage();
    storage.data.set(SIGNATURE_VAULT_STORAGE_KEY, '{broken json');
    const store = createSignatureVaultStore(storage);
    expect(store.getState().items).toEqual([]);

    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const quotaStore = createSignatureVaultStore(quotaStorage);
    const saved = quotaStore.save({
      name: 'Big Scan',
      kind: 'signature',
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,AAAA',
    });
    expect(saved.name).toBe('Big Scan');
    expect(quotaStore.getState().items).toHaveLength(1);
    expect(quotaStore.getPersistError()).toBe('QuotaExceededError');
  });

  it('does not resurrect a deleted signature when a second tab renames, saves, or sets default (#53)', () => {
    const storage = makeMemoryStorage();
    const tabA = createSignatureVaultStore(storage);
    const first = tabA.save({
      name: 'First',
      kind: 'signature',
      mode: 'type',
      text: 'First',
    });
    const second = tabA.save({
      name: 'Second',
      kind: 'signature',
      mode: 'type',
      text: 'Second',
    });

    // Tab B opens while both signatures exist
    const tabB = createSignatureVaultStore(storage);
    expect(tabB.getState().items.map((x) => x.name)).toEqual(['Second', 'First']);

    // Tab A deletes "First"
    tabA.remove(first.id);
    expect(tabA.getState().items.map((x) => x.name)).toEqual(['Second']);

    // Tab B renames "Second" without having received a storage event first
    tabB.rename(second.id, 'Second renamed');
    expect(tabB.getState().items.map((x) => x.name)).toEqual(['Second renamed']);

    // A third tab sees only "Second renamed" — "First" stays deleted
    const tabC = createSignatureVaultStore(storage);
    expect(tabC.getState().items.map((x) => x.name)).toEqual(['Second renamed']);

    // Tab B saves a new signature and sets default — still must not resurrect "First"
    const third = tabB.save({
      name: 'Third',
      kind: 'signature',
      mode: 'type',
      text: 'Third',
    });
    tabB.setDefault(third.id);
    const tabD = createSignatureVaultStore(storage);
    expect(tabD.getState().items.map((x) => x.name)).toEqual(['Third', 'Second renamed']);
    expect(tabD.getState().items.find((x) => x.id === third.id)?.isDefault).toBe(true);

    // Tab A deletes "Third", then Tab B attempts to rename the already-deleted "Third":
    // Tab B must sync to storage (dropping "Third") and never write it back.
    tabA.remove(third.id);
    tabB.rename(third.id, 'Ghost');
    expect(tabB.getState().items.map((x) => x.name)).toEqual(['Second renamed']);
    expect(createSignatureVaultStore(storage).getState().items.map((x) => x.name)).toEqual(['Second renamed']);
  });

  it('syncs cross-tab storage events for vault updates and keeping switch changes (#53)', () => {
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const tabA = createSignatureVaultStore(window.localStorage, { canPersist: isKeepingEnabled });
    const tabB = createSignatureVaultStore(window.localStorage, { canPersist: isKeepingEnabled });
    const listenerB = vi.fn();
    const unsub = tabB.subscribe(listenerB);

    try {
      const first = tabA.save({
        name: 'First',
        kind: 'signature',
        mode: 'type',
        text: 'First',
      });
      // Browser dispatches a StorageEvent in Tab B when Tab A writes to localStorage
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: SIGNATURE_VAULT_STORAGE_KEY,
          newValue: window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY),
        }),
      );
      expect(tabB.getState().items.map((x) => x.name)).toEqual(['First']);
      expect(listenerB).toHaveBeenCalledTimes(1);

      // Tab A removes "First" and Tab B hears the storage event
      tabA.remove(first.id);
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: SIGNATURE_VAULT_STORAGE_KEY,
          newValue: window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY),
        }),
      );
      expect(tabB.getState().items).toHaveLength(0);

      // Unrelated storage key does not trigger spurious notifications
      const callsBefore = listenerB.mock.calls.length;
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated-key', newValue: '1' }));
      expect(listenerB).toHaveBeenCalledTimes(callsBefore);

      // Turning Keeping OFF in Tab A clears Tab B's vault on storage event
      tabA.save({ name: 'Second', kind: 'signature', mode: 'type', text: 'Second' });
      window.dispatchEvent(new StorageEvent('storage', { key: SIGNATURE_VAULT_STORAGE_KEY }));
      expect(tabB.getState().items).toHaveLength(1);

      window.localStorage.removeItem(KEEP_SETTING_KEY);
      window.dispatchEvent(new StorageEvent('storage', { key: KEEP_SETTING_KEY, newValue: null }));
      expect(tabB.getState().items).toHaveLength(0);
    } finally {
      unsub();
      tabA.dispose();
      tabB.dispose();
    }
  });
});
