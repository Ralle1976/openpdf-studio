import { describe, expect, it } from 'vitest';

import {
  countOutline,
  findOutline,
  flattenOutline,
  outlineForPage,
} from '../../src/core/outline';
import type { OutlineEntry } from '../../src/core/outline';

function entry(id: string, title: string, pageIndex: number | null, children: OutlineEntry[] = []): OutlineEntry {
  return { id, title, pageIndex, children };
}

const tree: OutlineEntry[] = [
  entry('a', 'Chapter one', 0, [entry('a1', 'Section 1.1', 1), entry('a2', 'Section 1.2', 2)]),
  entry('b', 'Chapter two', 5),
];

describe('the outline', () => {
  it('AT-O01 walks the tree depth first', () => {
    expect(flattenOutline(tree).map((item) => item.title)).toEqual([
      'Chapter one',
      'Section 1.1',
      'Section 1.2',
      'Chapter two',
    ]);
  });

  it('AT-O02 counts every bookmark of the tree', () => {
    expect(countOutline(tree)).toBe(4);
  });

  it('AT-O03 finds a bookmark by its handle', () => {
    expect(findOutline(tree, 'a2')?.title).toBe('Section 1.2');
    expect(findOutline(tree, 'missing')).toBeNull();
  });

  it('AT-O04 collects the bookmarks of a page', () => {
    expect(outlineForPage(tree, 1).map((item) => item.id)).toEqual(['a1']);
  });

  it('AT-O05 reports nothing for an empty tree', () => {
    expect(countOutline([])).toBe(0);
    expect(flattenOutline([])).toEqual([]);
  });
});
