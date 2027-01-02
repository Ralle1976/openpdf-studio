/**
 * What an exported file carries that nothing in it points at.
 *
 * pdf-lib writes every object of its table into the file. What the export
 * copied and did not use stays in the table - the widget of a field that was
 * taken off the page, a page that a field led to - and the text of such a
 * page can be read out of the file. What nothing in the file points at is
 * taken out before the file is written.
 */
import { PDFDict, PDFDocument, PDFName, PDFStream, StandardFonts } from '@cantoo/pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';

import { attachAnnotations, buildAnnotation } from '../../src/pdf/annotation';
import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { sweepUnreachable } from '../../src/pdf/sweep';
import { openDocument } from '../engine';
import { decodedFile, dictionaries } from './objectModel';
import {
  annotationCount,
  annotations,
  exportPage,
  extractText,
  loadDocument,
  makeBurn,
  makeMarkup,
  streamContent,
} from './support';

const FIRST = 'FIRST PAGE ONLY';
const SECOND = 'SECOND PAGE ONLY';
const PAGE = PDFName.of('P');
const SUBTYPE = PDFName.of('Subtype');
const PAGE_BOX = { x: 0, y: 0, width: 600, height: 800 };

/** Two pages with their own text, and a radio group with a widget on each page. */
async function twoPagesWithGroup(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [first, second] = [doc.addPage([600, 800]), doc.addPage([600, 800])];
  first.drawText(FIRST, { x: 72, y: 700, size: 14, font });
  second.drawText(SECOND, { x: 72, y: 700, size: 14, font });
  const group = doc.getForm().createRadioGroup('plan');
  group.addOptionToPage('basic', first, { x: 50, y: 500, width: 20, height: 20 });
  group.addOptionToPage('pro', second, { x: 50, y: 500, width: 20, height: 20 });
  return doc.save();
}

/** The text pdf.js reads on a page. */
async function textOn(viewer: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const content = await (await viewer.getPage(pageNumber)).getTextContent();
  return content.items.map((item) => ('str' in item ? item.str : '')).join('');
}

/** The text drawn anywhere in the objects of a document, outside its page tree too. */
function drawnText(doc: PDFDocument): string {
  const texts: string[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFStream) texts.push(extractText(streamContent(object)));
  }
  return texts.join('');
}

/** pdf-lib writes text as hexadecimal digits, so that is the form a file is searched for. */
function hexOf(text: string): string {
  return Buffer.from(text, 'latin1').toString('hex').toUpperCase();
}

/** Every object of a document as text, in the order of its number. */
function described(doc: PDFDocument): string[] {
  return Array.from(doc.context.enumerateIndirectObjects()).map(
    ([ref, object]) => `${String(ref)} ${String(object)}`,
  );
}

/** The page objects in the table of a document, the ones outside its page tree included. */
function pagesInTable(doc: PDFDocument): number {
  return dictionaries(doc).filter((dict) => String(dict.get(PDFName.of('Type'))) === '/Page').length;
}

/** The widgets in the table of a document, on a page or only in a field. */
function widgetsInTable(doc: PDFDocument): PDFDict[] {
  return dictionaries(doc).filter((dict) => String(dict.get(SUBTYPE)) === '/Widget');
}

/** The objects of the fonts a page draws with. */
function fontsOf(doc: PDFDocument, pageIndex: number): string[] {
  const font = doc.getPages()[pageIndex]!.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict);
  return font ? font.values().map(String) : [];
}

describe('what nothing in the file points at', () => {
  it('AT-X20 takes the page that was not exported out of the file', async () => {
    const source = await loadPdf(await twoPagesWithGroup());
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);

    const out = await PDFDocument.load(bytes);
    // Something nothing points at, whether or not the export took its own out already.
    await out.copyPages(source, [1]);

    const before = described(out);
    const deleted = sweepUnreachable(out);
    const after = described(out);

    expect(deleted).toBeGreaterThan(0);
    // What stays was there before, and it is not changed.
    expect(after).toEqual(before.filter((entry) => after.includes(entry)));

    const swept = await out.save({ addDefaultPage: false });
    const again = await loadDocument(swept);
    // The radio group of page 1 has its other widget on page 2. The page that
    // widget named went with the copy, and with it the text of page 2.
    expect(drawnText(again)).toContain(FIRST);
    expect(drawnText(again)).not.toContain(SECOND);
    expect(decodedFile(swept).toUpperCase()).toContain(hexOf(FIRST));
    expect(decodedFile(swept).toUpperCase()).not.toContain(hexOf(SECOND));
    expect(pagesInTable(again)).toBe(1);
    // The page exported keeps its widget.
    expect(annotationCount(again, 0)).toBe(1);
    // Nothing is left to take out.
    expect(sweepUnreachable(again)).toBe(0);

    const viewer = await openDocument(swept);
    expect(viewer.numPages).toBe(1);
    expect(await textOn(viewer, 1)).toContain(FIRST);
    expect(await (await viewer.getPage(1)).getAnnotations()).toHaveLength(1);
  });

  it('AT-X20 keeps what two exported pages share, and the file opens as before', async () => {
    const source = await loadPdf(await twoPagesWithGroup());
    // The text of both burns is set in one font.
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [makeBurn({ id: 'first' })]),
        exportPage('a', 1, 0, [], [makeBurn({ id: 'second', pageId: 'page-1' })]),
      ],
    );

    const out = await PDFDocument.load(bytes);
    sweepUnreachable(out);
    const swept = await out.save({ addDefaultPage: false });
    const again = await loadDocument(swept);

    // What the pages name together stands named together in the file: the font
    // the source pages shared is carried once, and so are the fonts of the
    // burns, which the export embeds once for the whole file.
    const shared = fontsOf(again, 0).filter((ref) => fontsOf(again, 1).includes(ref));
    expect(shared).toEqual(fontsOf(again, 0));

    const viewer = await openDocument(swept);
    expect(viewer.numPages).toBe(2);
    expect(await textOn(viewer, 1)).toContain(FIRST);
    expect(await textOn(viewer, 2)).toContain(SECOND);
  });

  it('AT-X20 takes the page only off the annotations the page came with', async () => {
    const source = await loadPdf(await twoPagesWithGroup());
    const doc = await PDFDocument.create();
    const page = (await doc.copyPages(source, [0]))[0]!;

    // An annotation the workbench made names the page it lies on, rightly.
    const own = buildAnnotation(doc.context, makeMarkup(), 'markup-1', PAGE_BOX, 0, false)!;
    doc.context.lookup(own, PDFDict).set(PAGE, page.ref);
    doc.addPage(page);
    attachAnnotations(doc.context, page, [own]);

    // The widget of the page loses its page and the chain of its field. The
    // widget of the page that was not copied is led to by nothing from here
    // on: the sweep takes it, with its page pointer.
    expect(widgetsInTable(doc)).toHaveLength(2);
    const [widget] = annotations(doc, 0);
    expect(widget?.has(PAGE)).toBe(false);
    expect(widget?.has(PDFName.of('Parent'))).toBe(false);
    expect(annotations(doc, 0).map((annotation) => annotation.get(PAGE))).toEqual([undefined, page.ref]);
  });

  it('AT-X20 gives a page that came without annotations nothing to take off', async () => {
    // A redacted page is made anew for the export: it brings no annotation.
    const doc = await PDFDocument.create();
    const [bare, marked] = [doc.addPage([600, 800]), doc.addPage([600, 800])];
    const own = buildAnnotation(doc.context, makeMarkup(), 'markup-1', PAGE_BOX, 0, false);
    attachAnnotations(doc.context, bare, []);
    attachAnnotations(doc.context, marked, [own]);

    expect(annotationCount(doc, 0)).toBe(0);
    expect(annotationCount(doc, 1)).toBe(1);
    const viewer = await openDocument(await doc.save({ addDefaultPage: false }));
    expect(await (await viewer.getPage(1)).getAnnotations()).toHaveLength(0);
    expect(await (await viewer.getPage(2)).getAnnotations()).toHaveLength(1);
  });

  it('AT-X20 leaves a document that has nothing to take out as it is', async () => {
    const empty = await PDFDocument.create();
    expect(sweepUnreachable(empty)).toBe(0);
    const blank = await openDocument(await empty.save({ addDefaultPage: false }));
    expect(blank.numPages).toBe(0);

    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([600, 800]).drawText(FIRST, { x: 72, y: 700, size: 14, font });
    const before = described(doc);
    expect(sweepUnreachable(doc)).toBe(0);
    expect(described(doc)).toEqual(before);

    const viewer = await openDocument(await doc.save({ addDefaultPage: false }));
    expect(viewer.numPages).toBe(1);
    expect(await textOn(viewer, 1)).toContain(FIRST);
  });
});
