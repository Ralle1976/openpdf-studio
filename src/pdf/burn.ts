/**
 * Burning ink into a page.
 *
 * The drawing rules of the workbench and the drawing rules of the export have
 * to agree down to the last point, so both use the same geometry: a layer
 * keeps its placement in PDF user space and the direction of its text as an
 * angle in the same space.
 *
 * A page that keeps its `/Rotate` entry is drawn in user space. A page that
 * was flattened for a redaction carries the displayed sheet instead, so the
 * same layer is drawn in displayed space there.
 */
import { degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFFont, PDFImage, PDFPage } from '@cantoo/pdf-lib';

import { burnLines, centredBaseline, lineHeight, textAnchor, textUp } from '../core/burn';
import { clampOpacity, parseHexColor } from '../core/color';
import type { FaceWeight } from '../core/faces';
import { displayedRect, displayedToUser, foldAngle, userToDisplayed } from '../core/frame';
import type { PageBox } from '../core/frame';
import { MAX_FONT_SIZE } from '../core/keptParse';
import type { BurnLayer, Point, Rect } from '../core/types';
import { corners, drawPolygon, drawStrokes } from './burnShapes';
import { carriedFor, widthOfText } from './faces';
import type { BurnFonts } from './faces';
import { drawShaped } from './shapedInk';

/** The space a layer is drawn in. */
export type BurnSpace = 'user' | 'displayed';

/**
 * Burns every layer of a page into it.
 *
 * A layer with a number that is not one is left out: pdf-lib would write the
 * word `NaN` or `Infinity`, or stop at it. The other layers of the page are
 * burned all the same.
 */
export function drawBurns(
  page: PDFPage,
  burns: readonly BurnLayer[],
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
  space: BurnSpace,
  images?: ReadonlyMap<string, PDFImage>,
): void {
  /** Displayed space into the space the layer is drawn in. */
  const fromCanonical = (point: Point): Point =>
    space === 'displayed' ? point : displayedToUser(box, rotation, point);

  /** User space into the space the layer is drawn in. */
  const fromUser = (point: Point): Point =>
    space === 'displayed' ? userToDisplayed(box, rotation, point) : point;

  for (const layer of burns) {
    if (!isFiniteBurn(layer)) continue;
    // The engine stops at an opacity outside 0 … 1 or an angle whose conversion
    // overflows into NaN: fold the angle and clamp the opacity before drawing.
    const opacity = clampOpacity(layer.opacity);
    const safeAngle = foldAngle(layer.angle);
    if (!Number.isFinite(safeAngle)) continue;
    const burn =
      opacity === layer.opacity && safeAngle === layer.angle
        ? layer
        : { ...layer, opacity, angle: safeAngle };

    const canonical = displayedRect(box, rotation, burn.rect);
    if (!isFiniteRect(canonical)) continue;
    const canonicalAngle = foldAngle(burn.angle - rotation);
    const angle = space === 'displayed' ? canonicalAngle : burn.angle;

    switch (burn.kind) {
      case 'text':
        drawText(
          page,
          burn,
          fromUser(textAnchor(burn.rect, burn.angle, burn.fontSize)),
          angle,
          fonts,
          'regular',
        );
        break;

      case 'stamp': {
        const strokeColor = parseHexColor(burn.color);
        drawPolygon(page, corners(canonical).map(fromCanonical), {
          stroke: strokeColor,
          lineWidth: 1.8,
        });
        const gap = Math.min(3.5, Math.min(canonical.width, canonical.height) * 0.14);
        if (canonical.width > 16 && canonical.height > 14 && gap >= 1) {
          drawPolygon(
            page,
            corners({
              x: canonical.x + gap,
              y: canonical.y + gap,
              width: canonical.width - gap * 2,
              height: canonical.height - gap * 2,
            }).map(fromCanonical),
            { stroke: strokeColor, lineWidth: 0.75 },
          );
        }
        drawStampText(page, burn, canonical, canonicalAngle, angle, fromCanonical, fonts);
        break;
      }

      case 'watermark':
        drawCentred(page, burn, pageRect(box, rotation), canonicalAngle, angle, fromCanonical, fonts, 'bold');
        break;

      case 'signature': {
        const embeddedImage = burn.imageDataUrl ? images?.get(burn.imageDataUrl) : undefined;
        if (embeddedImage) {
          const origin = fromCanonical({ x: canonical.x, y: canonical.y });
          if (!isFinitePoint(origin)) break;
          page.drawImage(embeddedImage, {
            x: origin.x,
            y: origin.y,
            width: canonical.width,
            height: canonical.height,
            rotate: degrees(angle),
            opacity: burn.opacity,
          });
        } else if (burn.quickMark === 'dot') {
          const center = fromCanonical({
            x: canonical.x + canonical.width / 2,
            y: canonical.y + canonical.height / 2,
          });
          const size = Math.max(2, Math.min(canonical.width, canonical.height) * 0.35);
          if (!isFinitePoint(center) || !Number.isFinite(size)) break;
          page.drawCircle({
            x: center.x,
            y: center.y,
            size,
            color: rgb(...parseHexColor(burn.color)),
            opacity: burn.opacity,
          });
        } else if (burn.quickMark === 'circle') {
          const center = fromCanonical({
            x: canonical.x + canonical.width / 2,
            y: canonical.y + canonical.height / 2,
          });
          const swapped = space === 'user' && (rotation === 90 || rotation === 270);
          const xScale = Math.max(2, (swapped ? canonical.height : canonical.width) / 2 - 1);
          const yScale = Math.max(2, (swapped ? canonical.width : canonical.height) / 2 - 1);
          if (!isFinitePoint(center) || !Number.isFinite(xScale) || !Number.isFinite(yScale)) break;
          page.drawEllipse({
            x: center.x,
            y: center.y,
            xScale,
            yScale,
            borderColor: rgb(...parseHexColor(burn.color)),
            borderWidth: Math.max(0.8, Math.min(8, burn.strokeWidth ?? 2)),
            borderOpacity: burn.opacity,
          });
        } else if (burn.strokes.length > 0) {
          if (burn.strokeWidth !== undefined || burn.opacity < 1) {
            drawStyledStrokes(page, burn.strokes, fromUser, burn.color, burn.strokeWidth ?? 1.4, burn.opacity);
          } else {
            drawStrokes(page, burn.strokes, fromUser, burn.color);
          }
        } else {
          const weight: FaceWeight = burn.quickMark === 'date' || burn.fontPreset === 'architect-sans'
            ? 'regular'
            : 'oblique';
          const fallbackFont =
            burn.fontPreset === 'fine-nib' || burn.fontPreset === 'editorial-serif'
              ? fonts.times
              : undefined;
          drawText(
            page,
            burn,
            fromUser(textAnchor(burn.rect, burn.angle, burn.fontSize)),
            angle,
            fonts,
            weight,
            fallbackFont,
          );
        }
        break;
      }

      case 'redaction':
        // A redaction is opaque by definition: anything less would leave the
        // ink below it readable.
        drawPolygon(page, corners(canonical).map(fromCanonical), { fill: [0, 0, 0] });
        break;
    }
  }
}

/**
 * Whether a layer draws something in the file.
 *
 * The export draws a signature from its image, from the dot or the circle of a
 * quick mark, from its strokes or from its text — in that order, and it leaves
 * a layer out whose numbers are not all numbers. A layer that carries none of
 * them stands in the workbench and draws nothing in the file, and the export
 * names it.
 */
export function drawsInk(burn: BurnLayer, images?: ReadonlyMap<string, PDFImage>): boolean {
  if (burn.kind !== 'signature') return true;
  if (!isFiniteBurn(burn)) return false;
  if (burn.imageDataUrl && images?.has(burn.imageDataUrl)) return true;
  if (burn.quickMark === 'dot' || burn.quickMark === 'circle') return true;
  if (burn.strokes.length > 0) return true;
  return burn.text.trim().length > 0;
}

/**
 * Whether a layer draws its words in the file.
 *
 * The export draws a signature from its image, from the dot or the circle of
 * a quick mark, from its strokes or from its text — in that order. The words
 * are reached when nothing before them stands: a signature whose image is not
 * in the file draws its words. The gate of the ink asks this before it leaves
 * the text of a layer out, so the words it asks about are the words the file
 * draws (#158).
 */
export function drawsWords(burn: BurnLayer, images?: ReadonlyMap<string, PDFImage>): boolean {
  if (burn.kind !== 'signature') return true;
  if (burn.imageDataUrl && images?.has(burn.imageDataUrl)) return false;
  if (burn.quickMark === 'dot' || burn.quickMark === 'circle') return false;
  return burn.strokes.length === 0;
}

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function isFiniteRect(rect: Rect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    Number.isFinite(rect.x + rect.width) &&
    Number.isFinite(rect.y + rect.height)
  );
}

/**
 * Whether every number a layer is placed by is finite and its derived geometry
 * stays within IEEE-754 bounds: its rectangle corners, its angle, its font
 * size, its opacity, and the points of its strokes.
 *
 * Exported so that the export can report a layer it had to leave out.
 */
export function isFiniteBurn(burn: BurnLayer): boolean {
  if (!isFiniteRect(burn.rect)) return false;
  if (!Number.isFinite(burn.fontSize) || burn.fontSize <= 0 || burn.fontSize > MAX_FONT_SIZE) {
    return false;
  }
  const numbers = [burn.angle, burn.opacity, lineHeight(burn.fontSize)];
  if (burn.strokeWidth !== undefined) numbers.push(burn.strokeWidth);
  if (burn.aspectRatio !== undefined) numbers.push(burn.aspectRatio);
  for (const stroke of burn.strokes) {
    for (const point of stroke) numbers.push(point.x, point.y);
  }
  return numbers.every(Number.isFinite);
}

function drawStyledStrokes(
  page: PDFPage,
  strokes: readonly Point[][],
  fromUser: (point: Point) => Point,
  color: string,
  strokeWidth: number,
  opacity: number,
): void {
  const path = strokes
    .map((stroke) => {
      const mapped = stroke.map(fromUser);
      if (!mapped.every(isFinitePoint)) return '';
      return mapped
        .map((drawn, index) => `${index === 0 ? 'M' : 'L'} ${drawn.x.toFixed(3)} ${(-drawn.y).toFixed(3)}`)
        .join(' ');
    })
    .filter((segment) => segment.length > 0)
    .join(' ');

  if (path.length === 0) return;
  page.drawSvgPath(path, {
    x: 0,
    y: 0,
    borderColor: rgb(...parseHexColor(color)),
    borderWidth: Math.max(0.8, Math.min(8, strokeWidth)),
    borderLineCap: 1,
    borderOpacity: opacity,
  });
}

/**
 * The whole sheet in displayed space.
 */
function pageRect(box: PageBox, rotation: number): Rect {
  const points = corners(box).map((corner) => userToDisplayed(box, rotation, corner));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

/**
 * Draws a text block that starts at a baseline.
 *
 * Each line is drawn with the face it carries — the standard font of the
 * weight, or the face of the alphabet the line reaches past it. A line whose
 * face shapes its letters is written by that shaper, glyph by glyph, because
 * no run of the format draws a letter whose shape depends on its neighbours.
 * The lines below stand where they stood before.
 */
function drawText(
  page: PDFPage,
  burn: BurnLayer,
  anchor: Point,
  angle: number,
  fonts: BurnFonts,
  weight: FaceWeight,
  fallbackFont?: PDFFont,
): void {
  const lines = burnLines(burn.text);
  if (lines.length === 0 || !isFinitePoint(anchor)) return;

  const safeAngle = foldAngle(angle);
  const up = textUp(safeAngle);
  const step = lineHeight(burn.fontSize);
  if (!Number.isFinite(safeAngle) || !isFinitePoint(up) || !Number.isFinite(step)) return;
  const color = parseHexColor(burn.color);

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
        size: burn.fontSize,
        angle: safeAngle,
        color,
        opacity: burn.opacity,
      });
      return;
    }
    page.drawText(line, {
      x,
      y,
      size: burn.fontSize,
      font: carried?.font ?? fallbackFont ?? fonts[weight],
      color: rgb(...color),
      rotate: degrees(safeAngle),
      opacity: burn.opacity,
    });
  });
}

/**
 * Draws a text block that sits in the middle of a rectangle.
 *
 * The layout is worked out in displayed space, because that is the frame the
 * rectangle was drawn in; the result is then mapped into the space of the
 * page. The width is measured with the faces the text will draw with, so the
 * layer sits in the middle of the place its faces say it does.
 */
function drawCentred(
  page: PDFPage,
  burn: BurnLayer,
  area: Rect,
  canonicalAngle: number,
  angle: number,
  fromCanonical: (point: Point) => Point,
  fonts: BurnFonts,
  weight: FaceWeight,
): void {
  const lines = burnLines(burn.text);
  if (lines.length === 0 || !isFiniteRect(area)) return;

  const width = widthOfText(lines[0] ?? '', fonts, weight, burn.fontSize);
  if (!Number.isFinite(width)) return;
  const anchor = fromCanonical(
    centredBaseline(area, canonicalAngle, width, burn.fontSize, lines.length),
  );
  if (!isFinitePoint(anchor)) return;

  drawText(page, { ...burn, text: lines.join('\n') }, anchor, angle, fonts, weight);
}

function fitFontSize(
  text: string,
  desired: number,
  maxWidth: number,
  fonts: BurnFonts,
  weight: FaceWeight,
  minSize: number,
): number {
  const lines = burnLines(text);
  const widest = Math.max(1, ...lines.map((line) => widthOfText(line, fonts, weight, desired)));
  if (widest <= maxWidth) return desired;
  return Math.max(minSize, Math.floor(((desired * maxWidth) / widest) * 10) / 10);
}

function drawStampText(
  page: PDFPage,
  burn: BurnLayer,
  canonical: Rect,
  canonicalAngle: number,
  angle: number,
  fromCanonical: (point: Point) => Point,
  fonts: BurnFonts,
): void {
  const innerWidth = Math.max(20, canonical.width - 14);
  const sub = burn.subline?.trim() ?? '';
  if (!sub) {
    const fitted = fitFontSize(
      burn.text,
      Math.min(burn.fontSize, Math.max(8, canonical.height * 0.56)),
      innerWidth,
      fonts,
      'bold',
      7,
    );
    drawCentred(page, { ...burn, fontSize: fitted }, canonical, canonicalAngle, angle, fromCanonical, fonts, 'bold');
    return;
  }

  const maxTitleHeight = Math.max(8, canonical.height * 0.36);
  const titleSize = fitFontSize(
    burn.text,
    Math.min(burn.fontSize, maxTitleHeight),
    innerWidth,
    fonts,
    'bold',
    7,
  );
  const subSize = fitFontSize(
    sub,
    Math.max(6.5, Math.min(titleSize * 0.56, 11)),
    innerWidth,
    fonts,
    'regular',
    6,
  );
  const up = textUp(canonicalAngle);
  const titleShift = subSize * 0.65;
  const subShift = -(titleSize * 0.65);

  drawCentred(
    page,
    { ...burn, fontSize: titleSize },
    { ...canonical, x: canonical.x + up.x * titleShift, y: canonical.y + up.y * titleShift },
    canonicalAngle,
    angle,
    fromCanonical,
    fonts,
    'bold',
  );
  drawCentred(
    page,
    { ...burn, text: sub, fontSize: subSize },
    { ...canonical, x: canonical.x + up.x * subShift, y: canonical.y + up.y * subShift },
    canonicalAngle,
    angle,
    fromCanonical,
    fonts,
    'regular',
  );
}
