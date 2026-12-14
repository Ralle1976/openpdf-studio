/**
 * The crop a page slot carries (§4.24).
 *
 * The crop belongs to the slot, the way its rotation and its ink do: it
 * travels with undo, with a duplicate and with the kept record, and it makes
 * the document unsaved.
 */
import { describe, expect, it } from 'vitest';

import { parseKeptSession } from '../../src/core/keptRecord';
import { keptSession } from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import { exportPlan, isDirty, railPages } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

/** The part of the A4 sheet the written file keeps. */
const CROP = { x: 72, y: 120, width: 300, height: 400 };

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function cropped(pageId = 'page-0'): SessionState {
  return reducer(opened(), { type: 'doc/crop', crops: [{ pageId, rect: CROP }] });
}

describe('the crop of a page slot', () => {
  it('AT-T50 keeps the crop on the page the hand drew it on', () => {
    const state = cropped();
    const doc = state.docs['doc-1']!;

    expect(doc.order[0]?.crop).toEqual(CROP);
    expect(doc.order[1]?.crop).toBeUndefined();
    expect(railPages(doc)[0]?.cropped).toBe(true);
    expect(railPages(doc)[1]?.cropped).toBe(false);
    expect(isDirty(doc)).toBe(true);
    expect(exportPlan(doc)[0]?.crop).toEqual(CROP);
  });

  it('AT-T50 puts the crop back with undo and takes it away with redo', () => {
    const undone = reducer(cropped(), { type: 'doc/undo' });

    expect(undone.docs['doc-1']?.order[0]?.crop).toBeUndefined();
    expect(isDirty(undone.docs['doc-1'] ?? null)).toBe(false);

    const redone = reducer(undone, { type: 'doc/redo' });
    expect(redone.docs['doc-1']?.order[0]?.crop).toEqual(CROP);
  });

  it('AT-T50 resets the crop of one page and leaves the other pages alone', () => {
    const both = reducer(cropped(), { type: 'doc/crop', crops: [{ pageId: 'page-1', rect: CROP }] });
    const reset = reducer(both, { type: 'doc/crop', crops: [{ pageId: 'page-0', rect: null }] });

    expect(reset.docs['doc-1']?.order[0]?.crop).toBeUndefined();
    expect(reset.docs['doc-1']?.order[1]?.crop).toEqual(CROP);
  });

  it('AT-T50 gives a duplicate the crop of the page it came from', () => {
    const selected = reducer(cropped(), { type: 'doc/select', selection: [0], anchor: 0 });
    const duplicated = reducer(selected, { type: 'doc/duplicate' });
    const order = duplicated.docs['doc-1']!.order;

    expect(order[1]?.crop).toEqual(CROP);
    // The copy carries a box of its own: changing it leaves the source alone.
    expect(order[1]?.crop).not.toBe(order[0]?.crop);
  });

  it('AT-T50 writes the crop into the kept record and reads it back', () => {
    const record = keptSession(cropped(), [], () => 'file-a');
    expect(record?.documents[0]?.order[0]?.crop).toEqual(CROP);

    // The browser stores the record as JSON; the reader of the studio takes
    // the crop back without a change of the format.
    const stored = JSON.parse(JSON.stringify(record)) as unknown;
    expect(parseKeptSession(stored)?.documents[0]?.order[0]?.crop).toEqual(CROP);
  });
});
