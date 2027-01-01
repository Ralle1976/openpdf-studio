/**
 * The writes of the keeper (§2.13, §4.19): the files that are not in the slot
 * yet, and the record of the session.
 *
 * The first write of a change goes out at once; the changes that follow within
 * KEEP_QUIET_MS are written together. The page the user is on is written the
 * same way: a write that starts only when the page is left does not land, the
 * browser tears the page down before it is over.
 *
 * The writer does not claim the slot and does not give it up. The host tells
 * it where the session stands; the writer tells the host what became of the
 * keeping.
 */
import { KEEP_QUIET_MS, KEEP_SLOW_MS } from '../core/keep';
import type { KeptSession, KeepStatus } from '../core/keep';
import { uid } from '../core/ids';
import {
  keptSession,
  needsLeaveGuard,
  sameSignature,
  unsavedDocuments,
  waitingKept,
  whereSignature,
  workSignature,
} from './keepRecord';
import type { KeepSlot } from './keepStore';
import type { SessionState } from './types';

/** What the writer needs to know about the session and the slot it writes to. */
export interface WriterHost {
  state(): SessionState;
  /** Counts the starts and stops of the keeper; a step of an earlier run is dropped. */
  generation(): number;
  /** The slot is held and was read. */
  ready(): boolean;
  /** The user turned the keeping off; nothing is written then. */
  off(): boolean;
  /**
   * Tells the session what became of the keeping. Null keeps the status: a
   * document was left out, or taken back.
   */
  publish(status: KeepStatus | null): void;
  /** Gives the slot up. */
  release(): void;
}

/** Whether the browser can still read the file of a document. */
async function readable(source: File): Promise<boolean> {
  try {
    await source.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

export class KeepWriter {
  private slot: KeepSlot;
  private host: WriterHost;
  /** The write that is open; a discarded copy waits for its end. */
  private open: Promise<void> | null = null;
  /** The work that was last written. */
  private written: unknown[] = [];
  private place: number[] = [];
  /** Whether the last write left a record in the slot. */
  private record = false;
  /** Key of the stored file of each document. */
  private keys = new Map<string, string>();
  /** The File instance stored under `keys.get(doc.id)` so source replacements re-store cleanly. */
  private sources = new Map<string, File>();
  /** Documents the browser has no room for, or whose file can no longer be read. */
  private leftOut: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private slow: ReturnType<typeof setTimeout> | null = null;
  private writing = false;
  /** A change is not in the slot yet. */
  private unwritten = false;
  /** The last write failed; the next change tries again, no timer does. */
  private failed = false;
  private firstStore = false;

  constructor(slot: KeepSlot, host: WriterHost) {
    this.slot = slot;
    this.host = host;
  }

  /** The documents the browser leaves out of the record. */
  get unkept(): readonly string[] {
    return this.leftOut;
  }

  /** Whether the slot holds a record of the work. */
  get kept(): boolean {
    return this.record;
  }

  /** Whether the last write failed, so the slot may still hold an older record. */
  get lastFailed(): boolean {
    return this.failed;
  }

  /**
   * The slot already holds the file of this document under a key the record
   * named: the document takes the key over instead of storing its bytes again.
   */
  adoptFile(id: string, file: string, source?: File): void {
    this.keys.set(id, file);
    if (source) this.sources.set(id, source);
  }

  /** A document of the open write is stored for the first time. */
  get fresh(): boolean {
    return this.firstStore;
  }

  /** The files a start brought back lie in the slot. */
  brought(files: ReadonlyArray<readonly [string, string] | readonly [string, string, File]>): void {
    for (const [id, file, source] of files) {
      this.keys.set(id, file);
      if (source) this.sources.set(id, source);
    }
  }

  /** Forgets the files the slot held: the slot was given up. */
  forget(): void {
    this.keys.clear();
    this.sources.clear();
  }

  /**
   * Takes back the documents that were saved or closed: their next change is
   * tried again. Whether one was taken back.
   */
  takeBack(unsaved: readonly string[]): boolean {
    const left = this.leftOut.filter((id) => unsaved.includes(id));
    if (left.length === this.leftOut.length) return false;
    this.leftOut = left;
    return true;
  }

  /** Whether the session stands ahead of its last write: in its work, or in the page the user is on. */
  behind(state: SessionState): boolean {
    return (
      !sameSignature(workSignature(state), this.written) ||
      !sameSignature(whereSignature(state), this.place)
    );
  }

  /**
   * Sees a state of the session while the slot is held, and writes when a write
   * is due. Nothing is kept any more, and nothing waits: the record is cleared
   * at once and the slot given up. Work kept on a sealed file waits for its
   * password, and holds the slot until it comes back (§4.22). A write that
   * failed may have left the older record in the slot: it is cleared too.
   */
  sync(state: SessionState): void {
    if (!this.behind(state)) return;
    if (unsavedDocuments(state).length === 0 && waitingKept(state).length === 0) {
      if (!this.kept && !this.lastFailed) return;
      this.clearTimer();
    }
    this.touch();
  }

  /** Notes a change and writes it, unless a window is open or a write is. */
  touch(): void {
    this.failed = false;
    this.unwritten = true;
    if (this.timer || this.writing) return;
    this.startWrite();
  }

  /** Writes what is still open. */
  flush(): void {
    if (!this.unwritten && !this.behind(this.host.state())) return;
    // A write that failed is tried once more: the page may not come back.
    this.failed = false;
    if (this.writing || !this.host.ready()) return;
    this.startWrite();
  }

  /**
   * The page is left or hidden: what is still open is written now. It lands
   * when the page is only hidden; a page that is left can be torn down first.
   */
  leave(): void {
    this.clearTimer();
    if (this.host.off()) return;
    this.flush();
  }

  /** Asks the browser before the page is left while work stands nowhere else. */
  askBeforeLeaving(event: BeforeUnloadEvent): void {
    if (unsavedDocuments(this.host.state()).length === 0) return;
    if (this.host.ready() && !this.fresh && !needsLeaveGuard(this.host.state())) return;
    // The engines differ in which of the two makes the browser ask.
    event.preventDefault();
    event.returnValue = '';
  }

  /** Stops the timers: nothing is written until a change asks for it again. */
  idle(): void {
    this.clearTimer();
    this.clearSlow();
    this.firstStore = false;
  }

  /** The keeping is turned off: nothing of the work counts as written any more. */
  reset(): void {
    this.idle();
    this.written = [];
    this.place = [];
    this.record = false;
    this.leftOut = [];
  }

  /** Ends when the write that is open has ended. */
  settled(): Promise<void> {
    return this.open ?? Promise.resolve();
  }

  /** Starts a write and keeps it, so that a discarded copy can wait for its end. */
  private startWrite(): void {
    const run = this.write().finally(() => {
      if (this.open === run) this.open = null;
    });
    this.open = run;
  }

  /** Writes the record of the unsaved work, and the files that are not in the slot yet. */
  private async write(): Promise<void> {
    const generation = this.host.generation();
    const state = this.host.state();
    const docs = unsavedDocuments(state);
    this.writing = true;
    this.unwritten = false;
    this.written = workSignature(state);
    this.place = whereSignature(state);
    this.arm();
    const needsStore = (doc: { id: string; source: File }) => {
      if (this.leftOut.includes(doc.id)) return false;
      if (!this.keys.has(doc.id)) return true;
      const storedSource = this.sources.get(doc.id);
      return storedSource !== undefined && storedSource !== doc.source;
    };
    this.firstStore = docs.some(needsStore);
    if (this.firstStore) {
      this.slow = setTimeout(() => this.host.publish('storing'), KEEP_SLOW_MS);
    }

    let failed = false;
    let record: KeptSession | null = null;
    try {
      for (const doc of docs) {
        if (!needsStore(doc)) {
          if (this.keys.has(doc.id) && !this.sources.has(doc.id)) {
            this.sources.set(doc.id, doc.source);
          }
          continue;
        }
        const key = uid('file');
        // A file the browser can no longer read fails here, not half way through the store.
        const legible = await readable(doc.source);
        // The switch may have been thrown while the file was read: nothing is stored after that.
        if (generation !== this.host.generation()) break;
        const stored = legible && (await this.slot.store(key, doc.source));
        if (generation !== this.host.generation()) break;
        if (stored) {
          this.keys.set(doc.id, key);
          this.sources.set(doc.id, doc.source);
        } else {
          this.leftOut.push(doc.id);
          this.host.publish(null);
        }
      }
      if (generation === this.host.generation()) {
        // Work that waits for its password is written as it waits: the record keeps naming its file.
        record = keptSession(state, this.leftOut, (id) => this.keys.get(id) ?? '', waitingKept(state));
        await this.slot.commit(record);
      }
    } catch {
      failed = true;
    }

    this.writing = false;
    this.clearSlow();
    this.firstStore = false;
    if (generation !== this.host.generation()) return;

    if (failed) {
      // No timer tries a failed write again: a browser that cannot store would only be asked and asked.
      this.unwritten = true;
      this.failed = true;
      this.clearTimer();
      this.host.publish('unavailable');
      return;
    }

    this.failed = false;
    this.record = record !== null;
    this.host.publish('on');
    // The slot is not held once nothing is kept in it.
    if (!this.record && unsavedDocuments(this.host.state()).length === 0) {
      this.host.release();
      return;
    }
    // A change that came while this write was open is written at once, unless the window is still open.
    if (this.unwritten && !this.timer) this.startWrite();
  }

  /** Opens the window in which the changes that follow are written together. */
  private arm(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.unwritten && !this.failed && this.host.ready()) this.startWrite();
    }, KEEP_QUIET_MS);
  }

  clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private clearSlow(): void {
    if (this.slow) clearTimeout(this.slow);
    this.slow = null;
  }
}
