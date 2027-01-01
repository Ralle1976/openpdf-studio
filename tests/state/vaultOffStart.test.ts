// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSignatureVaultStore, SIGNATURE_VAULT_STORAGE_KEY } from '../../src/state/signatureVaultStore';
import type { VaultStorage } from '../../src/state/signatureVaultStore';
import { installFakeIndexedDb, makeMemoryStorage } from './signatureVaultHarness';

/** A storage that notes every question and every write it is asked for. */
function watched() {
  const base = makeMemoryStorage();
  const asked: string[] = [];
  const written: string[] = [];
  const storage: VaultStorage & { asked: string[]; written: string[] } = {
    asked,
    written,
    getItem: (key) => {
      asked.push(`get ${key}`);
      return base.getItem(key);
    },
    setItem: (key, value) => {
      written.push(`set ${key}`);
      base.setItem(key, value);
    },
    removeItem: (key) => {
      written.push(`remove ${key}`);
      base.removeItem?.(key);
    },
  };
  return { storage, data: base.data };
}

describe('a start of the vault with the keeping off (AT-T66)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws a copy that stands away without reading it', () => {
    installFakeIndexedDb();
    const { storage, data } = watched();
    storage.setItem(SIGNATURE_VAULT_STORAGE_KEY, '{"version":1,"items":[{"id":"stale"}]}');
    const askedBefore = storage.asked.length;
    const writtenBefore = storage.written.length;

    const store = createSignatureVaultStore(storage, {
      canPersist: () => false,
      useIndexedDb: false,
      listenToStorage: false,
    });
    expect(store.getState().items).toEqual([]);
    expect(storage.asked.slice(askedBefore)).toEqual([]);
    expect(storage.written.slice(writtenBefore)).toEqual([`remove ${SIGNATURE_VAULT_STORAGE_KEY}`]);
    expect(data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
    store.dispose();
  });

  it('asks for nothing where no copy stands, and sets nothing', () => {
    installFakeIndexedDb();
    const { storage } = watched();

    const store = createSignatureVaultStore(storage, {
      canPersist: () => false,
      useIndexedDb: false,
      listenToStorage: false,
    });
    expect(storage.asked).toEqual([]);
    // A key that is not there is taken away all the same: the browser makes no event of it (#71).
    expect(storage.written).toEqual([`remove ${SIGNATURE_VAULT_STORAGE_KEY}`]);
    store.dispose();
  });
});
