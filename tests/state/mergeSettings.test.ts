/**
 * What a merge carries besides its pages.
 *
 * A merge used to assemble the options of its file by hand, and the header
 * and the footer of the export settings were not among them: a file that
 * carried them as an export lost them as a merge. Its bookmarks were lost
 * the same way — a bookmark names a page of its document, and in the file
 * the page stands somewhere else.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { readOutline } from '../../src/pdf/outline';
import { mergePages } from '../../src/state/delivery';
import type { DocumentState, ExportSettings } from '../../src/state/types';
import { openDocument } from '../engine';
import { threePages } from '../fixtures';
import { fileText, pageText } from '../pdf/support';
import { makeDocState } from './fixture';

/** A document of three pages that carries the given bookmarks. */
async function documentOf(id: string, name: string, outline: DocumentState['outline']) {
  return { ...makeDocState({ pdf: await PDFDocument.load(await threePages()) }), id, name, outline };
}

/** A bookmark as the file carries it: its title, the page it names, and its children. */
type Title = [string, number | null, Title[]];

/** The bookmarks of a file as a tree of titles and the pages they name. */
function titlesOf(entries: readonly DocumentState['outline'][number][]): Title[] {
  return entries.map((entry) => [entry.title, entry.pageIndex, titlesOf(entry.children)]);
}

describe('a merge of documents', () => {
  it('carries the header and the footer, the name and the date the export settings name', async () => {
    const doc = await documentOf('doc-1', 'report.pdf', []);
    const headerFooter = {
      ...DEFAULT_HEADER_FOOTER,
      enabled: true,
      slots: { ...DEFAULT_HEADER_FOOTER.slots, topLeft: 'MERGE_HF_SENTINEL <<Filename>> <<Date>>', bottomRight: '' },
    };

    const { bytes } = await mergePages(
      [doc],
      {},
      { headerFooter, filename: 'report.pdf', dateText: '2026-12-26' } as ExportSettings,
    );

    // Every page of the file carries the header, the way the pages of an
    // export do.
    const merged = await PDFDocument.load(bytes);
    for (let index = 0; index < merged.getPageCount(); index += 1) {
      expect(pageText(merged, index)).toContain('MERGE_HF_SENTINEL');
    }
    const text = fileText(bytes);
    expect(text).toContain('report.pdf');
    expect(text).toContain('2026-12-26');
  });

  it('keeps the bookmarks of every document, on the page the merge gives them', async () => {
    const first = await documentOf('doc-1', 'a.pdf', [
      {
        id: 'a1',
        title: 'Chapter A',
        pageIndex: 1,
        children: [{ id: 'a1a', title: 'Part of A', pageIndex: 2, children: [] }],
      },
    ]);
    const second = await documentOf('doc-2', 'b.pdf', [
      { id: 'b1', title: 'Chapter B', pageIndex: 0, children: [] },
      { id: 'b2', title: 'A page left out', pageIndex: 1, children: [] },
    ]);

    // The first page of the first document is not written, and of the second
    // only the first: the bookmarks follow their pages into the file.
    const { bytes } = await mergePages(
      [first, second],
      { 'doc-1': '2-3', 'doc-2': '1' },
      {} as ExportSettings,
    );

    const outline = await readOutline(await openDocument(bytes));

    expect(titlesOf(outline)).toEqual([
      ['Chapter A', 0, [['Part of A', 1, []]]],
      ['Chapter B', 2, []],
      ['A page left out', null, []],
    ]);
  });

  it('writes no bookmark into a file that is sanitized', async () => {
    const doc = await documentOf('doc-1', 'a.pdf', [
      { id: 'a1', title: 'Chapter A', pageIndex: 0, children: [] },
    ]);

    const { bytes } = await mergePages([doc], {}, { sanitize: true } as ExportSettings);

    expect(await readOutline(await openDocument(bytes))).toEqual([]);
  });
});
