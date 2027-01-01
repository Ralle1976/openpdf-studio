/**
 * The pages a written file names.
 *
 * A jump names the page it leads to, and the engine copies what a copied page
 * names: behind the destination of a link stood a second copy of that page as
 * it was in its document, outside the pages of the file — with the words a
 * redaction took off the written page, or with the text of a page that was
 * not exported at all. Every test here writes a jump one of the ways a file
 * writes it, exports, and reads what the file carries: the jump leads to the
 * page the file carries or to none, and no second copy is in the file.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import type { PDFPage } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { action, addLink, goTo, place } from './actionFixtures';
import { decodedFile, dictionaries } from './objectModel';
import { exportPage, loadDocument, makeBurn } from './support';

const FIRST = 'FIRST PAGE ONLY';
const SECOND = 'SECOND PAGE ONLY';

/** The ways a file writes a jump from its first page to its second. */
const WAYS: Record<string, (first: PDFPage, second: PDFPage) => void> = {
  'a destination written as an array': (first, second) =>
    addLink(first, { A: goTo(first.doc.context, top(second)) }),
  'a destination written as a dictionary': (first, second) =>
    addLink(first, { A: goTo(first.doc.context, place(first.doc.context, second.ref)) }),
  'the destination of the link itself': (first, second) => addLink(first, { Dest: top(second) }),
  'a jump behind a chain': (first, second) => {
    const { context } = first.doc;
    const next = goTo(context, top(second));
    addLink(first, { A: action(context, 'URI', { URI: PDFString.of('https://example.org/help'), Next: next }) });
  },
  'a jump of the page itself, when it closes': (first, second) => {
    const { context } = first.doc;
    first.node.set(PDFName.of('AA'), context.obj({ C: goTo(context, top(second)) }));
  },
};

/** The top of a page, as a destination names it. */
function top(page: PDFPage): (PDFRef | PDFName | PDFNumber)[] {
  return [page.ref, PDFName.of('XYZ'), PDFNumber.of(0), PDFNumber.of(700), PDFNumber.of(0)];
}

/** Two pages with words of their own; `link` writes what leads from one to the other. */
async function twoPages(link: (first: PDFPage, second: PDFPage) => void) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [first, second] = [doc.addPage([600, 800]), doc.addPage([600, 800])];
  // The words stand away from the link, so a box over them takes no link with it.
  first.drawText(FIRST, { x: 72, y: 400, size: 14, font });
  second.drawText(SECOND, { x: 72, y: 400, size: 14, font });
  link(first, second);
  return loadPdf(await doc.save());
}

/** A redaction over the words of a page. */
function overTheWords(page: number) {
  return makeBurn({ id: `box-${page}`, kind: 'redaction', pageId: `page-${page}`, rect: { x: 60, y: 390, width: 300, height: 30 } });
}

/** Whether a file carries a text: pdf-lib writes text as hexadecimal digits, a producer may write it plain. */
function carries(bytes: Uint8Array, text: string): boolean {
  const file = decodedFile(bytes);
  return file.includes(text) || file.toUpperCase().includes(Buffer.from(text, 'latin1').toString('hex').toUpperCase());
}

/** The page objects in the table of a document, the ones outside its page tree included. */
function pagesInTable(doc: PDFDocument): number {
  return dictionaries(doc).filter((dict) => String(dict.get(PDFName.of('Type'))) === '/Page').length;
}

/** What every jump and every destination of a link in a document names as its page. */
function namedPages(doc: PDFDocument): string[] {
  const { context } = doc;
  const pageOf = (destination: unknown): string | null => {
    const resolved = destination instanceof PDFRef ? context.lookup(destination) : destination;
    if (resolved instanceof PDFArray) return String(resolved.get(0));
    // A dictionary whose page was taken out names none, the way an array with a null in its place does.
    if (resolved instanceof PDFDict) return String(resolved.get(PDFName.of('P')) ?? null);
    return null;
  };
  const named: string[] = [];
  for (const dict of dictionaries(doc)) {
    if (String(dict.get(PDFName.of('S'))) === '/GoTo') named.push(pageOf(dict.get(PDFName.of('D'))) ?? 'none');
    if (dict.has(PDFName.of('Dest'))) named.push(pageOf(dict.get(PDFName.of('Dest'))) ?? 'none');
  }
  return named;
}

describe('the page a jump names', () => {
  it.each(Object.entries(WAYS))(
    'AT-X106 %s to a page that is not exported carries nothing of that page, and the export says so',
    async (_way, link) => {
      const source = await twoPages(link);

      const { bytes, losses } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);

      // The detector is awake: the words of the exported page are found the same way.
      expect(carries(bytes, FIRST)).toBe(true);
      expect(carries(bytes, SECOND)).toBe(false);
      const out = await loadDocument(bytes);
      expect(pagesInTable(out)).toBe(1);
      // The jump stays where it was written and names no page: it is written without its target.
      expect(namedPages(out)).toEqual(['null']);
      expect(losses).toContain('links-to-pages');
    },
  );

  it.each(Object.entries(WAYS))(
    'AT-X106 %s to a page that carries a redaction leads to the written page, and the words under the box are in no copy',
    async (_way, link) => {
      const source = await twoPages(link);

      const { bytes, losses } = await exportPdf(
        [{ docId: 'a', document: source }],
        [exportPage('a', 0), exportPage('a', 1, 0, [], [overTheWords(1)])],
      );

      expect(carries(bytes, FIRST)).toBe(true);
      expect(carries(bytes, SECOND)).toBe(false);
      const out = await loadDocument(bytes);
      expect(pagesInTable(out)).toBe(2);
      expect(namedPages(out)).toEqual([String(out.getPages()[1]!.ref)]);
      expect(losses).not.toContain('links-to-pages');
    },
  );

  it('AT-X106 a page the rail holds twice is led to by its first sheet', async () => {
    const source = await twoPages(WAYS['a destination written as an array']!);

    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0), exportPage('a', 1), exportPage('a', 1)],
    );

    const out = await loadDocument(bytes);
    expect(pagesInTable(out)).toBe(3);
    expect(namedPages(out)).toEqual([String(out.getPages()[1]!.ref)]);
  });

  it('AT-X106 a link to the page it stands on keeps no copy of the words a redaction took off that page', async () => {
    const source = await twoPages((first) => addLink(first, { A: goTo(first.doc.context, top(first)) }));

    const { bytes, losses } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0, 0, [], [overTheWords(0)])],
    );

    expect(carries(bytes, FIRST)).toBe(false);
    const out = await loadDocument(bytes);
    expect(pagesInTable(out)).toBe(1);
    // The page was cut in a copy of its own, and the link named the page before the cut: it is written without its target.
    expect(namedPages(out)).toEqual(['null']);
    expect(losses).toContain('links-to-pages');
  });
});
