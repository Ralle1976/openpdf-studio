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

function readFromStorage(storage: VaultStorage | null): SignatureVaultData {
  if (!storage) return createEmptyVault();
  try {
    return parseSignatureVault(storage.getItem(SIGNATURE_VAULT_STORAGE_KEY));
  } catch {
    return createEmptyVault();
  }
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
  const backing: VaultStorage | null = usesBrowserDefault ? defaultStorage() : storage;
  const canPersist = options?.canPersist ?? (usesBrowserDefault ? isKeepingEnabled : () => true);

  let state: SignatureVaultData;
  if (canPersist()) {
    state = readFromStorage(backing);
  } else {
    state = createEmptyVault();
    removeFromStorage(backing);
    if (usesBrowserDefault) void clearVaultIndexedDb();
  }
  let persistError: string | null = null;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const commit = (next: SignatureVaultData) => {
    state = next;
    persistError = null;
    if (backing && canPersist()) {
      try {
        backing.setItem(SIGNATURE_VAULT_STORAGE_KEY, serializeSignatureVault(next));
      } catch (err) {
        persistError = err instanceof Error ? err.message : 'Storage write failed';
      }
    }
    emit();
  };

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
      const { vault, saved } = upsertSignature(state, input, now);
      commit(vault);
      return saved;
    },
    rename: (id, name, now) => {
      const next = renameSignature(state, id, name, now);
      if (next !== state) commit(next);
    },
    remove: (id) => {
      const next = deleteSignature(state, id);
      if (next !== state) commit(next);
    },
    setDefault: (id, now) => {
      const next = setDefaultSignature(state, id, now);
      if (next !== state) commit(next);
    },
    clear: () => {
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
      if (usesBrowserDefault) void clearVaultIndexedDb();
      emit();
    },
    reload: () => {
      if (canPersist()) {
        state = readFromStorage(backing);
      } else {
        state = createEmptyVault();
        removeFromStorage(backing);
        if (usesBrowserDefault) void clearVaultIndexedDb();
      }
      emit();
      return state;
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
