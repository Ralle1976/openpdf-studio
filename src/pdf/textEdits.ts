import { StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFFont, PDFPage } from '@cantoo/pdf-lib';

import { burnLines, lineHeight, textUp } from '../core/burn';
import { parseHexColor } from '../core/color';
import type { FaceWeight } from '../core/faces';
import { displayedRect, foldAngle, userToDisplayed } from '../core/frame';
import type { PageBox } from '../core/frame';
import { MAX_FONT_SIZE } from '../core/keptParse';
import type { Point, Rect, TextEdit, TextEditFamily } from '../core/types';
import { carriedFor } from './faces';
import type { BurnFonts } from './faces';
import { drawShaped } from './shapedInk';
import { needsUnicodeFont } from './unicodeFont';

export interface ExtraEditFonts {
  sansBoldOblique?: PDFFont;
  serifBold?: PDFFont;
  serifItalic?: PDFFont;
  serifBoldItalic?: PDFFont;
  monoBold?: PDFFont;
  monoOblique?: PDFFont;
  monoBoldOblique?: PDFFont;
}

export async function embedEditFonts(
  output: PDFDocument,
  edits: readonly TextEdit[],
): Promise<ExtraEditFonts> {
  const extra: ExtraEditFonts = {};
  const need = (family: TextEditFamily, bold: boolean, italic: boolean) =>
    edits.some((edit) => edit.fontFamily === family && edit.bold === bold && edit.italic === italic && !needsUnicodeFont(edit.text));

  if (need('sans', true, true)) extra.sansBoldOblique = await output.embedFont(StandardFonts.HelveticaBoldOblique);
  if (need('serif', true, false)) extra.serifBold = await output.embedFont(StandardFonts.TimesRomanBold);
  if (need('serif', false, true)) extra.serifItalic = await output.embedFont(StandardFonts.TimesRomanItalic);
  if (need('serif', true, true)) extra.serifBoldItalic = await output.embedFont(StandardFonts.TimesRomanBoldItalic);
  if (need('mono', true, false)) extra.monoBold = await output.embedFont(StandardFonts.CourierBold);
  if (need('mono', false, true)) extra.monoOblique = await output.embedFont(StandardFonts.CourierOblique);
  if (need('mono', true, true)) extra.monoBoldOblique = await output.embedFont(StandardFonts.CourierBoldOblique);
  return extra;
}

function standardFace(
  family: TextEditFamily,
  bold: boolean,
  italic: boolean,
  fonts: BurnFonts,
  extra: ExtraEditFonts,
): PDFFont {
  if (family === 'serif') {
    if (bold && italic && extra.serifBoldItalic) return extra.serifBoldItalic;
    if (bold && extra.serifBold) return extra.serifBold;
    if (italic && extra.serifItalic) return extra.serifItalic;
    return fonts.times ?? fonts.regular;
  }
  if (family === 'mono') {
    if (bold && italic && extra.monoBoldOblique) return extra.monoBoldOblique;
    if (bold && extra.monoBold) return extra.monoBold;
    if (italic && extra.monoOblique) return extra.monoOblique;
    return fonts.courier ?? fonts.regular;
  }
  if (bold && italic && extra.sansBoldOblique) return extra.sansBoldOblique;
  if (bold) return fonts.bold;
  if (italic) return fonts.oblique;
  return fonts.regular;
}

function weightOfEdit(edit: TextEdit): FaceWeight {
  if (edit.bold) return 'bold';
  if (edit.italic) return 'oblique';
  return 'regular';
}

function finiteRect(rect: Rect): boolean {
  return (
    [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
    Number.isFinite(rect.x + rect.width) &&
    Number.isFinite(rect.y + rect.height)
  );
}

function finitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

/**
 * Covers original glyph bounding boxes with background ink and paints crisp
 * replacement vector text for inline PDF text edits.
 */
export function drawTextEdits(
  page: PDFPage,
  edits: readonly TextEdit[],
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
  extra: ExtraEditFonts,
  space: 'user' | 'displayed',
): void {
  const fromUser = (point: Point): Point =>
    space === 'displayed' ? userToDisplayed(box, rotation, point) : point;

  for (const edit of edits) {
    if (
      !finiteRect(edit.rect) ||
      !finitePoint(edit.anchor) ||
      !Number.isFinite(edit.fontSize) ||
      edit.fontSize <= 0 ||
      edit.fontSize > MAX_FONT_SIZE ||
      !Number.isFinite(edit.angle)
    ) {
      continue;
    }

    const cover = space === 'displayed' ? displayedRect(box, rotation, edit.rect) : edit.rect;
    if (!finiteRect(cover)) continue;
    const bg = parseHexColor(edit.bgColor);
    const coverWidth = Math.max(1, cover.width + 1);
    const coverHeight = Math.max(1, cover.height + 1);
    if (!Number.isFinite(coverWidth) || !Number.isFinite(coverHeight)) continue;
    page.drawRectangle({
      x: cover.x - 0.5,
      y: cover.y - 0.5,
      width: coverWidth,
      height: coverHeight,
      color: rgb(...bg),
      opacity: 1,
    });

    const lines = burnLines(edit.text);
    if (lines.length === 0) continue;

    const baseAngle = foldAngle(edit.angle);
    const angle = space === 'displayed' ? foldAngle(baseAngle - rotation) : baseAngle;
    const anchor = fromUser(edit.anchor);
    if (!Number.isFinite(angle) || !finitePoint(anchor)) continue;
    const up = textUp(angle);
    const step = lineHeight(edit.fontSize);
    if (!finitePoint(up) || !Number.isFinite(step)) continue;
    const ink = parseHexColor(edit.color);
    const weight = weightOfEdit(edit);
    const baseFace = standardFace(edit.fontFamily, edit.bold, edit.italic, fonts, extra);

    lines.forEach((line, index) => {
      if (line.length === 0) return;
      const x = anchor.x - index * step * up.x;
      const y = anchor.y - index * step * up.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const carried = carriedFor(line, fonts, weight);
      if (carried?.shaper) {
        drawShaped(page, carried.shaper, line, {
          x,
          y,
          size: edit.fontSize,
          angle,
          color: ink,
          opacity: 1,
        });
        return;
      }
      page.drawText(line, {
        x,
        y,
        size: edit.fontSize,
        font: carried?.font ?? baseFace,
        color: rgb(...ink),
        rotate: degrees(angle),
        opacity: 1,
      });
    });
  }
}
