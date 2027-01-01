/**
 * The words the Latin encodings cannot carry.
 *
 * The standard fonts of the format die on the first sign of a foreign
 * alphabet. An export of such ink used to die with them - these tests read
 * the exported words back with the engine that renders them, because a font
 * that is named in the file has to prove its letters.
 */
import { PDFBool, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { PdfError } from '../../src/pdf/document';
import {
  burned,
  carriesGlyphFile,
  filledForm,
  fontNames,
  marked,
  spokenText,
} from './inkSupport';
import { pageContent } from './support';

describe('the words a foreign alphabet writes', () => {
  it('AT-X37 carries the ink of Cyrillic and Greek into the file as words', async () => {
    const bytes = await burned('Привет Ωμέγα');
    expect(await spokenText(bytes)).toContain('Привет');
    expect(carriesGlyphFile(await PDFDocument.load(bytes))).toBe(true);
  });

  it('AT-T69 asks for the words of a signature layer whose strokes are empty lines', async () => {
    // The layer draws its text in the file, so its words are gated like any text.
    const bytes = await burned('Привет', { kind: 'signature', strokes: [[]] });
    expect(await spokenText(bytes)).toContain('Привет');
    expect(carriesGlyphFile(await PDFDocument.load(bytes))).toBe(true);
  });

  it('AT-X38 refuses a sign no carried face has, and names the sign', async () => {
    const refusal = await burned('Готово ✓').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    expect((refusal as PdfError).message).toContain('✓');
  });

  it('AT-X38 refuses a sign of an alphabet no face carries, and names it', async () => {
    const refusal = await burned('Готово न').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    expect((refusal as PdfError).message).toContain('न');
  });

  it('an export of Latin alone embeds no font at all', async () => {
    const bytes = await burned('Approved');
    expect(carriesGlyphFile(await PDFDocument.load(bytes))).toBe(false);
  });

  it('AT-X39 draws a form value of a foreign alphabet from the embedded font', async () => {
    const bytes = await filledForm({ 'invoice.recipient': 'Смирнов' });
    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getTextField('invoice.recipient').getText()).toBe('Смирнов');
    // A look that was drawn here leaves the file without the request for the
    // reader to draw it.
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBeUndefined();
    expect(carriesGlyphFile(written)).toBe(true);
  });
});

describe('the faces the export embeds', () => {
  it('AT-X51 a watermark of a foreign alphabet keeps its weight', async () => {
    const bytes = await marked({ text: 'Проверено' });
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('NotoSans-Bold'))).toBe(true);
    // The words stand in the file the engine reads, drawn by the face of
    // their weight.
    expect(await spokenText(bytes)).toContain('Проверено');
  });

  it('AT-X52 refuses a sign outside the cut of the faces, and names it', async () => {
    const refusal = await burned('Готово ἀ').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    expect((refusal as PdfError).message).toContain('ἀ');
  });

  it('AT-X53 a watermark of the Chinese alphabet is drawn with the Chinese face', async () => {
    const bytes = await marked({ text: '机密文件' });
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('NotoSansSC-Regular'))).toBe(true);
    // The words stand in the file the engine reads, drawn by the face of
    // their alphabet.
    expect(await spokenText(bytes)).toContain('机密文件');
  });

  it('AT-X54 a text of two alphabets is drawn with one face', async () => {
    const bytes = await burned('机密 Confidential');
    const spoken = await spokenText(bytes);
    expect(spoken).toContain('机密');
    expect(spoken).toContain('Confidential');
    // The Chinese face stands in the file: it is the face that carries every
    // sign of the line.
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('NotoSansSC-Regular'))).toBe(true);
    // One line is one text in the file, not two pieces side by side.
    expect(pageContent(written, 0).match(/Tj/g)?.length ?? 0).toBe(1);
  });

  it('AT-X55 a typed signature of a foreign alphabet keeps its slant', async () => {
    const bytes = await burned('Проверено', { kind: 'signature' });
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('NotoSans-Italic'))).toBe(true);
    expect(await spokenText(bytes)).toContain('Проверено');
  });

  it('AT-X56 a value of the Chinese alphabet keeps a look of its own', async () => {
    const bytes = await filledForm({ 'invoice.recipient': '机密 2026' });
    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getTextField('invoice.recipient').getText()).toBe('机密 2026');
    // A look that was drawn here leaves the file without the request for the
    // reader to draw it.
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBeUndefined();
    expect(fontNames(written).some((name) => name.includes('NotoSansSC-Regular'))).toBe(true);
  });

  it('AT-X57 refuses a sign of the Chinese alphabet outside the cut, and names it', async () => {
    const refusal = await burned('Готово の').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    expect((refusal as PdfError).message).toContain('の');
  });

  it('AT-X57 refuses a hanzi outside the cut of the Chinese face, and names it', async () => {
    const refusal = await burned('文件 龘').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    expect((refusal as PdfError).message).toContain('龘');
  });
});
