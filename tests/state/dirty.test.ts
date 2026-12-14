import { describe, expect, it } from 'vitest';

import type { BurnLayer, Markup } from '../../src/core/types';
import { snapshot } from '../../src/state/document';
import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

/** A session whose document was saved with what it holds now, as an export leaves it. */
function saved(state: SessionState): SessionState {
  const doc = state.docs['doc-1']!;
  return { ...state, docs: { ...state.docs, 'doc-1': { ...doc, initial: snapshot(doc) } } };
}

describe('the dirty check', () => {
  it('AT-U04 reports a fresh document as clean', () => {
    const state = opened();
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(false);
  });

  it('AT-U04 reports a rotated page as unsaved', () => {
    const state = reducer(opened(), { type: 'doc/rotate', delta: 90 });
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(true);
  });

  it('AT-U04 clears the indicator when the change is undone', () => {
    const rotated = reducer(opened(), { type: 'doc/rotate', delta: 90 });
    const undone = reducer(rotated, { type: 'doc/undo' });
    expect(isDirty(undone.docs['doc-1'] ?? null)).toBe(false);
  });

  it('AT-U04 keeps the indicator when the change is redone', () => {
    const rotated = reducer(opened(), { type: 'doc/rotate', delta: 90 });
    const undone = reducer(rotated, { type: 'doc/undo' });
    const redone = reducer(undone, { type: 'doc/redo' });
    expect(isDirty(redone.docs['doc-1'] ?? null)).toBe(true);
  });

  it('AT-U04 does not report a selection as a change', () => {
    const state = reducer(opened(), { type: 'doc/select', selection: [0, 1], anchor: 0 });
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(false);
  });

  it('AT-U04 reports a changed mark as a change, not only an added or removed one', () => {
    // After an export the reference of the dirty check holds the marks (§4.11).
    // A mark that says something else than in the file is still unsaved work.
    const markup: Markup = {
      id: 'mk-1',
      kind: 'highlight',
      rect: { x: 10, y: 10, width: 100, height: 20 },
      color: '#f2c14e',
      opacity: 1,
      text: '',
      author: 'Studio',
      quads: [{ x1: 10, y1: 10, x2: 110, y2: 10 }],
    };
    const exported = saved(reducer(opened(), { type: 'doc/markup/add', pageId: 'page-0', markup }));
    expect(isDirty(exported.docs['doc-1'] ?? null)).toBe(false);

    const changes: Partial<Markup>[] = [
      { color: '#1b1f27' },
      { opacity: 0.5 },
      { text: 'Look here' },
      { rect: { x: 12, y: 10, width: 100, height: 20 } },
      { quads: [{ x1: 10, y1: 10, x2: 100, y2: 10 }] },
    ];
    for (const patch of changes) {
      const changed = reducer(exported, { type: 'doc/markup/update', id: 'mk-1', patch });
      expect(isDirty(changed.docs['doc-1'] ?? null), JSON.stringify(patch)).toBe(true);
    }
  });

  it('AT-U04 reports a changed ink layer as a change, not only an added or removed one', () => {
    const layer: BurnLayer = {
      id: 'burn-1',
      kind: 'signature',
      pageId: 'page-0',
      rect: { x: 10, y: 10, width: 120, height: 60 },
      text: '',
      color: '#1b1f27',
      fontSize: 12,
      opacity: 1,
      angle: 0,
      strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
      author: 'Studio',
    };
    const exported = saved(reducer(opened(), { type: 'doc/burn/add', layer }));
    expect(isDirty(exported.docs['doc-1'] ?? null)).toBe(false);

    const changes: Partial<BurnLayer>[] = [
      { text: 'Signed' },
      { fontSize: 14 },
      { angle: 90 },
      { rect: { x: 10, y: 12, width: 120, height: 60 } },
      { strokes: [[{ x: 10, y: 10 }, { x: 44, y: 50 }]] },
    ];
    for (const patch of changes) {
      const changed = reducer(exported, { type: 'doc/burn/update', id: 'burn-1', patch });
      expect(isDirty(changed.docs['doc-1'] ?? null), JSON.stringify(patch)).toBe(true);
    }
  });
});
