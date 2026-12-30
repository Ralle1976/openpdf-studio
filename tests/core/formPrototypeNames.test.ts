/**
 * A field may be named `__proto__`, `constructor` or `toString`.
 *
 * Read on a plain object, such a name hands out a member of `Object.prototype`
 * instead of the value of the field, and written on a plain object `__proto__`
 * sets the prototype of the object instead of the value of the field. The
 * values of the workbench live on objects that inherit nothing, so a field
 * keeps its own name and its own value.
 */
import { describe, expect, it } from 'vitest';

import {
  changedFields,
  fieldValue,
  renameField,
  withFieldValue,
  withoutFieldValue,
} from '../../src/core/acroform';
import type { FormField } from '../../src/core/acroform';
import { cloneFormValues, emptyFormValues, ownFormValue } from '../../src/core/formValues';

const NAMES = ['__proto__', 'constructor', 'toString'];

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

describe('a field named after a member of the prototype', () => {
  it('#101 reads the value of the field, not the member of the prototype', () => {
    for (const name of NAMES) {
      const entry = field({ name });
      expect(ownFormValue(emptyFormValues(), name)).toBeUndefined();
      expect(fieldValue(entry, emptyFormValues())).toBe('ACME');
      const values = withFieldValue(emptyFormValues(), name, 'Globex');
      expect(fieldValue(entry, values)).toBe('Globex');
      expect(ownFormValue(values, name)).toBe('Globex');
    }
  });

  it('#101 writes the value of a field named __proto__ as a value of its own', () => {
    const values = withFieldValue(emptyFormValues(), '__proto__', 'Globex');
    expect(Object.prototype.hasOwnProperty.call(values, '__proto__')).toBe(true);
    expect(ownFormValue(values, '__proto__')).toBe('Globex');
    // The prototype of the values is untouched: no member of it was written.
    expect(Object.getPrototypeOf(values)).toBeNull();
  });

  it('#101 drops and renames a field named after a member of the prototype', () => {
    const values = withFieldValue(emptyFormValues(), 'constructor', 'Globex');
    expect(withoutFieldValue(values, 'constructor')).toEqual({});

    const renamed = renameField('constructor', 'buyer', [], values);
    expect(renamed.name).toBe('buyer');
    expect(ownFormValue(renamed.values, 'buyer')).toBe('Globex');
    expect(ownFormValue(renamed.values, 'constructor')).toBeUndefined();
  });

  it('#101 copies only the own values of a form', () => {
    const copy = cloneFormValues({ toString: 'Globex' });
    expect(Object.getPrototypeOf(copy)).toBeNull();
    expect(ownFormValue(copy, 'toString')).toBe('Globex');
    expect(ownFormValue(copy, 'constructor')).toBeUndefined();
  });

  it('#101 reports the changed fields without the members of the prototype', () => {
    const fields = NAMES.map((name) => field({ name }));
    expect(changedFields(fields, emptyFormValues())).toEqual([]);
    const values = withFieldValue(emptyFormValues(), 'toString', 'Globex');
    expect(changedFields(fields, values)).toEqual(['toString']);
  });
});
