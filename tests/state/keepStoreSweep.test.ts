/**
 * The sweep of the database of the browser (#176).
 *
 * A record names the files it kept. A file the record before it named, and
 * the new one does not, has no owner any more: the slot deletes it in the
 * transaction that writes the record. The other tests of the keeping stand
 * against a fake; this one stands against the IndexedDB of a browser, so the
 * keys the store really hands out are the ones the sweep reads.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';

import { openKeepSlot } from '../../src/state/keepStore';
import { kept, session } from './keepHarness';

const fileOf = (name: string): File => new File([`%PDF-1.7 ${name}`], name, { type: 'application/pdf' });

/** The keys of the store as the database holds them, read past the slot. */
async function keysOf(): Promise<IDBValidKey[]> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('openpdf-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kept');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    const request = database.transaction('kept', 'readonly').objectStore('kept').getAllKeys();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return keys;
}

/** Puts a value under a key the slot would not hand out, the way an older version of the file may have. */
async function putUnder(key: IDBValidKey, value: unknown): Promise<void> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('openpdf-studio', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('kept', 'readwrite');
    transaction.objectStore('kept').put(value, key);
    transaction.addEventListener('complete', () => resolve());
    transaction.addEventListener('abort', () => reject(transaction.error));
  });
  database.close();
}

describe('the sweep of the slot of the browser', () => {
  it('AT-T86 takes the files a record no longer names out of the database, and keeps the ones it names', async () => {
    const slot = openKeepSlot();
    expect(await slot.store('file-of-a.pdf', fileOf('a.pdf'))).toBe(true);
    expect(await slot.store('file-of-b.pdf', fileOf('b.pdf'))).toBe(true);

    const record = session([kept('a.pdf').document]);
    await slot.commit(record);

    expect((await keysOf()).map(String).sort()).toEqual(['file-of-a.pdf', 'session']);
    expect(await (await slot.fetch('file-of-a.pdf'))!.text()).toBe('%PDF-1.7 a.pdf');
    expect(await slot.fetch('file-of-b.pdf')).toBeNull();
    expect(await slot.read()).toEqual(record);
  });

  it('AT-T86 empties the database where the record is cleared', async () => {
    const slot = openKeepSlot();
    await slot.store('file-of-c.pdf', fileOf('c.pdf'));
    await slot.commit(session([kept('c.pdf').document]));

    await slot.commit(null);

    expect(await keysOf()).toEqual([]);
    expect(await slot.read()).toBeNull();
  });

  it('AT-T86 sweeps a key that is no string, as a store may hold one', async () => {
    const slot = openKeepSlot();
    await putUnder(7, fileOf('old.pdf'));

    await slot.commit(session([kept('d.pdf').document]));

    expect((await keysOf()).map(String)).toEqual(['session']);
  });
});
