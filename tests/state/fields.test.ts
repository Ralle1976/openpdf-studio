/**
 * The fields the workbench authors, in the state of the workbench (§2.16).
 *
 * A field lives in the slot of its page; the workbench can name it, lay its
 * options, and take it off the page again.
 */
import { describe, expect, it } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import type { PlacedField } from '../../src/core/types';
import { initialState, reducer } from '../../src/state/reducer';
import { fieldEntries } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

const FIELD: PlacedField = {
  id: 'field-1',
  kind: 'radio',
  name: 'Choice',
  options: ['Yes', 'No'],
  rect: { x: 72, y: 500, width: 200, height: 80 },
};

/** A field of the form of the source. */
function sourceField(name: string): FormField {
  return {
    name,
    kind: 'text',
    value: '',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [],
  };
}

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

/** The fields of the document, over all page slots. */
function fieldsOf(state: SessionState): PlacedField[] {
  return state.docs['doc-1']?.order.flatMap((entry) => entry.fields ?? []) ?? [];
}

describe('the fields of the state', () => {
  it('AT-X44 carries a field onto the page slot of its page', () => {
    const state = opened();
    const added = reducer(state, { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const fields = fieldsOf(added);
    expect(fields).toHaveLength(1);
    expect(fields[0]?.name).toBe('Choice');
    expect(added.docs['doc-1']?.order[1]?.fields).toHaveLength(1);
    expect(added.docs['doc-1']?.order[0]?.fields).toBeUndefined();
  });

  it('AT-X44 carries the change of a field: name, options, place', () => {
    const added = reducer(opened(), { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const renamed = reducer(added, { type: 'doc/field/update', id: 'field-1', patch: { name: 'Approval', options: ['Yes', 'No', 'Later'] } });
    const field = fieldsOf(renamed)[0];
    expect(field?.name).toBe('Approval');
    expect(field?.options).toEqual(['Yes', 'No', 'Later']);
    const moved = reducer(renamed, { type: 'doc/field/update', id: 'field-1', patch: { rect: { x: 10, y: 20, width: 30, height: 40 } } });
    expect(fieldsOf(moved)[0]?.rect).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it('AT-X44 takes a field off its page and leaves the others standing', () => {
    const added = reducer(opened(), { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const twin = { ...FIELD, id: 'field-2', name: 'Second' };
    const both = reducer(added, { type: 'doc/field/add', pageId: 'page-0', field: twin });
    const removed = reducer(both, { type: 'doc/field/remove', id: 'field-1' });
    const fields = fieldsOf(removed);
    expect(fields.map((field) => field.id)).toEqual(['field-2']);
  });

  it('AT-X44 walks the fields of the document in the order of the pages', () => {
    const added = reducer(opened(), { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const entries = fieldEntries(added.docs['doc-1']!);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.position).toBe(1);
    expect(entries[0]?.field.id).toBe('field-1');
  });

  it('AT-X47 carries the choice of a renamed field along with the field', () => {
    const added = reducer(opened(), { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const valued = reducer(added, { type: 'doc/form/set', name: 'Choice', value: 'Yes' });
    const renamed = reducer(valued, {
      type: 'doc/field/update',
      id: 'field-1',
      patch: { name: 'Approval' },
    });
    expect(fieldsOf(renamed)[0]?.name).toBe('Approval');
    expect(renamed.docs['doc-1']?.formValues).toEqual({ Approval: 'Yes' });
  });

  it('AT-X48 refuses a name that a field of the source carries already', () => {
    const state = reducer(
      reducer(initialState, {
        type: 'doc/open',
        doc: makeDocState({ formFields: [sourceField('Signature')] }),
      }),
      { type: 'doc/field/add', pageId: 'page-1', field: FIELD },
    );
    const renamed = reducer(state, {
      type: 'doc/field/update',
      id: 'field-1',
      patch: { name: 'Signature' },
    });
    expect(fieldsOf(renamed)[0]?.name).toBe('Choice');
  });

  it('AT-X48 refuses a name that another authored field carries already', () => {
    const added = reducer(opened(), { type: 'doc/field/add', pageId: 'page-1', field: FIELD });
    const twin = reducer(added, {
      type: 'doc/field/add',
      pageId: 'page-0',
      field: { ...FIELD, id: 'field-2', name: 'Second' },
    });
    const renamed = reducer(twin, {
      type: 'doc/field/update',
      id: 'field-2',
      patch: { name: 'Choice' },
    });
    expect(fieldsOf(renamed).map((field) => field.name)).toEqual(['Second', 'Choice']);
  });
});
