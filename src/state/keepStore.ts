/**
 * The place the browser keeps the unsaved work in (§2.13).
 *
 * A database of the browser profile holds the files and one record; a Web Lock
 * says which tab may write them. Without the lock nothing is written at all:
 * two tabs would write over the work of each other.
 */
import type { KeptSession } from '../core/keep';

export type Claim = 'held' | 'taken' | 'unsupported';

/** What the keeper needs of the place; the tests answer with a fake. */
export interface KeepSlot {
  /** Asks for the slot: held, taken by another tab, or not there in this browser. */
  claim(): Promise<Claim>;
  /** Gives the slot up; a claim that is still open no longer counts. */
  giveUp(): void;
  /** The record of the last session, or null. */
  read(): Promise<unknown>;
  fetch(key: string): Promise<Blob | null>;
  /** Stores a file; false when the browser has no room for it. */
  store(key: string, file: File): Promise<boolean>;
  /** Writes the record, or clears the slot when it is null. */
  commit(record: KeptSession | null): Promise<void>;
}

const DATABASE = 'openpdf-studio';
const VERSION = 1;
const STORE = 'kept';
const RECORD = 'session';
const LOCK = 'openpdf-studio-kept';

class BrowserSlot implements KeepSlot {
  private database: Promise<IDBDatabase> | null = null;
  /** A grant that belongs to an earlier claim is given back at once. */
  private generation = 0;
  private holder: (() => void) | null = null;
  /** The request asked last; it settles once its lock is given back. */
  private last: Promise<unknown> = Promise.resolve();

  claim(): Promise<Claim> {
    const locks = navigator.locks;
    if (!locks) return Promise.resolve('unsupported');

    const generation = this.generation;
    return new Promise<Claim>((resolve) => {
      // The request before this one gives its lock back first. Asked right
      // after a claim that was given up, this one would find the lock held by
      // the grant that is just released, and the tab would block itself: a
      // development build starts the keeper, stops it and starts it again.
      this.last = this.last.then(() => this.hold(locks, generation, resolve));
    });
  }

  /** Asks for the lock, answers as soon as it is granted, and settles once it is given back. */
  private hold(locks: LockManager, generation: number, answer: (claim: Claim) => void): Promise<unknown> {
    return locks
      .request(
        LOCK,
        { ifAvailable: true },
        (lock) =>
          new Promise<void>((release) => {
            // A grant that a stop has overtaken is given back at once.
            if (!lock || generation !== this.generation) {
              answer('taken');
              release();
              return;
            }
            this.holder = () => {
              this.holder = null;
              release();
            };
            // The request settles only once the lock is given back, so the
            // claim answers here: the lock is granted.
            answer('held');
          }),
      )
      .catch(() => {
        answer('unsupported');
      });
  }

  giveUp(): void {
    this.generation += 1;
    this.holder?.();
  }

  read(): Promise<unknown> {
    return this.run('readonly', (store) => store.get(RECORD)).then((value) => value ?? null);
  }

  fetch(key: string): Promise<Blob | null> {
    return this.run('readonly', (store) => store.get(key)).then((value) =>
      value instanceof Blob ? value : null,
    );
  }

  store(key: string, file: File): Promise<boolean> {
    return this.run('readwrite', (store) => store.put(file, key)).then(
      () => true,
      () => false,
    );
  }

  commit(record: KeptSession | null): Promise<void> {
    return this
      .run('readwrite', (store) => {
        const named = new Set(record?.documents.map((document) => document.file));
        const keys = store.getAllKeys();
        // The sweep runs inside the transaction, so no stored file outlives its record.
        keys.onsuccess = () => {
          for (const key of keys.result) {
            if (key !== RECORD && !named.has(String(key))) store.delete(key);
          }
        };
        if (record) store.put(record, RECORD);
        else store.delete(RECORD);
        return keys;
      })
      .then(() => undefined);
  }

  private open(): Promise<IDBDatabase> {
    if (!this.database) {
      this.database = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE, VERSION);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => {
          const database = request.result;
          // A newer version in another tab closes this connection; the next call opens again.
          database.onversionchange = () => {
            this.database = null;
            database.close();
          };
          resolve(database);
        };
        request.onerror = () => reject(request.error ?? new Error('The storage could not be opened.'));
      }).catch((error: unknown) => {
        // A failed open is not remembered: the next attempt asks the browser again.
        this.database = null;
        throw error;
      });
    }
    return this.database;
  }

  private async run<T>(
    mode: IDBTransactionMode,
    requests: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.open();
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = requests(transaction.objectStore(STORE));
      // A request is done before its transaction is: only the completion says the write stands.
      const failed = () => reject(transaction.error ?? new Error('The storage was aborted.'));
      transaction.addEventListener('complete', () => resolve(request.result));
      transaction.addEventListener('abort', failed);
      transaction.addEventListener('error', failed);
    });
  }
}

export function openKeepSlot(): KeepSlot {
  return new BrowserSlot();
}
