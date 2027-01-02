/**
 * The report of the word compare in its three forms (§11, Wave P6).
 *
 * Markdown marks a passage with the air of its kind, JSON carries the shape
 * of its schema with the similarity and the passages, and the PDF is opened
 * again with the engine of pdf.js: what it says must survive the round trip,
 * the umlauts with it.
 */
import { describe, expect, it } from 'vitest';

import type { Rect } from '../../src/core/types';
import type { WordDiffReport, WordPassage } from '../../src/core/wordDiff';
import { diffReportJson, diffReportMarkdown, diffReportPdf } from '../../src/pdf/diffReport';
import { diffWordsFor } from '../../src/ui/words';
import { openDocument } from '../engine';

const BOX: Rect = { x: 40, y: 700, width: 120, height: 12 };

function passage(kind: WordPassage['kind'], leftText: string, rightText: string): WordPassage {
  return {
    kind,
    leftText,
    rightText,
    leftRects: leftText.length > 0 ? [BOX] : [],
    rightRects: rightText.length > 0 ? [BOX] : [],
  };
}

const REPORT: WordDiffReport = {
  pages: [
    {
      pageIndex: 0,
      leftWords: 10,
      rightWords: 12,
      matched: 9,
      similarity: 0.8182,
      passages: [
        passage('added', '', 'frisch'),
        passage('removed', 'alt', ''),
        passage('changed', 'Größe ändern', 'Grösse ändern'),
      ],
    },
    {
      pageIndex: 1,
      leftWords: 0,
      rightWords: 3,
      matched: 0,
      similarity: 0,
      passages: [passage('added', '', 'nur rechts')],
    },
  ],
  similarity: 0.6,
  added: 2,
  removed: 1,
  changed: 1,
};

describe('the report of the word compare', () => {
  it('AT-Z03 marks every passage by its kind in the Markdown, one section per page', () => {
    const markdown = diffReportMarkdown(REPORT, 'vertrag-v1.pdf', 'vertrag-v2.pdf', diffWordsFor('en'));

    expect(markdown).toContain('# Word compare');
    expect(markdown).toContain('vertrag\\-v1\\.pdf compared with vertrag\\-v2\\.pdf');
    expect(markdown).toContain('Similarity 60 %');
    expect(markdown).toContain('## Page 1 — Similarity 82 %');
    expect(markdown).toContain('## Page 2 — Similarity 0 %');
    expect(markdown).toContain('- added: **frisch**');
    expect(markdown).toContain('- removed: ~~alt~~');
    expect(markdown).toContain('- changed: ~~Größe ändern~~ **Grösse ändern**');
    // A page only one side has is a passage of its own; no format drops it.
    expect(markdown).toContain('- added: **nur rechts**');
    expect(markdown.endsWith('\n')).toBe(true);
  });

  it('AT-T83 writes the passages and the names of the documents as words, whatever marks of the language they carry', () => {
    const report: WordDiffReport = {
      pages: [
        {
          pageIndex: 0,
          leftWords: 1,
          rightWords: 1,
          matched: 0,
          similarity: 0,
          passages: [
            passage('added', '', '**fett** [x](https://evil.example)'),
            passage('removed', '<img src=x onerror=1>\nnext', ''),
          ],
        },
      ],
      similarity: 0,
      added: 1,
      removed: 1,
      changed: 0,
    };

    const markdown = diffReportMarkdown(report, 'a_b.md', 'c|d.md', diffWordsFor('en'));

    expect(markdown).toContain('a\\_b\\.md compared with c\\|d\\.md');
    expect(markdown).toContain('- added: **\\*\\*fett\\*\\* \\[x\\]\\(https\\:\\/\\/evil\\.example\\)**');
    // A line break in a passage would end the line of the report; it is a space.
    expect(markdown).toContain('- removed: ~~\\<img src\\=x onerror\\=1\\> next~~');
    expect(markdown.split('\n').includes('next')).toBe(false);
  });

  it('AT-Z03 carries the version of its shape, the passages and the similarity in the JSON', () => {
    const raw = diffReportJson(REPORT, 'vertrag-v1.pdf', 'vertrag-v2.pdf');

    expect(raw.endsWith('\n')).toBe(true);
    expect(raw).toContain('\n  "schema"');

    const read = JSON.parse(raw);
    expect(read.schema).toBe('openpdf-studio.word-diff');
    expect(read.version).toBe(1);
    expect(read.left).toBe('vertrag-v1.pdf');
    expect(read.right).toBe('vertrag-v2.pdf');
    expect(read.similarity).toBe(0.6);
    expect(read.pages).toHaveLength(2);
    expect(read.pages[0]).toMatchObject({
      pageIndex: 0,
      leftWords: 10,
      rightWords: 12,
      matched: 9,
      similarity: 0.8182,
    });
    expect(read.pages[0].passages).toEqual([
      { kind: 'added', leftText: '', rightText: 'frisch' },
      { kind: 'removed', leftText: 'alt', rightText: '' },
      { kind: 'changed', leftText: 'Größe ändern', rightText: 'Grösse ändern' },
    ]);
    expect(read.pages[1].passages).toEqual([
      { kind: 'added', leftText: '', rightText: 'nur rechts' },
    ]);
  });

  it('AT-Z03 writes a PDF the engine opens, with the passages in German and the umlauts intact', async () => {
    const bytes = await diffReportPdf(REPORT, 'vertrag-v1.pdf', 'vertrag-v2.pdf', diffWordsFor('de'));

    const viewer = await openDocument(bytes);
    expect(viewer.numPages).toBeGreaterThanOrEqual(1);
    const text = (await (await viewer.getPage(1)).getTextContent()).items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');

    expect(text).toContain('Wortvergleich');
    expect(text).toContain('vertrag-v1.pdf im Vergleich mit vertrag-v2.pdf');
    expect(text).toContain('Ähnlichkeit 60 %');
    expect(text).toContain('Seite 1 — Ähnlichkeit 82 %');
    expect(text).toContain('hinzugefügt: frisch');
    expect(text).toContain('entfernt: alt');
    expect(text).toContain('geändert: Größe ändern > Grösse ändern');
    expect(text).toContain('hinzugefügt: nur rechts');
  });

  it('AT-Z03 marks every passage of the PDF in the colour of its sheet: crimson for what only the base has, teal for the revision', async () => {
    const bytes = await diffReportPdf(REPORT, 'vertrag-v1.pdf', 'vertrag-v2.pdf', diffWordsFor('en'));
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const viewer = await openDocument(bytes);
    /** The fill colours a page sets, in their order, and how many shapes it draws. */
    const paints = async (): Promise<{ colours: string[]; shapes: number }> => {
      const ops = await (await viewer.getPage(1)).getOperatorList();
      const colours = ops.argsArray
        .filter((_, index) => ops.fnArray[index] === OPS.setFillRGBColor)
        .map((args) => String(args[0]));
      return { colours, shapes: ops.fnArray.filter((fn) => fn === OPS.constructPath).length };
    };

    // A report draws no shape but its marks, so the shapes are the passages and their colours the kinds:
    // two only the revision has, one only the base has, one both changed.
    const { colours, shapes } = await paints();
    expect(shapes).toBe(4);
    expect(colours.filter((colour) => colour === '#dc2626')).toHaveLength(1);
    expect(colours.filter((colour) => colour === '#0f9c8e')).toHaveLength(2);
  });
});
