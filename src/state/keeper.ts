/**
 * The keeper of the unsaved work (§2.13, §4.19).
 *
 * A document that carries a change is kept in the slot of the browser profile:
 * its file once, the record of the session after every change. The writes are
 * made by `KeepWriter`; the keeper holds the slot.
 *
 * The slot is asked for when there is something to keep and given up when there
 * is not, so an idle tab never stands in the way of another one. What a start
 * finds in the slot is brought back by `keepRestore`.
 *
 * Work kept on a sealed file cannot be laid over its document at a start: the
 * file opens with its password and no other way. Such work waits in the
 * session for the word (§4.22); every record names it until it comes back or
 * is thrown away, and the slot is held while it waits.
 *
 * The user can turn the keeping off (§2.14, §4.20). The switch is one entry in
 * the local storage of the origin. The keeping is opt-in: it stands off unless
 * the entry says 'on'. While it is off nothing is written, and what the slot
 * holds is discarded without being read — when the switch is thrown, and at
 * every start that finds it off.
 *
 * The user can also ask for everything to be thrown away at once: the switch
 * is thrown and what the slot holds is discarded, whatever the switch said.
 */
import type { KeptSession, KeepStatus } from '../core/keep';
import { parseKeptSession } from '../core/keptRecord';
import { combineClearOutcome } from './clearOutcome';
import type { ClearOutcome } from './clearOutcome';
import { clearExportCounts } from './exportCounter';
import { sameSignature, unsavedDocuments, waitingKept, workSignature } from './keepRecord';
import { bringBackRecord } from './keepRestore';
import { KEEP_SETTING_KEY } from './keepSetting';
import type { KeepSetting } from './keepSetting';
import type { KeepSlot } from './keepStore';
import { VaultCopy } from './keepVaultCopy';
import { KeepWriter } from './keepWrite';
import { sweepSlot } from './slotSweep';
import type { OpenedDocument } from './opening';
import { initialState } from './reducer';
import { signatureVaultStore } from './signatureVaultStore';
import { clearStoredLocale } from '../ui/locale';
import type { Action, SessionState } from './types';

export type { ClearOutcome } from './clearOutcome';

export interface KeeperHooks {
  dispatch: (action: Action) => void;
  /** Opens a kept file the way the workbench opens one. */
  open: (id: string, file: File) => Promise<OpenedDocument>;
}

export class Keeper {
  private slot: KeepSlot;
  private hooks: KeeperHooks;
  private writer: KeepWriter;
  private setting: KeepSetting;
  private state: SessionState = initialState;
  private running = false;
  /** Counts starts and stops; a step of an earlier run is dropped. */
  private generation = 0;
  private starting: Promise<ClearOutcome | undefined> | null = null;
  /** The slot is held and was read. */
  private ready = false;
  /** The record could not be read; nothing is written until it is thrown away. */
  private frozen = false;
  private clearFirst = false;
  /** The user turned the keeping off. */
  private off = false;
  /** The slot was cleared since the switch was thrown, or held nothing. */
  private cleared = true;
  /** The copy in the signature vault, beside the copy in the slot. */
  private vault = new VaultCopy();
  /** The sweeps of the slot that were asked for, and those that were made: one that is still owed goes before anything is read. */
  private sweepAsked = 0;
  private swept = 0;
  /** The work that was last asked for. */
  private asked: unknown[] = [];
  private shown: KeepStatus = 'checking';
  private shownUnkept: string[] = [];

  constructor(slot: KeepSlot, hooks: KeeperHooks, setting: KeepSetting) {
    this.slot = slot;
    this.hooks = hooks;
    this.setting = setting;
    this.writer = new KeepWriter(slot, {
      state: () => this.state,
      generation: () => this.generation,
      ready: () => this.ready,
      off: () => this.off,
      publish: (status) => this.publish(status),
      release: () => this.release(),
    });
  }

  start(): void {
    this.running = true;
    window.addEventListener('pagehide', this.flush);
    window.addEventListener('beforeunload', this.askBeforeLeaving);
    window.addEventListener('focus', this.onReturn);
    window.addEventListener('storage', this.onSetting);
    // The visibility change is fired at the document and reaches the window.
    window.addEventListener('visibilitychange', this.onVisibility);
    // The switch is read before the slot is asked for.
    this.off = this.setting.off();
    this.cleared = !this.off;
    this.vault.cleared = !this.off;
    if (this.off) {
      // The copy in the vault and the entry of the language go with the switch:
      // a start that finds the keeping off leaves nothing of the session behind.
      // The copy that could not be discarded is tried again while the tab comes into view.
      void this.vault.discard();
      clearStoredLocale();
      clearExportCounts();
      this.publish('off');
    }
    this.begin();
  }

  stop(): void {
    this.running = false;
    this.generation += 1;
    window.removeEventListener('pagehide', this.flush);
    window.removeEventListener('beforeunload', this.askBeforeLeaving);
    window.removeEventListener('focus', this.onReturn);
    window.removeEventListener('storage', this.onSetting);
    window.removeEventListener('visibilitychange', this.onVisibility);
    this.writer.idle();
    this.slot.giveUp();
    this.ready = false;
    this.writer.forget();
    this.starting = null;
  }

  /** Sees every state of the session; the provider calls it after each change. */
  sync(state: SessionState): void {
    this.state = state;
    if (!this.running || this.off) return;

    const unsaved = unsavedDocuments(state);
    if (this.writer.takeBack(unsaved.map((doc) => doc.id))) this.publish(null);

    const signature = workSignature(state);
    if (!this.ready) {
      // While the slot is not held, every change of the work asks for it again.
      if (!this.starting && !sameSignature(signature, this.asked) && unsaved.length > 0) {
        this.begin();
      }
      return;
    }
    this.writer.sync(state);
  }

  /** Throws a record that could not be read away; the next claim clears it. */
  discardUnreadable(): void {
    if (!this.frozen || !this.running) return;
    this.frozen = false;
    this.clearFirst = true;
    this.hooks.dispatch({ type: 'notice/set', notice: null });
    this.begin();
  }

  /**
   * The slot already holds the file of a document that was just opened from a
   * kept copy: its bytes are taken over under the key the record named, so the
   * work that waited is not stored a second time (§4.22).
   */
  adoptFile(id: string, file: string): void {
    this.writer.adoptFile(id, file);
  }

  /** The user turns the keeping off: nothing is kept from now on, and the copy in the slot is discarded. */
  async turnOff(): Promise<void> {
    if (this.off) return;
    await this.switchOff(true);
  }

  /** The user turns the keeping on again: what is unsaved at that moment is written at once. */
  turnOn(): void {
    if (this.off) this.switchOn(true);
  }

  /**
   * The user asks for everything of the keeping to be thrown away at once:
   * the switch is thrown, and what the slot holds is discarded without being
   * read — also a record that could not be read, and one that a start with the
   * switch already off left standing because another tab held the slot.
   *
   * Resolves only once the sweep attempt finishes, reporting whether the slot
   * was actually cleared or stayed behind.
   */
  async clearAll(): Promise<ClearOutcome> {
    clearStoredLocale();
    if (!this.running) {
      // No keeper stands: the copy in the vault and the counts of the exports
      // are still thrown away, and the slot is swept under the lock — a copy
      // that stands there does not outlive the clear the user confirmed.
      const vault = await this.vault.discard();
      clearExportCounts();
      return combineClearOutcome(await sweepSlot(this.slot), vault);
    }
    if (this.frozen) {
      this.frozen = false;
      this.clearFirst = false;
      this.hooks.dispatch({ type: 'notice/set', notice: null });
    }
    if (!this.off) {
      return await this.switchOff(true);
    }
    // The keeping already stands off: the switch entry (in case a stale
    // non-'on' value remained) and the slot are cleared once more.
    this.setting.turn(true);
    this.forgetWaiting();
    const vaultClear = this.vault.discard();
    clearExportCounts();
    this.generation += 1;
    this.cleared = false;
    this.sweepAsked += 1;
    this.starting = null;
    this.release();
    const [slotOutcome, vaultOutcome] = await Promise.all([this.begin(), vaultClear]);
    return combineClearOutcome(slotOutcome ?? 'sweep-failed', vaultOutcome);
  }

  /** The switch is off, here or in another tab. */
  private async switchOff(persistOff = false): Promise<ClearOutcome> {
    if (this.off) {
      if (this.starting) {
        const outcome = await this.starting;
        if (outcome) return outcome;
      }
      return this.cleared && this.vault.cleared ? 'cleared' : 'sweep-failed';
    }
    // Flip `this.off` before persisting the setting so a synchronous storage
    // listener cannot re-enter `switchOff()` and race with this sweep.
    this.off = true;
    this.cleared = false;
    // The sweep is owed from this moment, whatever happens while the writer settles.
    this.sweepAsked += 1;
    this.generation += 1;
    if (persistOff) this.setting.turn(true);
    if (this.frozen) this.hooks.dispatch({ type: 'notice/set', notice: null });
    this.frozen = false;
    this.clearFirst = false;
    // What the slot held goes with it, the work that waited for a password too.
    this.forgetWaiting();
    clearStoredLocale();
    const vaultClear = this.vault.discard();
    clearExportCounts();
    // Nothing of the work is written now; a switch turned on again writes it, changed or not.
    this.writer.reset();
    this.release();
    this.starting = null;
    this.publish('off');
    await this.writer.settled();
    // The sweep is owed whatever became of this run while the writer settled: a
    // switch thrown on again in the meantime finds an empty slot, because the
    // enter it started sweeps before it reads. One that is open is waited for.
    const open = this.starting;
    let outcome: ClearOutcome | undefined = open ? await open : undefined;
    if (this.swept !== this.sweepAsked && !outcome && this.running && !this.ready) outcome = await this.begin();
    const slot = this.swept === this.sweepAsked ? 'cleared' : (outcome ?? 'sweep-failed');
    return combineClearOutcome(slot, await vaultClear);
  }

  /** Ends the wait of work kept on a sealed file: its copy in the slot is thrown away with the rest. */
  private forgetWaiting(): void {
    if (this.state.waiting.length > 0) this.hooks.dispatch({ type: 'sealed/clear' });
  }

  private switchOn(persistOn = false): void {
    // A sweep that is still open held the slot.
    if (!this.cleared || !this.vault.cleared) this.release();
    // Flip `this.off` and persist the setting before reloading the vault so
    // `isKeepingEnabled()` already reads `'on'` and synchronous storage
    // listeners cannot re-enter `switchOn()`.
    this.off = false;
    this.cleared = true;
    this.vault.cleared = true;
    this.generation += 1;
    this.starting = null;
    if (persistOn) this.setting.turn(false);
    signatureVaultStore.reload();
    this.publish('checking');
    if (this.running) this.begin();
  }

  private onSetting = (event: StorageEvent): void => {
    // A null key: the storage was cleared.
    if (event.key !== null && event.key !== KEEP_SETTING_KEY) return;
    // The entry is read again; the message says what another tab wrote, not what stands there now.
    if (this.setting.off() === this.off) return;
    if (this.off) this.switchOn();
    else void this.switchOff();
  };

  private begin(): Promise<ClearOutcome | undefined> {
    if (this.starting) return this.starting;
    if (!this.running || this.frozen) return Promise.resolve(undefined);
    this.asked = workSignature(this.state);
    const run = this.enter(this.generation).finally(() => {
      if (this.starting === run) this.starting = null;
    });
    this.starting = run;
    return run;
  }

  /** Asks for the slot, sweeps what is owed, reads it and brings back what it holds. */
  private async enter(generation: number): Promise<ClearOutcome | undefined> {
    // Owed while the keeping is off, and after a clear that is not made yet with
    // the switch on again: the copy a Clear all asked for does not come back with
    // a switch thrown on again while the keeper waited for its writes.
    const owed = () => this.off || this.sweepAsked > this.swept;
    let claim: Awaited<ReturnType<KeepSlot['claim']>>;
    try {
      claim = await this.slot.claim();
    } catch {
      if (generation !== this.generation) return;
      if (this.off) {
        this.publish('off');
        return 'sweep-failed';
      }
      this.fail();
      return owed() ? 'sweep-failed' : undefined;
    }
    if (generation !== this.generation) return;

    if (claim === 'unsupported') {
      // A browser without a lock cannot clear the slot: a start that can, does.
      if (this.off) {
        this.publish('off');
        return 'unsupported';
      }
      this.fail();
      return owed() ? 'unsupported' : undefined;
    }
    if (claim === 'taken') {
      this.publish(this.off ? 'off' : 'blocked');
      return owed() ? 'held-by-other-tab' : undefined;
    }
    if (owed()) {
      const outcome = await this.sweep(generation);
      // With the switch thrown on again the keeper goes on from an empty slot.
      if (this.off || outcome !== 'cleared') return outcome;
    }

    let stored: unknown;
    try {
      stored = await this.slot.read();
    } catch {
      this.fail();
      return;
    }
    if (generation !== this.generation) return;

    if (this.clearFirst) {
      this.clearFirst = false;
      // Only a record that is still unreadable is thrown away: another tab may have written one meanwhile.
      if (stored !== null && parseKeptSession(stored) === null) {
        try {
          await this.slot.commit(null);
        } catch {
          this.fail();
          return;
        }
        if (generation !== this.generation) return;
        stored = null;
      }
    }

    const record = stored === null ? null : parseKeptSession(stored);
    if (stored !== null && !record) {
      this.freeze();
      return;
    }
    if (record) {
      await this.bringBack(record, generation);
      return;
    }
    this.ready = true;
    this.settle();
  }

  /** Discards what the slot holds without reading it: the keeping is off, or a clear is still owed. */
  private async sweep(generation: number): Promise<ClearOutcome> {
    try {
      await this.slot.commit(null);
    } catch {
      // The copy stays for now: it is discarded when the tab comes into view, or the work changes.
      if (this.off) this.release();
      else this.fail();
      return 'sweep-failed';
    }
    // The slot is empty from here, whatever became of the run that asked: who moved the generation on gave the slot up.
    this.swept = this.sweepAsked;
    this.cleared = true;
    if (this.off && generation === this.generation) this.release();
    return 'cleared';
  }

  /** Decides, now that the slot is held and was read, whether there is something to write. */
  private settle(): void {
    this.writer.clearTimer();
    // An idle session does not hold the slot: another tab may keep its work.
    if (unsavedDocuments(this.state).length === 0 && waitingKept(this.state).length === 0) this.release();
    this.publish('on');
    if (this.ready && this.writer.behind(this.state)) this.writer.touch();
  }

  private async bringBack(record: KeptSession, generation: number): Promise<void> {
    this.publish('restoring');
    const alive = () => generation === this.generation;
    const brought = await bringBackRecord(record, this.slot, this.hooks.open, alive, true);
    if (!brought) return;
    const byId = new Map(brought.docs.map((doc) => [doc.id, doc]));
    this.writer.brought(
      brought.files.map(([id, file]) => {
        const doc = byId.get(id);
        return doc ? ([id, file, doc.source] as const) : ([id, file] as const);
      }),
    );

    // The keeper is ready before the session knows the documents: the sync that
    // follows the dispatch writes the record over them.
    this.ready = true;
    this.hooks.dispatch({
      type: 'session/restore',
      docs: brought.docs,
      activeId: brought.activeId,
      settings: record.export,
      lost: brought.lost,
      sealed: brought.sealed,
    });
    // Work that waits for its password holds the slot: the sync writes it into the record.
    if (brought.docs.length === 0 && brought.sealed.length === 0) this.settle();
  }

  private flush = (): void => this.writer.leave();

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.flush();
    else this.onReturn();
  };

  /** Asks for the slot again when the user comes back: the tab that held it may be gone. */
  private onReturn = (): void => {
    if (!this.running || this.frozen || this.ready || this.starting || this.shown === 'on') return;
    // Off, the slot is asked for only while a copy is still to be discarded.
    if (this.off && this.cleared && this.vault.cleared) return;
    if (this.off && !this.vault.cleared) {
      // The copy in the vault could not be discarded: it is tried again now,
      // and the slot is swept once the vault stands still. A failure that is
      // not remembered is a failure that never ends.
      void this.vault.discard().then(() => this.begin());
      return;
    }
    this.begin();
  };

  private askBeforeLeaving = (event: BeforeUnloadEvent): void => this.writer.askBeforeLeaving(event);

  /**
   * Tells the session what became of the keeping, once for each change of it.
   * Null keeps the status and tells the documents that are left out.
   */
  private publish(status: KeepStatus | null): void {
    const unkept = this.writer.unkept;
    if ((status ?? this.shown) === this.shown && sameSignature(unkept, this.shownUnkept)) return;
    this.shown = status ?? this.shown;
    this.shownUnkept = [...unkept];
    this.hooks.dispatch({ type: 'keep/set', status: this.shown, unkept: this.shownUnkept });
  }

  private release(): void {
    this.ready = false;
    this.writer.forget();
    this.slot.giveUp();
    // What is asked for next is a change of the work, not the same work again.
    this.asked = workSignature(this.state);
  }

  /** The browser cannot keep the work; a change asks again. */
  private fail(): void {
    this.release();
    this.publish('unavailable');
  }

  /** The record cannot be read: it is left as it is until the user throws it away. */
  private freeze(): void {
    this.frozen = true;
    this.release();
    this.publish('unavailable');
    this.hooks.dispatch({ type: 'notice/set', notice: { restored: [], lost: [], unreadable: true } });
  }
}
