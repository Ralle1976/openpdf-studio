import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

describe('the v0.3 session state', () => {
  it('AT-C01 keeps the value the user entered in a field', () => {
    const state = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    expect(state.docs['doc-1']?.formValues['invoice.recipient']).toBe('Globex');
  });

  it('AT-C02 drops the value of a field again', () => {
    const filled = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    const reset = reducer(filled, { type: 'doc/form/reset', name: 'invoice.recipient' });
    expect(reset.docs['doc-1']?.formValues['invoice.recipient']).toBeUndefined();
  });

  it('AT-C03 reports a filled field as unsaved', () => {
    const state = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(true);
  });

  it('AT-C04 undoes a filled field', () => {
    const filled = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    const undone = reducer(filled, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.formValues['invoice.recipient']).toBeUndefined();
    expect(isDirty(undone.docs['doc-1'] ?? null)).toBe(false);
  });

  it('AT-C05 reads the bookmarks of a document', () => {
    const outline = [{ id: 'o1', title: 'Chapter one', pageIndex: 0, children: [] }];
    const state = reducer(opened(), { type: 'doc/outline/set', id: 'doc-1', outline });
    expect(state.docs['doc-1']?.outline).toHaveLength(1);
  });

  it('AT-C06 leaves the bookmarks out of the undo stack', () => {
    const outline = [{ id: 'o1', title: 'Chapter one', pageIndex: 0, children: [] }];
    const state = reducer(opened(), { type: 'doc/outline/set', id: 'doc-1', outline });
    expect(state.docs['doc-1']?.past).toHaveLength(0);
  });

  it('AT-C07 keeps the Bates configuration', () => {
    const state = reducer(initialState, { type: 'bates/set', config: { prefix: 'INV-', digits: 6 } });
    expect(state.bates.prefix).toBe('INV-');
    expect(state.bates.digits).toBe(6);
    expect(state.bates.position).toBe(DEFAULT_BATES.position);
  });

  it('AT-C08 switches the stamp on and off', () => {
    const on = reducer(initialState, { type: 'bates/toggle', enabled: true });
    expect(on.batesEnabled).toBe(true);
    expect(reducer(on, { type: 'bates/toggle', enabled: false }).batesEnabled).toBe(false);
  });

  it('AT-C09 keeps the pages that carry a stamp', () => {
    const state = reducer(initialState, { type: 'bates/scope', scope: 'selection' });
    expect(state.batesScope).toBe('selection');
  });

  it('AT-C10 keeps the choice of the flattening', () => {
    const state = reducer(initialState, { type: 'form/flatten', flatten: true });
    expect(state.flattenForms).toBe(true);
  });

  it('AT-C11 takes a whole name back when the field is undone', () => {
    const typed = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'G' });
    const more = reducer(typed, { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    expect(more.docs['doc-1']?.past).toHaveLength(1);

    const undone = reducer(more, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.formValues['invoice.recipient']).toBeUndefined();
  });

  it('AT-C12 keeps a value that did not change off the undo stack', () => {
    const state = reducer(opened(), { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    const same = reducer(state, { type: 'doc/form/set', name: 'invoice.recipient', value: 'Globex' });
    expect(same.docs['doc-1']?.past).toHaveLength(1);
  });
});
