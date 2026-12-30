/**
 * Persistent multi-signature & initials vault store.
 *
 * Uses a safe `localStorage` adapter by default (with corrupt-JSON, private-mode,
 * and quota-exceeded guards) plus an optional IndexedDB fallback adapter,
 * cross-tab sync via `storage` events and feature-guarded `BroadcastChannel`,
 * and exposes a React `useSignatureVault` hook via `useSyncExternalStore`.
 *
 * Fail-closed IDB policy: when `useIndexedDb` is enabled and `indexedDB` is
 * present but permanently failing (e.g. a broken browser profile), existing
 * `localStorage` entries remain readable immediately, while new mutations stay
 * in RAM with `persistError` set rather than overwriting `localStorage` — since
 * a runtime cannot distinguish a permanently broken IDB from a transiently
 * unreadable IDB holding another tab's vault. Pass `useIndexedDb: false` when
 * localStorage-only persistence is explicitly desired.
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

export type VaultClearOutcome = 'cleared' | 'held-by-other-tab' | 'sweep-failed';

export interface SignatureVaultStore {
  getState: () => SignatureVaultData;
  getPersistError: () => string | null;
  canPersist: () => boolean;
  subscribe: (listener: () => void) => () => void;
  save: (input: SaveSignatureInput, now?: number) => SavedSignature;
  rename: (id: string, name: string, now?: number) => void;
  remove: (id: string) => void;
  setDefault: (id: string, now?: number) => void;
  clear: () => Promise<VaultClearOutcome>;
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

type IdbReadResult =
  | { status: 'present'; vault: SignatureVaultData }
  | { status: 'empty' }
  | { status: 'error' };

function closeOnVersionChange(db: IDBDatabase): void {
  db.onversionchange = () => {
    try {
      db.close();
    } catch {
      // Ignore close errors during versionchange.
    }
  };
}

/**
 * Reads the IndexedDB vault mirror while distinguishing confirmed-empty storage
 * from open/read errors, and avoids leaving an empty database behind on read.
 */
async function readVaultFromIndexedDbDetailed(): Promise<IdbReadResult> {
  if (typeof indexedDB === 'undefined' || isIdbDeleteBlocked()) return { status: 'error' };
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
        closeOnVersionChange(db);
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
  if (typeof indexedDB === 'undefined' || isIdbDeleteBlocked()) return false;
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
        closeOnVersionChange(db);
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
  shouldContinue?: () => boolean,
): Promise<{ ok: boolean; vault: SignatureVaultData | null }> {
  if (typeof indexedDB === 'undefined' || isIdbDeleteBlocked()) return { ok: false, vault: null };
  if (shouldContinue && !shouldContinue()) return { ok: false, vault: null };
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
        if (shouldContinue && !shouldContinue()) {
          const upgradeTx = req.transaction;
          if (upgradeTx && typeof upgradeTx.abort === 'function') {
            try {
              upgradeTx.abort();
              return;
            } catch {
              // Fall through if abort is unsupported.
            }
          }
        }
        const db = req.result;
        if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
          db.createObjectStore(SIGNATURE_VAULT_IDB_STORE);
        }
      };
      req.onerror = () => finish({ ok: false, vault: null });
      req.onblocked = () => finish({ ok: false, vault: null });
      req.onsuccess = () => {
        const db = req.result;
        closeOnVersionChange(db);
        let written: SignatureVaultData | null = null;
        try {
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readwrite');
          const store = tx.objectStore(SIGNATURE_VAULT_IDB_STORE);
          const getReq = store.get(SIGNATURE_VAULT_STORAGE_KEY);
          tx.oncomplete = () => {
            db.close();
            // Do not call deleteDatabase outside the transaction on empty vault:
            // the key is already deleted atomically inside this tx, and an
            // out-of-transaction deleteDatabase could wipe a concurrent tab's
            // newly written vault.
            finish({ ok: written !== null, vault: written });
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

const IDB_DELETE_BLOCKED_TIMEOUT_MS = 2_000;
const BLOCKED_CLEAR_ERROR = 'Storage clear blocked by another tab';

interface PendingIdbDelete {
  idb: IDBFactory;
  settled: Promise<boolean>;
  timedOut: boolean;
}

// Tracks an active blocked deleteDatabase() so callers never queue indexedDB.open()
// behind it (which blocks indefinitely in Chromium/Firefox per the IDB spec).
let pendingIdbDelete: PendingIdbDelete | null = null;

function getPendingIdbDelete(): PendingIdbDelete | null {
  if (typeof indexedDB === 'undefined' || !pendingIdbDelete) return null;
  return pendingIdbDelete.idb === indexedDB ? pendingIdbDelete : null;
}

function isIdbDeleteBlocked(): boolean {
  return getPendingIdbDelete() !== null;
}

type IdbDeleteResult =
  | { status: 'deleted' }
  | { status: 'error' }
  | { status: 'blocked'; settled: Promise<boolean> };

/**
 * Best-effort IndexedDB cleanup returning whether the delete succeeded.
 * Waits through transient `onblocked` notifications so another tab closing its
 * connection on `versionchange` settles cleanly; if the delete remains blocked
 * past `IDB_DELETE_BLOCKED_TIMEOUT_MS`, resolves `'blocked'` to avoid wedging
 * `idbQueue` while keeping the underlying delete request alive until unblocked.
 *
 * A delete request that is still alive is never followed by a second one: the
 * browser queues the second request behind the first, and a queued request is
 * never told that it is blocked — the wait for it would never end.
 */
async function clearVaultIndexedDbDetailed(): Promise<IdbDeleteResult> {
  if (typeof indexedDB === 'undefined') return { status: 'deleted' };
  const existing = getPendingIdbDelete();
  if (existing) return { status: 'blocked', settled: existing.settled };
  const idb = indexedDB;
  return new Promise<IdbDeleteResult>((resolve) => {
    let resolved = false;
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;
    let resolveSettled!: (ok: boolean) => void;
    const settled = new Promise<boolean>((res) => {
      resolveSettled = res;
    });

    const clearTimer = () => {
      if (blockedTimer !== null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    const finish = (ok: boolean) => {
      clearTimer();
      if (pendingIdbDelete?.settled === settled) {
        pendingIdbDelete = null;
      }
      resolveSettled(ok);
      if (resolved) return;
      resolved = true;
      resolve(ok ? { status: 'deleted' } : { status: 'error' });
    };

    // The wait is bounded even when the browser says nothing: a request that
    // is queued behind the blocked request of another tab is never told that
    // it is blocked, and the queue of this tab would wait for it forever.
    const onTimeout = () => {
      blockedTimer = null;
      if (pendingIdbDelete?.settled === settled) {
        pendingIdbDelete.timedOut = true;
      } else {
        pendingIdbDelete = { idb, settled, timedOut: true };
      }
      if (resolved) return;
      resolved = true;
      resolve({ status: 'blocked', settled });
    };

    try {
      const req = idb.deleteDatabase(SIGNATURE_VAULT_IDB_NAME);
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      req.onblocked = () => {
        if (!pendingIdbDelete || pendingIdbDelete.idb !== idb) {
          pendingIdbDelete = { idb, settled, timedOut: false };
        }
      };
      blockedTimer = setTimeout(onTimeout, IDB_DELETE_BLOCKED_TIMEOUT_MS);
    } catch {
      finish(false);
    }
  });
}

type ReconcileDeleteIdbResult =
  | { status: 'absent' }
  | { status: 'deleted' }
  | { status: 'reconciled-local'; vault: SignatureVaultData }
  | { status: 'kept-idb'; vault: SignatureVaultData; error: string }
  | { status: 'aborted' }
  | { status: 'error'; reconciledLocal?: SignatureVaultData };

/**
 * Reconciles any IndexedDB record against a just-written `localStorage` snapshot
 * and deletes the IDB key inside a single `readwrite` transaction only while
 * `localStorage` still holds `writtenRaw`. Aborts the upgrade transaction when
 * the database does not exist yet so normal `localStorage` writes never create
 * an empty IndexedDB database.
 */
async function reconcileAndDeleteIdbKey(
  backing: VaultStorage | null,
  writtenRaw: string,
  writtenVault: SignatureVaultData,
  commonBase: SignatureVaultData | null,
  opsSnapshot: PendingVaultOps | null,
  isCurrent: () => boolean,
): Promise<ReconcileDeleteIdbResult> {
  if (typeof indexedDB === 'undefined') return { status: 'absent' };
  if (isIdbDeleteBlocked()) return { status: 'error' };
  if (!isCurrent()) return { status: 'aborted' };
  if (backing) {
    const preCheck = readRawFromStorage(backing);
    if (!preCheck.ok || preCheck.raw !== writtenRaw) return { status: 'aborted' };
  }

  return new Promise<ReconcileDeleteIdbResult>((resolve) => {
    let settled = false;
    const finish = (result: ReconcileDeleteIdbResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      let abortedEmpty = false;
      const req = indexedDB.open(SIGNATURE_VAULT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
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
      req.onerror = () => finish(abortedEmpty ? { status: 'absent' } : { status: 'error' });
      req.onblocked = () => finish({ status: 'error' });
      req.onsuccess = () => {
        const db = req.result;
        closeOnVersionChange(db);
        try {
          if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
            db.close();
            finish({ status: 'absent' });
            return;
          }
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readwrite');
          const store = tx.objectStore(SIGNATURE_VAULT_IDB_STORE);
          const getReq = store.get(SIGNATURE_VAULT_STORAGE_KEY);
          let outcome: ReconcileDeleteIdbResult = { status: 'absent' };
          let abortedByCheck = false;
          let wroteReconciledLocal: SignatureVaultData | undefined;

          const abortTx = () => {
            abortedByCheck = true;
            try {
              if (typeof tx.abort === 'function') {
                tx.abort();
                return;
              }
            } catch {
              // Fall through to direct close.
            }
            db.close();
            finish({ status: 'aborted' });
          };

          tx.oncomplete = () => {
            db.close();
            finish(outcome);
          };
          tx.onerror = () => {
            db.close();
            finish(
              wroteReconciledLocal
                ? { status: 'error', reconciledLocal: wroteReconciledLocal }
                : { status: 'error' },
            );
          };
          tx.onabort = () => {
            db.close();
            if (abortedByCheck) {
              finish({ status: 'aborted' });
              return;
            }
            finish(
              wroteReconciledLocal
                ? { status: 'error', reconciledLocal: wroteReconciledLocal }
                : { status: 'error' },
            );
          };
          getReq.onerror = () => {
            db.close();
            finish({ status: 'error' });
          };
          getReq.onsuccess = () => {
            if (!isCurrent()) {
              abortTx();
              return;
            }
            if (backing) {
              const currentLocal = readRawFromStorage(backing);
              if (!currentLocal.ok || currentLocal.raw !== writtenRaw) {
                abortTx();
                return;
              }
            }
            const raw = typeof getReq.result === 'string' ? getReq.result : null;
            if (raw === null) {
              db.close();
              finish({ status: 'absent' });
              return;
            }
            const idbVault = parseSignatureVault(raw);
            const merged = mergeVaultSnapshots(idbVault, writtenVault, commonBase);
            const reconciled = opsSnapshot ? applyPendingOps(merged, opsSnapshot) : merged;
            const reconciledRaw = serializeSignatureVault(reconciled);

            if (reconciledRaw === writtenRaw) {
              outcome = { status: 'deleted' };
              if (typeof store.delete === 'function') {
                store.delete(SIGNATURE_VAULT_STORAGE_KEY);
              } else {
                store.put(serializeSignatureVault(createEmptyVault()), SIGNATURE_VAULT_STORAGE_KEY);
              }
              return;
            }

            let localErr: string | null = null;
            let wroteLocal = false;
            if (backing) {
              try {
                backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, reconciledRaw);
                wroteLocal = true;
                wroteReconciledLocal = reconciled;
              } catch (err) {
                localErr = err instanceof Error ? err.message : 'Storage write failed';
              }
            }
            if (wroteLocal) {
              outcome = { status: 'reconciled-local', vault: reconciled };
              if (typeof store.delete === 'function') {
                store.delete(SIGNATURE_VAULT_STORAGE_KEY);
              } else {
                store.put(serializeSignatureVault(createEmptyVault()), SIGNATURE_VAULT_STORAGE_KEY);
              }
            } else {
              outcome = {
                status: 'kept-idb',
                vault: reconciled,
                error: localErr ?? 'Storage write failed',
              };
              if (reconciled.items.length === 0 && typeof store.delete === 'function') {
                store.delete(SIGNATURE_VAULT_STORAGE_KEY);
              } else {
                store.put(reconciledRaw, SIGNATURE_VAULT_STORAGE_KEY);
              }
            }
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
 * Best-effort IndexedDB cleanup for the optional signature mirror database.
 */
export async function clearVaultIndexedDb(): Promise<void> {
  await clearVaultIndexedDbDetailed();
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
  /** Timestamp of an unconfirmed clear() tombstone, or null once confirmed. */
  clearedAt: number | null;
  /** IDs known at the moment clear() was invoked (covers same-ms timestamps). */
  clearedIds: Set<string>;
}

function createPendingOps(): PendingVaultOps {
  return {
    creates: new Map(),
    updates: new Map(),
    deletes: new Set(),
    defaults: new Map(),
    clearedAt: null,
    clearedIds: new Set(),
  };
}

function clonePendingOps(ops: PendingVaultOps): PendingVaultOps {
  return {
    creates: new Map(ops.creates),
    updates: new Map(ops.updates),
    deletes: new Set(ops.deletes),
    defaults: new Map(ops.defaults),
    clearedAt: ops.clearedAt,
    clearedIds: new Set(ops.clearedIds),
  };
}

function hasPendingWrites(ops: PendingVaultOps): boolean {
  return (
    ops.creates.size > 0 ||
    ops.updates.size > 0 ||
    ops.deletes.size > 0 ||
    ops.defaults.size > 0
  );
}

function hasPendingOps(ops: PendingVaultOps): boolean {
  return ops.clearedAt !== null || hasPendingWrites(ops);
}

function clearPendingOps(ops: PendingVaultOps): void {
  ops.creates.clear();
  ops.updates.clear();
  ops.deletes.clear();
  ops.defaults.clear();
  ops.clearedAt = null;
  ops.clearedIds.clear();
}

/**
 * Clears operations already persisted to `localStorage` (`creates`, `updates`,
 * `defaults`) while keeping deletion and clear tombstones until the IndexedDB
 * mirror retirement settles.
 */
function clearLocalWrittenOps(ops: PendingVaultOps): void {
  ops.creates.clear();
  ops.updates.clear();
  ops.defaults.clear();
}

function mergeCommonBases(
  existing: SignatureVaultData | null,
  incoming: SignatureVaultData | null,
): SignatureVaultData | null {
  if (!existing) return incoming;
  if (!incoming) return existing;
  const byId = new Map<string, SavedSignature>();
  for (const item of existing.items) byId.set(item.id, item);
  for (const item of incoming.items) byId.set(item.id, item);
  return {
    version: Math.max(existing.version, incoming.version),
    items: Array.from(byId.values()),
  };
}

/**
 * Reconciles an IndexedDB snapshot with a concurrent localStorage snapshot.
 * When `commonBase` (the pre-fallback localStorage snapshot) is known, items
 * removed on either side relative to `commonBase` stay deleted instead of
 * being resurrected.
 */
function mergeVaultSnapshots(
  idbVault: SignatureVaultData,
  localVault: SignatureVaultData,
  commonBase: SignatureVaultData | null,
): SignatureVaultData {
  const baseById = new Map<string, SavedSignature>();
  if (commonBase) {
    for (const item of commonBase.items) baseById.set(item.id, item);
  }
  const idbById = new Map<string, SavedSignature>();
  for (const item of idbVault.items) idbById.set(item.id, item);

  const merged: SavedSignature[] = [];
  const added = new Set<string>();

  for (const localItem of localVault.items) {
    const idbItem = idbById.get(localItem.id);
    if (idbItem) {
      let chosen = localItem;
      if (idbItem.updatedAt > localItem.updatedAt) {
        chosen = idbItem;
      } else if (idbItem.updatedAt === localItem.updatedAt) {
        const baseItem = baseById.get(localItem.id);
        if (baseItem && JSON.stringify(localItem) === JSON.stringify(baseItem)) {
          chosen = idbItem;
        }
      }
      merged.push(chosen);
      added.add(localItem.id);
    } else if (!baseById.has(localItem.id)) {
      merged.push(localItem);
      added.add(localItem.id);
    }
  }

  for (const idbItem of idbVault.items) {
    if (added.has(idbItem.id)) continue;
    if (!baseById.has(idbItem.id)) {
      merged.push(idbItem);
      added.add(idbItem.id);
    }
  }

  const defaultKindSeen = new Set<SignatureKind>();
  for (let i = 0; i < merged.length; i += 1) {
    const item = merged[i]!;
    if (!item.isDefault) continue;
    if (defaultKindSeen.has(item.kind)) {
      merged[i] = { ...item, isDefault: false };
    } else {
      defaultKindSeen.add(item.kind);
    }
  }

  const presentKinds = new Set<SignatureKind>(merged.map((item) => item.kind));
  for (const kind of presentKinds) {
    if (defaultKindSeen.has(kind)) continue;
    const idx = merged.findIndex((item) => item.kind === kind);
    if (idx >= 0) merged[idx] = { ...merged[idx]!, isDefault: true };
  }

  while (merged.length > SIGNATURE_VAULT_CAP) {
    let evictIdx = -1;
    let oldestTs = Infinity;
    for (let i = 0; i < merged.length; i += 1) {
      const candidate = merged[i]!;
      if (candidate.isDefault) continue;
      if (candidate.updatedAt < oldestTs) {
        oldestTs = candidate.updatedAt;
        evictIdx = i;
      }
    }
    if (evictIdx === -1) evictIdx = merged.length - 1;
    merged.splice(evictIdx, 1);
  }

  return { version: Math.max(idbVault.version, localVault.version), items: merged };
}

/**
 * Applies unconfirmed local operations on top of a storage snapshot:
 * an unconfirmed clear() tombstone suppresses only entries that existed at or
 * before clear() (never newly created peer entries), tombstones strip deleted
 * entries, updates apply only to entries that still exist in `base` (so
 * entries deleted in another tab are never resurrected), and locally created
 * entries are prepended.
 */
function applyPendingOps(base: SignatureVaultData, ops: PendingVaultOps): SignatureVaultData {
  if (!hasPendingOps(ops)) return base;

  const deletedDefaultKinds = new Set<SignatureKind>();
  const baseKept: SavedSignature[] = [];
  for (const item of base.items) {
    if (
      ops.deletes.has(item.id) ||
      (ops.clearedAt !== null && (ops.clearedIds.has(item.id) || item.createdAt <= ops.clearedAt))
    ) {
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
  let clearGen = 0;
  let idbBacked = false;
  let idbHydrated = false;
  let disposed = false;
  let channel: BroadcastChannel | null = null;
  // Per-store FIFO queue matching per-tab browser execution.
  let idbQueue: Promise<void> = Promise.resolve();
  const enqueueIdb = (task: () => Promise<void>) => {
    idbQueue = idbQueue.then(task, task);
  };
  const pendingOps = createPendingOps();
  let retireCommonBase: SignatureVaultData | null = null;
  let watchedBlockedDelete: Promise<boolean> | null = null;
  let activeClearSettled: {
    settled: Promise<boolean>;
    clearGen: number;
    localClearFailed: boolean;
  } | null = null;
  const listeners = new Set<() => void>();

  const dropFromRetireBase = (id: string) => {
    if (!retireCommonBase) return;
    if (!retireCommonBase.items.some((item) => item.id === id)) return;
    const remaining = retireCommonBase.items.filter((item) => item.id !== id);
    retireCommonBase =
      remaining.length > 0 ? { version: retireCommonBase.version, items: remaining } : null;
  };

  const enqueueBestEffortIdbClear = () => {
    enqueueIdb(async () => {
      const res = await clearVaultIndexedDbDetailed();
      if (res.status === 'deleted') {
        idbHydrated = true;
      } else if (res.status === 'blocked') {
        void res.settled.then((ok) => {
          if (ok) idbHydrated = true;
        });
      }
    });
  };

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

  const retireIdbMirror = async (
    seq: number,
    writtenRaw: string,
    writtenVault: SignatureVaultData,
    commonBase: SignatureVaultData | null,
    opsSnapshot: PendingVaultOps | null,
  ): Promise<void> => {
    const res = await reconcileAndDeleteIdbKey(
      backing,
      writtenRaw,
      writtenVault,
      commonBase,
      opsSnapshot,
      () => !disposed && seq === mutationSeq && canPersist(),
    );
    if (disposed || seq !== mutationSeq || !canPersist()) return;

    if (res.status === 'absent' || res.status === 'deleted') {
      clearPendingOps(pendingOps);
      retireCommonBase = null;
      idbHydrated = true;
      notifyBroadcast();
      return;
    }
    if (res.status === 'reconciled-local') {
      clearPendingOps(pendingOps);
      retireCommonBase = null;
      idbHydrated = true;
      idbBacked = false;
      state = res.vault;
      persistError = null;
      emit();
      notifyBroadcast();
      return;
    }
    if (res.status === 'kept-idb') {
      const localAfter = readRawFromStorage(backing);
      if (backing && localAfter.ok && localAfter.raw === writtenRaw) {
        removeFromStorage(backing);
        clearPendingOps(pendingOps);
        retireCommonBase = null;
        idbBacked = res.vault.items.length > 0;
        idbHydrated = true;
        state = res.vault;
        persistError = null;
        emit();
        notifyBroadcast();
      } else {
        idbBacked = false;
        idbHydrated = false;
        state = res.vault;
        persistError = res.error;
        emit();
      }
      return;
    }
    if (res.status === 'error') {
      idbHydrated = false;
      if (res.reconciledLocal) {
        state = res.reconciledLocal;
        emit();
      }
      return;
    }
    idbHydrated = false;
  };

  const finalizeIdbWrite = async (
    seq: number,
    localBefore: StorageRawRead,
    localBeforeVault: SignatureVaultData,
    fallbackBase: SignatureVaultData = localBeforeVault,
    idbHadRecord = false,
  ): Promise<void> => {
    if (disposed || seq !== mutationSeq || !canPersist()) return;
    if (backing && !localBefore.ok) {
      // A transient localStorage read failure means we cannot verify whether
      // localStorage still holds the snapshot taken before the IDB write.
      // Abort before touching IndexedDB so we never create an empty
      // openpdf-studio-vault DB on disk or retire localStorage on a failed
      // read; retry once getItem recovers.
      idbHydrated = false;
      persistError = 'Storage read failed';
      emit();
      return;
    }
    const hasLocalBefore = localBefore.ok && localBefore.raw !== null;
    // A peer tab may write or clear localStorage between the fallback decision
    // and the transaction; merging a snapshot taken before that write resurrects
    // entries the peer deleted.
    let localChanged = false;
    const localUnchanged = (): boolean => {
      if (!backing || !localBefore.ok) return true;
      const now = readRawFromStorage(backing);
      if (now.ok && now.raw === localBefore.raw) return true;
      localChanged = true;
      return false;
    };
    let peerRetiredRecord = false;
    const rmw = await readModifyWriteVaultInIndexedDb((current, hasRecord) => {
      if (disposed || seq !== mutationSeq || !canPersist() || !localUnchanged()) return null;
      let base: SignatureVaultData;
      if (hasRecord && hasLocalBefore) {
        base = mergeVaultSnapshots(current, localBeforeVault, retireCommonBase);
      } else if (!hasRecord && idbHadRecord) {
        if (hasLocalBefore) {
          // retireIdbMirror also deletes the record when a peer moves the vault to
          // localStorage; building on the empty record would drop that vault.
          peerRetiredRecord = true;
          return null;
        }
        // No localStorage either, so the absence means a peer deleted the vault:
        // never re-seed it from the stale snapshot.
        base = current;
      } else {
        base = hasRecord ? current : fallbackBase;
      }
      return applyPendingOps(base, pendingOps);
    }, localUnchanged);
    if (disposed || seq !== mutationSeq || !canPersist()) return;
    if (!rmw.ok || !rmw.vault) {
      if (localChanged || peerRetiredRecord) idbHydrated = false;
      if (!persistError) {
        persistError = 'Storage write failed';
        emit();
      }
      return;
    }

    idbHydrated = true;
    let mergedIdb = rmw.vault;
    const localNow = readRawFromStorage(backing);

    if (backing && !localNow.ok && hasLocalBefore) {
      // Cannot verify whether localStorage changed; keep pendingOps and error intact.
      idbBacked = false;
      idbHydrated = false;
      if (!persistError) persistError = 'Storage write failed';
      emit();
      return;
    }

    // Only remove localStorage once its contents are safely merged into the
    // authoritative store; if another tab wrote meanwhile, reconcile first.
    if (backing && localNow.ok && localNow.raw !== null) {
      if (hasLocalBefore && localNow.raw === localBefore.raw) {
        // localStorage still holds the snapshot read before the IDB write, so
        // its contents are now merged into the authoritative IDB store and the
        // key can be retired.
        removeFromStorage(backing);
      } else {
        const localNowVault = parseSignatureVault(localNow.raw);
        // Use the pre-fallback localStorage snapshot (never IDB ∪ Local) as
        // commonBase so pure-IDB entries are never mistaken for local deletes.
        const commonBase = hasLocalBefore ? localBeforeVault : null;
        const reconciled = applyPendingOps(
          mergeVaultSnapshots(mergedIdb, localNowVault, commonBase),
          pendingOps,
        );
        const reconciledRaw = serializeSignatureVault(reconciled);
        let localErr: string | null = null;
        let wroteLocal = false;
        try {
          backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, reconciledRaw);
          wroteLocal = true;
        } catch (err) {
          localErr = err instanceof Error ? err.message : 'Storage write failed';
        }
        if (wroteLocal) {
          const opsSnapshot = clonePendingOps(pendingOps);
          const nextCommonBase = mergeCommonBases(retireCommonBase, mergedIdb);
          retireCommonBase = nextCommonBase;
          idbBacked = false;
          clearLocalWrittenOps(pendingOps);
          state = reconciled;
          persistError = null;
          emit();
          await retireIdbMirror(seq, reconciledRaw, reconciled, nextCommonBase, opsSnapshot);
          return;
        }

        // localStorage refused the merged write (e.g. still over quota): merge the
        // concurrent localStorage snapshot into IndexedDB before removing localStorage.
        // Verify inside the transaction that localStorage still holds localNow.raw so
        // a concurrent peer clear() cannot have its deleted signatures written back.
        const localStillMatches = (): boolean => {
          if (disposed || seq !== mutationSeq || !canPersist()) return false;
          const localCheck = readRawFromStorage(backing);
          return localCheck.ok && localCheck.raw === localNow.raw;
        };
        const mergeRmw = await readModifyWriteVaultInIndexedDb(
          (current, hasRecord) => {
            if (!localStillMatches()) return null;
            const idbBase = hasRecord ? current : mergedIdb;
            return applyPendingOps(
              mergeVaultSnapshots(idbBase, localNowVault, commonBase),
              pendingOps,
            );
          },
          localStillMatches,
        );
        if (disposed || seq !== mutationSeq || !canPersist()) return;

        const localAfter = readRawFromStorage(backing);
        if (mergeRmw.ok && mergeRmw.vault && localAfter.ok && localAfter.raw === localNow.raw) {
          removeFromStorage(backing);
          mergedIdb = mergeRmw.vault;
        } else {
          // Both stores still diverge (another write raced or merge RMW failed):
          // keep localStorage, pendingOps, and persistError intact until reconciled.
          idbBacked = false;
          idbHydrated = false;
          persistError = localErr ?? persistError ?? 'Storage write failed';
          const nextView = mergeRmw.ok && mergeRmw.vault ? mergeRmw.vault : reconciled;
          if (serializeSignatureVault(nextView) !== serializeSignatureVault(state)) {
            state = nextView;
          }
          emit();
          return;
        }
      }
    }

    idbBacked = mergedIdb.items.length > 0;
    clearPendingOps(pendingOps);
    retireCommonBase = null;
    state = mergedIdb;
    persistError = null;
    emit();
    notifyBroadcast();
  };

  const handleBlockedHydrate = (blockedDelete: PendingIdbDelete) => {
    idbHydrated = false;
    let changed = false;
    if (blockedDelete.timedOut && !persistError) {
      persistError = BLOCKED_CLEAR_ERROR;
      changed = true;
    }
    if (hasPendingWrites(pendingOps) && backing) {
      const local = readFromStorage(backing);
      const base = local.present ? local.vault : local.ok ? createEmptyVault() : state;
      const merged = applyPendingOps(base, pendingOps);
      try {
        backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(merged));
        idbBacked = false;
        if (serializeSignatureVault(merged) !== serializeSignatureVault(state)) {
          state = merged;
          changed = true;
        }
      } catch (err) {
        if (!persistError) {
          persistError = err instanceof Error ? err.message : 'Storage write failed';
          changed = true;
        }
      }
    }
    watchBlockedDelete(blockedDelete.settled);
    if (changed) emit();
  };

  const hydrateFromIndexedDb = (seq: number) => {
    if (!useIndexedDb || typeof indexedDB === 'undefined') return;
    const blockedDelete = getPendingIdbDelete();
    if (blockedDelete) {
      handleBlockedHydrate(blockedDelete);
      return;
    }
    enqueueIdb(async () => {
      if (disposed || seq !== mutationSeq || !canPersist()) return;
      const queuedBlockedDelete = getPendingIdbDelete();
      if (queuedBlockedDelete) {
        handleBlockedHydrate(queuedBlockedDelete);
        return;
      }
      const fromIdb = await readVaultFromIndexedDbDetailed();
      if (disposed || seq !== mutationSeq || !canPersist()) return;

      if (fromIdb.status === 'error') {
        // Keep state, idbBacked, and pendingOps on read error; never silently
        // write only local pending ops to localStorage and shadow an unreadable
        // IDB vault. Report the error so a later retry reconciles cleanly.
        idbHydrated = false;
        if (hasPendingOps(pendingOps) && !persistError) {
          persistError = 'Storage read failed';
          emit();
        }
        return;
      }

      idbHydrated = true;
      const idbHasItems = fromIdb.status === 'present' && fromIdb.vault.items.length > 0;
      const idbVault = idbHasItems ? fromIdb.vault : createEmptyVault();
      const localBefore = readRawFromStorage(backing);
      if (backing && !localBefore.ok) {
        // Transient localStorage read failure: abort conservatively before
        // either store branch can overwrite localStorage or wipe RAM state.
        idbHydrated = false;
        persistError = 'Storage read failed';
        emit();
        return;
      }
      const hasLocalBefore = localBefore.ok && localBefore.raw !== null;
      const localBeforeVault = hasLocalBefore
        ? parseSignatureVault(localBefore.raw)
        : createEmptyVault();

      if (hasPendingOps(pendingOps)) {
        if (
          !idbHasItems &&
          localBefore.ok &&
          !hasLocalBefore &&
          pendingOps.creates.size === 0 &&
          pendingOps.updates.size === 0 &&
          pendingOps.defaults.size === 0
        ) {
          clearPendingOps(pendingOps);
          retireCommonBase = null;
          const changed = idbBacked || state.items.length > 0 || persistError !== null;
          idbBacked = false;
          persistError = null;
          if (state.items.length > 0) state = createEmptyVault();
          if (changed) emit();
          return;
        }
        let effectiveBase: SignatureVaultData;
        if (idbHasItems && hasLocalBefore) {
          effectiveBase = mergeVaultSnapshots(idbVault, localBeforeVault, retireCommonBase);
        } else if (idbHasItems) {
          effectiveBase = idbVault;
        } else {
          effectiveBase = localBeforeVault;
        }
        const merged = applyPendingOps(effectiveBase, pendingOps);
        const writtenRaw = serializeSignatureVault(merged);
        let wroteLocal = false;
        let localErr: string | null = null;
        if (backing) {
          try {
            backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, writtenRaw);
            wroteLocal = true;
          } catch (err) {
            localErr = err instanceof Error ? err.message : 'Storage write failed';
          }
        }
        if (wroteLocal) {
          const opsSnapshot = clonePendingOps(pendingOps);
          const nextCommonBase = mergeCommonBases(retireCommonBase, idbHasItems ? idbVault : null);
          retireCommonBase = nextCommonBase;
          idbBacked = false;
          clearLocalWrittenOps(pendingOps);
          state = merged;
          persistError = null;
          emit();
          await retireIdbMirror(seq, writtenRaw, merged, nextCommonBase, opsSnapshot);
        } else {
          persistError = localErr;
          if (persistError) emit();
          await finalizeIdbWrite(
            seq,
            localBefore,
            localBeforeVault,
            effectiveBase,
            fromIdb.status === 'present',
          );
        }
        return;
      }

      if (idbHasItems && hasLocalBefore) {
        // Reconcile intentional or race-induced dual-store divergence before
        // retiring the duplicate store.
        const merged = mergeVaultSnapshots(idbVault, localBeforeVault, retireCommonBase);
        const writtenRaw = serializeSignatureVault(merged);
        let wroteLocal = false;
        let localErr: string | null = null;
        if (backing) {
          try {
            backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, writtenRaw);
            wroteLocal = true;
          } catch (err) {
            localErr = err instanceof Error ? err.message : 'Storage write failed';
          }
        }
        if (wroteLocal) {
          const nextCommonBase = mergeCommonBases(retireCommonBase, idbVault);
          retireCommonBase = nextCommonBase;
          idbBacked = false;
          state = merged;
          persistError = null;
          emit();
          await retireIdbMirror(seq, writtenRaw, merged, nextCommonBase, null);
        } else {
          persistError = localErr;
          if (persistError) emit();
          await finalizeIdbWrite(seq, localBefore, localBeforeVault, merged, fromIdb.status === 'present');
        }
        return;
      }

      if (!idbHasItems) {
        retireCommonBase = null;
        if (hasLocalBefore) {
          const changed =
            idbBacked ||
            persistError !== null ||
            serializeSignatureVault(localBeforeVault) !== serializeSignatureVault(state);
          idbBacked = false;
          persistError = null;
          if (changed) {
            state = localBeforeVault;
            emit();
          }
          return;
        }
        // Confirmed empty IDB and no localStorage key: reset both state and
        // idbBacked so a clear() or opt-in OFF in another tab is not resurrected.
        const changed = idbBacked || state.items.length > 0 || persistError !== null;
        idbBacked = false;
        persistError = null;
        if (state.items.length > 0) state = createEmptyVault();
        if (changed) emit();
        return;
      }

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
    });
  };

  const watchBlockedDelete = (settled: Promise<boolean>) => {
    if (watchedBlockedDelete === settled) return;
    watchedBlockedDelete = settled;
    void settled.then((ok) => {
      if (watchedBlockedDelete === settled) watchedBlockedDelete = null;
      const clearMeta = activeClearSettled?.settled === settled ? activeClearSettled : null;
      if (clearMeta) activeClearSettled = null;
      if (ok) {
        if (clearMeta && clearMeta.clearGen === clearGen && !clearMeta.localClearFailed) {
          pendingOps.clearedAt = null;
          pendingOps.clearedIds.clear();
        }
        if (disposed) return;
        if (!canPersist()) {
          idbHydrated = true;
          return;
        }
        if (hasPendingOps(pendingOps)) {
          hydrateFromIndexedDb(mutationSeq);
        } else {
          idbHydrated = true;
          if (
            persistError === BLOCKED_CLEAR_ERROR &&
            (!clearMeta || (clearMeta.clearGen === clearGen && !clearMeta.localClearFailed))
          ) {
            persistError = null;
            emit();
          }
        }
        notifyBroadcast();
      } else if (!disposed) {
        if (!persistError || persistError === BLOCKED_CLEAR_ERROR) {
          persistError = 'Storage clear failed';
          emit();
        }
        if (canPersist() && hasPendingWrites(pendingOps)) {
          hydrateFromIndexedDb(mutationSeq);
        }
      }
    });
  };

  if (canPersist()) {
    const local = readFromStorage(backing);
    state = local.vault;
    if (useIndexedDb && typeof indexedDB !== 'undefined') {
      // Always verify IndexedDB on startup even when localStorage is present so
      // any dual-store divergence is reconciled before a commit touches IDB.
      idbHydrated = false;
      hydrateFromIndexedDb(mutationSeq);
    } else {
      idbHydrated = true;
    }
  } else {
    state = createEmptyVault();
    // Only clear storage when it holds the vault key: opening a second tab
    // with Keeping OFF must not write to storage (and fire a storage event
    // that wipes another tab's RAM-only signatures) when storage is empty (#71).
    if (backing) {
      const current = readRawFromStorage(backing);
      if (current.ok && current.raw !== null) {
        removeFromStorage(backing);
      }
    }
    idbHydrated = !useIndexedDb || typeof indexedDB === 'undefined';
    if (useIndexedDb && typeof indexedDB !== 'undefined') {
      enqueueBestEffortIdbClear();
    }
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
    if (!canPersist()) {
      if (pendingOps.clearedAt === null && !isIdbDeleteBlocked()) {
        persistError = null;
      }
      emit();
      return;
    }

    const localBefore = readRawFromStorage(backing);
    const hasLocalBefore = localBefore.ok && localBefore.raw !== null;
    const localBeforeVault = hasLocalBefore
      ? parseSignatureVault(localBefore.raw)
      : createEmptyVault();
    const idbAvailable = useIndexedDb && typeof indexedDB !== 'undefined';
    const blockedDelete = idbAvailable ? getPendingIdbDelete() : null;

    if (blockedDelete) {
      // Never queue indexedDB.open() behind a blocked deleteDatabase() or clear
      // persistError before persistence is settled; write directly to localStorage.
      if (blockedDelete.timedOut && !persistError) {
        persistError = BLOCKED_CLEAR_ERROR;
      }
      const writtenRaw = serializeSignatureVault(next);
      if (backing) {
        try {
          backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, writtenRaw);
          idbBacked = false;
        } catch (err) {
          if (!persistError) {
            persistError = err instanceof Error ? err.message : 'Storage write failed';
          }
        }
      }
      idbHydrated = false;
      watchBlockedDelete(blockedDelete.settled);
      emit();
      return;
    }

    // Never blindly write localStorage and touch IndexedDB if this tab has not
    // cleanly hydrated against IDB, is currently IDB-backed, has a pending
    // clear(), or sees an absent localStorage key where another tab may have
    // written to IndexedDB.
    if (
      idbAvailable &&
      (!idbHydrated || idbBacked || !hasLocalBefore || pendingOps.clearedAt !== null)
    ) {
      hydrateFromIndexedDb(seq);
      emit();
      return;
    }

    const writtenRaw = serializeSignatureVault(next);
    let wroteLocal = false;
    let localErr: string | null = null;
    if (backing) {
      try {
        backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, writtenRaw);
        wroteLocal = true;
      } catch (err) {
        localErr = err instanceof Error ? err.message : 'Storage write failed';
      }
    }
    if (wroteLocal) {
      persistError = null;
      const opsSnapshot = clonePendingOps(pendingOps);
      idbBacked = false;
      // Reconcile any IndexedDB mirror and delete only the key inside a single
      // readwrite transaction while localStorage still holds writtenRaw.
      if (idbAvailable) {
        clearLocalWrittenOps(pendingOps);
        const commonBaseSnapshot = retireCommonBase;
        enqueueIdb(() => retireIdbMirror(seq, writtenRaw, next, commonBaseSnapshot, opsSnapshot));
      } else {
        clearPendingOps(pendingOps);
        retireCommonBase = null;
      }
    } else if (idbAvailable) {
      persistError = localErr;
      enqueueIdb(() => finalizeIdbWrite(seq, localBefore, localBeforeVault, localBeforeVault));
    } else {
      persistError = localErr;
    }
    emit();
  };

  const reload = (): SignatureVaultData => {
    mutationSeq += 1;
    const seq = mutationSeq;
    if (canPersist()) {
      const local = readFromStorage(backing);
      const idbAvailable = useIndexedDb && typeof indexedDB !== 'undefined';
      const blockedDelete = idbAvailable ? getPendingIdbDelete() : null;

      if (blockedDelete) {
        idbHydrated = false;
        watchBlockedDelete(blockedDelete.settled);
        const base = local.present ? local.vault : local.ok ? createEmptyVault() : state;
        const next = hasPendingOps(pendingOps) ? applyPendingOps(base, pendingOps) : base;
        const nextErr = persistError ?? (blockedDelete.timedOut ? BLOCKED_CLEAR_ERROR : null);
        const changed =
          serializeSignatureVault(next) !== serializeSignatureVault(state) ||
          persistError !== nextErr ||
          (local.present && idbBacked);
        persistError = nextErr;
        if (local.present) idbBacked = false;
        if (changed) {
          state = next;
          emit();
        }
        return state;
      }

      if (hasPendingOps(pendingOps)) {
        if (idbAvailable) {
          // Always check IndexedDB before committing pending ops so another
          // tab's IDB-backed vault or dual-store divergence is reconciled first.
          hydrateFromIndexedDb(seq);
          return state;
        }
        if (local.present) {
          idbBacked = false;
          commit(applyPendingOps(local.vault, pendingOps));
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
      if (local.present) {
        idbBacked = false;
      }
      if (changed) {
        state = local.vault;
        emit();
      }
      if (local.present && idbAvailable) {
        idbHydrated = false;
        hydrateFromIndexedDb(seq);
      }
    } else {
      const hadItems = state.items.length > 0;
      const hadError = persistError !== null;
      idbBacked = false;
      clearPendingOps(pendingOps);
      retireCommonBase = null;
      persistError = null;
      removeFromStorage(backing);
      if (useIndexedDb && typeof indexedDB !== 'undefined') {
        enqueueBestEffortIdbClear();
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
      pendingOps.clearedIds.delete(saved.id);
      dropFromRetireBase(saved.id);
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
      clearGen += 1;
      const myClearGen = clearGen;
      const knownIds = new Set<string>(state.items.map((item) => item.id));
      const localSnapshot = readFromStorage(backing);
      if (localSnapshot.present) {
        for (const item of localSnapshot.vault.items) knownIds.add(item.id);
      }
      idbBacked = false;
      clearPendingOps(pendingOps);
      retireCommonBase = null;
      state = createEmptyVault();
      persistError = null;
      let localClearFailed = false;
      if (backing) {
        try {
          if (backing.removeItem) backing.removeItem(SIGNATURE_VAULT_STORAGE_KEY);
          else backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(state));
        } catch (err) {
          localClearFailed = true;
          persistError = err instanceof Error ? err.message : 'Storage clear failed';
        }
      }
      let result: Promise<VaultClearOutcome>;
      if (useIndexedDb && typeof indexedDB !== 'undefined') {
        pendingOps.clearedAt = Date.now();
        for (const id of knownIds) pendingOps.clearedIds.add(id);
        let resolveResult!: (outcome: VaultClearOutcome) => void;
        result = new Promise<VaultClearOutcome>((resolve) => {
          resolveResult = resolve;
        });
        enqueueIdb(async () => {
          // Execute clear() unconditionally in FIFO queue order so a follow-up
          // save(), reload(), or dispose() can never skip wiping IDB and let
          // deleted signatures return.
          let outcome: VaultClearOutcome = localClearFailed ? 'sweep-failed' : 'cleared';
          try {
            const res = await clearVaultIndexedDbDetailed();
            if (res.status === 'deleted') {
              idbHydrated = true;
              if (myClearGen === clearGen && !localClearFailed) {
                pendingOps.clearedAt = null;
                pendingOps.clearedIds.clear();
              }
              if (!disposed && canPersist() && hasPendingOps(pendingOps)) {
                hydrateFromIndexedDb(mutationSeq);
              }
            } else if (res.status === 'blocked') {
              outcome = 'held-by-other-tab';
              activeClearSettled = {
                settled: res.settled,
                clearGen: myClearGen,
                localClearFailed,
              };
              if (!disposed && !persistError) {
                persistError = BLOCKED_CLEAR_ERROR;
                emit();
              }
              watchBlockedDelete(res.settled);
            } else {
              outcome = 'sweep-failed';
              if (!disposed && !persistError) {
                persistError = 'Storage clear failed';
                emit();
              }
            }
            if (!disposed) {
              notifyBroadcast();
            }
          } finally {
            resolveResult(outcome);
          }
        });
      } else {
        if (localClearFailed) {
          pendingOps.clearedAt = Date.now();
          for (const id of knownIds) pendingOps.clearedIds.add(id);
        }
        notifyBroadcast();
        result = Promise.resolve(localClearFailed ? 'sweep-failed' : 'cleared');
      }
      emit();
      return result;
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
