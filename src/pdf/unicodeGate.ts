/**
 * The gate of the ink: which faces an export needs, and which sign it
 * refuses.
 *
 * The ink of the workbench and the values of the form reach past the wall of
 * the Latin encodings the standard fonts know. The ink is asked strictly: a
 * line no carried face can draw refuses the export, so no page is written
 * with a hole where a word stood. The values of the form are asked softly: a
 * value whose sign no carried face has keeps its value and the reader draws
 * it (AT-I21).
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import type { PDFImage } from '@cantoo/pdf-lib';

import { weightFor } from '../core/faces';
import type { FaceFamily, FaceWeight } from '../core/faces';
import { formatMeasuredDistance } from '../core/measure';
import type { ExportPage } from '../core/types';
import { drawsWords } from './burn';
import { PdfError } from './document';
import { headerFooterTextsForExport } from './drawHeaderFooter';
import type { ExportOptions } from './export';
import { familiesOfText, needsUnicodeFont, unencodable } from './faces';
import type { UnicodeFont } from './unicodeFont';

/** The ink of the workbench that the export draws as text, with its weight. */
function inkTextsOf(
  pages: readonly ExportPage[],
  options: ExportOptions,
  images: ReadonlyMap<string, PDFImage>,
): { text: string; weight: FaceWeight }[] {
  const texts: { text: string; weight: FaceWeight }[] = [];
  for (const entry of pages) {
    for (const burn of entry.burns) {
      if (burn.kind === 'redaction') continue;
      // A signature that draws its image, its quick mark or its strokes draws
      // graphics, not words. One whose image is not in the file draws its
      // words, and they are asked about like every other word of the ink.
      if (!drawsWords(burn, images)) continue;
      const weight: FaceWeight =
        burn.kind === 'signature' && (burn.quickMark === 'date' || burn.fontPreset === 'architect-sans')
          ? 'regular'
          : weightOf(burn.kind);
      texts.push({ text: burn.text, weight });
      if (burn.subline) {
        texts.push({ text: burn.subline, weight: 'regular' });
      }
    }
    for (const edit of entry.textEdits ?? []) {
      const weight: FaceWeight = edit.bold ? 'bold' : edit.italic ? 'oblique' : 'regular';
      texts.push({ text: edit.text, weight });
    }
    for (const m of entry.measurements ?? []) {
      const text = formatMeasuredDistance(m.start, m.end, m.unit, m.scaleRatio).text;
      texts.push({ text, weight: 'regular' });
    }
  }
  if (options.headerFooter) {
    for (const text of headerFooterTextsForExport(
      options.headerFooter,
      pages.length,
      options.filename ?? 'document.pdf',
      options.dateText ?? '',
    )) {
      texts.push({ text, weight: 'regular' });
    }
  }
  if (options.watermark) {
    texts.push({ text: options.watermark.text, weight: 'bold' });
  }
  if (options.bates) {
    texts.push({ text: options.bates.prefix, weight: 'regular' });
    texts.push({ text: options.bates.footer, weight: 'regular' });
  }
  return texts.filter((entry) => entry.text.length > 0);
}

/**
 * The weight the ink of a layer is drawn with.
 *
 * A stamp and a watermark ask for the bold face, a typed signature for the
 * oblique one, everything else for the regular face.
 */
function weightOf(kind: string): FaceWeight {
  if (kind === 'stamp' || kind === 'watermark') return 'bold';
  if (kind === 'signature') return 'oblique';
  return 'regular';
}

/** The faces the export embeds, as the module of the faces hands them out. */
type PackedFaces = typeof import('./unicodeFont');

/**
 * The faces the export embeds, asked for when the export first needs one.
 *
 * They are the better part of what the workbench ships, and only an export
 * that draws a sign outside the standard fonts asks for them: so they travel
 * in a chunk of their own that the page does not name at its load, and the
 * first screen does not wait for it (`AT-U157`).
 */
async function packedFaces(): Promise<PackedFaces> {
  try {
    return await import('./unicodeFont');
  } catch {
    throw new PdfError('unsupported', 'The fonts of the export did not arrive. Loading the page anew mends it.');
  }
}

/**
 * The carried face a text asks for, at the weight its alphabet has.
 *
 * The families the signs reach past the standard font for are tried in the
 * order the signs stand: a line of two alphabets is drawn by the face that
 * carries both, and that is not always the family of its first sign.
 */
async function faceOfText(
  text: string,
  weight: FaceWeight,
  faces: PackedFaces,
): Promise<{ family: FaceFamily; weight: FaceWeight } | null> {
  for (const family of familiesOfText(text)) {
    const at = weightFor(family, weight);
    if (await faces.carriesInFamily(family, at, text)) return { family, weight: at };
  }
  return null;
}

/**
 * The Unicode font of an export, when the ink needs one.
 *
 * The gate runs before a page is written: the export embeds the faces once,
 * refuses a line no carried face can draw, and hands the faces to the
 * drawing, so every line picks the face it needs. The images of the
 * signatures are in `output` before the gate runs — a layer whose image is
 * not among them draws its words, and the gate asks about them (#158).
 */
export async function unicodeGate(
  output: PDFDocument,
  pages: readonly ExportPage[],
  options: ExportOptions,
  images: ReadonlyMap<string, PDFImage>,
): Promise<UnicodeFont | null> {
  const ink = inkTextsOf(pages, options, images);
  const values = Object.values(options.formValues ?? {}).flatMap((fields) =>
    Object.values(fields),
  );

  // The values of the form ask for their faces softly: a value whose sign no
  // face carries keeps its value and the reader draws it.
  const valueTexts = values
    .filter((value) => needsUnicodeFont(value))
    .map((value) => ({ text: value, weight: 'regular' as FaceWeight }));

  // The faces are asked for when the export first needs one: an export whose
  // ink stays inside the standard fonts never loads them.
  if (!options.pdfa && !ink.some(({ text }) => needsUnicodeFont(text)) && valueTexts.length === 0) return null;

  const faces = await packedFaces();
  const asked = new Map<string, { family: FaceFamily; weight: FaceWeight }>();
  if (options.pdfa) {
    // PDF/A prohibits unembedded Standard 14 fonts: embed Noto Sans weights unconditionally.
    asked.set('latin/regular', { family: 'latin', weight: 'regular' });
    asked.set('latin/bold', { family: 'latin', weight: 'bold' });
    asked.set('latin/oblique', { family: 'latin', weight: 'oblique' });
  }
  for (const { text, weight } of [...ink, ...valueTexts]) {
    const face = await faceOfText(text, weight, faces);
    if (!face) continue;
    asked.set(`${face.family}/${face.weight}`, face);
  }

  const unicode = asked.size === 0 ? null : await faces.embedUnicodeFont(output, [...asked.values()]);

  // The ink is asked strictly: a line no carried face can draw refuses the
  // export before a page is written. The sign is named by the face of the
  // alphabet the signs ask for, so the refusal says which sign to mend.
  for (const { text, weight } of ink) {
    if (!needsUnicodeFont(text)) continue;
    const families = familiesOfText(text);
    const carried = unicode
      ? families
          .map((family) => unicode.face(family, weightFor(family, weight)))
          .filter((face) => face !== null)
      : [];
    if (unicode && carried.some((face) => unicode.carries(face, text))) continue;

    let miss: string | null = null;
    for (const family of families) {
      miss = await faces.firstMissInFamily(family, weightFor(family, weight), text);
      if (miss) break;
    }
    miss ??= unencodable(text)[0]!;
    throw new PdfError(
      'unsupported',
      'The ink of the export carries a sign the fonts of the export cannot draw: "' +
        miss +
        '" (U+' +
        miss.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0') +
        ').',
    );
  }

  return unicode;
}
