import { describe, expect, it } from 'vitest';

import {
  changedFields,
  checkboxValue,
  editableFields,
  fieldLabel,
  fieldValue,
  isChecked,
  renameField,
  selectedOptions,
  withFieldValue,
  withoutFieldValue,
} from '../../src/core/acroform';
import type { FormField } from '../../src/core/acroform';

function field(overrides: Partial<FormField> = {}): FormField {
  return {
    name: 'invoice.recipient',
    kind: 'text',
    value: 'ACME',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [],
    ...overrides,
  };
}

describe('the form model', () => {
  it('AT-I01 reads a checked box as checked', () => {
    expect(isChecked('Yes')).toBe(true);
    expect(isChecked('On')).toBe(true);
  });

  it('AT-I02 reads an empty or off box as unchecked', () => {
    expect(isChecked('')).toBe(false);
    expect(isChecked('Off')).toBe(false);
    expect(isChecked('false')).toBe(false);
  });

  it('AT-I03 writes the value of a box', () => {
    expect(checkboxValue(true)).toBe('Yes');
    expect(checkboxValue(false)).toBe('Off');
  });

  it('AT-I04 shows the value of the document until the user changes it', () => {
    const entry = field();
    expect(fieldValue(entry, {})).toBe('ACME');
    expect(fieldValue(entry, { 'invoice.recipient': 'Globex' })).toBe('Globex');
  });

  it('AT-I05 only offers the fields the user may change', () => {
    const fields = [
      field({ name: 'a', kind: 'text' }),
      field({ name: 'b', kind: 'text', readOnly: true }),
      field({ name: 'c', kind: 'button' }),
      field({ name: 'd', kind: 'checkbox' }),
      field({ name: 'e', kind: 'radio', options: ['first', 'second'] }),
    ];
    expect(editableFields(fields).map((entry) => entry.name)).toEqual(['a', 'd', 'e']);
  });

  it('AT-I06 reports the fields whose value differs from the document', () => {
    const fields = [field({ name: 'a' }), field({ name: 'b', value: 'x' })];
    expect(changedFields(fields, { a: 'y', b: 'x' })).toEqual(['a']);
    expect(changedFields(fields, {})).toEqual([]);
  });

  it('AT-I07 sets and drops a value without touching the others', () => {
    const values = withFieldValue({ a: '1' }, 'b', '2');
    expect(values).toEqual({ a: '1', b: '2' });
    expect(withoutFieldValue(values, 'a')).toEqual({ b: '2' });
  });

  it('AT-I08 takes the last part of a field name as its label', () => {
    expect(fieldLabel('invoice.recipient')).toBe('recipient');
    expect(fieldLabel('total')).toBe('total');
  });

  it('AT-I09 splits the value of a choice field into its options', () => {
    const entry = field({ kind: 'dropdown', value: 'Germany, France' });
    expect(selectedOptions(entry, {})).toEqual(['Germany', 'France']);
  });

  it('does not copy inherited Object.prototype properties in renameField (#99)', () => {
    for (const protoName of ['toString', 'constructor', 'valueOf', '__proto__']) {
      const untouched = renameField(protoName, 'renamed', [], {});
      expect(untouched.name).toBe('renamed');
      expect(Object.prototype.hasOwnProperty.call(untouched.values, 'renamed')).toBe(false);
      expect(untouched.values).toEqual({});

      const moved = renameField(protoName, 'renamed', [], { [protoName]: 'custom' });
      expect(moved.name).toBe('renamed');
      expect(moved.values.renamed).toBe('custom');
      expect(Object.prototype.hasOwnProperty.call(moved.values, protoName)).toBe(false);
    }
  });
});
