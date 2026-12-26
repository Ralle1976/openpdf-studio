/**
 * What the reader of the OCR sees.
 *
 * The scan used to read the pages of the source and to build the searchable
 * file on the bytes the document was opened with: a page the user deleted
 * came out in that file, and so did the words under a redaction. The scan
 * writes the pages the way an export writes them and reads those.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { createSearchablePdfFromOcr } from '../../src/pdf/ocr/recognizePage';
import type { OcrPageResult } from '../../src/pdf/ocr/recognizePage';
import * as recognizeMod from '../../src/pdf/ocr/recognizePage';
import * as renderMod from '../../src/pdf/render';
import * as delivery from '../../src/state/delivery';
import { scanPages } from '../../src/state/ocr';
import type { ExportSettings } from '../../src/state/types';
import { openDocument } from '../engine';
import { threePages } from '../fixtures';
import { fileText, makeBurn } from '../pdf/support';
import { makeDocState, makeOrder } from './fixture';

/**
 * The box that stands over the line of the second page.
 *
 * The line stands at x 72, y 760, in a size of 24: the box is drawn wider and
 * taller than the line, the way a hand covers a line of text with a marker.
 */
const BOX = { x: 60, y: 745, width: 260, height: 36 };

/** A document whose slot `deleted` of the rail is deleted. */
function documentWithout(deleted: number, active = 0) {
  const order = makeOrder(3).map((entry, at) => (at === deleted ? { ...entry, deleted: true } : entry));
  return makeDocState({ order, active });
}

/** A written file of two pages, and the reader that was handed it. */
function writtenFile() {
  const destroy = vi.fn(() => Promise.resolve());
  const viewer = { numPages: 2, destroy };
  const read = vi
    .spyOn(recognizeMod, 'recognizeDocumentPages')
    .mockImplementation((_viewer, indexes: readonly number[]) =>
      Promise.resolve(
        indexes.map((pageIndex) => ({
          pageIndex,
          width: 595,
          height: 842,
          text: '',
          words: [],
          averageConfidence: 1,
        })),
      ),
    );
  return { viewer, destroy, read };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the scan of a document', () => {
  it('reads the written pages and not the pages of the source', async () => {
    const doc = documentWithout(2);
    const bytes = new Uint8Array([7, 7, 7]);
    const exportSpy = vi.spyOn(delivery, 'exportPages').mockResolvedValue({ bytes, losses: [] });
    const file = writtenFile();
    const openSpy = vi.spyOn(renderMod, 'openViewer').mockResolvedValue(file.viewer as never);

    const scan = await scanPages(doc, 'all', { settings: { password: 'seal' } as ExportSettings });

    // The pages carry the settings of the export but no password: the reader
    // opens the file itself.
    expect(exportSpy.mock.calls[0]).toEqual([doc, undefined, { password: null }]);
    // The rail has three slots and the file two pages: the third is not read.
    expect(openSpy.mock.calls[0]?.[0]).toBe(bytes);
    expect(file.read.mock.calls[0]?.[0]).toBe(file.viewer);
    expect(file.read.mock.calls[0]?.[1]).toEqual([0, 1]);
    // The searchable file is built on the pages that were read.
    expect(scan.bytes).toBe(bytes);
    expect(scan.pages.map((page) => page.pageIndex)).toEqual([0, 1]);
    expect(file.destroy).toHaveBeenCalledTimes(1);
  });

  it('reads the active page at its place in the written file', async () => {
    vi.spyOn(delivery, 'exportPages').mockResolvedValue({ bytes: new Uint8Array([7]), losses: [] });
    const file = writtenFile();
    vi.spyOn(renderMod, 'openViewer').mockResolvedValue(file.viewer as never);

    await scanPages(documentWithout(1, 2), 'active');

    // The third slot of the rail is the second page of the file.
    expect(file.read.mock.calls[0]?.[1]).toEqual([1]);
  });

  it('reads nothing when the document has no page left', async () => {
    const doc = makeDocState({ order: makeOrder(1).map((entry) => ({ ...entry, deleted: true })) });
    const empty = new Uint8Array();
    vi.spyOn(delivery, 'exportPages').mockResolvedValue({ bytes: empty, losses: [] });
    const openSpy = vi.spyOn(renderMod, 'openViewer');

    const scan = await scanPages(doc, 'all');

    expect(openSpy).not.toHaveBeenCalled();
    expect(scan).toEqual({ bytes: empty, pages: [] });
  });

  it('closes the written file when the reader fails', async () => {
    vi.spyOn(delivery, 'exportPages').mockResolvedValue({ bytes: new Uint8Array([7]), losses: [] });
    const destroy = vi.fn(() => Promise.resolve());
    vi.spyOn(renderMod, 'openViewer').mockResolvedValue({ numPages: 1, destroy } as never);
    vi.spyOn(recognizeMod, 'recognizeDocumentPages').mockRejectedValue(new Error('the engine stopped'));

    await expect(scanPages(makeDocState(), 'all')).rejects.toThrow('the engine stopped');
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});

describe('the searchable file of a document', () => {
  /** The engine of the browser is the engine of Node here; the reader reads what the written page carries. */
  function readWrittenPages() {
    vi.spyOn(renderMod, 'openViewer').mockImplementation((data) => openDocument(data));
    return vi
      .spyOn(recognizeMod, 'recognizeDocumentPages')
      .mockImplementation((viewer, indexes: readonly number[]) => readPages(viewer, indexes));
  }

  async function readPages(viewer: PDFDocumentProxy, indexes: readonly number[]) {
    const pages: OcrPageResult[] = [];
    for (const pageIndex of indexes) {
      const page = await viewer.getPage(pageIndex + 1);
      const content = await page.getTextContent();
      pages.push({
        pageIndex,
        width: 595,
        height: 842,
        text: content.items.map((item) => ('str' in item ? item.str : '')).join(' '),
        words: [],
        averageConfidence: 1,
      });
    }
    return pages;
  }

  it('is built on the written pages: a deleted page and the words under a redaction are not in it', async () => {
    const order = makeOrder(3);
    // The words of the second page stand under a box, and the third page is gone.
    order[1] = {
      ...order[1]!,
      burns: [makeBurn({ id: 'burn-red', kind: 'redaction', pageId: 'page-1', rect: BOX })],
    };
    order[2] = { ...order[2]!, deleted: true };
    const doc = makeDocState({ pdf: await PDFDocument.load(await threePages()), order });
    const read = readWrittenPages();

    const scan = await scanPages(doc, 'all');
    const searchable = await createSearchablePdfFromOcr(scan.bytes, scan.pages);

    // Two pages for three slots, and the words of the file are the words of
    // the pages that are left.
    expect(read.mock.calls[0]?.[1]).toEqual([0, 1]);
    expect((await PDFDocument.load(searchable)).getPageCount()).toBe(2);
    const text = fileText(searchable);
    expect(text).toContain('PAGE ONE');
    expect(text).not.toContain('PAGE TWO');
    expect(text).not.toContain('PAGE THREE');
  });

  it('carries the header of the export settings, the way the exported pages carry it', async () => {
    const doc = makeDocState({ pdf: await PDFDocument.load(await threePages()) });
    readWrittenPages();
    const headerFooter = {
      ...DEFAULT_HEADER_FOOTER,
      enabled: true,
      slots: { ...DEFAULT_HEADER_FOOTER.slots, topLeft: 'OCR_HF_SENTINEL' },
    };

    const scan = await scanPages(doc, 'all', { settings: { headerFooter } as ExportSettings });

    expect(fileText(scan.bytes)).toContain('OCR_HF_SENTINEL');
  });
});
