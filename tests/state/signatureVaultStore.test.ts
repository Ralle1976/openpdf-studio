// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import {
  clearVaultIndexedDb,
  createSignatureVaultStore,
  isKeepingEnabled,
  readVaultFromIndexedDb,
  SIGNATURE_VAULT_STORAGE_KEY,
  writeVaultToIndexedDb,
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

/**
 * Lightweight in-memory IndexedDB fake tracking created databases and object
 * stores so Issue #63 tests can watch `open`, `deleteDatabase`, reads, and writes.
 */
function installFakeIndexedDb() {
  const databases = new Map<string, Map<string, Map<string, unknown>>>();
  const openedNames: string[] = [];
  const deletedNames: string[] = [];

  const fakeIdb = {
    open(name: string) {
      openedNames.push(name);
      const req: Record<string, unknown> = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        let stores = databases.get(name);
        const needsUpgrade = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const db = {
          objectStoreNames: { contains: (s: string) => stores!.has(s) },
          createObjectStore: (s: string) => {
            if (!stores!.has(s)) stores!.set(s, new Map());
          },
          close: () => undefined,
          transaction(storeName: string) {
            const tx: Record<string, unknown> = { oncomplete: null, onerror: null };
            const store = stores!.get(storeName);
            return {
              ...tx,
              set oncomplete(fn: (() => void) | null) {
                tx.oncomplete = fn;
              },
              get oncomplete() {
                return tx.oncomplete as (() => void) | null;
              },
              set onerror(fn: (() => void) | null) {
                tx.onerror = fn;
              },
              get onerror() {
                return tx.onerror as (() => void) | null;
              },
              objectStore: () => ({
                get: (key: string) => {
                  const getReq: Record<string, unknown> = { result: store?.get(key), onsuccess: null, onerror: null };
                  queueMicrotask(() => (getReq.onsuccess as (() => void) | null)?.());
                  return getReq;
                },
                put: (value: unknown, key: string) => {
                  store?.set(key, value);
                  queueMicrotask(() => (tx.oncomplete as (() => void) | null)?.());
                },
              }),
            };
          },
        };
        req.result = db;
        if (needsUpgrade) (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
    deleteDatabase(name: string) {
      deletedNames.push(name);
      databases.delete(name);
      const req: Record<string, unknown> = { onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
      return req;
    },
  };

  vi.stubGlobal('indexedDB', fakeIdb);
  return { databases, openedNames, deletedNames };
}

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 10));

afterEach(() => {
  vi.unstubAllGlobals();
});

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

  it('Issue #63: with keeping OFF, openpdf-studio-vault never exists after start, save, and clear', async () => {
    const idb = installFakeIndexedDb();
    const storage = makeMemoryStorage();
    const store = createSignatureVaultStore(storage, {
      canPersist: () => false,
      useIndexedDb: true,
    });
    store.save({
      name: 'RAM Only',
      kind: 'signature',
      mode: 'type',
      text: 'RAM Only',
      inkColor: '#14171d',
    });
    store.clear();
    await flushMicrotasks();

    expect(idb.openedNames).toEqual([]);
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
    expect(idb.deletedNames).toContain('openpdf-studio-vault');
  });

  it('Issue #63: falls back to IndexedDB when localStorage refuses writes, restores on reload, and clears both', async () => {
    const idb = installFakeIndexedDb();
    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const store = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    store.save({
      name: 'Fallback Sig',
      kind: 'signature',
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,AAAA',
    });
    await flushMicrotasks();

    // Fallback succeeded: IndexedDB holds the vault and persistError cleared.
    expect(idb.databases.has('openpdf-studio-vault')).toBe(true);
    expect(store.getPersistError()).toBeNull();
    const directRead = await readVaultFromIndexedDb();
    expect(directRead?.items.map((x) => x.name)).toEqual(['Fallback Sig']);

    // A fresh store with empty localStorage hydrates from IndexedDB on start/reload.
    const fresh = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    await flushMicrotasks();
    expect(fresh.getState().items.map((x) => x.name)).toEqual(['Fallback Sig']);

    // Clearing wipes the IndexedDB database completely.
    fresh.clear();
    await flushMicrotasks();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
    expect(await writeVaultToIndexedDb(fresh.getState())).toBe(true);
    await clearVaultIndexedDb();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
  });

  it('clears stale IndexedDB copy after localStorage write so deleted signatures do not return on reload', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectLocal = true;
    const toggleStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectLocal) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const store = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    const first = store.save({ name: 'Sig One', kind: 'signature', mode: 'type', text: 'One' });
    const second = store.save({ name: 'Sig Two', kind: 'signature', mode: 'type', text: 'Two' });
    await flushMicrotasks();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(true);
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // localStorage becomes writable again; deleting one item writes localStorage and clears IDB.
    rejectLocal = false;
    store.remove(second.id);
    await flushMicrotasks();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);

    const reloadedPartial = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    await flushMicrotasks();
    expect(reloadedPartial.getState().items.map((x) => x.name)).toEqual(['Sig One']);

    // Deleting the last signature writes an intentionally empty vault to localStorage;
    // even if a stale IDB record somehow existed, reload must NOT resurrect it.
    await writeVaultToIndexedDb({ version: 1, items: [first] });
    reloadedPartial.remove(first.id);
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(true);
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);

    const reloadedEmpty = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    await flushMicrotasks();
    expect(reloadedEmpty.getState().items).toEqual([]);
  });

  it('removes stale localStorage key on IndexedDB fallback so updates and deletes survive reload', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectLocal = false;
    const toggleStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectLocal) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const store = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    const first = store.save({ name: 'Local Sig', kind: 'signature', mode: 'type', text: 'Local' });
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(true);

    // localStorage fills up: adding a second signature falls back to IDB and removes stale localStorage.
    rejectLocal = true;
    const second = store.save({ name: 'IDB Sig', kind: 'signature', mode: 'type', text: 'IDB' });
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
    expect(idb.databases.has('openpdf-studio-vault')).toBe(true);

    // Reload hydrates both items from IDB rather than the older localStorage state.
    const reloaded = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    await flushMicrotasks();
    expect(reloaded.getState().items.map((x) => x.name)).toEqual(['IDB Sig', 'Local Sig']);

    // Updating and deleting while localStorage stays full persists to IDB cleanly.
    reloaded.rename(second.id, 'IDB Sig Renamed');
    reloaded.remove(first.id);
    await flushMicrotasks();

    const afterDelete = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
    });
    await flushMicrotasks();
    expect(afterDelete.getState().items.map((x) => x.name)).toEqual(['IDB Sig Renamed']);

    // Removing the final item while localStorage is full clears IDB too.
    afterDelete.remove(second.id);
    await flushMicrotasks();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
  });

  it('preserves and persists RAM signatures when Keeping switches OFF -> ON without resurrecting deleted ones (#53)', () => {
    const storage = makeMemoryStorage();
    let keepingOn = false;
    const store = createSignatureVaultStore(storage, {
      canPersist: () => keepingOn,
      useIndexedDb: false,
      listenToStorage: false,
    });

    const ramSig = store.save({
      name: 'RAM Signature',
      kind: 'signature',
      mode: 'type',
      text: 'RAM Signature',
    });
    expect(store.getState().items.map((x) => x.name)).toEqual(['RAM Signature']);
    expect(storage.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // Another tab turns Keeping ON and stores an existing signature first.
    keepingOn = true;
    const otherTab = createSignatureVaultStore(storage, {
      canPersist: () => keepingOn,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const otherSig = otherTab.save({
      name: 'Other Tab Sig',
      kind: 'signature',
      mode: 'type',
      text: 'Other Tab Sig',
    });

    // Reloading on OFF -> ON must keep RAM Signature, merge Other Tab Sig, and persist both.
    store.reload();
    expect(store.getState().items.map((x) => x.id)).toContain(ramSig.id);
    expect(store.getState().items.map((x) => x.id)).toContain(otherSig.id);
    expect(store.getPersistError()).toBeNull();

    const persisted = createSignatureVaultStore(storage, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    expect(persisted.getState().items.map((x) => x.id)).toContain(ramSig.id);
    expect(persisted.getState().items.map((x) => x.id)).toContain(otherSig.id);
    // Exactly one default of kind 'signature' after merge.
    expect(persisted.getState().items.filter((x) => x.isDefault)).toHaveLength(1);

    // Once persisted, deleting ramSig in another tab must NOT resurrect it on reload.
    otherTab.remove(ramSig.id);
    store.reload();
    expect(store.getState().items.map((x) => x.id)).toEqual([otherSig.id]);
  });

  it('preserves and persists RAM signatures on cross-tab storage event when Keeping turns ON (#53)', () => {
    // Tab B starts with Keeping OFF and saves a signature in RAM.
    const tabB = createSignatureVaultStore(window.localStorage, {
      canPersist: isKeepingEnabled,
      useIndexedDb: false,
    });

    try {
      const ramSig = tabB.save({
        name: 'Tab B RAM',
        kind: 'signature',
        mode: 'type',
        text: 'Tab B RAM',
      });
      expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();

      // Tab A turns Keeping ON and writes its own signature.
      window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
      const tabA = createSignatureVaultStore(window.localStorage, {
        canPersist: isKeepingEnabled,
        useIndexedDb: false,
      });
      try {
        const tabASig = tabA.save({
          name: 'Tab A Stored',
          kind: 'signature',
          mode: 'type',
          text: 'Tab A Stored',
        });

        // Browser delivers the Keeping storage event to Tab B.
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: KEEP_SETTING_KEY,
            newValue: 'on',
          }),
        );

        expect(tabB.getState().items.map((x) => x.id)).toContain(ramSig.id);
        expect(tabB.getState().items.map((x) => x.id)).toContain(tabASig.id);

        // Fresh reader sees both persisted in localStorage.
        const fresh = createSignatureVaultStore(window.localStorage, {
          canPersist: isKeepingEnabled,
          useIndexedDb: false,
          listenToStorage: false,
        });
        expect(fresh.getState().items.map((x) => x.id)).toContain(ramSig.id);
        expect(fresh.getState().items.map((x) => x.id)).toContain(tabASig.id);
      } finally {
        tabA.dispose();
      }
    } finally {
      tabB.dispose();
    }
  });

  it('retains unpersisted RAM signatures and persistError across reload on QuotaExceededError, and merges cleanly on recovery (#53)', () => {
    const backing = makeMemoryStorage();
    let rejectWrites = false;
    const flakyStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectWrites) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(flakyStorage, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });

    const shared = tabA.save({ name: 'Shared', kind: 'signature', mode: 'type', text: 'Shared' });

    // Storage hits quota in Tab A while saving a new signature.
    rejectWrites = true;
    const unsaved = tabA.save({ name: 'Unsaved RAM', kind: 'signature', mode: 'type', text: 'Unsaved RAM' });
    expect(tabA.getPersistError()).toBe('QuotaExceededError');
    expect(tabA.getState().items.map((x) => x.id)).toEqual([unsaved.id, shared.id]);

    // Meanwhile Tab B deletes "Shared" and writes "From Tab B".
    tabB.remove(shared.id);
    const fromB = tabB.save({ name: 'From Tab B', kind: 'signature', mode: 'type', text: 'From Tab B' });

    // Reload while quota is STILL exceeded: keeps Unsaved RAM, drops deleted Shared, keeps persistError.
    tabA.reload();
    expect(tabA.getState().items.map((x) => x.id)).toContain(unsaved.id);
    expect(tabA.getState().items.map((x) => x.id)).toContain(fromB.id);
    expect(tabA.getState().items.map((x) => x.id)).not.toContain(shared.id);
    expect(tabA.getPersistError()).toBe('QuotaExceededError');

    // Once quota frees up, reload persists Unsaved RAM + From Tab B and clears persistError.
    rejectWrites = false;
    tabA.reload();
    expect(tabA.getPersistError()).toBeNull();
    const afterRecovery = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    expect(afterRecovery.getState().items.map((x) => x.id)).toContain(unsaved.id);
    expect(afterRecovery.getState().items.map((x) => x.id)).toContain(fromB.id);
    expect(afterRecovery.getState().items.map((x) => x.id)).not.toContain(shared.id);
  });

  it('reads current storage before writing after persistError so signatures deleted by another tab are never resurrected (#53)', () => {
    const backing = makeMemoryStorage();
    let rejectWrites = false;
    const flakyStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectWrites) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(flakyStorage, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });

    const deletedElsewhere = tabA.save({ name: 'Deleted Elsewhere', kind: 'signature', mode: 'type', text: 'Del' });

    // Tab A fails to persist a new signature -> persistError is set, localOnly is unpersisted.
    rejectWrites = true;
    const localOnly = tabA.save({ name: 'Local Only', kind: 'signature', mode: 'type', text: 'Local' });
    expect(tabA.getPersistError()).toBe('QuotaExceededError');

    // Tab B deletes "Deleted Elsewhere" and adds "Kept By B".
    tabB.remove(deletedElsewhere.id);
    const keptByB = tabB.save({ name: 'Kept By B', kind: 'signature', mode: 'type', text: 'B' });

    // Storage becomes writable again and Tab A saves another signature.
    rejectWrites = false;
    const localSecond = tabA.save({ name: 'Local Second', kind: 'signature', mode: 'type', text: 'Local 2' });
    expect(tabA.getPersistError()).toBeNull();

    const finalState = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    }).getState();
    const ids = finalState.items.map((x) => x.id);
    expect(ids).toContain(localSecond.id);
    expect(ids).toContain(localOnly.id);
    expect(ids).toContain(keptByB.id);
    expect(ids).not.toContain(deletedElsewhere.id);
  });
});
