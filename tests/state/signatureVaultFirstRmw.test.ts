// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createSignatureVaultStore,
  readVaultFromIndexedDb,
  SIGNATURE_VAULT_STORAGE_KEY,
} from '../../src/state/signatureVaultStore';
import { serializeSignatureVault } from '../../src/core/signatureVault';
import type { VaultStorage } from '../../src/state/signatureVaultStore';
import { flushMicrotasks, installFakeIndexedDb, makeMemoryStorage } from './signatureVaultHarness';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signatureVaultStore first RMW (#68)', () => {
  it('#68 first RMW: a peer-deleted IDB record is not re-seeded from the stale fallbackBase (2 tabs, quota-full)', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    const quotaStorage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (key) => backing.removeItem?.(key),
    };
    const opts = { canPersist: () => true, useIndexedDb: true, listenToStorage: false } as const;

    // Both tabs are quota-full, so IndexedDB is the only writable store.
    const tabA = createSignatureVaultStore(quotaStorage, opts);
    const sigX = tabA.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
    await flushMicrotasks();
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
    expect((await readVaultFromIndexedDb())?.items.map((i) => i.id)).toEqual([sigX.id]);

    const tabB = createSignatureVaultStore(quotaStorage, opts);
    await flushMicrotasks();
    await flushMicrotasks();
    expect(tabB.getState().items.map((i) => i.id)).toEqual([sigX.id]);

    try {
      // Tab B deletes x. Its RMW pauses right before committing so the deletion lands
      // between Tab A's IDB read and Tab A's first RMW read.
      idb.state.pauseWrites = true;
      tabB.remove(sigX.id);
      await flushMicrotasks();
      expect(tabB.getState().items).toHaveLength(0);

      idb.state.onBeforeReadModifyWriteGet = () => {
        idb.state.onBeforeReadModifyWriteGet = null;
        // Tab B's delete commits before Tab A's readwrite transaction takes the IDB lock.
        idb.state.pauseWrites = false;
        idb.flushPausedWrites();
      };

      const sigC = tabA.save({ name: 'Sig C', kind: 'signature', mode: 'type', text: 'C' });
      await flushMicrotasks();
      await flushMicrotasks();

      // x stays deleted in both tabs; only the new signature survives.
      expect((await readVaultFromIndexedDb())?.items.map((i) => i.id)).toEqual([sigC.id]);
      expect(tabA.getState().items.map((i) => i.id)).toEqual([sigC.id]);
      expect(tabA.getPersistError()).toBeNull();
      tabB.reload();
      await flushMicrotasks();
      expect(tabB.getState().items.map((i) => i.id)).toEqual([sigC.id]);
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  it('#68 first RMW: a peer delete landing on localStorage right after the quota fallback snapshot is never written back to IDB', async () => {
    const idb = installFakeIndexedDb();
    const backing = makeMemoryStorage();
    let rejectTabA = false;
    let peerDeleteOnQuota: (() => void) | null = null;
    const storageA: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (rejectTabA) {
          // Tab B's delete lands while Tab A's write is being rejected, right
          // after Tab A took its localStorage snapshot.
          peerDeleteOnQuota?.();
          throw new Error('QuotaExceededError');
        }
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
      // localStorage is authoritative: [x] present, no IndexedDB record.
      const sigX = tabA.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
      await flushMicrotasks();
      tabB.reload();
      await flushMicrotasks();
      expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toContain(sigX.id);
      expect(await readVaultFromIndexedDb()).toBeNull();

      // Tab A is over quota from here on.
      rejectTabA = true;
      let peerDeleted = false;
      let followUpId: string | null = null;
      peerDeleteOnQuota = () => {
        peerDeleteOnQuota = null;
        tabB.remove(sigX.id);
        peerDeleted = true;
      };
      idb.state.onAfterWriteComplete = () => {
        idb.state.onAfterWriteComplete = null;
        // A second Tab A mutation lands right after the first RMW committed.
        followUpId = tabA.save({ name: 'Follow-up', kind: 'signature', mode: 'type', text: 'F' }).id;
      };

      tabA.rename(sigX.id, 'Renamed');
      await flushMicrotasks();
      await flushMicrotasks();
      expect(peerDeleted).toBe(true);
      expect(tabB.getState().items).toHaveLength(0);
      if (!followUpId) {
        // The guarded first RMW never commits, so the follow-up is issued explicitly.
        followUpId = tabA.save({ name: 'Follow-up', kind: 'signature', mode: 'type', text: 'F' }).id;
      }
      tabA.reload();
      await flushMicrotasks();
      await flushMicrotasks();

      const ids = tabA.getState().items.map((i) => i.id);
      expect(ids).not.toContain(sigX.id);
      expect(ids).toContain(followUpId);
      const idbIds = (await readVaultFromIndexedDb())?.items.map((i) => i.id) ?? [];
      expect(idbIds).not.toContain(sigX.id);
      expect(idbIds).toContain(followUpId);
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  // One shared size-capped localStorage: every write is refused while cap is 0,
  // so the vault lives in IndexedDB only until the cap is raised.
  const installCappedStorage = () => {
    const backing = makeMemoryStorage();
    let cap = 0;
    const storage: VaultStorage = {
      getItem: (key) => backing.getItem(key),
      setItem: (key, value) => {
        if (value.length > cap) throw new Error('QuotaExceededError');
        backing.setItem(key, value);
      },
      removeItem: (key) => backing.removeItem?.(key),
    };
    return { backing, storage, setCap: (next: number) => void (cap = next) };
  };

  const seedIdbOnlyVault = async () => {
    const idb = installFakeIndexedDb();
    const { backing, storage, setCap } = installCappedStorage();
    const opts = { canPersist: () => true, useIndexedDb: true, listenToStorage: false } as const;
    const tabA = createSignatureVaultStore(storage, opts);
    const sigX = tabA.save({ name: 'Sig X', kind: 'signature', mode: 'type', text: 'X' });
    await flushMicrotasks();
    const sigY = tabA.save({ name: 'Sig Y', kind: 'signature', mode: 'type', text: 'Y' });
    await flushMicrotasks();
    await flushMicrotasks();
    expect(backing.data.has(SIGNATURE_VAULT_STORAGE_KEY)).toBe(false);
    expect((await readVaultFromIndexedDb())?.items.map((i) => i.id).sort()).toEqual([sigX.id, sigY.id].sort());

    const tabB = createSignatureVaultStore(storage, opts);
    await flushMicrotasks();
    await flushMicrotasks();
    expect(tabB.getState().items).toHaveLength(2);

    // From now on Tab B's smaller write fits while Tab A's larger one is refused.
    setCap(serializeSignatureVault(tabA.getState()).length - 1);
    return { idb, backing, storage, opts, tabA, tabB, sigX, sigY };
  };

  // Tab B's retire transaction pauses before its commit; it is flushed right
  // before Tab A's first RMW read so the record is gone by then.
  const retireBeforeTabAReads = (idb: ReturnType<typeof installFakeIndexedDb>) => {
    idb.state.pauseWrites = true;
    idb.state.onBeforeReadModifyWriteGet = () => {
      idb.state.onBeforeReadModifyWriteGet = () => {
        idb.state.onBeforeReadModifyWriteGet = null;
        idb.state.pauseWrites = false;
        idb.flushPausedWrites();
      };
    };
  };

  it('#68b first RMW: a peer retiring the IDB mirror to localStorage before the read keeps Tab A rename (2 tabs, size-capped)', async () => {
    const { idb, backing, storage, opts, tabA, tabB, sigX, sigY } = await seedIdbOnlyVault();
    try {
      retireBeforeTabAReads(idb);
      tabB.remove(sigY.id);
      tabA.rename(sigX.id, 'Renamed');
      await flushMicrotasks();
      await flushMicrotasks();

      // Tab B moved the vault to localStorage; Tab A must not treat the retired
      // record as a peer-deleted vault and wipe its own rename.
      expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).not.toBeNull();
      expect(await readVaultFromIndexedDb()).toBeNull();
      expect(tabA.getState().items.map((i) => i.id)).toContain(sigX.id);
      expect(tabA.getPersistError()).not.toBeNull();

      tabA.reload();
      await flushMicrotasks();
      await flushMicrotasks();
      expect(tabA.getState().items.map((i) => [i.id, i.name])).toEqual([[sigX.id, 'Renamed']]);
      expect(tabA.getPersistError()).toBeNull();
      const tabC = createSignatureVaultStore(storage, opts);
      await flushMicrotasks();
      await flushMicrotasks();
      expect(tabC.getState().items.map((i) => [i.id, i.name])).toEqual([[sigX.id, 'Renamed']]);
      tabC.dispose();
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });

  it('#68b first RMW: a peer retiring the IDB mirror to localStorage before the read keeps X and Y when Tab A creates Z', async () => {
    const { idb, backing, storage, opts, tabA, tabB, sigX, sigY } = await seedIdbOnlyVault();
    try {
      retireBeforeTabAReads(idb);
      tabB.remove(sigY.id);
      const sigZ = tabA.save({ name: 'Sig Z', kind: 'signature', mode: 'type', text: 'Z' });
      await flushMicrotasks();
      await flushMicrotasks();

      expect(backing.getItem(SIGNATURE_VAULT_STORAGE_KEY)).not.toBeNull();
      expect(await readVaultFromIndexedDb()).toBeNull();
      const ids = tabA.getState().items.map((i) => i.id);
      expect(ids).toEqual(expect.arrayContaining([sigX.id, sigY.id, sigZ.id]));
      expect(tabA.getPersistError()).not.toBeNull();

      tabA.reload();
      await flushMicrotasks();
      await flushMicrotasks();
      // Y stays deleted by Tab B; X and the new Z survive.
      expect(tabA.getState().items.map((i) => i.id).sort()).toEqual([sigX.id, sigZ.id].sort());
      expect(tabA.getPersistError()).toBeNull();
      const tabC = createSignatureVaultStore(storage, opts);
      await flushMicrotasks();
      await flushMicrotasks();
      expect(tabC.getState().items.map((i) => i.id).sort()).toEqual([sigX.id, sigZ.id].sort());
      tabC.dispose();
    } finally {
      tabA.dispose();
      tabB.dispose();
    }
  });
});
