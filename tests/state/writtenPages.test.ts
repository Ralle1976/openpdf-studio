/**
 * The files the workbench writes hold the pages the workbench shows.
 *
 * A slot of the rail is a page: the pages the user deleted are in no file, a
 * duplicated page is written as often as the rail shows it, and the order of
 * the rail is the order of the file. A file that would hold no page is not
 * written at all.
 */
import { PDFDocument, PDFNumber } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { EMPTY_METADATA } from '../../src/core/metadata';
import type { PageEntry } from '../../src/core/types';
import { loadPdf } from '../../src/pdf/document';
import { mergePages } from '../../src/state/delivery';
import { extractRange, splitIntoParts, splitIntoRanges } from '../../src/state/parts';
import type { DocumentState, ExportSettings } from '../../src/state/types';
import { threePages } from '../fixtures';
import { loadDocument, pageText } from '../pdf/support';
import { makeDocState } from './fixture';

/** A slot of the rail: a page of the source, with its own turn and its own state. */
function slot(sourceIndex: number, overrides: Partial<PageEntry> = {}): PageEntry {
  return {
    id: `slot-${sourceIndex}-${Math.random().toString(36).slice(2, 8)}`,
    sourceIndex,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
    ...overrides,
  };
}

/** The three page fixture with a hidden note on each of the first two pages. */
async function pagesWithHiddenNotes(): Promise<Uint8Array> {
  const source = await PDFDocument.load(await threePages());
  for (const [index, page] of source.getPages().entries()) {
    if (index > 1) continue;
    const note = source.context.register(
      source.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [20, 20, 40, 40], F: PDFNumber.of(2) }),
    );
    page.node.addAnnot(note);
  }
  return source.save();
}

/** A document over the three page fixture, with the slots the test needs. */
async function documentWith(order: PageEntry[], bytes: () => Promise<Uint8Array> = threePages): Promise<DocumentState> {
  const pdf = await loadPdf(await bytes());
  return makeDocState({
    pdf,
    pageCount: pdf.getPageCount(),
    pageSizes: pdf.getPages().map((page) => page.getSize()),
    order,
    initial: {
      order: order.map((entry) => ({ ...entry })),
      selection: [],
      formValues: {},
      metadata: { ...EMPTY_METADATA },
      stripMetadata: false,
    },
  });
}

/** The text of every page of a written file. */
async function textsOf(bytes: Uint8Array): Promise<string[]> {
  const doc = await loadDocument(bytes);
  return doc.getPages().map((_page, index) => pageText(doc, index));
}

/** The settings of an export without any stamp. */
const plain: ExportSettings = {
  bates: null,
  batesScope: 'all',
  flattenForms: false,
  formValues: {},
  watermark: null,
  metadata: null,
    stripMetadata: false,
    compression: null,
    password: null,
};

describe('the pages a file is written from', () => {
  it('AT-X21 writes the pages of the rail into a merge', async () => {
    // The rail shows: the third page, the first, the first again, and a second
    // page the user deleted.
    const doc = await documentWith([
      slot(2),
      slot(0),
      slot(0),
      slot(1, { deleted: true }),
    ]);

    const { bytes } = await mergePages([doc], { [doc.id]: 'all' });
    const texts = await textsOf(bytes);

    expect(texts).toHaveLength(3);
    expect(texts[0]).toContain('PAGE THREE');
    expect(texts[1]).toContain('PAGE ONE');
    expect(texts[2]).toContain('PAGE ONE');
    // The page the user deleted is in no file.
    expect(texts.join(' ')).not.toContain('PAGE TWO');
  });

  it('AT-X22 lets a range of the merge name the slot of the rail', async () => {
    // The second slot holds the first page of the source: the range counts the
    // slots the rail shows, the way extract and split count them.
    const doc = await documentWith([slot(2), slot(0), slot(1)]);

    const { bytes } = await mergePages([doc], { [doc.id]: '2' });
    const texts = await textsOf(bytes);

    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('PAGE ONE');
  });

  it('AT-X22 writes no file at all when a range of the merge cannot be read', async () => {
    const doc = await documentWith([slot(0), slot(1), slot(2)]);

    // `3,1` is a list of pages and is read in ascending order; a reversed
    // stretch and an unknown token are the ranges that cannot be read.
    expect((await mergePages([doc], { [doc.id]: '3-1' })).bytes).toHaveLength(0);
    expect((await mergePages([doc], { [doc.id]: 'x' })).bytes).toHaveLength(0);
  });

  it('AT-X23 writes no part of a split that holds no page', async () => {
    const doc = await documentWith([slot(0), slot(1, { deleted: true }), slot(2)]);

    const parts = await splitIntoParts(doc, '1,2,3');

    expect(parts).toHaveLength(2);
    expect(parts.map((part) => part.name)).toEqual(['sample-part-1.pdf', 'sample-part-3.pdf']);
    for (const part of parts) {
      expect((await textsOf(part.bytes)).length).toBeGreaterThan(0);
    }
  });

  it('AT-X23 writes no range of an extract that holds no page', async () => {
    const doc = await documentWith([slot(0), slot(1, { deleted: true }), slot(2)]);

    expect(await extractRange(doc, '2')).toBeNull();
    expect(await splitIntoRanges(doc, '2')).toEqual([]);
    expect(await splitIntoRanges(doc, '1-3')).toHaveLength(1);
  });

  it('AT-X23 writes no merge whose pages are all deleted', async () => {
    const doc = await documentWith([slot(0, { deleted: true }), slot(1, { deleted: true })]);

    expect((await mergePages([doc], { [doc.id]: 'all' })).bytes).toHaveLength(0);
  });

  it('AT-X24 carries the settings of the export into every part of a split', async () => {
    const doc = await documentWith([slot(0), slot(1), slot(2)]);

    const parts = await splitIntoParts(doc, '1,2', {
      ...plain,
      bates: { ...DEFAULT_BATES, prefix: 'INV-', start: 1, digits: 4 },
    });

    expect(parts).toHaveLength(2);
    for (const part of parts) {
      const texts = await textsOf(part.bytes);
      expect(texts.join(' ')).toContain('INV-0001');
    }

    // The strip of the properties is a setting of the export as well. The file
    // is read the way the workbench reads it: an engine that loads a document
    // writes its own producer into it.
    const stripped = await splitIntoParts(doc, '1', { ...plain, stripMetadata: true });
    const written = await loadPdf(stripped[0]!.bytes);
    expect(written.getProducer()).toBeUndefined();
    expect(written.getCreator()).toBeUndefined();
  });

  it('AT-G01 carries what each part measured into the part, as the single file carries it', async () => {
    const doc = await documentWith([slot(0), slot(1), slot(2)], pagesWithHiddenNotes);

    // The proof runs for every part and can refuse it; what it measured must
    // not stay behind in the part, or the message is silent on three ways.
    const parts = await splitIntoParts(doc, '1,2,3');
    expect(parts.map((part) => part.name)).toEqual([
      'sample-part-1.pdf',
      'sample-part-2.pdf',
      'sample-part-3.pdf',
    ]);
    expect(parts.map((part) => part.hiddenAnnotations)).toEqual([1, 1, 0]);

    const extracted = await extractRange(doc, '1-2');
    expect(extracted?.hiddenAnnotations).toBe(2);
    const files = await splitIntoRanges(doc, '1,3');
    expect(files.map((file) => file.hiddenAnnotations)).toEqual([1, 0]);
  });
});
