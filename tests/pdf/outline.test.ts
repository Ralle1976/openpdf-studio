import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';

import { readOutline } from '../../src/pdf/outline';

interface RawNode {
  title: string;
  dest: string | unknown[] | null;
  items: RawNode[];
}

function fakeViewer(outline: RawNode[] | null): PDFDocumentProxy {
  return {
    getOutline: async () => outline,
    getDestination: async (id: string) =>
      id === 'chapter' ? [{ num: 4, gen: 0 }, { name: 'XYZ' }, 0, 700, 0] : null,
    getPageIndex: async (ref: { num: number }) => ref.num,
  } as unknown as PDFDocumentProxy;
}

describe('the outline of a document', () => {
  it('AT-O06 finds no outline in a document without one', async () => {
    expect(await readOutline(fakeViewer(null))).toEqual([]);
  });

  it('AT-O07 reads the bookmarks of a document', async () => {
    const entries = await readOutline(
      fakeViewer([{ title: 'Chapter one', dest: [{ num: 2, gen: 0 }, { name: 'Fit' }], items: [] }]),
    );

    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toBe('Chapter one');
    expect(entries[0]?.pageIndex).toBe(2);
  });

  it('AT-O08 follows a named destination', async () => {
    const entries = await readOutline(
      fakeViewer([{ title: 'Named', dest: 'chapter', items: [] }]),
    );

    expect(entries[0]?.pageIndex).toBe(4);
  });

  it('AT-O09 reads a bookmark without a destination', async () => {
    const entries = await readOutline(fakeViewer([{ title: 'Broken', dest: null, items: [] }]));

    expect(entries[0]?.pageIndex).toBeNull();
    expect(entries[0]?.title).toBe('Broken');
  });

  it('AT-O10 reads the children of a bookmark', async () => {
    const entries = await readOutline(
      fakeViewer([
        {
          title: 'Parent',
          dest: [{ num: 0, gen: 0 }, { name: 'Fit' }],
          items: [{ title: 'Child', dest: [{ num: 1, gen: 0 }, { name: 'Fit' }], items: [] }],
        },
      ]),
    );

    expect(entries[0]?.children).toHaveLength(1);
    expect(entries[0]?.children[0]?.title).toBe('Child');
  });

  it('AT-O11 gives a bookmark without a title a name', async () => {
    const entries = await readOutline(fakeViewer([{ title: '  ', dest: null, items: [] }]));
    expect(entries[0]?.title).toBe('Untitled');
  });
});
