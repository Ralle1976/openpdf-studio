import { describe, expect, it } from 'vitest';

import { KEEP_WARNING } from '../../src/core/keep';
import type { KeepStatus } from '../../src/core/keep';
import { snapshot } from '../../src/state/document';
import {
  isKept,
  keepWarning,
  keepsWork,
  needsLeaveGuard,
  whereSignature,
  workSignature,
} from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

const OFF = 'Nothing is kept in this browser, and a reload or a closed tab loses the unsaved work.';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function rotated(): SessionState {
  return reducer(opened(), { type: 'doc/rotate', delta: 90 });
}

const keep = (status: KeepStatus, unkept: string[] = []) => ({ status, unkept });

/** Every status under which the keeping does not stand. */
const failing: KeepStatus[] = ['checking', 'restoring', 'storing', 'blocked', 'unavailable', 'off'];

describe('the guard of the page', () => {
  it('AT-T13 asks only while a document is unsaved and the keeping does not stand', () => {
    for (const status of ['on', ...failing] as const) {
      expect(needsLeaveGuard({ ...opened(), keep: keep(status) }), status).toBe(false);
    }
    expect(needsLeaveGuard({ ...rotated(), keep: keep('on') })).toBe(false);
    for (const status of failing) {
      expect(needsLeaveGuard({ ...rotated(), keep: keep(status) }), status).toBe(true);
    }
    // The keeping stands for the others, but not for a document it left out.
    expect(needsLeaveGuard({ ...rotated(), keep: keep('on', ['doc-1']) })).toBe(true);
  });

  it('AT-T14 an export makes the document clean, and an undo makes it unsaved again', () => {
    const dirty = rotated();
    const saved = reducer(dirty, { type: 'doc/saved', id: 'doc-1', saved: snapshot(dirty.docs['doc-1']!) });

    expect(isDirty(saved.docs['doc-1'] ?? null)).toBe(false);
    expect(isDirty(reducer(saved, { type: 'doc/undo' }).docs['doc-1'] ?? null)).toBe(true);
  });
});

describe('the status bar', () => {
  it('AT-T12 warns only while the keeping does not stand, with the reason', () => {
    expect(keepWarning({ ...rotated(), keep: keep('on') })).toBeNull();
    expect(keepWarning({ ...rotated(), keep: keep('storing') })).toBeNull();
    expect(keepWarning({ ...rotated(), keep: keep('restoring') })).toBeNull();
    expect(keepWarning({ ...rotated(), keep: keep('blocked') })).toEqual({
      text: KEEP_WARNING,
      reason: expect.stringMatching(/another tab/i),
    });
    expect(keepWarning({ ...rotated(), keep: keep('unavailable') })).toEqual({
      text: KEEP_WARNING,
      reason: expect.stringMatching(/cannot keep/i),
    });
    // AT-T33: a switch that is off is named as the reason.
    expect(keepWarning({ ...rotated(), keep: keep('off') })).toEqual({
      text: KEEP_WARNING,
      reason: OFF,
    });

    // AT-T24: a document the browser cannot keep is named.
    const leftOut = { ...rotated(), keep: keep('on', ['doc-1']) };
    expect(keepWarning(leftOut)).toEqual({
      text: KEEP_WARNING,
      reason: expect.stringContaining('sample.pdf'),
    });

    // A document without a change has nothing to lose.
    expect(keepWarning({ ...opened(), keep: keep('blocked') })).toBeNull();
    expect(keepWarning({ ...initialState, keep: keep('blocked') })).toBeNull();
  });

  it('AT-T30 says that the work is kept while it is kept, and not the warning', () => {
    expect(isKept({ ...rotated(), keep: keep('on') })).toBe(true);
    expect(isKept({ ...rotated(), keep: keep('storing') })).toBe(false);
    expect(isKept({ ...rotated(), keep: keep('blocked') })).toBe(false);
    expect(isKept({ ...rotated(), keep: keep('off') })).toBe(false);
    expect(isKept({ ...rotated(), keep: keep('on', ['doc-1']) })).toBe(false);
    expect(isKept({ ...opened(), keep: keep('on') })).toBe(false);

    const kept = { ...rotated(), keep: keep('on') };
    expect(keepWarning(kept)).toBeNull();
    expect(isKept(kept)).toBe(true);
  });

  it('keeps the state as it is when the keeping publishes what it already published', () => {
    const state = { ...rotated(), keep: keep('on', ['doc-2']) };

    expect(reducer(state, { type: 'keep/set', status: 'on', unkept: ['doc-2'] })).toBe(state);
    expect(reducer(state, { type: 'keep/set', status: 'on', unkept: [] })).not.toBe(state);
  });
});

describe('the question before the switch is thrown', () => {
  it('AT-T35 is put only while a copy of unsaved work is kept', () => {
    // A copy exists under these three: one that was written, one being written, one being read.
    for (const status of ['on', 'storing', 'restoring'] as const) {
      expect(keepsWork({ ...rotated(), keep: keep(status) }), status).toBe(true);
    }
    // Nothing is kept here, whatever the tab would like to do.
    for (const status of ['checking', 'blocked', 'unavailable', 'off'] as const) {
      expect(keepsWork({ ...rotated(), keep: keep(status) }), status).toBe(false);
    }
    // A document the browser could not keep has no copy.
    expect(keepsWork({ ...rotated(), keep: keep('on', ['doc-1']) })).toBe(false);
    // A document without a change has nothing to lose.
    expect(keepsWork({ ...opened(), keep: keep('on') })).toBe(false);
    expect(keepsWork(initialState)).toBe(false);
  });
});

describe('what makes a write', () => {
  it('AT-T31 keeps the page the user is on apart from the work', () => {
    const state = rotated();
    const scrolled = reducer(state, { type: 'doc/active', position: 2 });

    expect(workSignature(scrolled)).toEqual(workSignature(state));
    expect(whereSignature(scrolled)).not.toEqual(whereSignature(state));
    expect(whereSignature(scrolled)).toEqual([2]);

    expect(workSignature(reducer(state, { type: 'doc/rotate', delta: 90 }))).not.toEqual(
      workSignature(state),
    );
    expect(workSignature({ ...state, batesEnabled: true })).not.toEqual(workSignature(state));
  });
});
