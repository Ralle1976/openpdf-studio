import { vi } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import type { KeptDocument, KeptExport, KeptSession } from '../../src/core/keep';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { Keeper } from '../../src/state/keeper';
import type { KeepSetting } from '../../src/state/keepSetting';
import type { KeepSlot } from '../../src/state/keepStore';
import { initialState, reducer } from '../../src/state/reducer';
import type { Action, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

export interface SlotOptions {
  /** Another tab holds the slot. */
  taken?: () => boolean;
  /** The browser has no lock for tabs. */
  noLocks?: () => boolean;
  /** Asking for the slot takes as long as this says. */
  slowClaim?: () => Promise<void>;
  /** The browser has no room for this file. */
  full?: (file: File) => boolean;
  /** A write of the record fails. */
  fails?: () => boolean;
  /** Storing a file takes as long as this says. */
  slow?: () => Promise<void>;
}

/** A slot that stands in for the storage of the browser and notes every call. */
export function makeSlot(record: unknown = null, options: SlotOptions = {}) {
  const log: string[] = [];
  const files = new Map<string, Blob>();
  let held = false;
  /** Counts the give-ups: a claim that one has overtaken does not take the slot. */
  let givenUp = 0;
  let stored = record;

  const slot: KeepSlot = {
    claim: async () => {
      if (held) throw new Error('The slot was claimed twice.');
      log.push('claim');
      const asked = givenUp;
      await options.slowClaim?.();
      // As in the browser: a grant that a give-up has overtaken is given back at once.
      if (asked !== givenUp) return 'taken';
      if (options.noLocks?.()) return 'unsupported';
      if (options.taken?.()) return 'taken';
      held = true;
      return 'held';
    },
    giveUp: () => {
      log.push('giveUp');
      givenUp += 1;
      held = false;
    },
    read: () => {
      log.push('read');
      return Promise.resolve(stored);
    },
    fetch: (key) => Promise.resolve(files.get(key) ?? null),
    store: async (key, file) => {
      log.push(`store ${file.name}`);
      await options.slow?.();
      if (options.full?.(file)) return false;
      files.set(key, file);
      return true;
    },
    commit: (next) => {
      log.push(next ? 'commit' : 'clear');
      if (options.fails?.()) return Promise.reject(new Error('QuotaExceededError'));
      stored = next;
      for (const key of [...files.keys()]) {
        if (!next?.documents.some((document) => document.file === key)) files.delete(key);
      }
      return Promise.resolve();
    },
  };

  return {
    slot,
    log,
    files,
    record: () => stored as KeptSession | null,
    /** What another tab wrote into the slot while this one waited. */
    put: (next: unknown) => {
      stored = next;
    },
  };
}

export type Storage = ReturnType<typeof makeSlot>;

export type { KeepSlot } from '../../src/state/keepStore';

/** A setting that stands in for the local storage of the origin and notes every write to it. */
export function makeSetting(off = false) {
  const writes: boolean[] = [];
  let state = off;
  const setting: KeepSetting = {
    off: () => state,
    turn: (next) => {
      writes.push(next);
      state = next;
    },
  };
  return {
    setting,
    writes,
    /** What another tab wrote into the entry while this one waited. */
    put: (next: boolean) => {
      state = next;
    },
  };
}

export type Setting = ReturnType<typeof makeSetting>;

/** Opens a stored file the way the workbench does, without a PDF engine. */
export function opening() {
  return vi.fn((id: string, file: File) =>
    Promise.resolve({ doc: makeDocState({ id, name: file.name, sizeBytes: file.size }), outline: [] }),
  );
}

/** The keeper over a reducer, the way the provider wires it. */
export function start(storage: Storage, open = opening(), setting = makeSetting().setting) {
  const actions: Action[] = [];
  const store: { state: SessionState } = { state: initialState };
  const send = (action: Action) => {
    actions.push(action);
    store.state = reducer(store.state, action);
    keeper.sync(store.state);
  };
  const keeper = new Keeper(storage.slot, { dispatch: send, open }, setting);
  keeper.start();
  return { keeper, store, actions, send, open };
}

export type View = ReturnType<typeof start>;

/** Lets every promise settle without moving the clock. */
export const breathe = () => vi.advanceTimersByTimeAsync(0);
export const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

export const count = (log: readonly string[], call: string) =>
  log.filter((entry) => entry === call).length;

/** Fires an event on the page; the returned event says whether it was cancelled. */
export function event(type: string): Event {
  const fired = new Event(type, { cancelable: true });
  window.dispatchEvent(fired);
  return fired;
}

/** Whether the browser would ask before the page is left. */
export const asks = () => event('beforeunload').defaultPrevented;

/** A document that was kept, with the file it was kept with. */
export function kept(name: string, patch: Partial<KeptDocument> = {}) {
  const blob = new Blob([`%PDF-1.7 ${name}`], { type: 'application/pdf' });
  const first = { id: 'page-0', sourceIndex: 0, rotation: 90, deleted: false, markups: [], burns: [] };
  return {
    blob,
    document: {
      name,
      sizeBytes: blob.size,
      file: `file-of-${name}`,
      active: 0,
      order: [first, { ...first, id: 'page-1', sourceIndex: 1, rotation: 0 }],
      formValues: {},
      metadata: { ...EMPTY_METADATA },
      stripMetadata: false,
      ...patch,
    },
  };
}

const DEFAULT_EXPORT: KeptExport = {
  bates: DEFAULT_BATES,
  batesEnabled: false,
  batesScope: 'all',
  flattenForms: false,
  watermark: DEFAULT_WATERMARK,
  watermarkEnabled: false,
};

export function session(
  documents: KeptDocument[],
  patch: { active?: number | null; export?: Partial<KeptExport> } = {},
): KeptSession {
  return {
    version: 1,
    savedAt: 1,
    active: patch.active ?? 0,
    export: { ...DEFAULT_EXPORT, ...patch.export },
    documents,
  };
}
