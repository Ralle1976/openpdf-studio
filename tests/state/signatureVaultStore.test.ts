import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearVaultIndexedDb,
  createSignatureVaultStore,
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
});
