/**
 * What carries ink in a signature layer (#154): a stroke only when it holds a
 * point — and a layer that carries none of it draws nothing in the file and is
 * named, as the export names every loss (#156).
 */
import { PDFDocument, PDFDict, PDFName, PDFPage } from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BurnLayer } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { exportPage, pageText } from './support';

/** The XObjects of a page, however many there are: a page without an image has none at all. */
function xObjectsOf(doc: PDFDocument, pageIndex: number): string[] {
  const page = doc.getPages()[pageIndex];
  const resources = page?.node.Resources();
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobjects) return [];
  return xobjects.keys().map((key) => key.asString().replace(/^\//, ''));
}

const signature = (patch: Partial<BurnLayer> = {}): BurnLayer => ({
  id: 'sig-1',
  kind: 'signature',
  pageId: 'p0',
  rect: { x: 80, y: 120, width: 160, height: 50 },
  text: '',
  color: '#14171d',
  fontSize: 24,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: 'Studio',
  ...patch,
});

/** Exports one page with the layer on it, and reads the file it wrote. */
async function exported(burn: BurnLayer) {
  const source = await PDFDocument.create();
  source.addPage([595, 842]);
  const result = await exportPdf([{ docId: 'doc-1', document: source }], [exportPage('doc-1', 0, 0, [], [burn])]);
  return { result, written: await PDFDocument.load(result.bytes) };
}

afterEach(() => vi.restoreAllMocks());

describe('AT-T69: a signature layer whose strokes are empty lines carries no ink (#154)', () => {
  it('draws nothing in the file and is named in the report', async () => {
    const { result, written } = await exported(signature({ strokes: [[]] }));

    expect(written.getPageCount()).toBe(1);
    expect(xObjectsOf(written, 0)).toEqual([]);
    expect(result.losses).toContain('signatures-without-ink');
  });

  it('draws its text, as a layer without strokes does, and names nothing', async () => {
    const { result, written } = await exported(signature({ strokes: [[]], text: 'Dr. Ada Lovelace' }));

    expect(pageText(written, 0)).toContain('Dr. Ada Lovelace');
    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it('a stroke of one point still carries its ink', async () => {
    const { result } = await exported(signature({ strokes: [[{ x: 100, y: 130 }]] }));

    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it.each(['dot', 'circle'] as const)('a quick mark of a %s draws its ink and names nothing', async (quickMark) => {
    const drawn = vi.spyOn(PDFPage.prototype, 'drawEllipse');
    const { result } = await exported(signature({ quickMark }));

    expect(drawn).toHaveBeenCalledTimes(1);
    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it('a text of nothing but blanks carries no ink and is named', async () => {
    const { result } = await exported(signature({ text: '   ' }));

    expect(result.losses).toContain('signatures-without-ink');
  });
});
