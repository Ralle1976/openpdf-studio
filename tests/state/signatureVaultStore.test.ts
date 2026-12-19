import { describe, expect, it, vi } from 'vitest';

import {
  createSignatureVaultStore,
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
});
