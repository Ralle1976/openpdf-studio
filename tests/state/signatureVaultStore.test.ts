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
 * Lightweight in-memory IndexedDB fake tracking created databases, object
 * stores, transactions, read errors, and deferred write windows.
 */
function installFakeIndexedDb() {
  type FakeConnection = {
    name: string;
    closed: boolean;
    onversionchange: (() => void) | null;
    close: () => void;
  };
  const databases = new Map<string, Map<string, Map<string, unknown>>>();
  const openConnections = new Map<string, Set<FakeConnection>>();
  const pendingDeleteWaiters = new Map<string, Array<() => void>>();
  const activeBlockedDeletes = new Map<string, number>();
  const pendingOpenWaiters = new Map<string, Array<() => void>>();
  const openedNames: string[] = [];
  const deletedNames: string[] = [];
  const transactions: Array<{ mode: string; ops: string[] }> = [];
  let abortedUpgrades = 0;
  let versionChangeCount = 0;
  let closeOnVersionChangeCount = 0;
  const state = {
    failOpen: false,
    failReads: false,
    failWrites: false,
    failDeletes: false,
    blockNextDelete: false,
    pauseWrites: false,
    latencyMs: 0,
    onBeforeWriteComplete: null as (() => void) | null,
    onAfterWriteComplete: null as (() => void) | null,
    onBeforeDeleteKey: null as (() => void) | null,
    onBeforeReadModifyWriteGet: null as (() => void) | null,
  };
  const pausedWriteCallbacks: Array<() => void> = [];
  const blockedDeleteCallbacks: Array<() => void> = [];

  const schedule = (fn: () => void) => {
    if (state.latencyMs > 0) {
      setTimeout(fn, state.latencyMs);
    } else {
      queueMicrotask(fn);
    }
  };

  const getConnSet = (name: string) => {
    let set = openConnections.get(name);
    if (!set) {
      set = new Set();
      openConnections.set(name, set);
    }
    return set;
  };

  const beginBlockedDelete = (name: string) => {
    activeBlockedDeletes.set(name, (activeBlockedDeletes.get(name) ?? 0) + 1);
  };

  const endBlockedDelete = (name: string) => {
    const next = (activeBlockedDeletes.get(name) ?? 0) - 1;
    if (next > 0) {
      activeBlockedDeletes.set(name, next);
      return;
    }
    activeBlockedDeletes.delete(name);
    const waiters = pendingOpenWaiters.get(name);
    if (!waiters || waiters.length === 0) return;
    const ready = waiters.splice(0, waiters.length);
    for (const run of ready) queueMicrotask(run);
  };

  const maybeUnblockDeletes = (name: string) => {
    const conns = openConnections.get(name);
    if (conns && conns.size > 0) return;
    const waiters = pendingDeleteWaiters.get(name);
    if (!waiters || waiters.length === 0) return;
    const ready = waiters.splice(0, waiters.length);
    for (const run of ready) queueMicrotask(run);
  };

  const openExternalConnection = (
    name: string,
    opts?: { ignoreVersionChange?: boolean },
  ) => {
    let stores = databases.get(name);
    if (!stores) {
      stores = new Map();
      databases.set(name, stores);
    }
    const conn: FakeConnection = {
      name,
      closed: false,
      onversionchange: null,
      close: () => {
        if (conn.closed) return;
        conn.closed = true;
        openConnections.get(name)?.delete(conn);
        maybeUnblockDeletes(name);
      },
    };
    if (!opts?.ignoreVersionChange) {
      conn.onversionchange = () => conn.close();
    }
    getConnSet(name).add(conn);
    return conn;
  };

  const flushPausedWrites = () => {
    const callbacks = pausedWriteCallbacks.splice(0, pausedWriteCallbacks.length);
    for (const cb of callbacks) cb();
  };

  const flushBlockedDeletes = () => {
    const callbacks = blockedDeleteCallbacks.splice(0, blockedDeleteCallbacks.length);
    for (const cb of callbacks) cb();
  };

  const fakeIdb = {
    open(name: string) {
      openedNames.push(name);
      const req: Record<string, unknown> = {
        result: null,
        transaction: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      const runOpen = () => {
        if (state.failOpen) {
          (req.onerror as (() => void) | null)?.();
          return;
        }
        let stores = databases.get(name);
        const needsUpgrade = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const conn: FakeConnection = {
          name,
          closed: false,
          onversionchange: null,
          close: () => {
            if (conn.closed) return;
            conn.closed = true;
            openConnections.get(name)?.delete(conn);
            maybeUnblockDeletes(name);
          },
        };
        getConnSet(name).add(conn);
        const db = {
          objectStoreNames: { contains: (s: string) => stores!.has(s) },
          createObjectStore: (s: string) => {
            if (!stores!.has(s)) stores!.set(s, new Map());
          },
          get onversionchange() {
            return conn.onversionchange;
          },
          set onversionchange(fn: (() => void) | null) {
            conn.onversionchange = fn;
          },
          close: () => conn.close(),
          transaction(storeName: string, mode = 'readonly') {
            const txLog = { mode, ops: [] as string[] };
            transactions.push(txLog);
            const tx: Record<string, unknown> = { oncomplete: null, onerror: null, onabort: null };
            const store = stores!.get(storeName);
            const scheduleComplete = (commitAction: () => void) => {
              const finish = () => {
                if (state.failWrites) {
                  (tx.onerror as (() => void) | null)?.();
                  return;
                }
                state.onBeforeWriteComplete?.();
                commitAction();
                (tx.oncomplete as (() => void) | null)?.();
                state.onAfterWriteComplete?.();
              };
              if (state.pauseWrites) {
                pausedWriteCallbacks.push(finish);
              } else {
                schedule(finish);
              }
            };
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
              set onabort(fn: (() => void) | null) {
                tx.onabort = fn;
              },
              get onabort() {
                return tx.onabort as (() => void) | null;
              },
              abort: () => {
                queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
              },
              objectStore: () => ({
                get: (key: string) => {
                  txLog.ops.push('get');
                  const getReq: Record<string, unknown> = { result: undefined, onsuccess: null, onerror: null };
                  schedule(() => {
                    if (mode === 'readwrite') {
                      state.onBeforeReadModifyWriteGet?.();
                    }
                    getReq.result = databases.get(name)?.get(storeName)?.get(key);
                    if (state.failReads && mode === 'readonly') {
                      (getReq.onerror as (() => void) | null)?.();
                    } else {
                      (getReq.onsuccess as (() => void) | null)?.();
                    }
                  });
                  return getReq;
                },
                put: (value: unknown, key: string) => {
                  txLog.ops.push('put');
                  scheduleComplete(() => {
                    store?.set(key, value);
                  });
                },
                delete: (key: string) => {
                  txLog.ops.push('delete');
                  scheduleComplete(() => {
                    state.onBeforeDeleteKey?.();
                    store?.delete(key);
                  });
                },
              }),
            };
          },
        };
        req.result = db;
        if (needsUpgrade) {
          let upgradeAborted = false;
          req.transaction = {
            abort: () => {
              upgradeAborted = true;
              abortedUpgrades += 1;
              conn.close();
              databases.delete(name);
            },
          };
          (req.onupgradeneeded as (() => void) | null)?.();
          req.transaction = null;
          if (upgradeAborted) {
            (req.onerror as (() => void) | null)?.();
            return;
          }
        }
        (req.onsuccess as (() => void) | null)?.();
      };
      schedule(() => {
        if ((activeBlockedDeletes.get(name) ?? 0) > 0) {
          let waiters = pendingOpenWaiters.get(name);
          if (!waiters) {
            waiters = [];
            pendingOpenWaiters.set(name, waiters);
          }
          waiters.push(runOpen);
          return;
        }
        runOpen();
      });
      return req;
    },
    deleteDatabase(name: string) {
      deletedNames.push(name);
      const req: Record<string, unknown> = { onsuccess: null, onerror: null, onblocked: null };
      schedule(() => {
        if (state.failDeletes) {
          (req.onerror as (() => void) | null)?.();
          return;
        }
        if (state.blockNextDelete) {
          state.blockNextDelete = false;
          beginBlockedDelete(name);
          (req.onblocked as (() => void) | null)?.();
          blockedDeleteCallbacks.push(() => {
            if (state.failDeletes) {
              (req.onerror as (() => void) | null)?.();
            } else {
              databases.delete(name);
              (req.onsuccess as (() => void) | null)?.();
            }
            endBlockedDelete(name);
          });
          return;
        }
        const conns = openConnections.get(name);
        if (conns && conns.size > 0) {
          for (const conn of Array.from(conns)) {
            versionChangeCount += 1;
            const wasOpen = !conn.closed;
            conn.onversionchange?.();
            if (wasOpen && conn.closed) {
              closeOnVersionChangeCount += 1;
            }
          }
        }
        const remaining = openConnections.get(name);
        if (remaining && remaining.size > 0) {
          beginBlockedDelete(name);
          (req.onblocked as (() => void) | null)?.();
          let waiters = pendingDeleteWaiters.get(name);
          if (!waiters) {
            waiters = [];
            pendingDeleteWaiters.set(name, waiters);
          }
          waiters.push(() => {
            if (state.failDeletes) {
              (req.onerror as (() => void) | null)?.();
            } else {
              databases.delete(name);
              (req.onsuccess as (() => void) | null)?.();
            }
            endBlockedDelete(name);
          });
          return;
        }
        databases.delete(name);
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  };

  vi.stubGlobal('indexedDB', fakeIdb);
  return {
    databases,
    openConnections,
    openedNames,
    deletedNames,
    transactions,
    get abortedUpgrades() {
      return abortedUpgrades;
    },
    get versionChangeCount() {
      return versionChangeCount;
    },
    get closeOnVersionChangeCount() {
      return closeOnVersionChangeCount;
    },
    state,
    openExternalConnection,
    flushPausedWrites,
    flushBlockedDeletes,
  };
}

function installFakeBroadcastChannel() {
  const channels = new Map<string, Set<FakeBroadcastChannel>>();
  const posted: Array<{ name: string; data: unknown }> = [];

  class FakeBroadcastChannel {
    readonly name: string;
    onmessage: ((event: MessageEvent) => void) | null = null;
    private closed = false;

    constructor(name: string) {
      this.name = name;
      let group = channels.get(name);
      if (!group) {
        group = new Set();
        channels.set(name, group);
      }
      group.add(this);
    }

    postMessage(data: unknown): void {
      if (this.closed) return;
      posted.push({ name: this.name, data });
      const group = channels.get(this.name);
      if (!group) return;
      for (const peer of Array.from(group)) {
        if (peer === this || peer.closed) continue;
        queueMicrotask(() => {
          if (!peer.closed) {
            peer.onmessage?.({ data } as MessageEvent);
          }
        });
      }
    }

    close(): void {
      this.closed = true;
      channels.get(this.name)?.delete(this);
    }
  }

  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  return { channels, posted };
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

    // localStorage becomes writable again; deleting one item writes localStorage and deletes
    // the stale IDB key atomically inside a readwrite transaction (no deleteDatabase race).
    const deletesBeforeLocalReturn = idb.deletedNames.length;
    rejectLocal = false;
    store.remove(second.id);
    await flushMicrotasks();
    expect(await readVaultFromIndexedDb()).toBeNull();
    expect(idb.deletedNames.length).toBe(deletesBeforeLocalReturn);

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
    expect(await readVaultFromIndexedDb()).toBeNull();
    expect(idb.deletedNames.length).toBe(deletesBeforeLocalReturn);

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

    // Removing the final item while localStorage is full deletes the IDB record atomically
    // without calling deleteDatabase outside the transaction (M4).
    const deletesBeforeFinalRemove = idb.deletedNames.length;
    afterDelete.remove(second.id);
    await flushMicrotasks();
    expect(await readVaultFromIndexedDb()).toBeNull();
    expect(idb.deletedNames.length).toBe(deletesBeforeFinalRemove);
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

  it('tracks pending tombstones and edits across remove, rename, setDefault, and save on existing IDs under QuotaExceededError (#53)', () => {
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

    const sig1 = tabA.save({ name: 'Sig 1', kind: 'signature', mode: 'type', text: 'One' });
    const sig2 = tabA.save({ name: 'Sig 2', kind: 'signature', mode: 'type', text: 'Two' });
    const sig3 = tabA.save({ name: 'Sig 3', kind: 'signature', mode: 'type', text: 'Three' });
    const sig4 = tabA.save({ name: 'Sig 4', kind: 'signature', mode: 'type', text: 'Four' });

    // Storage hits quota: delete sig1, rename sig2, save-update sig3, setDefault sig3.
    rejectWrites = true;
    tabA.remove(sig1.id);
    tabA.rename(sig2.id, 'Sig 2 Renamed');
    tabA.save({
      id: sig3.id,
      name: 'Sig 3 Saved',
      kind: 'signature',
      mode: 'type',
      text: 'Three Updated',
    });
    tabA.setDefault(sig3.id);
    expect(tabA.getPersistError()).toBe('QuotaExceededError');

    // Follow-up mutation while quota is STILL exceeded must NOT roll back or resurrect sig1.
    const sig5 = tabA.save({ name: 'Sig 5', kind: 'signature', mode: 'type', text: 'Five' });
    expect(tabA.getState().items.map((x) => x.id)).not.toContain(sig1.id);
    expect(tabA.getState().items.find((x) => x.id === sig2.id)?.name).toBe('Sig 2 Renamed');
    expect(tabA.getState().items.find((x) => x.id === sig3.id)?.name).toBe('Sig 3 Saved');
    expect(tabA.getState().items.find((x) => x.id === sig3.id)?.isDefault).toBe(true);
    expect(tabA.getState().items.map((x) => x.id)).toContain(sig5.id);

    // Reload while quota is STILL exceeded must also preserve all pending ops without rollback.
    tabA.reload();
    expect(tabA.getPersistError()).toBe('QuotaExceededError');
    expect(tabA.getState().items.map((x) => x.id)).not.toContain(sig1.id);
    expect(tabA.getState().items.find((x) => x.id === sig2.id)?.name).toBe('Sig 2 Renamed');
    expect(tabA.getState().items.find((x) => x.id === sig3.id)?.name).toBe('Sig 3 Saved');
    expect(tabA.getState().items.find((x) => x.id === sig3.id)?.isDefault).toBe(true);

    // Meanwhile Tab B deletes sig2 (which Tab A had a pending rename for) and renames sig4.
    tabB.remove(sig2.id);
    tabB.rename(sig4.id, 'Sig 4 From B');

    // Quota recovers: reload persists Tab A's pending ops, keeps sig1 deleted,
    // discards the pending rename for sig2 (deleted by Tab B), and keeps Tab B's sig4 rename.
    rejectWrites = false;
    tabA.reload();
    expect(tabA.getPersistError()).toBeNull();

    const persisted = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    }).getState();
    const persistedIds = persisted.items.map((x) => x.id);
    expect(persistedIds).not.toContain(sig1.id);
    expect(persistedIds).not.toContain(sig2.id);
    expect(persistedIds).toContain(sig3.id);
    expect(persistedIds).toContain(sig4.id);
    expect(persistedIds).toContain(sig5.id);
    expect(persisted.items.find((x) => x.id === sig3.id)?.name).toBe('Sig 3 Saved');
    expect(persisted.items.find((x) => x.id === sig3.id)?.isDefault).toBe(true);
    expect(persisted.items.find((x) => x.id === sig4.id)?.name).toBe('Sig 4 From B');
  });

  it('discards save-updates to an existing signature deleted by another tab instead of resurrecting it (#53)', () => {
    const backing = makeMemoryStorage();
    const tabA = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });

    const sig = tabA.save({ name: 'Original', kind: 'signature', mode: 'type', text: 'Original' });
    tabB.reload();
    tabB.remove(sig.id);

    // Tab A attempts to save an edit against the already-deleted ID.
    tabA.save({ id: sig.id, name: 'Ghost Edit', kind: 'signature', mode: 'type', text: 'Ghost' });
    expect(tabA.getState().items).toEqual([]);
    expect(
      createSignatureVaultStore(backing, {
        canPersist: () => true,
        useIndexedDb: false,
        listenToStorage: false,
      }).getState().items,
    ).toEqual([]);
  });

  it('keeps pending deletes and edits intact during an async IndexedDB write window (#53)', async () => {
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
      listenToStorage: false,
    });
    const first = store.save({ name: 'First', kind: 'signature', mode: 'type', text: 'One' });
    const second = store.save({ name: 'Second', kind: 'signature', mode: 'type', text: 'Two' });
    await flushMicrotasks();

    // localStorage fills up and the first IDB fallback write pauses mid-flight.
    rejectLocal = true;
    idb.state.pauseWrites = true;
    store.remove(first.id);
    await flushMicrotasks();
    // Write is still in flight, so persistence is not yet confirmed.
    expect(store.getPersistError()).toBe('QuotaExceededError');

    // Before the IDB write finishes, another mutation and reload run while old localStorage still exists.
    store.rename(second.id, 'Second Edited');
    store.reload();
    expect(store.getState().items.map((x) => x.id)).toEqual([second.id]);
    expect(store.getState().items[0]?.name).toBe('Second Edited');

    // Release paused IDB writes and flush the queue.
    idb.state.pauseWrites = false;
    idb.flushPausedWrites();
    await flushMicrotasks();
    idb.flushPausedWrites();
    await flushMicrotasks();

    expect(store.getPersistError()).toBeNull();
    const fresh = createSignatureVaultStore(toggleStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    expect(fresh.getState().items.map((x) => ({ id: x.id, name: x.name }))).toEqual([
      { id: second.id, name: 'Second Edited' },
    ]);
  });

  it('syncs two idbBacked tabs across deletes, clear(), and OFF->ON transitions via BroadcastChannel without resurrection (#53)', async () => {
    const idb = installFakeIndexedDb();
    installFakeBroadcastChannel();
    const backing = makeMemoryStorage();
    let keepingOn = true;
    const quotaStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(quotaStorage, {
      canPersist: () => keepingOn,
      useIndexedDb: true,
      listenToStorage: true,
    });
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => keepingOn,
      useIndexedDb: true,
      listenToStorage: true,
    });

    try {
      const first = tabA.save({ name: 'IDB One', kind: 'signature', mode: 'type', text: 'One' });
      const second = tabA.save({ name: 'IDB Two', kind: 'signature', mode: 'type', text: 'Two' });
      await flushMicrotasks();

      // Tab B receives the BroadcastChannel notification and hydrates both items from IDB.
      expect(tabB.getState().items.map((x) => x.id)).toEqual([second.id, first.id]);

      // Verify IDB writes ran as single readwrite transactions (get + put in one tx).
      const rwTxs = idb.transactions.filter((tx) => tx.mode === 'readwrite');
      expect(rwTxs.length).toBeGreaterThan(0);
      expect(rwTxs.every((tx) => tx.ops[0] === 'get' && tx.ops.length === 2)).toBe(true);

      // Tab A deletes `first`; BroadcastChannel syncs Tab B.
      tabA.remove(first.id);
      await flushMicrotasks();
      expect(tabB.getState().items.map((x) => x.id)).toEqual([second.id]);

      // Transient IDB read error must NOT wipe Tab B's state or idbBacked flag.
      idb.state.failReads = true;
      tabB.reload();
      await flushMicrotasks();
      expect(tabB.getState().items.map((x) => x.id)).toEqual([second.id]);
      idb.state.failReads = false;

      // Tab A calls clear(); IDB becomes confirmed empty and Tab B resets state & idbBacked.
      tabA.clear();
      await flushMicrotasks();
      expect(tabA.getState().items).toEqual([]);
      expect(tabB.getState().items).toEqual([]);
      expect(idb.databases.has('openpdf-studio-vault')).toBe(false);

      // Subsequent save in Tab B must NOT resurrect cleared entries.
      const third = tabB.save({ name: 'IDB Three', kind: 'signature', mode: 'type', text: 'Three' });
      await flushMicrotasks();
      expect(tabA.getState().items.map((x) => x.id)).toEqual([third.id]);

      // Tier-2 Opt-In: turn Keeping OFF in both tabs, clear, then turn ON again.
      keepingOn = false;
      tabA.clear();
      tabB.reload();
      await flushMicrotasks();
      expect(tabA.getState().items).toEqual([]);
      expect(tabB.getState().items).toEqual([]);
      expect(idb.databases.has('openpdf-studio-vault')).toBe(false);

      // Turning Keeping ON again must stay empty (no resurrection of `third`).
      keepingOn = true;
      tabA.reload();
      tabB.reload();
      await flushMicrotasks();
      expect(tabA.getState().items).toEqual([]);
      expect(tabB.getState().items).toEqual([]);
      expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  it('merges concurrent IDB mutations inside a single readwrite transaction without dropping peer entries (#53)', async () => {
    installFakeIndexedDb();
    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const tabA = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    const s1 = tabA.save({ name: 'From A', kind: 'signature', mode: 'type', text: 'A' });
    await flushMicrotasks();
    tabB.reload();
    await flushMicrotasks();

    // Tab B adds s2 to IDB without Tab A knowing yet.
    const s2 = tabB.save({ name: 'From B', kind: 'signature', mode: 'type', text: 'B' });
    await flushMicrotasks();

    // Tab A removes s1 (its only known item); single-tx IDB RMW must keep Tab B's s2!
    tabA.remove(s1.id);
    await flushMicrotasks();

    const direct = await readVaultFromIndexedDb();
    expect(direct?.items.map((x) => x.id)).toEqual([s2.id]);
    expect(tabA.getState().items.map((x) => x.id)).toEqual([s2.id]);
  });

  it('M1: reload() checks IndexedDB even when local pending ops exist so a foreign IDB vault is never clobbered (#53)', async () => {
    installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabB = true;
    const storageB: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabB) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    // Tab A starts with Keeping OFF and saves a RAM signature (pending create).
    let keepingA = false;
    const tabA = createSignatureVaultStore(backing, {
      canPersist: () => keepingA,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const ramSig = tabA.save({ name: 'Tab A RAM Sig', kind: 'signature', mode: 'type', text: 'RAM' });

    // Meanwhile Tab B turns Keeping ON and persists a signature into IndexedDB (localStorage stays empty).
    const tabB = createSignatureVaultStore(storageB, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const idbSig = tabB.save({ name: 'Foreign IDB Sig', kind: 'signature', mode: 'type', text: 'IDB' });
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // Tab A switches Keeping ON: reload() must inspect IDB first and merge both signatures.
    keepingA = true;
    tabA.reload();
    await flushMicrotasks();

    const idsA = tabA.getState().items.map((x) => x.id);
    expect(idsA).toContain(ramSig.id);
    expect(idsA).toContain(idbSig.id);

    // Fresh reader sees both signatures persisted safely.
    rejectTabB = false;
    const fresh = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    expect(fresh.getState().items.map((x) => x.id)).toContain(ramSig.id);
    expect(fresh.getState().items.map((x) => x.id)).toContain(idbSig.id);
  });

  it('M2 / B1: reconciles concurrent localStorage writes during IDB fallback so A, B, and follow-up C all survive under full quota (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = false;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    const initial = tabA.save({ name: 'Initial', kind: 'signature', mode: 'type', text: 'Init' });
    await flushMicrotasks();
    tabB.reload();
    await flushMicrotasks();

    // localStorage refuses Tab A's next write; while Tab A's IDB write is in flight,
    // Tab B writes B directly to localStorage.
    rejectTabA = true;
    let tabBWrote: string | null = null;
    idb.state.onBeforeWriteComplete = () => {
      idb.state.onBeforeWriteComplete = null;
      const fromB = tabB.save({ name: 'Concurrent Tab B', kind: 'signature', mode: 'type', text: 'B' });
      tabBWrote = fromB.id;
    };

    const sigA = tabA.save({ name: 'Tab A IDB', kind: 'signature', mode: 'type', text: 'A' });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(tabBWrote).not.toBeNull();
    // Reload right after A + concurrent B must see Init, A, AND B (no dual-store divergence).
    const midReload = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const midIds = midReload.getState().items.map((x) => x.id);
    expect(midIds).toContain(initial.id);
    expect(midIds).toContain(sigA.id);
    expect(midIds).toContain(tabBWrote!);

    // Follow-up mutation C while quota is STILL full must keep Init, A, B, AND C.
    const sigC = tabA.save({ name: 'Follow-up C', kind: 'signature', mode: 'type', text: 'C' });
    await flushMicrotasks();
    expect(tabA.getPersistError()).toBeNull();

    const finalReload = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const finalIds = finalReload.getState().items.map((x) => x.id);
    expect(finalIds).toContain(initial.id);
    expect(finalIds).toContain(sigA.id);
    expect(finalIds).toContain(tabBWrote!);
    expect(finalIds).toContain(sigC.id);
  });

  it('B1 (repeated concurrent writes): keeps localStorage, pendingOps, and persistError until divergence resolves (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = false;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    const initial = tabA.save({ name: 'Initial', kind: 'signature', mode: 'type', text: 'Init' });
    await flushMicrotasks();
    tabB.reload();
    await flushMicrotasks();

    // Tab B writes twice: once during RMW #1 and again during RMW #2.
    rejectTabA = true;
    const tabBIds: string[] = [];
    idb.state.onBeforeWriteComplete = () => {
      if (tabBIds.length < 2) {
        const idx = tabBIds.length + 1;
        const fromB = tabB.save({ name: `Tab B ${idx}`, kind: 'signature', mode: 'type', text: `B${idx}` });
        tabBIds.push(fromB.id);
      } else {
        idb.state.onBeforeWriteComplete = null;
      }
    };

    const sigA = tabA.save({ name: 'Tab A', kind: 'signature', mode: 'type', text: 'A' });
    await flushMicrotasks();
    await flushMicrotasks();

    // While localStorage keeps racing, Tab A must NOT delete localStorage or clear persistError.
    expect(tabBIds).toHaveLength(2);
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(true);
    expect(tabA.getPersistError()).toBe('QuotaExceededError');

    // Once Tab B stops racing, follow-up mutation C under full quota reconciles every entry.
    idb.state.onBeforeWriteComplete = null;
    const sigC = tabA.save({ name: 'Tab A C', kind: 'signature', mode: 'type', text: 'C' });
    await flushMicrotasks();
    expect(tabA.getPersistError()).toBeNull();

    const fresh = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const ids = fresh.getState().items.map((x) => x.id);
    expect(ids).toContain(initial.id);
    expect(ids).toContain(sigA.id);
    expect(ids).toContain(tabBIds[0]!);
    expect(ids).toContain(tabBIds[1]!);
    expect(ids).toContain(sigC.id);
  });

  it('B2 (privacy): clear() while an IDB write is paused is never skipped by follow-up save() or reload() (#53)', async () => {
    const idb = installFakeIndexedDb();
    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    // Case 1: save(Old) paused -> clear() -> save(New) -> Old must never return.
    const store1 = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();

    idb.state.pauseWrites = true;
    const oldSig = store1.save({ name: 'Cleared Secret', kind: 'signature', mode: 'type', text: 'Secret' });
    await flushMicrotasks();
    store1.clear();
    const newSig = store1.save({ name: 'Fresh Sig', kind: 'signature', mode: 'type', text: 'Fresh' });

    idb.state.pauseWrites = false;
    idb.flushPausedWrites();
    await flushMicrotasks();
    idb.flushPausedWrites();
    await flushMicrotasks();

    expect(store1.getState().items.map((x) => x.id)).toEqual([newSig.id]);
    const direct1 = await readVaultFromIndexedDb();
    expect(direct1?.items.map((x) => x.id)).toEqual([newSig.id]);
    expect(direct1?.items.map((x) => x.id)).not.toContain(oldSig.id);

    // Case 2: save(Old2) paused -> clear() -> reload() -> Old2 must never return.
    idb.state.pauseWrites = true;
    store1.save({ name: 'Cleared Secret 2', kind: 'signature', mode: 'type', text: 'Secret 2' });
    await flushMicrotasks();
    store1.clear();
    store1.reload();

    idb.state.pauseWrites = false;
    idb.flushPausedWrites();
    await flushMicrotasks();
    idb.flushPausedWrites();
    await flushMicrotasks();

    expect(store1.getState().items).toEqual([]);
    expect(await readVaultFromIndexedDb()).toBeNull();
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
  });

  it('B3: hydrateFromIndexedDb read error with pending create keeps pending ops, reports error, and never shadows a foreign IDB vault (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const quotaStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    // Tab A starts with Keeping OFF and creates a RAM signature (pending create).
    let keepingA = false;
    const tabA = createSignatureVaultStore(backing, {
      canPersist: () => keepingA,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const ramSig = tabA.save({ name: 'Tab A RAM', kind: 'signature', mode: 'type', text: 'RAM' });

    // Tab B holds a foreign vault in IndexedDB (localStorage stays empty).
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const foreignSig = tabB.save({ name: 'Foreign IDB', kind: 'signature', mode: 'type', text: 'Foreign' });
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // Transient IDB read error when Tab A turns Keeping ON and reloads:
    // MUST NOT write only ramSig to localStorage (which would shadow & wipe foreignSig).
    idb.state.failReads = true;
    keepingA = true;
    tabA.reload();
    await flushMicrotasks();

    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
    expect(tabA.getPersistError()).not.toBeNull();
    expect(tabA.getState().items.map((x) => x.id)).toEqual([ramSig.id]);

    // Once IDB recovers, retry merges both ramSig and foreignSig without losing either.
    idb.state.failReads = false;
    tabA.reload();
    await flushMicrotasks();

    expect(tabA.getPersistError()).toBeNull();
    const ids = tabA.getState().items.map((x) => x.id);
    expect(ids).toContain(ramSig.id);
    expect(ids).toContain(foreignSig.id);

    const fresh = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    expect(fresh.getState().items.map((x) => x.id)).toContain(ramSig.id);
    expect(fresh.getState().items.map((x) => x.id)).toContain(foreignSig.id);
  });

  it('M4: removing the last IDB entry deletes only the key inside the transaction and never races deleteDatabase against a peer tab (#53)', async () => {
    const idb = installFakeIndexedDb();
    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const tabA = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const only = tabA.save({ name: 'Only Sig', kind: 'signature', mode: 'type', text: 'Only' });
    await flushMicrotasks();

    // Immediately after Tab A's delete transaction commits, Tab B writes a brand-new signature.
    // An out-of-transaction deleteDatabase() would wipe Tab B's new signature.
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();

    let peerSigId: string | null = null;
    const deletesBefore = idb.deletedNames.length;
    idb.state.onAfterWriteComplete = () => {
      idb.state.onAfterWriteComplete = null;
      const peer = tabB.save({ name: 'Peer New Sig', kind: 'signature', mode: 'type', text: 'Peer' });
      peerSigId = peer.id;
    };

    tabA.remove(only.id);
    await flushMicrotasks();
    await flushMicrotasks();

    expect(peerSigId).not.toBeNull();
    expect(idb.deletedNames.length).toBe(deletesBefore);
    const direct = await readVaultFromIndexedDb();
    expect(direct?.items.map((x) => x.id)).toEqual([peerSigId!]);
  });

  it('M5: commit() after failed hydration reconciles with IndexedDB instead of blindly overwriting localStorage and wiping IDB (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const quotaStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    // Tab B persists a foreign vault in IndexedDB while localStorage is empty.
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const foreignSig = tabB.save({ name: 'Foreign Vault', kind: 'signature', mode: 'type', text: 'Foreign' });
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // Tab A starts while IDB reads fail transiently, so initial hydration fails.
    idb.state.failReads = true;
    const tabA = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    expect(tabA.getState().items).toEqual([]);

    // IDB recovers and Tab A saves a small signature that fits in localStorage.
    // commit() must NOT blindly wipe IDB before reconciling Foreign Vault.
    idb.state.failReads = false;
    const localSig = tabA.save({ name: 'Local Sig', kind: 'signature', mode: 'type', text: 'Local' });
    await flushMicrotasks();

    const idsA = tabA.getState().items.map((x) => x.id);
    expect(idsA).toContain(localSig.id);
    expect(idsA).toContain(foreignSig.id);

    const fresh = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    expect(fresh.getState().items.map((x) => x.id)).toContain(localSig.id);
    expect(fresh.getState().items.map((x) => x.id)).toContain(foreignSig.id);
  });

  it('aborts the upgrade transaction when reading a non-existent IndexedDB so no empty database is created', async () => {
    const idb = installFakeIndexedDb();
    const result = await readVaultFromIndexedDb();
    expect(result).toBeNull();
    expect(idb.abortedUpgrades).toBe(1);
    expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
    expect(idb.deletedNames).toEqual([]);
  });

  it('works cleanly when BroadcastChannel is unavailable (feature-guarded Chrome 80+ fallback)', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const storage = makeMemoryStorage();
    const store = createSignatureVaultStore(storage, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: true,
    });
    try {
      const saved = store.save({ name: 'No BC', kind: 'signature', mode: 'type', text: 'No BC' });
      expect(store.getState().items.map((x) => x.id)).toEqual([saved.id]);
      store.clear();
      expect(store.getState().items).toEqual([]);
    } finally {
      store.dispose();
    }
  });

  for (const deliverStorageEvent of [false, true]) {
    it(`R5 B1a (both tabs useIndexedDb: true, storageEvent=${deliverStorageEvent}): preserves Init, A, B, and C when IDB record disappears before mergeRmw (#53)`, async () => {
      if (deliverStorageEvent) window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
      const idb = installFakeIndexedDb();
      const backing = makeMemoryStorage();
      let rejectTabA = false;
      const storageA: VaultStorage = {
        getItem: (key) => backing.getItem(key),
        setItem: (key, value) => {
          if (rejectTabA) throw new Error('QuotaExceededError');
          backing.setItem(key, value);
        },
        removeItem: (key) => backing.removeItem?.(key),
      };

      const tabA = createSignatureVaultStore(storageA, {
        canPersist: () => true,
        useIndexedDb: true,
        listenToStorage: deliverStorageEvent,
      });
      const tabB = createSignatureVaultStore(backing, {
        canPersist: () => true,
        useIndexedDb: true,
        listenToStorage: deliverStorageEvent,
      });

      try {
        const initial = tabA.save({ name: 'Initial', kind: 'signature', mode: 'type', text: 'Init' });
        await flushMicrotasks();
        tabB.reload();
        await flushMicrotasks();

        // Tab A hits quota; while its first IDB write completes, Tab B writes B to localStorage
        // AND clears the IDB key (simulating a peer tab wiping IDB right before Tab A's mergeRmw).
        rejectTabA = true;
        let tabBId: string | null = null;
        idb.state.onAfterWriteComplete = () => {
          idb.state.onAfterWriteComplete = null;
          const fromB = tabB.save({ name: 'Tab B Concurrent', kind: 'signature', mode: 'type', text: 'B' });
          tabBId = fromB.id;
          // Simulate peer's IDB record deletion landing before Tab A's mergeRmw runs.
          idb.databases.get('openpdf-studio-vault')?.get('signatures')?.delete(SIGNATURE_VAULT_STORAGE_KEY);
          if (deliverStorageEvent) {
            window.dispatchEvent(
              new StorageEvent('storage', {
                key: SIGNATURE_VAULT_STORAGE_KEY,
                newValue: backing.getItem(SIGNATURE_VAULT_STORAGE_KEY),
              }),
            );
          }
        };

        const sigA = tabA.save({ name: 'Tab A IDB', kind: 'signature', mode: 'type', text: 'A' });
        await flushMicrotasks();
        await flushMicrotasks();

        expect(tabBId).not.toBeNull();
        const mid = createSignatureVaultStore(storageA, {
          canPersist: () => true,
          useIndexedDb: true,
          listenToStorage: false,
        });
        await flushMicrotasks();
        const midIds = mid.getState().items.map((x) => x.id);
        expect(midIds).toContain(initial.id);
        expect(midIds).toContain(sigA.id);
        expect(midIds).toContain(tabBId!);

        // Follow-up mutation C under full quota must keep every signature intact.
        const sigC = tabA.save({ name: 'Follow-up C', kind: 'signature', mode: 'type', text: 'C' });
        await flushMicrotasks();
        await flushMicrotasks();

        const finalStore = createSignatureVaultStore(storageA, {
          canPersist: () => true,
          useIndexedDb: true,
          listenToStorage: false,
        });
        await flushMicrotasks();
        const finalIds = finalStore.getState().items.map((x) => x.id);
        expect(finalIds).toContain(initial.id);
        expect(finalIds).toContain(sigA.id);
        expect(finalIds).toContain(tabBId!);
        expect(finalIds).toContain(sigC.id);
      } finally {
        tabA.dispose();
        tabB.dispose();
      }
    });
  }

  it('R5 B1b (both tabs useIndexedDb: true): pure IDB foreign entry survives parallel localStorage write during finalizeIdbWrite (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = true;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    // Tab A starts with Keeping OFF, creates A in RAM, then switches ON while quota is full.
    let keepingA = false;
    const tabA = createSignatureVaultStore(storageA, {
      canPersist: () => keepingA,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const sigA = tabA.save({ name: 'Tab A RAM', kind: 'signature', mode: 'type', text: 'A' });

    // Seed an intentional dual-store state AFTER Tab A's OFF startup:
    // Local1 in localStorage, PureIDB ONLY in IndexedDB.
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const local1 = tabB.save({ name: 'Local 1', kind: 'signature', mode: 'type', text: 'L1' });
    await flushMicrotasks();

    const pureIdbSig = {
      id: 'sig-pure-idb',
      name: 'Pure IDB Foreign',
      kind: 'signature' as const,
      mode: 'type' as const,
      inkColor: '#14171d',
      strokes: [],
      text: 'PureIDB',
      aspectRatio: 3,
      isDefault: false,
      createdAt: 1000,
      updatedAt: 1000,
    };
    await writeVaultToIndexedDb({ version: 1, items: [pureIdbSig] });

    // During Tab A's finalizeIdbWrite, Tab B writes PeerLocal to localStorage (which only has Local1).
    let peerLocalId: string | null = null;
    idb.state.onBeforeWriteComplete = () => {
      idb.state.onBeforeWriteComplete = null;
      const fromB = tabB.save({ name: 'Peer Local', kind: 'signature', mode: 'type', text: 'PL' });
      peerLocalId = fromB.id;
    };

    keepingA = true;
    tabA.reload();
    await flushMicrotasks();
    await flushMicrotasks();

    expect(peerLocalId).not.toBeNull();
    const fresh = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const ids = fresh.getState().items.map((x) => x.id);
    expect(ids).toContain(pureIdbSig.id);
    expect(ids).toContain(local1.id);
    expect(ids).toContain(peerLocalId!);
    expect(ids).toContain(sigA.id);

    tabA.dispose();
    tabB.dispose();
  });

  it('R5 B2 (both tabs useIndexedDb: true): clear() waits through onblocked until onsuccess so later peer saves survive reload, and failed-clear tombstone only suppresses pre-clear entries (#53)', async () => {
    const idb = installFakeIndexedDb();
    const quotaStorage: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const tabA = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(quotaStorage, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    try {
      const oldSig = tabA.save({ name: 'Old Sig', kind: 'signature', mode: 'type', text: 'Old' });
      await flushMicrotasks();

      // deleteDatabase fires onblocked first, then completes with onsuccess once unblocked.
      idb.state.blockNextDelete = true;
      tabA.clear();
      await flushMicrotasks();
      idb.flushBlockedDeletes();
      await flushMicrotasks();

      expect(tabA.getPersistError()).toBeNull();
      expect(idb.databases.has('openpdf-studio-vault')).toBe(false);

      // Peer Tab B saves a brand-new signature after clear() completed.
      const peerSig = tabB.save({ name: 'Peer After Clear', kind: 'signature', mode: 'type', text: 'Peer' });
      await flushMicrotasks();

      // Reloading Tab A must load PeerNew without wiping it via a stuck cleared tombstone.
      tabA.reload();
      await flushMicrotasks();
      expect(tabA.getState().items.map((x) => x.id)).toEqual([peerSig.id]);
      expect(tabA.getState().items.map((x) => x.id)).not.toContain(oldSig.id);
      const direct = await readVaultFromIndexedDb();
      expect(direct?.items.map((x) => x.id)).toEqual([peerSig.id]);

      // Even if deleteDatabase genuinely fails (onerror), the clear tombstone must only
      // suppress pre-clear entries and never wipe a peer entry created AFTER clear().
      idb.state.failDeletes = true;
      tabA.clear();
      await flushMicrotasks();
      expect(tabA.getPersistError()).toBe('Storage clear failed');
      idb.state.failDeletes = false;

      const futureTs = Date.now() + 5_000;
      const postClearPeer = tabB.save(
        { name: 'Post-Clear Peer', kind: 'signature', mode: 'type', text: 'Post' },
        futureTs,
      );
      await flushMicrotasks();

      tabA.reload();
      await flushMicrotasks();
      const idsAfterReload = tabA.getState().items.map((x) => x.id);
      expect(idsAfterReload).toContain(postClearPeer.id);
      expect(idsAfterReload).not.toContain(peerSig.id);
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  for (const deliverStorageEvent of [false, true]) {
    it(`R5 M4/M5 (both tabs useIndexedDb: true, storageEvent=${deliverStorageEvent}): commit() on intentional divergence reconciles IDB instead of deleting foreign IDB entries (#53)`, async () => {
      if (deliverStorageEvent) window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
      const idb = installFakeIndexedDb();
      const backing = makeMemoryStorage();

      // Seed localStorage with Init + LocalB, and IDB with Init + ForeignIDB (intentional divergence).
      const seeder = createSignatureVaultStore(backing, {
        canPersist: () => true,
        useIndexedDb: true,
        listenToStorage: false,
      });
      const initSig = seeder.save({ name: 'Init', kind: 'signature', mode: 'type', text: 'Init' });
      const localBSig = seeder.save({ name: 'Local B', kind: 'signature', mode: 'type', text: 'B' });
      await flushMicrotasks();

      const foreignIdbSig = {
        id: 'sig-foreign-idb',
        name: 'Foreign IDB',
        kind: 'signature' as const,
        mode: 'type' as const,
        inkColor: '#1a3e7a',
        strokes: [],
        text: 'ForeignIDB',
        aspectRatio: 3,
        isDefault: false,
        createdAt: 1000,
        updatedAt: 1000,
      };
      await writeVaultToIndexedDb({ version: 1, items: [foreignIdbSig, initSig] });

      // Part 1: Fresh peer/reload opens while local.present === true and immediately commits PeerC.
      const deletesBefore = idb.deletedNames.length;
      const freshPeer = createSignatureVaultStore(backing, {
        canPersist: () => true,
        useIndexedDb: true,
        listenToStorage: deliverStorageEvent,
      });
      const peerC = freshPeer.save({ name: 'Peer C', kind: 'signature', mode: 'type', text: 'C' });
      if (deliverStorageEvent) {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: SIGNATURE_VAULT_STORAGE_KEY,
            newValue: backing.getItem(SIGNATURE_VAULT_STORAGE_KEY),
          }),
        );
      }
      await flushMicrotasks();
      await flushMicrotasks();

      expect(idb.deletedNames.length).toBe(deletesBefore);
      const idsPart1 = freshPeer.getState().items.map((x) => x.id);
      expect(idsPart1).toContain(initSig.id);
      expect(idsPart1).toContain(localBSig.id);
      expect(idsPart1).toContain(foreignIdbSig.id);
      expect(idsPart1).toContain(peerC.id);
      expect(await readVaultFromIndexedDb()).toBeNull();

      // Part 2: Already-hydrated peer commits on localStorage while another tab wrote ForeignIDB2 to IDB.
      const foreignIdb2 = {
        id: 'sig-foreign-idb-2',
        name: 'Foreign IDB 2',
        kind: 'signature' as const,
        mode: 'type' as const,
        inkColor: '#0b5d55',
        strokes: [],
        text: 'ForeignIDB2',
        aspectRatio: 3,
        isDefault: false,
        createdAt: 2000,
        updatedAt: 2000,
      };
      await writeVaultToIndexedDb({ version: 1, items: [foreignIdb2, initSig] });

      const peerD = freshPeer.save({ name: 'Peer D', kind: 'signature', mode: 'type', text: 'D' });
      if (deliverStorageEvent) {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: SIGNATURE_VAULT_STORAGE_KEY,
            newValue: backing.getItem(SIGNATURE_VAULT_STORAGE_KEY),
          }),
        );
      }
      await flushMicrotasks();
      await flushMicrotasks();

      expect(idb.deletedNames.length).toBe(deletesBefore);
      const verifyStore = createSignatureVaultStore(backing, {
        canPersist: () => true,
        useIndexedDb: true,
        listenToStorage: false,
      });
      await flushMicrotasks();
      const idsPart2 = verifyStore.getState().items.map((x) => x.id);
      expect(idsPart2).toContain(initSig.id);
      expect(idsPart2).toContain(localBSig.id);
      expect(idsPart2).toContain(foreignIdbSig.id);
      expect(idsPart2).toContain(peerC.id);
      expect(idsPart2).toContain(foreignIdb2.id);
      expect(idsPart2).toContain(peerD.id);

      // Part 3: If localStorage moves away from writtenRaw before the IDB delete tx runs,
      // the transaction must abort without deleting the IDB key.
      const foreignIdb3 = {
        id: 'sig-foreign-idb-3',
        name: 'Foreign IDB 3',
        kind: 'signature' as const,
        mode: 'type' as const,
        inkColor: '#7c2222',
        strokes: [],
        text: 'ForeignIDB3',
        aspectRatio: 3,
        isDefault: false,
        createdAt: 3000,
        updatedAt: 3000,
      };
      await writeVaultToIndexedDb({ version: 1, items: [foreignIdb3] });
      freshPeer.save({ name: 'Peer E', kind: 'signature', mode: 'type', text: 'E' });
      // Mutate localStorage synchronously before freshPeer's queued IDB tx executes.
      backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, JSON.stringify({ version: 1, items: [initSig] }));
      await flushMicrotasks();
      await flushMicrotasks();

      const idbAfterAbort = await readVaultFromIndexedDb();
      expect(idbAfterAbort?.items.map((x) => x.id)).toContain(foreignIdb3.id);

      seeder.dispose();
      freshPeer.dispose();
      verifyStore.dispose();
    });
  }

  it('documents and verifies fail-closed behavior when IndexedDB is permanently broken while localStorage works (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();

    // Pre-populate localStorage with an existing signature before IDB breaks.
    const seeded = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const existing = seeded.save({ name: 'Existing Local', kind: 'signature', mode: 'type', text: 'Exist' });
    const rawBeforeBreak = backing.getItem(SIGNATURE_VAULT_STORAGE_KEY);

    // IndexedDB now permanently refuses every open() call while localStorage stays writable.
    idb.state.failOpen = true;

    // Case 1: Store starts with pre-existing localStorage while IDB is permanently broken.
    const storeWithLocal = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    // Existing localStorage entries remain readable immediately.
    expect(storeWithLocal.getState().items.map((x) => x.id)).toEqual([existing.id]);

    // Saving a new entry stays in RAM, surfaces a storage read error, and refuses to
    // overwrite localStorage (fail-closed because permanent vs transient IDB failure
    // cannot be distinguished without risking shadowing an unreadable foreign IDB vault).
    const ramOnBroken = storeWithLocal.save({ name: 'RAM Under Broken IDB', kind: 'signature', mode: 'type', text: 'RAM' });
    await flushMicrotasks();
    expect(storeWithLocal.getState().items.map((x) => x.id)).toEqual([ramOnBroken.id, existing.id]);
    expect(storeWithLocal.getPersistError()).toBe('Storage read failed');
    expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBe(rawBeforeBreak);

    // Case 2: Empty localStorage + permanently broken IDB behaves identically (fail-closed).
    const emptyBacking = makeMemoryStorage();
    const storeEmpty = createSignatureVaultStore(emptyBacking, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    await flushMicrotasks();
    const ramOnly = storeEmpty.save({ name: 'RAM Empty Local', kind: 'signature', mode: 'type', text: 'RAM2' });
    await flushMicrotasks();
    expect(storeEmpty.getState().items.map((x) => x.id)).toEqual([ramOnly.id]);
    expect(storeEmpty.getPersistError()).toBe('Storage read failed');
    expect(emptyBacking.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);

    // Opting out of IDB (`useIndexedDb: false`) persists directly to localStorage cleanly.
    const localOnly = createSignatureVaultStore(emptyBacking, {
      canPersist: () => true,
      useIndexedDb: false,
      listenToStorage: false,
    });
    const persisted = localOnly.save({ name: 'Direct Local', kind: 'signature', mode: 'type', text: 'Direct' });
    expect(localOnly.getPersistError()).toBeNull();
    expect(emptyBacking.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(persisted.id);

    seeded.dispose();
    storeWithLocal.dispose();
    storeEmpty.dispose();
    localOnly.dispose();
  });

  for (const followUp of ['save', 'reload'] as const) {
    for (const delayMs of [1, 15]) {
      it(`R6 Blocker (a): delete [x,z]->[z] followed by ${followUp}() after ${delayMs}ms under 30ms IDB latency never resurrects x (#53)`, async () => {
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

        // Seed [x, z] in IndexedDB while localStorage is over quota.
        const store = createSignatureVaultStore(toggleStorage, {
          canPersist: () => true,
          useIndexedDb: true,
          listenToStorage: false,
        });
        const sigZ = store.save({ name: 'Sig Z', kind: 'signature', mode: 'type', text: 'Z' });
        const sigX = store.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
        await flushMicrotasks();
        expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
        expect((await readVaultFromIndexedDb())?.items.map((i) => i.id)).toEqual([sigX.id, sigZ.id]);

        // localStorage becomes writable again; simulate 30ms IDB latency so retireIdbMirror
        // is still in flight when a follow-up save(y) or reload() bumps mutationSeq.
        rejectLocal = false;
        idb.state.latencyMs = 30;

        // First trigger remove(x): hydrate reads IDB (30ms), writes [z] to localStorage,
        // and starts retireIdbMirror (another 30ms). Trigger the follow-up right after
        // localStorage receives [z] so retireIdbMirror is mid-flight!
        let followUpSavedId: string | null = null;
        let fired = false;
        const origSetItem = backing.setItem.bind(backing);
        backing.setItem = (key, value) => {
          origSetItem(key, value);
          if (!fired && key === SIGNATURE_VAULT_STORAGE_KEY && !value.includes(sigX.id)) {
            fired = true;
            setTimeout(() => {
              if (followUp === 'save') {
                const sigY = store.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
                followUpSavedId = sigY.id;
              } else {
                store.reload();
              }
            }, delayMs);
          }
        };

        store.remove(sigX.id);
        // Wait for initial hydrate + aborted retire + follow-up hydrate/retire at 30ms per IDB step.
        await new Promise((resolve) => setTimeout(resolve, 420));

        expect(fired).toBe(true);
        const ids = store.getState().items.map((i) => i.id);
        expect(ids).not.toContain(sigX.id);
        expect(ids).toContain(sigZ.id);
        if (followUp === 'save') {
          expect(followUpSavedId).not.toBeNull();
          expect(ids).toContain(followUpSavedId!);
        }

        // Fresh store reload must also confirm x is gone from both localStorage and IDB.
        idb.state.latencyMs = 0;
        expect(await readVaultFromIndexedDb()).toBeNull();
        const fresh = createSignatureVaultStore(toggleStorage, {
          canPersist: () => true,
          useIndexedDb: true,
          listenToStorage: false,
        });
        await flushMicrotasks();
        const freshIds = fresh.getState().items.map((i) => i.id);
        expect(freshIds).not.toContain(sigX.id);
        expect(freshIds).toContain(sigZ.id);
        if (followUp === 'save') {
          expect(freshIds).toContain(followUpSavedId!);
        }

        store.dispose();
        fresh.dispose();
      });
    }
  }

  it('R6 Blocker (a-commit): commit() direct localStorage delete [x,z]->[z] with stale IDB mirror followed by save(y) after 10ms under 30ms IDB latency never resurrects x (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const store = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const sigZ = store.save({ name: 'Sig Z', kind: 'signature', mode: 'type', text: 'Z' });
    const sigX = store.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
    await flushMicrotasks();

    // Another tab leaves [x, z] in IDB while this hydrated tab is localStorage-backed.
    await writeVaultToIndexedDb({ version: 1, items: [sigX, sigZ] });
    idb.state.latencyMs = 30;

    store.remove(sigX.id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const sigY = store.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
    await new Promise((resolve) => setTimeout(resolve, 220));

    idb.state.latencyMs = 0;
    const ids = store.getState().items.map((i) => i.id);
    expect(ids).not.toContain(sigX.id);
    expect(ids).toContain(sigZ.id);
    expect(ids).toContain(sigY.id);
    expect(await readVaultFromIndexedDb()).toBeNull();

    store.dispose();
  });

  it('R6 Blocker (a-finalize): finalizeIdbWrite localStorage recovery delete [x,z]->[z] interrupted by reload() under 30ms IDB latency never resurrects x (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = false;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    try {
      const sigZ = tabA.save({ name: 'Sig Z', kind: 'signature', mode: 'type', text: 'Z' });
      const sigX = tabA.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
      await flushMicrotasks();
      tabB.reload();
      await flushMicrotasks();

      // Tab A hits quota on remove(x) -> enters finalizeIdbWrite. While first IDB RMW completes,
      // Tab B writes Sig B to localStorage and quota frees up so finalizeIdbWrite writes reconciled
      // to localStorage (:1011) and starts retireIdbMirror. Interrupt that retire with reload()!
      rejectTabA = true;
      let tabBId: string | null = null;
      idb.state.onAfterWriteComplete = () => {
        idb.state.onAfterWriteComplete = null;
        const sigB = tabB.save({ name: 'Sig B', kind: 'signature', mode: 'type', text: 'B' });
        tabBId = sigB.id;
        // Quota frees up right before finalizeIdbWrite attempts backing.setItem(reconciledRaw).
        rejectTabA = false;
        idb.state.latencyMs = 30;
        const origSet = backing.setItem.bind(backing);
        let interrupted = false;
        backing.setItem = (key, value) => {
          origSet(key, value);
          if (!interrupted && key === SIGNATURE_VAULT_STORAGE_KEY && !value.includes(sigX.id)) {
            interrupted = true;
            setTimeout(() => {
              tabA.reload();
            }, 10);
          }
        };
      };

      tabA.remove(sigX.id);
      await new Promise((resolve) => setTimeout(resolve, 420));
      idb.state.latencyMs = 0;

      expect(tabBId).not.toBeNull();
      const ids = tabA.getState().items.map((i) => i.id);
      expect(ids).not.toContain(sigX.id);
      expect(ids).toContain(sigZ.id);
      expect(ids).toContain(tabBId!);
      expect(await readVaultFromIndexedDb()).toBeNull();
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  it('R6 Major (b): clear() in another tab during missing-record mergeRmw aborts instead of writing cleared signatures back into IDB (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = false;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };

    const tabA = createSignatureVaultStore(storageA, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    const tabB = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    try {
      const init = tabA.save({ name: 'Initial', kind: 'signature', mode: 'type', text: 'Init' });
      await flushMicrotasks();
      tabB.reload();
      await flushMicrotasks();

      // Tab A hits quota. During its first IDB write, Tab B writes B to localStorage so Tab A
      // enters the concurrent-localStorage mergeRmw path. Right before mergeRmw's transaction
      // reads IDB, Tab B executes clear() (wiping localStorage and IDB).
      rejectTabA = true;
      let firstWriteDone = false;
      idb.state.onAfterWriteComplete = () => {
        if (firstWriteDone) return;
        firstWriteDone = true;
        idb.state.onAfterWriteComplete = null;
        tabB.save({ name: 'Tab B Sig', kind: 'signature', mode: 'type', text: 'B' });
        idb.state.onBeforeReadModifyWriteGet = () => {
          idb.state.onBeforeReadModifyWriteGet = null;
          // Simulate Tab B clear() landing while mergeRmw is executing (localStorage removed + IDB record gone).
          backing.removeItem?.(SIGNATURE_VAULT_STORAGE_KEY);
          idb.databases.get('openpdf-studio-vault')?.get('signatures')?.delete(SIGNATURE_VAULT_STORAGE_KEY);
        };
      };

      const sigA = tabA.save({ name: 'Tab A Sig', kind: 'signature', mode: 'type', text: 'A' });
      await flushMicrotasks();
      await flushMicrotasks();

      // mergeRmw must have aborted inside the transaction: neither Init, B, nor A may be written back to IDB.
      expect(await readVaultFromIndexedDb()).toBeNull();
      expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
      expect(tabA.getPersistError()).not.toBeNull();
      expect(init.id).toBeTruthy();
      expect(sigA.id).toBeTruthy();
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  it('R6 Minor (c): open IDB handles close on versionchange, and permanently blocked deleteDatabase sets persistError without wedging idbQueue while still completing once unblocked (#53)', async () => {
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
      listenToStorage: false,
    });

    try {
      // Part 1: Verify closeOnVersionChange closes an open handle held mid-transaction so deleteDatabase unblocks.
      idb.state.pauseWrites = true;
      store.save({ name: 'Paused Write', kind: 'signature', mode: 'type', text: 'Paused' });
      await flushMicrotasks();
      expect(idb.openConnections.get('openpdf-studio-vault')?.size).toBeGreaterThan(0);

      // An external deleteDatabase triggers versionchange on the store's open DB handle -> handle closes automatically!
      await clearVaultIndexedDb();
      expect(idb.versionChangeCount).toBeGreaterThan(0);
      expect(idb.closeOnVersionChangeCount).toBeGreaterThan(0);
      expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
      idb.state.pauseWrites = false;
      idb.flushPausedWrites();
      await flushMicrotasks();

      // Re-seed a signature in IDB.
      store.save({ name: 'Blocked Clear Sig', kind: 'signature', mode: 'type', text: 'Blocked' });
      await flushMicrotasks();
      expect(idb.databases.has('openpdf-studio-vault')).toBe(true);

      // Part 2: An uncooperative peer tab holds an open connection that ignores versionchange.
      vi.useFakeTimers();
      try {
        const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
          ignoreVersionChange: true,
        });

        store.clear();
        await vi.advanceTimersByTimeAsync(20);
        // Still within the grace window: blocked, no error yet.
        expect(idb.databases.has('openpdf-studio-vault')).toBe(true);

        // Advance past the blocked-delete timeout: persistError must be set, AND idbQueue must not stay wedged.
        await vi.advanceTimersByTimeAsync(2_500);
        expect(store.getPersistError()).not.toBeNull();
        expect(idb.databases.has('openpdf-studio-vault')).toBe(true);

        // Follow-up reload() while the delete is STILL blocked must NOT queue
        // indexedDB.open() behind the blocked delete (which would wedge in real
        // Chromium/Firefox) and must keep persistError visible.
        const opensBeforeReload = idb.openedNames.length;
        store.reload();
        await vi.advanceTimersByTimeAsync(20);
        expect(idb.openedNames.length).toBe(opensBeforeReload);
        expect(store.getPersistError()).not.toBeNull();

        // Once the stuck peer closes its connection, the still-running delete completes automatically!
        stuckPeer.close();
        await vi.advanceTimersByTimeAsync(50);

        expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
        expect(store.getPersistError()).toBeNull();

        // Subsequent save after unblock works cleanly (idbQueue is healthy and clear tombstone was cleared).
        const afterUnblock = store.save({ name: 'After Unblock', kind: 'signature', mode: 'type', text: 'After' });
        await vi.advanceTimersByTimeAsync(50);
        expect(store.getState().items.map((i) => i.id)).toEqual([afterUnblock.id]);
        expect((await readVaultFromIndexedDb())?.items.map((i) => i.id)).toEqual([afterUnblock.id]);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      store.dispose();
    }
  });

  it('R7: save(y) during blocked deleteDatabase persists to localStorage, keeps persistError, survives reload, and recovers cleanly on unblock (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const store = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });
    let reloadedStore: ReturnType<typeof createSignatureVaultStore> | null = null;

    try {
      const sigX = store.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
      await flushMicrotasks();
      expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigX.id);

      vi.useFakeTimers();
      try {
        const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
          ignoreVersionChange: true,
        });

        // 1. clear() wipes localStorage, starts deleteDatabase(), and blocks past timeout -> persistError set.
        store.clear();
        await vi.advanceTimersByTimeAsync(2_500);
        expect(store.getPersistError()).not.toBeNull();
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();
        expect(idb.databases.has('openpdf-studio-vault')).toBe(true);

        // 2. save(y) while deleteDatabase is STILL blocked must NOT queue indexedDB.open(),
        // must keep persistError visible, and must persist y to localStorage immediately.
        const opensBeforeSave = idb.openedNames.length;
        const sigY = store.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
        await vi.advanceTimersByTimeAsync(5_000);

        expect(idb.openedNames.length).toBe(opensBeforeSave);
        expect(store.getPersistError()).not.toBeNull();
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);
        expect(store.getState().items.map((i) => i.id)).toEqual([sigY.id]);

        // 3. reload() on the same store AND creating a fresh store (simulating page reload)
        // while still blocked must preserve y, keep persistError, and never queue indexedDB.open().
        const reloadResult = store.reload();
        await vi.advanceTimersByTimeAsync(50);
        expect(reloadResult.items.map((i) => i.id)).toEqual([sigY.id]);
        expect(store.getPersistError()).not.toBeNull();
        expect(idb.openedNames.length).toBe(opensBeforeSave);

        reloadedStore = createSignatureVaultStore(backing, {
          canPersist: () => true,
          useIndexedDb: true,
          listenToStorage: false,
        });
        await vi.advanceTimersByTimeAsync(50);
        expect(reloadedStore.getState().items.map((i) => i.id)).toEqual([sigY.id]);
        expect(reloadedStore.getPersistError()).not.toBeNull();
        expect(idb.openedNames.length).toBe(opensBeforeSave);

        // 4. Late unblock (onsuccess): deleteDatabase completes, blocked state clears,
        // persistError clears, y stays intact, and follow-up saves work cleanly.
        stuckPeer.close();
        await vi.advanceTimersByTimeAsync(50);

        expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
        expect(store.getPersistError()).toBeNull();
        expect(reloadedStore.getPersistError()).toBeNull();
        expect(store.getState().items.map((i) => i.id)).toEqual([sigY.id]);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);

        const sigZ = store.save({ name: 'Sig Z', kind: 'signature', mode: 'type', text: 'Z' });
        await vi.advanceTimersByTimeAsync(50);
        expect(store.getPersistError()).toBeNull();
        expect(store.getState().items.map((i) => i.id)).toEqual([sigZ.id, sigY.id]);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigZ.id);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      reloadedStore?.dispose();
      store.dispose();
    }
  });

  it('R7: late deleteDatabase onerror clears blocked state and preserves save(y) without resurrecting cleared entries (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const store = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    try {
      const sigX = store.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
      await flushMicrotasks();
      await writeVaultToIndexedDb({ version: 1, items: [sigX] });

      vi.useFakeTimers();
      try {
        const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
          ignoreVersionChange: true,
        });

        store.clear();
        await vi.advanceTimersByTimeAsync(2_500);
        expect(store.getPersistError()).not.toBeNull();

        const opensBeforeSave = idb.openedNames.length;
        const sigY = store.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
        await vi.advanceTimersByTimeAsync(50);
        expect(idb.openedNames.length).toBe(opensBeforeSave);
        expect(store.getPersistError()).not.toBeNull();
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);

        // Late onerror on the blocked deleteDatabase: blocked state must clear and
        // pending writes reconcile without resurrecting sigX.
        idb.state.failDeletes = true;
        stuckPeer.close();
        await vi.advanceTimersByTimeAsync(50);
        idb.state.failDeletes = false;

        expect(store.getState().items.map((i) => i.id)).toEqual([sigY.id]);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).not.toContain(sigX.id);
        expect(await readVaultFromIndexedDb()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      store.dispose();
    }
  });

  it('R7: synchronous save(y) immediately after clear() before onblocked fires still flushes y to localStorage once clear blocks (#53)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const store = createSignatureVaultStore(backing, {
      canPersist: () => true,
      useIndexedDb: true,
      listenToStorage: false,
    });

    try {
      store.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
      await flushMicrotasks();

      vi.useFakeTimers();
      try {
        const stuckPeer = idb.openExternalConnection('openpdf-studio-vault', {
          ignoreVersionChange: true,
        });

        const opensBefore = idb.openedNames.length;
        store.clear();
        const sigY = store.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
        await vi.advanceTimersByTimeAsync(2_500);

        expect(idb.openedNames.length).toBe(opensBefore);
        expect(store.getPersistError()).not.toBeNull();
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);

        stuckPeer.close();
        await vi.advanceTimersByTimeAsync(50);

        expect(idb.databases.has('openpdf-studio-vault')).toBe(false);
        expect(store.getPersistError()).toBeNull();
        expect(store.getState().items.map((i) => i.id)).toEqual([sigY.id]);
        expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigY.id);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      store.dispose();
    }
  });

  it('Issue #71: opening a second tab with Keeping OFF must not wipe RAM-only signatures (#71)', () => {
    window.localStorage.removeItem(KEEP_SETTING_KEY);
    const tabA = createSignatureVaultStore(window.localStorage, {
      canPersist: isKeepingEnabled,
      useIndexedDb: false,
      listenToStorage: false,
    });
    try {
      const ramSig = tabA.save({
        name: 'RAM Signature',
        kind: 'signature',
        mode: 'type',
        text: 'RAM Signature',
      });
      expect(tabA.getState().items.map((x) => x.name)).toEqual(['RAM Signature']);
      expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();

      // Tab B opens with Keeping OFF: previously its constructor cleared storage
      // (firing a storage event that reloaded Tab A and wiped its RAM).
      window.localStorage.removeItem(KEEP_SETTING_KEY);
      const tabB = createSignatureVaultStore(window.localStorage, {
        canPersist: isKeepingEnabled,
        useIndexedDb: false,
        listenToStorage: false,
      });
      expect(tabB.getState().items).toEqual([]);

      // Tab A's RAM-only signature survives the storage event from Tab B.
      expect(tabA.getState().items.map((x) => x.id)).toEqual([ramSig.id]);
      expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();
    } finally {
      tabA.dispose();
    }
  });
});
