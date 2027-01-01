// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Claim } from '../../src/state/keepStore';
import { openKeepSlot } from '../../src/state/keepStore';
import { kept, session } from './keepHarness';
import { installFakeIndexedDb } from './signatureVaultHarness';

/**
 * The lock API of a browser, for one origin, as the browser has it: a request
 * settles only once its callback gives the lock back, and a request that can
 * wait stands in line until the lock is free.
 */
function lockManager(): LockManager {
  let held = false;
  const waiting: (() => void)[] = [];

  const request = (
    name: string,
    options: { ifAvailable?: boolean },
    callback: (lock: { name: string } | null) => unknown,
  ): Promise<unknown> =>
    new Promise<unknown>((resolve, reject) => {
      const run = () => {
        if (held) {
          if (!options.ifAvailable) {
            waiting.push(run);
            return;
          }
          Promise.resolve(callback(null)).then(resolve, reject);
          return;
        }
        held = true;
        const free = () => {
          held = false;
          waiting.shift()?.();
        };
        Promise.resolve(callback({ name })).then(
          () => {
            free();
            resolve(undefined);
          },
          (error: unknown) => {
            free();
            reject(error);
          },
        );
      };
      queueMicrotask(run);
    });

  return { request } as unknown as LockManager;
}

const own = Object.getOwnPropertyDescriptor(Navigator.prototype, 'locks');

function install(locks: unknown): void {
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
}

/** What the browser answers without a lock API: nothing to ask. */
function remove(): void {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
}

afterEach(() => {
  if (own) Object.defineProperty(navigator, 'locks', own);
  else delete (navigator as { locks?: unknown }).locks;
  vi.unstubAllGlobals();
});

describe('the slot of the browser profile', () => {
  it('AT-T21 answers the claim as soon as the lock is granted, not once it is given back', async () => {
    install(lockManager());
    const slot = openKeepSlot();
    await expect(slot.claim()).resolves.toBe('held');
    slot.giveUp();
  });

  it('AT-T21 finds the slot taken while another tab of the origin holds it, and free once given up', async () => {
    install(lockManager());
    const one = openKeepSlot();
    const other = openKeepSlot();

    await expect(one.claim()).resolves.toBe('held');
    await expect(other.claim()).resolves.toBe('taken');

    one.giveUp();
    await expect(other.claim()).resolves.toBe('held');
    other.giveUp();
  });

  it('AT-T21 gives a grant back at once that a stop has overtaken', async () => {
    install(lockManager());
    const slot = openKeepSlot();

    const claim: Promise<Claim> = slot.claim();
    slot.giveUp();
    await expect(claim).resolves.toBe('taken');

    // The grant is not held: the next tab gets the slot.
    const next = openKeepSlot();
    await expect(next.claim()).resolves.toBe('held');
    next.giveUp();
  });

  it('AT-T21 asks again only once the claim it gave up has given its lock back', async () => {
    install(lockManager());
    const slot = openKeepSlot();

    // A development build starts the keeper, stops it and starts it again at once.
    const overtaken: Promise<Claim> = slot.claim();
    slot.giveUp();
    await expect(slot.claim()).resolves.toBe('held');
    await expect(overtaken).resolves.toBe('taken');

    slot.giveUp();
  });

  it('AT-T21 claims nothing where the browser has no lock API', async () => {
    remove();
    await expect(openKeepSlot().claim()).resolves.toBe('unsupported');
  });

  it('AT-T21 reads a refused request as a browser that cannot keep the work', async () => {
    install({ request: () => Promise.reject(new Error('The request was aborted.')) });
    await expect(openKeepSlot().claim()).resolves.toBe('unsupported');
  });
});

describe('the sweep of the slot (AT-T66)', () => {
  it('leaves a profile that never held the database without one', async () => {
    const idb = installFakeIndexedDb();
    await openKeepSlot().commit(null);
    // The open was asked for, and found nothing to clear: no empty database stays behind.
    expect(idb.openedNames).toEqual(['openpdf-studio']);
    expect(idb.abortedUpgrades).toBe(1);
    expect(idb.databases.size).toBe(0);
  });

  it('is not remembered as a connection: work that is kept later makes the database', async () => {
    const idb = installFakeIndexedDb();
    const slot = openKeepSlot();
    await slot.commit(null);
    const one = kept('notes.pdf');

    await slot.commit(session([one.document]));
    expect(idb.databases.has('openpdf-studio')).toBe(true);
    expect(await slot.read()).not.toBeNull();
  });

  it('clears a database that stands', async () => {
    const idb = installFakeIndexedDb();
    const one = kept('notes.pdf');
    await openKeepSlot().commit(session([one.document]));

    await openKeepSlot().commit(null);
    expect(idb.abortedUpgrades).toBe(0);
    expect(await openKeepSlot().read()).toBeNull();
    expect(idb.databases.get('openpdf-studio')?.get('kept')?.size).toBe(0);
  });

  it('is a failed sweep where the storage cannot be opened', async () => {
    const idb = installFakeIndexedDb();
    idb.state.failOpen = true;
    await expect(openKeepSlot().commit(null)).rejects.toThrow('The storage could not be opened.');
  });
});
