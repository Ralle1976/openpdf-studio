// Shared signature vault test harness: in-memory VaultStorage, an IndexedDB fake
// with interleaving hooks, a BroadcastChannel fake and a microtask flush helper.
import { vi } from 'vitest';

import type { VaultStorage } from '../../src/state/signatureVaultStore';

export function makeMemoryStorage(): VaultStorage & { data: Map<string, string> } {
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
export function installFakeIndexedDb() {
  type FakeConnection = {
    name: string;
    closed: boolean;
    onversionchange: (() => void) | null;
    close: () => void;
  };
  const databases = new Map<string, Map<string, Map<string, unknown>>>();
  const openConnections = new Map<string, Set<FakeConnection>>();
  const pendingDeleteWaiters = new Map<string, Array<() => void>>();
  const queuedDeletes = new Map<string, Array<() => void>>();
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
    // The requests that waited in the delete queue run now.
    const queued = queuedDeletes.get(name);
    if (queued && queued.length > 0) {
      const ready = queued.splice(0, queued.length);
      for (const run of ready) queueMicrotask(run);
    }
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
            /** A transaction of reads only is over once its last request answered; one that writes completes with the write. */
            const settleRead = () => {
              if (txLog.ops.every((op) => op === 'get' || op === 'getAllKeys')) {
                (tx.oncomplete as (() => void) | null)?.();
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
              // A listener of an event is one with its handler, the way the browser has it.
              addEventListener: (type: string, fn: () => void) => {
                tx[`on${type}`] = fn;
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
                      settleRead();
                    }
                  });
                  return getReq;
                },
                getAllKeys: () => {
                  txLog.ops.push('getAllKeys');
                  const keysReq: Record<string, unknown> = { result: [], onsuccess: null, onerror: null };
                  schedule(() => {
                    keysReq.result = [...(databases.get(name)?.get(storeName)?.keys() ?? [])];
                    (keysReq.onsuccess as (() => void) | null)?.();
                    settleRead();
                  });
                  return keysReq;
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
          // A database that was not there is reported as asked from version 0.
          (req.onupgradeneeded as ((event: { oldVersion: number }) => void) | null)?.({ oldVersion: 0 });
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
      const run = () => {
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
      };
      schedule(() => {
        // A delete request that is queued behind a blocked one waits for it,
        // and the browser tells it nothing until the queue is free: it is
        // never told that it is blocked (W3C IndexedDB).
        if ((activeBlockedDeletes.get(name) ?? 0) > 0) {
          const queued = queuedDeletes.get(name) ?? [];
          queued.push(run);
          queuedDeletes.set(name, queued);
          return;
        }
        run();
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

export function installFakeBroadcastChannel() {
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

export const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 10));
