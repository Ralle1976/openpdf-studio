import { describe, expect, it } from 'vitest';

import { PdfError, isPdfBytes, loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { fivePages, notAPdf, threePages, twoDocs } from '../fixtures';
import { encryptedPdf } from './encrypted';
import { openDocument as openWithEngine } from '../engine';
import {
  annotationNumber,
  annotationNumbers,
  annotationSubtype,
  annotationText,
  annotations,
  exportPage,
  loadDocument,
  makeMarkup,
  pageText,
} from './support';

/** A probe that says the reader opens the file with no password. */
const opens = (): Promise<boolean> => Promise.resolve(true);
/** A probe that says the reader refuses the file. */
const refuses = (): Promise<boolean> => Promise.resolve(false);
/** The reader of the workbench: true when it opens the bytes with no password. */
function readWithTheEngine(bytes: Uint8Array): Promise<boolean> {
  return openWithEngine(bytes).then(
    () => true,
    () => false,
  );
}

describe('structural export', () => {
  it('AT-X01 exports an unchanged document with three pages', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0), exportPage('a', 1), exportPage('a', 2)],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(3);
  });

  it('AT-X02 exports a document with one page removed', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0), exportPage('a', 2)],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(2);
    expect(pageText(exported, 0)).toContain('PAGE ONE');
    expect(pageText(exported, 1)).toContain('PAGE THREE');
    expect(pageText(exported, 0)).not.toContain('PAGE TWO');
    expect(pageText(exported, 1)).not.toContain('PAGE TWO');
  });

  it('AT-X03 exports pages in the requested order', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 2), exportPage('a', 0), exportPage('a', 1)],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(3);
    expect(pageText(exported, 0)).toContain('PAGE THREE');
    expect(pageText(exported, 1)).toContain('PAGE ONE');
    expect(pageText(exported, 2)).toContain('PAGE TWO');
  });

  it('AT-X04 applies the page rotation to the exported page', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0, 90), exportPage('a', 1), exportPage('a', 2)],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPages()[0]?.getRotation().angle).toBe(90);
    expect(exported.getPages()[1]?.getRotation().angle).toBe(0);
  });

  it('AT-X05 keeps the media box of every exported page', async () => {
    const source = await loadDocument(await fivePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [0, 1, 2, 3, 4].map((index) => exportPage('a', index)),
    );

    const exported = await loadDocument(bytes);
    const sizes = exported.getPages().map((page) => [page.getWidth(), page.getHeight()]);
    expect(sizes).toEqual([
      [100, 200],
      [300, 200],
      [500, 200],
      [700, 200],
      [900, 200],
    ]);
  });

  it('AT-X06 merges two documents into one output', async () => {
    const first = await loadDocument(await threePages());
    const second = await loadDocument(await twoDocs());
    const { bytes } = await exportPdf(
      [
        { docId: 'a', document: first },
        { docId: 'b', document: second },
      ],
      [
        exportPage('a', 0),
        exportPage('a', 1),
        exportPage('a', 2),
        exportPage('b', 0),
        exportPage('b', 1),
      ],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(5);
    expect(pageText(exported, 2)).toContain('PAGE THREE');
    expect(exported.getPages()[3]?.getWidth()).toBe(300);
    expect(exported.getPages()[4]?.getWidth()).toBe(300);
  });

  it('AT-X07 merges a page range of two documents', async () => {
    const first = await loadDocument(await threePages());
    const second = await loadDocument(await twoDocs());
    const { bytes } = await exportPdf(
      [
        { docId: 'a', document: first },
        { docId: 'b', document: second },
      ],
      [exportPage('a', 1), exportPage('a', 2), exportPage('b', 0)],
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(3);
    expect(pageText(exported, 0)).toContain('PAGE TWO');
    expect(pageText(exported, 1)).toContain('PAGE THREE');
    expect(exported.getPages()[2]?.getWidth()).toBe(300);
  });

  it('AT-X08 exports twice with the same page count and order', async () => {
    const source = await loadDocument(await threePages());
    const pages = [exportPage('a', 2), exportPage('a', 0), exportPage('a', 1)];

    const { bytes: first } = await exportPdf([{ docId: 'a', document: source }], pages);
    const { bytes: second } = await exportPdf([{ docId: 'a', document: source }], pages);

    const firstDoc = await loadDocument(first);
    const secondDoc = await loadDocument(second);
    expect(firstDoc.getPageCount()).toBe(secondDoc.getPageCount());
    for (let index = 0; index < firstDoc.getPageCount(); index += 1) {
      expect(pageText(firstDoc, index)).toBe(pageText(secondDoc, index));
    }
  });

  it('AT-X09 exports a highlight as a native annotation', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({ kind: 'highlight', color: '#f2c14e', rect: { x: 72, y: 700, width: 200, height: 24 } }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    expect(found).toHaveLength(1);
    expect(annotationSubtype(found[0]!)).toBe('Highlight');
    expect(annotationNumbers(found[0]!, 'Rect')).toEqual([72, 700, 272, 724]);
    expect(annotationNumbers(found[0]!, 'QuadPoints')).toHaveLength(8);
  });

  it('AT-X10 exports a note as a native annotation', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({
            kind: 'note',
            text: 'Check the wording of the first paragraph.',
            author: 'Reviewer',
            rect: { x: 72, y: 700, width: 24, height: 24 },
          }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    expect(found).toHaveLength(1);
    expect(annotationSubtype(found[0]!)).toBe('Text');
    expect(annotationText(found[0]!, 'Contents')).toContain(
      'Check the wording of the first paragraph.',
    );
    expect(annotationText(found[0]!, 'T')).toBe('Reviewer');
  });

  it('AT-X11 reloads the exported document without an error', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0), exportPage('a', 1), exportPage('a', 2)],
    );

    const reloaded = await loadPdf(bytes);
    expect(reloaded.getPageCount()).toBe(3);
  });

  it('writes a non empty PDF with a header', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0)],
    );

    expect(bytes.length).toBeGreaterThan(0);
    expect(new TextDecoder('latin1').decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(isPdfBytes(bytes)).toBe(true);
  });

  it('exports an empty selection as a valid PDF without pages', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], []);

    const exported = await loadDocument(bytes);
    expect(exported.getPageCount()).toBe(0);
  });
});

describe('error handling', () => {
  it('AT-E01 rejects bytes that are not a PDF', async () => {
    await expect(loadPdf(notAPdf())).rejects.toBeInstanceOf(PdfError);
    await expect(loadPdf(notAPdf())).rejects.toMatchObject({ code: 'not-a-pdf' });
  });

  it('AT-E02 rejects an encrypted PDF with a password request', async () => {
    const bytes = encryptedPdf('open-sesame', 'owner-key');
    await expect(loadPdf(bytes)).rejects.toBeInstanceOf(PdfError);
    await expect(loadPdf(bytes)).rejects.toMatchObject({ code: 'password-required' });
  });

  it('AT-E07 opens a file whose owner left the reading open, and tells it from one that asks for a password', async () => {
    // A file whose owner set restrictions but left the reading open: the empty
    // password opens it for the engine too, so the file comes in like any other.
    const restricted = encryptedPdf('', 'owner-key');
    const opened = await loadPdf(restricted, { probe: opens });
    expect(opened.getPageCount()).toBe(1);

    // A file that nobody can open without a password stays a password request.
    const locked = encryptedPdf('open-sesame', 'owner-key');
    await expect(loadPdf(locked, { probe: refuses })).rejects.toMatchObject({ code: 'password-required' });
  });

  it('AT-E07 opens the file the reader opens, and keeps its word for a file the engine cannot follow', async () => {
    // The reader of the workbench opens the restricted file with no password;
    // the empty password opens it for the engine too.
    const bytes = encryptedPdf('', 'owner-key');
    const opened = await loadPdf(bytes, { probe: readWithTheEngine });
    expect(opened.getPageCount()).toBe(1);

    // A file that the reader cannot open either stays a password request.
    const locked = encryptedPdf('open-different-sesame', 'owner-key');
    await expect(loadPdf(locked, { probe: readWithTheEngine })).rejects.toMatchObject({
      code: 'password-required',
    });
  });

  it('AT-E07 keeps the honest word for a file the reader opens and the engine cannot follow', async () => {
    // The reader names the file readable; the user entry of the file is
    // corrupted, so the empty password decrypts to nothing the engine accepts.
    const bytes = encryptedPdf('', 'owner-key');
    const text = Buffer.from(bytes).toString('latin1');
    const at = text.indexOf('/U <') + '/U <'.length;
    bytes[at] = (bytes[at] ?? 0) ^ 0xff;
    await expect(loadPdf(bytes, { probe: opens })).rejects.toMatchObject({ code: 'restricted' });
  });

  it('AT-E03 blocks an export whose source document is unknown', async () => {
    const source = await loadDocument(await threePages());
    await expect(
      exportPdf([{ docId: 'a', document: source }], [exportPage('missing', 0)]),
    ).rejects.toBeInstanceOf(PdfError);
    await expect(
      exportPdf([{ docId: 'a', document: source }], [exportPage('missing', 0)]),
    ).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('reports a broken PDF as corrupt', async () => {
    // Bytes with a header and no objects in them: the file names itself a PDF
    // and carries none of what a PDF needs.
    const broken = new TextEncoder().encode('%PDF-1.7\n%nothing follows\n');
    await expect(loadPdf(broken)).rejects.toBeInstanceOf(PdfError);
    await expect(loadPdf(broken)).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('recovers a file whose trailer was cut off', async () => {
    // The engine of the tree rebuilds the tail of a file a copy cut short: the
    // page the copy still carries in full stands, the trailer does not.
    const cut = (await threePages()).subarray(0, 400);
    const loaded = await loadDocument(cut);
    expect(loaded.getPageCount()).toBe(1);
  });
});

describe('annotation encoding', () => {
  it('encodes a strikeout without quads as a highlight', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({ kind: 'strikeout', rect: { x: 60, y: 300, width: 120, height: 18 } }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    expect(found).toHaveLength(1);
    expect(annotationSubtype(found[0]!)).toBe('Highlight');
    expect(annotationNumbers(found[0]!, 'QuadPoints')).toEqual([60, 300, 180, 300, 60, 318, 180, 318]);
  });

  it('keeps the quad points of a highlight', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({
            kind: 'highlight',
            quads: [
              { x1: 72, y1: 700, x2: 200, y2: 714 },
              { x1: 72, y1: 680, x2: 180, y2: 694 },
            ],
          }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    expect(annotationNumbers(found[0]!, 'QuadPoints')).toEqual([
      72, 700, 200, 700, 72, 714, 200, 714, 72, 680, 180, 680, 72, 694, 180, 694,
    ]);
    expect(annotationNumbers(found[0]!, 'Rect')).toEqual([72, 680, 200, 714]);
  });

  it('writes the colour and the opacity of a markup', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({ kind: 'highlight', color: '#ff8000', opacity: 0.5 }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    const color = annotationNumbers(found[0]!, 'C');
    expect(color[0]).toBeCloseTo(1);
    expect(color[1]).toBeCloseTo(0.5019607843, 5);
    expect(color[2]).toBeCloseTo(0);
    expect(annotationNumber(found[0]!, 'CA')).toBeCloseTo(0.5);
  });

  it('gives every annotation a unique name', async () => {
    const source = await loadDocument(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [
          makeMarkup({ id: 'same', kind: 'highlight' }),
          makeMarkup({ id: 'same', kind: 'box', rect: { x: 10, y: 10, width: 40, height: 40 } }),
        ]),
      ],
    );

    const exported = await loadDocument(bytes);
    const found = annotations(exported, 0);
    const names = found.map((annotation) => annotationText(annotation, 'NM'));
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    expect(annotationSubtype(found[1]!)).toBe('Square');
  });
});
