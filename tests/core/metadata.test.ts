import { describe, expect, it } from 'vitest';

import {
  EMPTY_METADATA,
  EDITABLE_METADATA_FIELDS,
  filledFieldCount,
  metadataChanged,
  normalizeMetadata,
} from '../../src/core/metadata';

describe('the properties of a document', () => {
  it('AT-D01 cleans the value of every field', () => {
    const normalized = normalizeMetadata({ title: '  Annual\n report ', author: 'A  B' });
    expect(normalized.title).toBe('Annual report');
    expect(normalized.author).toBe('A B');
  });

  it('AT-D02 fills a missing field with an empty string', () => {
    expect(normalizeMetadata({ title: 'Report' })).toEqual({
      ...EMPTY_METADATA,
      title: 'Report',
    });
  });

  it('AT-D03 reports a change of a field', () => {
    const original = { ...EMPTY_METADATA, title: 'Report' };
    expect(metadataChanged({ ...original, title: 'Other' }, original)).toBe(true);
  });

  it('AT-D04 reports no change when the values are the same', () => {
    const original = { ...EMPTY_METADATA, title: 'Report' };
    expect(metadataChanged({ ...original }, original)).toBe(false);
  });

  it('AT-D05 ignores a change that only touches the spaces', () => {
    const original = { ...EMPTY_METADATA, title: 'Report' };
    expect(metadataChanged({ ...original, title: ' Report ' }, original)).toBe(false);
  });

  it('AT-D06 counts the fields that carry a value', () => {
    expect(filledFieldCount(EMPTY_METADATA)).toBe(0);
    expect(filledFieldCount({ ...EMPTY_METADATA, title: 'Report', author: 'A' })).toBe(2);
  });

  it('AT-D07 names the four fields the user may edit', () => {
    expect([...EDITABLE_METADATA_FIELDS]).toEqual(['title', 'author', 'subject', 'keywords']);
  });
});
