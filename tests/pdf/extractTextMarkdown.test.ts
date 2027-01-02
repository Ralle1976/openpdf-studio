/**
 * The words of a document in a Markdown file (#173).
 *
 * Markdown is a markup: a line of a document that begins with a hash, an
 * exclamation mark or a bracket would become a heading, an image or a link
 * in the file that leaves the machine — and a line in angle brackets would
 * become what a reader of HTML makes of it. The export writes the words of
 * the document as words: every sign of the language is taken out of them.
 */
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { extractDocumentText } from '../../src/pdf/extractText';
import { openDocument } from '../engine';

/** Lines that would change what a Markdown reader makes of the file. */
const HOSTILE = [
  '# Injected heading',
  '![tracking](https://evil.example/pixel.png)',
  '<script>alert(1)</script>',
  '**bold** and ~~struck~~',
  '[ref]: https://evil.example',
  '- a list of the file',
  '> a quote of the file',
  '|a|b|',
];

/** The same lines, every sign of the language written with a backslash in front. */
const ESCAPED = [
  '\\# Injected heading',
  '\\!\\[tracking\\]\\(https\\:\\/\\/evil\\.example\\/pixel\\.png\\)',
  '\\<script\\>alert\\(1\\)\\<\\/script\\>',
  '\\*\\*bold\\*\\* and \\~\\~struck\\~\\~',
  '\\[ref\\]\\: https\\:\\/\\/evil\\.example',
  '\\- a list of the file',
  '\\> a quote of the file',
  '\\|a\\|b\\|',
];

async function hostilePage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  HOSTILE.forEach((line, index) => page.drawText(line, { x: 72, y: 760 - index * 20, size: 12, font }));
  return doc.save();
}

describe('the text of a document as Markdown', () => {
  it('AT-T82 writes every line of the document as words, whatever marks of the language it carries', async () => {
    const viewer = await openDocument(await hostilePage());

    const md = await extractDocumentText(viewer, [{ sourceIndex: 0 }], 'md', '# Notes');
    await viewer.loadingTask.destroy();

    const lines = md.split('\n');
    for (const [index, line] of ESCAPED.entries()) {
      expect(lines).toContain(line);
      expect(lines).not.toContain(HOSTILE[index]);
    }
    expect(lines).toContain('# \\# Notes');
  });

  it('leaves the words of the document as they are in the plain text: the control', async () => {
    const viewer = await openDocument(await hostilePage());

    const txt = await extractDocumentText(viewer, [{ sourceIndex: 0 }], 'txt');
    await viewer.loadingTask.destroy();

    const lines = txt.split('\n');
    for (const line of HOSTILE) expect(lines).toContain(line);
  });
});
