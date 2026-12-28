import { describe, expect, it } from 'vitest';

import {
  countOutline,
  findOutline,
  flattenOutline,
  MAX_OUTLINE_DEPTH,
  outlineForPage,
} from '../../src/core/outline';
import { indentOutlineEntry } from '../../src/core/outlineEdit';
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

  it('caps indentOutlineEntry at MAX_OUTLINE_DEPTH so authored trees stay readable', () => {
    let nodes: OutlineEntry[] = [entry('root-0', 'Root', 0)];
    let cursor = nodes[0]!;
    for (let d = 1; d < MAX_OUTLINE_DEPTH; d += 1) {
      const child = entry(`n-${d}`, `Depth ${d}`, 0);
      cursor.children.push(child);
      cursor = child;
    }
    cursor.children.push(entry('prev-leaf', 'Prev', 0), entry('target-leaf', 'Target', 0));
    const indented = indentOutlineEntry(nodes, 'target-leaf');
    // target-leaf is already at MAX_OUTLINE_DEPTH; indenting it further must be a no-op.
    const prev = findOutline(indented, 'prev-leaf');
    expect(prev?.children).toEqual([]);
  });
});
