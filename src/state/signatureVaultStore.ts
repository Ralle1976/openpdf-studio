/**
 * Persistent multi-signature & initials vault store.
 *
 * Uses a safe `localStorage` adapter by default (with corrupt-JSON, private-mode,
 * and quota-exceeded guards) plus an optional IndexedDB fallback adapter,
 * cross-tab sync via `storage` events and feature-guarded `BroadcastChannel`,
 * and exposes a React `useSignatureVault` hook via `useSyncExternalStore`.
 */
import { useSyncExternalStore } from 'react';

import {
  createEmptyVault,
  deleteSignature,
  parseSignatureVault,
  renameSignature,
  serializeSignatureVault,
  setDefaultSignature,
  SIGNATURE_VAULT_CAP,
  upsertSignature,
} from '../core/signatureVault';
import type {
  SavedSignature,
  SaveSignatureInput,
  SignatureKind,
  SignatureVaultData,
} from '../core/signatureVault';

import { KEEP_SETTING_KEY } from './keepSetting';

export const SIGNATURE_VAULT_STORAGE_KEY = 'openpdf-studio-signature-vault';
const SIGNATURE_VAULT_IDB_NAME = 'openpdf-studio-vault';
const SIGNATURE_VAULT_IDB_STORE = 'signatures';
const SIGNATURE_VAULT_BROADCAST_CHANNEL = 'openpdf-studio-signature-vault';

/** Returns true only when opt-in browser keeping is explicitly turned on. */
export function isKeepingEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(KEEP_SETTING_KEY) === 'on';
  } catch {
    return false;
  }
}

export interface VaultStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface SignatureVaultStoreOptions {
  /** Guard controlling whether browser storage reads/writes are permitted. */
  canPersist?: () => boolean;
  /** Subscribe to cross-tab `storage` events and `BroadcastChannel` updates (defaults to true for `window.localStorage`). */
  listenToStorage?: boolean;
  /** Enable the IndexedDB fallback layer when `localStorage` refuses writes (defaults to true for browser default storage). */
  useIndexedDb?: boolean;
}

export interface SignatureVaultStore {
  getState: () => SignatureVaultData;
  getPersistError: () => string | null;
  canPersist: () => boolean;
  subscribe: (listener: () => void) => () => void;
  save: (input: SaveSignatureInput, now?: number) => SavedSignature;
  rename: (id: string, name: string, now?: number) => void;
  remove: (id: string) => void;
  setDefault: (id: string, now?: number) => void;
  clear: () => void;
  reload: () => SignatureVaultData;
  /** Detaches any cross-tab `storage` and `BroadcastChannel` listeners registered by this store instance. */
  dispose: () => void;
}

function defaultStorage(): VaultStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

type StorageRawRead = { ok: true; raw: string | null } | { ok: false; raw: null };

interface StorageReadResult {
  ok: boolean;
  present: boolean;
  raw: string | null;
  vault: SignatureVaultData;
}

function readRawFromStorage(storage: VaultStorage | null): StorageRawRead {
  if (!storage) return { ok: false, raw: null };
  try {
    return { ok: true, raw: storage.getItem(SIGNATURE_VAULT_STORAGE_KEY) };
  } catch {
    return { ok: false, raw: null };
  }
}

function readFromStorage(storage: VaultStorage | null): StorageReadResult {
  const res = readRawFromStorage(storage);
  if (!res.ok) return { ok: false, present: false, raw: null, vault: createEmptyVault() };
  if (res.raw === null) return { ok: true, present: false, raw: null, vault: createEmptyVault() };
  return { ok: true, present: true, raw: res.raw, vault: parseSignatureVault(res.raw) };
}

/**
 * Serializes all async IndexedDB operations across store instances so a stale
 * fallback write can never overtake a subsequent clear or localStorage sync.
 */
let idbQueue: Promise<void> = Promise.resolve();

function enqueueIdb(task: () => Promise<void>): void {
  idbQueue = idbQueue.then(task, task);
}

type IdbReadResult =
  | { status: 'present'; vault: SignatureVaultData }
  | { status: 'empty' }
  | { status: 'error' };

/**
 * Reads the IndexedDB vault mirror while distinguishing confirmed-empty storage
 * from open/read errors, and avoids leaving an empty database behind on read.
 */
async function readVaultFromIndexedDbDetailed(): Promise<IdbReadResult> {
  if (typeof indexedDB === 'undefined') return { status: 'error' };
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: IdbReadResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      let createdDuringOpen = false;
      let abortedEmpty = false;
      const req = indexedDB.open(SIGNATURE_VAULT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        createdDuringOpen = true;
        // If the DB did not exist yet, abort the upgrade transaction when
        // supported so reading never materializes an empty database on disk.
        const upgradeTx = req.transaction;
        if (upgradeTx && typeof upgradeTx.abort === 'function') {
          abortedEmpty = true;
          try {
            upgradeTx.abort();
            return;
          } catch {
            abortedEmpty = false;
          }
        }
        const db = req.result;
        if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
          db.createObjectStore(SIGNATURE_VAULT_IDB_STORE);
        }
      };
      req.onerror = () => finish(abortedEmpty ? { status: 'empty' } : { status: 'error' });
      req.onblocked = () => finish({ status: 'error' });
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
            db.close();
            if (createdDuringOpen) {
              void clearVaultIndexedDb().then(() => finish({ status: 'empty' }));
            } else {
              finish({ status: 'empty' });
            }
            return;
          }
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(SIGNATURE_VAULT_IDB_STORE).get(SIGNATURE_VAULT_STORAGE_KEY);
          getReq.onsuccess = () => {
            const raw = typeof getReq.result === 'string' ? getReq.result : null;
            db.close();
            if (raw === null) {
              if (createdDuringOpen) {
                void clearVaultIndexedDb().then(() => finish({ status: 'empty' }));
              } else {
                finish({ status: 'empty' });
              }
              return;
            }
            finish({ status: 'present', vault: parseSignatureVault(raw) });
          };
          getReq.onerror = () => {
            db.close();
            finish({ status: 'error' });
          };
          tx.onerror = () => {
            db.close();
            finish({ status: 'error' });
          };
          tx.onabort = () => {
            db.close();
            finish({ status: 'error' });
          };
        } catch {
          db.close();
          finish({ status: 'error' });
        }
      };
    } catch {
      finish({ status: 'error' });
    }
  });
}

/**
 * Best-effort IndexedDB adapter for environments with tight `localStorage` quotas.
 * Never throws when IndexedDB is unavailable or blocked.
 */
export async function readVaultFromIndexedDb(): Promise<SignatureVaultData | null> {
  const res = await readVaultFromIndexedDbDetailed();
  return res.status === 'present' ? res.vault : null;
}

export async function writeVaultToIndexedDb(vault: SignatureVaultData): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SIGNATURE_VAULT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
          db.createObjectStore(SIGNATURE_VAULT_IDB_STORE);
        }
      };
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readwrite');
          tx.objectStore(SIGNATURE_VAULT_IDB_STORE).put(
            serializeSignatureVault(vault),
            SIGNATURE_VAULT_STORAGE_KEY,
          );
          tx.oncomplete = () => {
            db.close();
            resolve(true);
          };
          tx.onerror = () => {
            db.close();
            resolve(false);
          };
          tx.onabort = () => {
            db.close();
            resolve(false);
          };
        } catch {
          db.close();
          resolve(false);
        }
      };
    } catch {
      resolve(false);
    }
  });
}

/**
 * Executes an atomic IndexedDB read-modify-write inside a single `readwrite`
 * transaction so concurrent tabs cannot overwrite each other's updates or
 * resurrect deleted entries.
 */
async function readModifyWriteVaultInIndexedDb(
  transform: (current: SignatureVaultData, hasRecord: boolean) => SignatureVaultData | null,
): Promise<{ ok: boolean; vault: SignatureVaultData | null }> {
  if (typeof indexedDB === 'undefined') return { ok: false, vault: null };
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: { ok: boolean; vault: SignatureVaultData | null }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      const req = indexedDB.open(SIGNATURE_VAULT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
          db.createObjectStore(SIGNATURE_VAULT_IDB_STORE);
        }
      };
      req.onerror = () => finish({ ok: false, vault: null });
      req.onblocked = () => finish({ ok: false, vault: null });
      req.onsuccess = () => {
        const db = req.result;
        let written: SignatureVaultData | null = null;
        try {
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readwrite');
          const store = tx.objectStore(SIGNATURE_VAULT_IDB_STORE);
          const getReq = store.get(SIGNATURE_VAULT_STORAGE_KEY);
          tx.oncomplete = () => {
            db.close();
            if (written && written.items.length === 0) {
              void clearVaultIndexedDb().then(() => finish({ ok: true, vault: written }));
            } else {
              finish({ ok: written !== null, vault: written });
            }
          };
          tx.onerror = () => {
            db.close();
            finish({ ok: false, vault: null });
          };
          tx.onabort = () => {
            db.close();
            finish({ ok: false, vault: null });
          };
          getReq.onerror = () => {
            db.close();
            finish({ ok: false, vault: null });
          };
          getReq.onsuccess = () => {
            const raw = typeof getReq.result === 'string' ? getReq.result : null;
            const current = raw !== null ? parseSignatureVault(raw) : createEmptyVault();
            const next = transform(current, raw !== null);
            if (!next) {
              try {
                if (typeof tx.abort === 'function') {
                  tx.abort();
                } else {
                  db.close();
                  finish({ ok: false, vault: null });
                }
              } catch {
                db.close();
                finish({ ok: false, vault: null });
              }
              return;
            }
            written = next;
            if (next.items.length === 0 && typeof store.delete === 'function') {
              store.delete(SIGNATURE_VAULT_STORAGE_KEY);
            } else {
              store.put(serializeSignatureVault(next), SIGNATURE_VAULT_STORAGE_KEY);
            }
          };
        } catch {
          db.close();
          finish({ ok: false, vault: null });
        }
      };
    } catch {
      finish({ ok: false, vault: null });
    }
  });
}

/**
 * Best-effort IndexedDB cleanup for the optional signature mirror database.
 */
export async function clearVaultIndexedDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(SIGNATURE_VAULT_IDB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

interface PendingVaultOps {
  /** Locally created entries not yet confirmed in storage. */
  creates: Map<string, SavedSignature>;
  /** Local modifications to already-persisted entries; discarded if deleted elsewhere. */
  updates: Map<string, SavedSignature>;
  /** Local deletion tombstones not yet confirmed in storage. */
  deletes: Set<string>;
  /** Explicit local default selections per kind not yet confirmed in storage. */
  defaults: Map<SignatureKind, string>;
}

function createPendingOps(): PendingVaultOps {
  return {
    creates: new Map(),
    updates: new Map(),
    deletes: new Set(),
    defaults: new Map(),
  };
}

function hasPendingOps(ops: PendingVaultOps): boolean {
  return (
    ops.creates.size > 0 ||
    ops.updates.size > 0 ||
    ops.deletes.size > 0 ||
    ops.defaults.size > 0
  );
}

function clearPendingOps(ops: PendingVaultOps): void {
  ops.creates.clear();
  ops.updates.clear();
  ops.deletes.clear();
  ops.defaults.clear();
}

/**
 * Applies unconfirmed local operations on top of a storage snapshot:
 * tombstones strip deleted entries, updates apply only to entries that still
 * exist in `base` (so entries deleted in another tab are never resurrected),
 * and locally created entries are prepended.
 */
function applyPendingOps(base: SignatureVaultData, ops: PendingVaultOps): SignatureVaultData {
  if (!hasPendingOps(ops)) return base;

  const deletedDefaultKinds = new Set<SignatureKind>();
  const baseKept: SavedSignature[] = [];
  for (const item of base.items) {
    if (ops.deletes.has(item.id)) {
      if (item.isDefault) deletedDefaultKinds.add(item.kind);
      continue;
    }
    if (ops.creates.has(item.id)) continue;
    const updated = ops.updates.get(item.id);
    baseKept.push(updated ?? item);
  }

  // Newest pending creates sit at the front (matching `upsertSignature`).
  const createdItems = Array.from(ops.creates.values()).reverse();
  const combined: SavedSignature[] = [...createdItems, ...baseKept];

  const explicitKinds = new Set<SignatureKind>();
  for (const [kind, targetId] of ops.defaults.entries()) {
    if (combined.some((item) => item.id === targetId && item.kind === kind)) {
      explicitKinds.add(kind);
    }
  }

  const baseDefaultKinds = new Set<SignatureKind>();
  for (const item of baseKept) {
    if (item.isDefault && !explicitKinds.has(item.kind)) {
      baseDefaultKinds.add(item.kind);
    }
  }

  const seenDefaultKinds = new Set<SignatureKind>();
  for (let i = 0; i < combined.length; i += 1) {
    const item = combined[i]!;
    if (explicitKinds.has(item.kind)) {
      const shouldBeDefault = ops.defaults.get(item.kind) === item.id;
      if (item.isDefault !== shouldBeDefault) {
        combined[i] = { ...item, isDefault: shouldBeDefault };
      }
      if (shouldBeDefault) seenDefaultKinds.add(item.kind);
      continue;
    }
    if (!item.isDefault) continue;
    if (ops.creates.has(item.id) && baseDefaultKinds.has(item.kind)) {
      combined[i] = { ...item, isDefault: false };
      continue;
    }
    if (seenDefaultKinds.has(item.kind)) {
      combined[i] = { ...item, isDefault: false };
      continue;
    }
    seenDefaultKinds.add(item.kind);
  }

  for (const kind of deletedDefaultKinds) {
    if (seenDefaultKinds.has(kind)) continue;
    const replacementIdx = combined.findIndex((item) => item.kind === kind);
    if (replacementIdx >= 0) {
      combined[replacementIdx] = { ...combined[replacementIdx]!, isDefault: true };
      seenDefaultKinds.add(kind);
    }
  }

  while (combined.length > SIGNATURE_VAULT_CAP) {
    let evictIdx = -1;
    let oldestTs = Infinity;
    for (let i = 0; i < combined.length; i += 1) {
      const candidate = combined[i]!;
      if (ops.creates.has(candidate.id) || ops.updates.has(candidate.id) || candidate.isDefault) {
        continue;
      }
      if (candidate.updatedAt < oldestTs) {
        oldestTs = candidate.updatedAt;
        evictIdx = i;
      }
    }
    if (evictIdx === -1) evictIdx = combined.length - 1;
    combined.splice(evictIdx, 1);
  }

  return { version: base.version, items: combined };
}

function removeFromStorage(storage: VaultStorage | null): void {
  if (!storage) return;
  try {
    if (storage.removeItem) storage.removeItem(SIGNATURE_VAULT_STORAGE_KEY);
    else storage.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(createEmptyVault()));
  } catch {
    // Ignore storage removal errors in restricted browser contexts.
  }
}

/**
 * Creates a reactive signature vault store backed by `storage`.
 *
 * When `canPersist()` is false (opt-in browser keeping is OFF), stale storage
 * entries are discarded on startup and saves live in RAM for the current tab
 * only — zero bytes are written to `localStorage` or IndexedDB.
 */
export function createSignatureVaultStore(
  storage?: VaultStorage | null,
  options?: SignatureVaultStoreOptions,
): SignatureVaultStore {
  const usesBrowserDefault = storage === undefined;
  const browserStorage = defaultStorage();
  const backing: VaultStorage | null = usesBrowserDefault ? browserStorage : storage;
  const canPersist = options?.canPersist ?? (usesBrowserDefault ? isKeepingEnabled : () => true);
  const useIndexedDb = options?.useIndexedDb ?? usesBrowserDefault;

  let state: SignatureVaultData = createEmptyVault();
  let persistError: string | null = null;
  let mutationSeq = 0;
  let idbBacked = false;
  let disposed = false;
  let channel: BroadcastChannel | null = null;
  const pendingOps = createPendingOps();
  const listeners = new Set<() => void>();

  const emit = () => {
    if (disposed) return;
    for (const listener of listeners) listener();
  };

  const notifyBroadcast = () => {
    if (disposed || !channel) return;
    try {
      channel.postMessage({ type: 'vault-sync' });
    } catch {
      // Ignore closed or restricted BroadcastChannel errors.
    }
  };

  const finalizeIdbWrite = async (
    seq: number,
    localBefore: StorageRawRead,
    fallbackBase: SignatureVaultData,
  ): Promise<void> => {
    if (disposed || seq !== mutationSeq || !canPersist()) return;
    const rmw = await readModifyWriteVaultInIndexedDb((current, hasRecord) => {
      if (disposed || seq !== mutationSeq || !canPersist()) return null;
      const base = hasRecord ? current : fallbackBase;
      return applyPendingOps(base, pendingOps);
    });
    if (disposed || seq !== mutationSeq || !canPersist()) return;
    if (!rmw.ok || !rmw.vault) {
      if (!persistError) {
        persistError = 'Storage write failed';
        emit();
      }
      return;
    }

    const mergedIdb = rmw.vault;
    const localNow = readRawFromStorage(backing);

    // Only remove localStorage if it still holds the exact pre-fallback value;
    // if another tab wrote there meanwhile, preserve it and try merging once.
    if (backing && localNow.ok && localNow.raw !== null) {
      if (localBefore.ok && localNow.raw === localBefore.raw) {
        removeFromStorage(backing);
      } else {
        const mergedLocal = applyPendingOps(parseSignatureVault(localNow.raw), pendingOps);
        try {
          backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(mergedLocal));
          idbBacked = false;
          clearPendingOps(pendingOps);
          state = mergedLocal;
          persistError = null;
          await clearVaultIndexedDb();
          if (disposed || seq !== mutationSeq || !canPersist()) return;
          emit();
          notifyBroadcast();
          return;
        } catch {
          // Leave the concurrent tab's localStorage entry intact rather than deleting it.
        }
      }
    }

    idbBacked = mergedIdb.items.length > 0;
    clearPendingOps(pendingOps);
    state = mergedIdb;
    persistError = null;
    emit();
    notifyBroadcast();
  };

  const hydrateFromIndexedDb = (seq: number) => {
    if (!useIndexedDb || typeof indexedDB === 'undefined') return;
    enqueueIdb(async () => {
      if (disposed || seq !== mutationSeq || !canPersist()) return;
      const fromIdb = await readVaultFromIndexedDbDetailed();
      if (disposed || seq !== mutationSeq || !canPersist()) return;

      if (fromIdb.status === 'error') {
        // Keep current state & idbBacked on read error; still attempt to flush
        // pending local ops to localStorage without deleting an unreadable IDB.
        if (hasPendingOps(pendingOps) && backing) {
          const local = readFromStorage(backing);
          const base = local.present ? local.vault : idbBacked ? state : createEmptyVault();
          const merged = applyPendingOps(base, pendingOps);
          try {
            backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(merged));
            idbBacked = false;
            clearPendingOps(pendingOps);
            state = merged;
            persistError = null;
            emit();
          } catch (err) {
            persistError = err instanceof Error ? err.message : 'Storage write failed';
            if (serializeSignatureVault(merged) !== serializeSignatureVault(state)) {
              state = merged;
            }
            emit();
          }
        }
        return;
      }

      const idbHasItems = fromIdb.status === 'present' && fromIdb.vault.items.length > 0;
      const idbVault = idbHasItems ? fromIdb.vault : createEmptyVault();

      if (hasPendingOps(pendingOps)) {
        const localBefore = readRawFromStorage(backing);
        const effectiveBase =
          !idbHasItems && localBefore.ok && localBefore.raw !== null
            ? parseSignatureVault(localBefore.raw)
            : idbVault;
        const merged = applyPendingOps(effectiveBase, pendingOps);
        let wroteLocal = false;
        let localErr: string | null = null;
        if (backing) {
          try {
            backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(merged));
            wroteLocal = true;
          } catch (err) {
            localErr = err instanceof Error ? err.message : 'Storage write failed';
          }
        }
        if (wroteLocal) {
          idbBacked = false;
          clearPendingOps(pendingOps);
          state = merged;
          persistError = null;
          if (idbHasItems) await clearVaultIndexedDb();
          if (disposed || seq !== mutationSeq || !canPersist()) return;
          emit();
          notifyBroadcast();
        } else {
          persistError = localErr;
          await finalizeIdbWrite(seq, localBefore, idbVault);
        }
        return;
      }

      if (idbHasItems) {
        const changed =
          !idbBacked ||
          persistError !== null ||
          serializeSignatureVault(idbVault) !== serializeSignatureVault(state);
        idbBacked = true;
        persistError = null;
        if (changed) {
          state = idbVault;
          emit();
        }
      } else {
        // Confirmed empty IDB: reset both state and idbBacked so a clear() or
        // opt-in OFF in another tab is not resurrected by this tab.
        const changed = idbBacked || state.items.length > 0 || persistError !== null;
        idbBacked = false;
        persistError = null;
        if (state.items.length > 0) state = createEmptyVault();
        if (changed) emit();
      }
    });
  };

  if (canPersist()) {
    const local = readFromStorage(backing);
    state = local.vault;
    // Distinguish a missing localStorage key (fallback may live in IndexedDB)
    // from an intentionally empty vault written to localStorage.
    if (!local.present) hydrateFromIndexedDb(mutationSeq);
  } else {
    state = createEmptyVault();
    removeFromStorage(backing);
    if (useIndexedDb) enqueueIdb(() => clearVaultIndexedDb());
  }

  /**
   * Re-reads the backing storage before a mutating write (read-modify-write)
   * and reapplies unconfirmed local operations, so failed deletes/edits are not
   * rolled back and entries deleted in another tab are not resurrected.
   */
  const readLatest = (): { data: SignatureVaultData; changed: boolean } => {
    if (!backing || !canPersist()) {
      return { data: state, changed: false };
    }
    const read = readFromStorage(backing);
    if (!read.ok) return { data: state, changed: false };
    if (!read.present && idbBacked) return { data: state, changed: false };
    if (read.present) idbBacked = false;
    const merged = applyPendingOps(read.vault, pendingOps);
    const changed = serializeSignatureVault(merged) !== serializeSignatureVault(state);
    return { data: changed ? merged : state, changed };
  };

  const commit = (next: SignatureVaultData) => {
    mutationSeq += 1;
    const seq = mutationSeq;
    state = next;
    persistError = null;
    if (canPersist()) {
      const localBefore = readRawFromStorage(backing);
      const localBeforeVault =
        localBefore.ok && localBefore.raw !== null
          ? parseSignatureVault(localBefore.raw)
          : createEmptyVault();
      let wroteLocal = false;
      if (backing) {
        try {
          backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(next));
          wroteLocal = true;
        } catch (err) {
          persistError = err instanceof Error ? err.message : 'Storage write failed';
        }
      }
      if (wroteLocal) {
        idbBacked = false;
        clearPendingOps(pendingOps);
        // Drop any older IndexedDB mirror so deleted signatures cannot return on reload.
        if (useIndexedDb && typeof indexedDB !== 'undefined') {
          enqueueIdb(async () => {
            if (disposed || seq !== mutationSeq) return;
            await clearVaultIndexedDb();
            if (disposed || seq !== mutationSeq) return;
            notifyBroadcast();
          });
        }
      } else if (useIndexedDb && typeof indexedDB !== 'undefined') {
        enqueueIdb(() => finalizeIdbWrite(seq, localBefore, localBeforeVault));
      }
    }
    emit();
  };

  const reload = (): SignatureVaultData => {
    mutationSeq += 1;
    const seq = mutationSeq;
    if (canPersist()) {
      const local = readFromStorage(backing);
      const idbAvailable = useIndexedDb && typeof indexedDB !== 'undefined';

      if (hasPendingOps(pendingOps)) {
        if (local.present) {
          idbBacked = false;
          commit(applyPendingOps(local.vault, pendingOps));
          return state;
        }
        // Check IndexedDB even with pending ops so we never overwrite or clear
        // another tab's IDB-backed vault.
        if (idbAvailable) {
          hydrateFromIndexedDb(seq);
          return state;
        }
        const base = local.ok ? createEmptyVault() : state;
        commit(applyPendingOps(base, pendingOps));
        return state;
      }

      if (!local.present && idbAvailable) {
        if (!idbBacked && local.ok && (state.items.length > 0 || persistError !== null)) {
          persistError = null;
          state = createEmptyVault();
          emit();
        }
        hydrateFromIndexedDb(seq);
        return state;
      }

      if (!local.ok) {
        return state;
      }

      const changed =
        serializeSignatureVault(local.vault) !== serializeSignatureVault(state) ||
        persistError !== null ||
        (local.present && idbBacked);
      persistError = null;
      if (local.present) idbBacked = false;
      if (changed) {
        state = local.vault;
        emit();
      }
    } else {
      const hadItems = state.items.length > 0;
      const hadError = persistError !== null;
      idbBacked = false;
      clearPendingOps(pendingOps);
      persistError = null;
      removeFromStorage(backing);
      if (useIndexedDb && typeof indexedDB !== 'undefined') {
        enqueueIdb(() => clearVaultIndexedDb());
      }
      if (hadItems || hadError) {
        state = createEmptyVault();
        emit();
      }
    }
    return state;
  };

  const shouldListen =
    options?.listenToStorage ??
    (typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function' &&
      (usesBrowserDefault || (browserStorage !== null && backing === browserStorage)));

  const onStorage = (event: StorageEvent): void => {
    if (disposed) return;
    if (event.storageArea && backing && event.storageArea !== backing) return;
    if (
      event.key !== null &&
      event.key !== SIGNATURE_VAULT_STORAGE_KEY &&
      event.key !== KEEP_SETTING_KEY
    ) {
      return;
    }
    reload();
  };

  if (shouldListen && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', onStorage);
  }

  // Skip Node's worker_threads BroadcastChannel (identifiable by `.unref`) so
  // parallel test threads do not cross-talk or pin the Node event loop.
  const BroadcastCtor =
    shouldListen &&
    typeof window !== 'undefined' &&
    typeof window.BroadcastChannel === 'function' &&
    typeof (window.BroadcastChannel.prototype as { unref?: unknown }).unref !== 'function'
      ? window.BroadcastChannel
      : null;

  if (BroadcastCtor) {
    try {
      channel = new BroadcastCtor(SIGNATURE_VAULT_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        if (disposed) return;
        const data = event.data as { type?: unknown } | null;
        if (data && data.type === 'vault-sync') {
          reload();
        }
      };
    } catch {
      channel = null;
    }
  }

  return {
    getState: () => state,
    getPersistError: () => persistError,
    canPersist: () => canPersist(),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    save: (input, now) => {
      const existedInState =
        input.id !== undefined && state.items.some((item) => item.id === input.id);
      const wasPendingCreate = input.id !== undefined && pendingOps.creates.has(input.id);
      const { data: base, changed } = readLatest();
      const existsInBase =
        input.id !== undefined && base.items.some((item) => item.id === input.id);

      // Editing an existing persisted entry that another tab already deleted must
      // not resurrect it; sync to storage and discard the edit.
      if (input.id !== undefined && existedInState && !wasPendingCreate && !existsInBase) {
        if (changed) {
          state = base;
          emit();
        }
        return upsertSignature(createEmptyVault(), input, now).saved;
      }

      const { vault, saved } = upsertSignature(base, input, now);
      pendingOps.deletes.delete(saved.id);
      if (wasPendingCreate || !existsInBase) {
        pendingOps.creates.set(saved.id, saved);
        pendingOps.updates.delete(saved.id);
      } else {
        pendingOps.updates.set(saved.id, saved);
      }
      if (input.isDefault === true) {
        pendingOps.defaults.set(saved.kind, saved.id);
      } else if (input.isDefault === false && pendingOps.defaults.get(saved.kind) === saved.id) {
        pendingOps.defaults.delete(saved.kind);
      }
      commit(vault);
      return saved;
    },
    rename: (id, name, now) => {
      const { data: base, changed } = readLatest();
      const next = renameSignature(base, id, name, now);
      if (next !== base) {
        const updated = next.items.find((item) => item.id === id);
        if (updated) {
          if (pendingOps.creates.has(id)) pendingOps.creates.set(id, updated);
          else pendingOps.updates.set(id, updated);
        }
        commit(next);
      } else if (changed) {
        state = base;
        emit();
      }
    },
    remove: (id) => {
      const { data: base, changed } = readLatest();
      const target = base.items.find((item) => item.id === id);
      const next = deleteSignature(base, id);
      if (next !== base) {
        const wasPendingCreate = pendingOps.creates.delete(id);
        pendingOps.updates.delete(id);
        if (target && pendingOps.defaults.get(target.kind) === id) {
          pendingOps.defaults.delete(target.kind);
        }
        if (!wasPendingCreate || canPersist()) {
          pendingOps.deletes.add(id);
        }
        commit(next);
      } else if (changed) {
        state = base;
        emit();
      }
    },
    setDefault: (id, now) => {
      const { data: base, changed } = readLatest();
      const next = setDefaultSignature(base, id, now);
      if (next !== base) {
        const updated = next.items.find((item) => item.id === id);
        if (updated) {
          if (pendingOps.creates.has(id)) pendingOps.creates.set(id, updated);
          else pendingOps.updates.set(id, updated);
          pendingOps.defaults.set(updated.kind, id);
        }
        commit(next);
      } else if (changed) {
        state = base;
        emit();
      }
    },
    clear: () => {
      mutationSeq += 1;
      const seq = mutationSeq;
      idbBacked = false;
      clearPendingOps(pendingOps);
      state = createEmptyVault();
      persistError = null;
      if (backing) {
        try {
          if (backing.removeItem) backing.removeItem(SIGNATURE_VAULT_STORAGE_KEY);
          else backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(state));
        } catch (err) {
          persistError = err instanceof Error ? err.message : 'Storage clear failed';
        }
      }
      if (useIndexedDb && typeof indexedDB !== 'undefined') {
        enqueueIdb(async () => {
          if (disposed || seq !== mutationSeq) return;
          await clearVaultIndexedDb();
          if (disposed || seq !== mutationSeq) return;
          notifyBroadcast();
        });
      } else {
        notifyBroadcast();
      }
      emit();
    },
    reload,
    dispose: () => {
      disposed = true;
      if (shouldListen && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage);
      }
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore close errors.
        }
        channel = null;
      }
    },
  };
}

export const signatureVaultStore = createSignatureVaultStore();

/**
 * React subscription to the persistent signature & initials vault.
 */
export function useSignatureVault(
  store: SignatureVaultStore = signatureVaultStore,
): SignatureVaultData {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
