/**
 * Persistent multi-signature & initials vault store.
 *
 * Uses a safe `localStorage` adapter by default (with corrupt-JSON, private-mode,
 * and quota-exceeded guards) plus an optional IndexedDB mirror adapter, and
 * exposes a React `useSignatureVault` hook via `useSyncExternalStore`.
 */
import { useSyncExternalStore } from 'react';

import {
  createEmptyVault,
  deleteSignature,
  parseSignatureVault,
  renameSignature,
  serializeSignatureVault,
  setDefaultSignature,
  upsertSignature,
} from '../core/signatureVault';
import type {
  SavedSignature,
  SaveSignatureInput,
  SignatureVaultData,
} from '../core/signatureVault';

import { KEEP_SETTING_KEY } from './keepSetting';

export const SIGNATURE_VAULT_STORAGE_KEY = 'openpdf-studio-signature-vault';
const SIGNATURE_VAULT_IDB_NAME = 'openpdf-studio-vault';
const SIGNATURE_VAULT_IDB_STORE = 'signatures';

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
  /** Subscribe to cross-tab `window` `storage` events (defaults to true for `window.localStorage`). */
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
  /** Detaches any cross-tab `storage` listener registered by this store instance. */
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

interface StorageReadResult {
  ok: boolean;
  present: boolean;
  vault: SignatureVaultData;
}

function readFromStorage(storage: VaultStorage | null): StorageReadResult {
  if (!storage) return { ok: false, present: false, vault: createEmptyVault() };
  try {
    const raw = storage.getItem(SIGNATURE_VAULT_STORAGE_KEY);
    if (raw === null) return { ok: true, present: false, vault: createEmptyVault() };
    return { ok: true, present: true, vault: parseSignatureVault(raw) };
  } catch {
    return { ok: false, present: false, vault: createEmptyVault() };
  }
}

/**
 * Serializes all async IndexedDB operations across store instances so a stale
 * fallback write can never overtake a subsequent clear or localStorage sync.
 */
let idbQueue: Promise<void> = Promise.resolve();

function enqueueIdb(task: () => Promise<void>): void {
  idbQueue = idbQueue.then(task, task);
}

/**
 * Best-effort IndexedDB adapter for environments with tight `localStorage` quotas.
 * Never throws when IndexedDB is unavailable or blocked.
 */
export async function readVaultFromIndexedDb(): Promise<SignatureVaultData | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SIGNATURE_VAULT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SIGNATURE_VAULT_IDB_STORE)) {
          db.createObjectStore(SIGNATURE_VAULT_IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(SIGNATURE_VAULT_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(SIGNATURE_VAULT_IDB_STORE).get(SIGNATURE_VAULT_STORAGE_KEY);
          getReq.onsuccess = () => {
            const raw = typeof getReq.result === 'string' ? getReq.result : null;
            db.close();
            resolve(raw ? parseSignatureVault(raw) : null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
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
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const hydrateFromIndexedDb = (seq: number) => {
    if (!useIndexedDb || typeof indexedDB === 'undefined') return;
    enqueueIdb(async () => {
      if (seq !== mutationSeq || !canPersist()) return;
      const fromIdb = await readVaultFromIndexedDb();
      if (seq !== mutationSeq || !canPersist()) return;
      if (fromIdb && fromIdb.items.length > 0) {
        idbBacked = true;
        state = fromIdb;
        emit();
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
   * so deletions or edits committed by another tab are never overwritten with
   * stale in-memory state.
   */
  const readLatest = (): { data: SignatureVaultData; changed: boolean } => {
    if (!backing || !canPersist() || persistError !== null) {
      return { data: state, changed: false };
    }
    const read = readFromStorage(backing);
    if (!read.ok) return { data: state, changed: false };
    if (!read.present && idbBacked) return { data: state, changed: false };
    if (read.present) idbBacked = false;
    const changed = serializeSignatureVault(read.vault) !== serializeSignatureVault(state);
    return { data: changed ? read.vault : state, changed };
  };

  const commit = (next: SignatureVaultData) => {
    mutationSeq += 1;
    const seq = mutationSeq;
    state = next;
    persistError = null;
    if (canPersist()) {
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
        // Drop any older IndexedDB mirror so deleted signatures cannot return on reload.
        if (useIndexedDb && typeof indexedDB !== 'undefined') {
          enqueueIdb(async () => {
            if (seq !== mutationSeq) return;
            await clearVaultIndexedDb();
          });
        }
      } else if (useIndexedDb && typeof indexedDB !== 'undefined') {
        enqueueIdb(async () => {
          if (seq !== mutationSeq || !canPersist()) return;
          if (next.items.length === 0) {
            await clearVaultIndexedDb();
            if (seq !== mutationSeq || !canPersist()) return;
            idbBacked = false;
            removeFromStorage(backing);
            persistError = null;
            emit();
            return;
          }
          const ok = await writeVaultToIndexedDb(next);
          if (seq !== mutationSeq || !canPersist()) return;
          if (ok) {
            // Remove the stale localStorage copy so reloads hydrate the newer IndexedDB state.
            idbBacked = true;
            removeFromStorage(backing);
            persistError = null;
            emit();
          } else if (!persistError) {
            persistError = 'Storage write failed';
            emit();
          }
        });
      }
    }
    emit();
  };

  const reload = (): SignatureVaultData => {
    mutationSeq += 1;
    const seq = mutationSeq;
    if (canPersist()) {
      const local = readFromStorage(backing);
      const changed = serializeSignatureVault(local.vault) !== serializeSignatureVault(state);
      persistError = null;
      if (local.present) idbBacked = false;
      if (changed) {
        state = local.vault;
        emit();
      }
      if (!local.present) hydrateFromIndexedDb(seq);
    } else {
      const hadItems = state.items.length > 0;
      idbBacked = false;
      persistError = null;
      removeFromStorage(backing);
      if (useIndexedDb) enqueueIdb(() => clearVaultIndexedDb());
      if (hadItems) {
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
      const { data: base } = readLatest();
      const { vault, saved } = upsertSignature(base, input, now);
      commit(vault);
      return saved;
    },
    rename: (id, name, now) => {
      const { data: base, changed } = readLatest();
      const next = renameSignature(base, id, name, now);
      if (next !== base) {
        commit(next);
      } else if (changed) {
        state = base;
        emit();
      }
    },
    remove: (id) => {
      const { data: base, changed } = readLatest();
      const next = deleteSignature(base, id);
      if (next !== base) {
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
        commit(next);
      } else if (changed) {
        state = base;
        emit();
      }
    },
    clear: () => {
      mutationSeq += 1;
      idbBacked = false;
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
      if (useIndexedDb) enqueueIdb(() => clearVaultIndexedDb());
      emit();
    },
    reload,
    dispose: () => {
      if (shouldListen && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage);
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
