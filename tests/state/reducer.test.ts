import { describe, expect, it } from 'vitest';

import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function rotations(state: SessionState): number[] {
  return (state.docs['doc-1']?.order ?? []).map((entry) => entry.rotation);
}

function deleted(state: SessionState): boolean[] {
  return (state.docs['doc-1']?.order ?? []).map((entry) => entry.deleted);
}

function sourceIndexes(state: SessionState): number[] {
  return (state.docs['doc-1']?.order ?? []).map((entry) => entry.sourceIndex);
}

describe('the session reducer', () => {
  it('opens a document and makes it the active one', () => {
    const state = opened();
    expect(state.activeDocId).toBe('doc-1');
    expect(state.order).toEqual(['doc-1']);
  });

  it('rotates the selected pages only', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [1], anchor: 1 });
    const rotated = reducer(selected, { type: 'doc/rotate', delta: 90 });
    expect(rotations(rotated)).toEqual([0, 90, 0]);
  });

  it('rotates the active page when nothing is selected', () => {
    const rotated = reducer(opened(), { type: 'doc/rotate', delta: -90 });
    expect(rotations(rotated)).toEqual([270, 0, 0]);
  });

  it('marks the selected pages as deleted', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [0, 2], anchor: 0 });
    const removed = reducer(selected, { type: 'doc/delete' });
    expect(deleted(removed)).toEqual([true, false, true]);
    // Deleting the active page (slot 0) advances active to the nearest live page (slot 1).
    expect(removed.docs['doc-1']?.active).toBe(1);
  });

  it('AT-Y15 moves active to the previous live page when the last live page is deleted', () => {
    const atEnd = reducer(opened(), { type: 'doc/active', position: 2 });
    const removed = reducer(atEnd, { type: 'doc/delete' });
    expect(deleted(removed)).toEqual([false, false, true]);
    expect(removed.docs['doc-1']?.active).toBe(1);
  });

  it('AT-Y15 keeps active untouched when a non-active page is deleted', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [2], anchor: 2 });
    const removed = reducer(selected, { type: 'doc/delete' });
    expect(deleted(removed)).toEqual([false, false, true]);
    expect(removed.docs['doc-1']?.active).toBe(0);
  });

  it('restores the deleted pages', () => {
    const removed = reducer(opened(), { type: 'doc/delete' });
    const restored = reducer(removed, { type: 'doc/restore' });
    expect(deleted(restored)).toEqual([false, false, false]);
  });

  it('moves the selected page and follows with the selection', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [1], anchor: 1 });
    const moved = reducer(selected, { type: 'doc/move', direction: 'up' });
    expect(sourceIndexes(moved)).toEqual([1, 0, 2]);
    expect(moved.docs['doc-1']?.selection).toEqual([0]);
  });

  it('duplicates the selected page into a slot of its own', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [0], anchor: 0 });
    const duplicated = reducer(selected, { type: 'doc/duplicate' });
    const order = duplicated.docs['doc-1']?.order ?? [];

    expect(order).toHaveLength(4);
    expect(order.map((entry) => entry.sourceIndex)).toEqual([0, 0, 1, 2]);
    expect(order[0]?.id).not.toBe(order[1]?.id);
    expect(duplicated.docs['doc-1']?.selection).toEqual([1]);
  });

  it('reorders a page and keeps the selection on it', () => {
    const selected = reducer(opened(), { type: 'doc/select', selection: [0], anchor: 0 });
    // The target is a place in the order the user sees: the third place of a
    // document of three pages is the end.
    const reordered = reducer(selected, { type: 'doc/reorder', from: 0, to: 3 });
    expect(sourceIndexes(reordered)).toEqual([1, 2, 0]);
    expect(reordered.docs['doc-1']?.selection).toEqual([2]);
  });

  it('undoes a duplicated page', () => {
    const duplicated = reducer(opened(), { type: 'doc/duplicate' });
    const undone = reducer(duplicated, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.order).toHaveLength(3);
  });

  it('adds a burned layer to the page it belongs to', () => {
    const pageId = 'page-0';
    const state = reducer(opened(), {
      type: 'doc/burn/add',
      layer: {
        id: 'burn-1',
        kind: 'text',
        pageId,
        rect: { x: 72, y: 700, width: 200, height: 40 },
        text: 'Approved',
        color: '#1b1f27',
        fontSize: 12,
        opacity: 1,
        angle: 0,
        strokes: [],
        author: 'Bench',
      },
    });

    expect(state.docs['doc-1']?.order[0]?.burns).toHaveLength(1);
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(true);
  });

  it('undoes a burned layer', () => {
    const added = reducer(opened(), {
      type: 'doc/burn/add',
      layer: {
        id: 'burn-1',
        kind: 'redaction',
        pageId: 'page-0',
        rect: { x: 72, y: 700, width: 200, height: 40 },
        text: '',
        color: '#000000',
        fontSize: 12,
        opacity: 1,
        angle: 0,
        strokes: [],
        author: 'Bench',
      },
    });
    const undone = reducer(added, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.order[0]?.burns).toHaveLength(0);
  });

  it('counts the hits of a search and walks through them', () => {
    const matches = [
      { pageIndex: 0, rect: { x: 0, y: 0, width: 1, height: 1 }, text: 'a' },
      { pageIndex: 2, rect: { x: 0, y: 0, width: 1, height: 1 }, text: 'a' },
    ];
    const searched = reducer(opened(), { type: 'search/set', query: 'a', matches });
    expect(searched.search.cursor).toBe(0);

    const next = reducer(searched, { type: 'search/move', delta: 1 });
    expect(next.search.cursor).toBe(1);

    const wrapped = reducer(next, { type: 'search/move', delta: 1 });
    expect(wrapped.search.cursor).toBe(0);
  });

  it('AT-F09 takes the hits of the search away when the document under them changes', () => {
    const matches = [{ pageIndex: 0, rect: { x: 0, y: 0, width: 1, height: 1 }, text: 'a' }];
    const empty = { query: '', matches: [], cursor: -1 };
    const bothOpen = reducer(opened(), {
      type: 'doc/open',
      doc: makeDocState({ id: 'doc-2', name: 'other.pdf' }),
    });
    const first = reducer(bothOpen, { type: 'doc/activate', id: 'doc-1' });
    const searched = reducer(first, { type: 'search/set', query: 'a', matches });
    expect(searched.search.query).toBe('a');

    // Activating the other document leaves the hits of the first one behind.
    const activated = reducer(searched, { type: 'doc/activate', id: 'doc-2' });
    expect(activated.search).toEqual(empty);

    // Opening a third document takes the search away with it.
    const third = reducer(searched, {
      type: 'doc/open',
      doc: makeDocState({ id: 'doc-3', name: 'third.pdf' }),
    });
    expect(third.search).toEqual(empty);

    // Closing a document in the background keeps the search of the active one.
    const closedInBackground = reducer(searched, { type: 'doc/close', id: 'doc-2' });
    expect(closedInBackground.search).toEqual(searched.search);

    // Closing the active document hands the active slot to another one, and
    // the hits of the closed document do not follow it there.
    const closedActive = reducer(searched, { type: 'doc/close', id: 'doc-1' });
    expect(closedActive.search).toEqual(empty);
  });

  it('keeps the undo history at fifty snapshots', () => {
    let state = opened();
    for (let index = 0; index < 60; index += 1) {
      state = reducer(state, { type: 'doc/rotate', delta: 90 });
    }
    expect(state.docs['doc-1']?.past.length).toBe(50);
  });

  it('closes a document and removes it from the merge queue', () => {
    let state = opened();
    state = reducer(state, { type: 'merge/set', entries: [{ docId: 'doc-1', pageIndexes: [0] }] });
    state = reducer(state, { type: 'doc/close', id: 'doc-1' });
    expect(state.docs['doc-1']).toBeUndefined();
    expect(state.activeDocId).toBeNull();
    expect(state.mergeQueue).toEqual([]);
  });
});
