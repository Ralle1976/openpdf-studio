/**
 * The names of the fields of a form (§2.16).
 *
 * A field the workbench authors stands in one form beside the fields of the
 * source, so the names of the two may not lie on each other — and a value
 * belongs to the field, not to the name it was written under.
 */
import { describe, expect, it } from 'vitest';

import {
  MAX_PLACED_FIELD_NAME_LENGTH,
  nextFieldName,
  normalizeFieldName,
  renameField,
} from '../../src/core/acroform';

describe('the names of the fields of a form', () => {
  it('AT-X42 builds the first name that no other field carries', () => {
    expect(nextFieldName([], 'Signature')).toBe('Signature');
    expect(nextFieldName(['Signature'], 'Signature')).toBe('Signature 2');
    expect(nextFieldName(['Signature', 'Signature 2'], 'Signature')).toBe('Signature 3');
  });

  it('AT-X42 loses the dots of a name, for a dot separates names in a form', () => {
    expect(normalizeFieldName('a.b', 'Field')).toBe('a b');
    expect(normalizeFieldName('   ', 'Field')).toBe('Field');
    expect(normalizeFieldName('x'.repeat(MAX_PLACED_FIELD_NAME_LENGTH + 50), 'Field')).toHaveLength(
      MAX_PLACED_FIELD_NAME_LENGTH,
    );
  });

  it('AT-X44 refuses a name that another field carries already', () => {
    const renamed = renameField('Choice', 'Signature', ['Signature'], {});
    expect(renamed.name).toBe('Choice');
  });

  it('AT-X44 takes a free name', () => {
    const renamed = renameField('Choice', 'Approval', ['Signature'], {});
    expect(renamed.name).toBe('Approval');
  });

  it('AT-X44 carries the value of the field along with its name', () => {
    const renamed = renameField('Choice', 'Approval', [], { Choice: 'Yes' });
    expect(renamed.name).toBe('Approval');
    expect(renamed.values).toEqual({ Approval: 'Yes' });
  });

  it('AT-X44 leaves a field without a value alone', () => {
    const renamed = renameField('Choice', 'Approval', [], {});
    expect(renamed.name).toBe('Approval');
    expect(renamed.values).toEqual({});
  });
});
