// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createSignatureVaultStore,
  readVaultFromIndexedDb,
  SIGNATURE_VAULT_STORAGE_KEY,
} from '../../src/state/signatureVaultStore';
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
});
