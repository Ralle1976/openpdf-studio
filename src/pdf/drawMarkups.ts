/**
 * Burns vector drawing markups and calibrated distance measurements onto exported PDF pages (Wave P4).
 */
import { rgb } from '@cantoo/pdf-lib';
import type { PDFPage } from '@cantoo/pdf-lib';

import { clampOpacity, parseHexColor } from '../core/color';
import { arrowHeadVertices, drawingBounds } from '../core/drawing';
import type { DrawingMark } from '../core/drawing';
import { userToDisplayed } from '../core/frame';
import type { PageBox } from '../core/frame';
import { formatMeasuredDistance } from '../core/measure';
import type { DistanceMeasurement } from '../core/measure';
import type { Point } from '../core/types';
import type { BurnSpace } from './burn';
import { carriedFor } from './faces';
import type { BurnFonts } from './faces';

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

/**
 * Draws every valid DrawingMark and DistanceMeasurement onto `page`.
 */
export function drawVectorMarkups(
  page: PDFPage,
  drawings: readonly DrawingMark[],
  measurements: readonly DistanceMeasurement[],
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
  space: BurnSpace,
): void {
  const fromUser = (point: Point): Point =>
    space === 'displayed' ? userToDisplayed(box, rotation, point) : point;

  for (const mark of drawings) {
    const color = rgb(...parseHexColor(mark.color));
    const opacity = clampOpacity(mark.opacity);
    const borderWidth = Math.max(0.5, Number.isFinite(mark.strokeWidth) ? mark.strokeWidth : 2);
    if (mark.kind === 'ink') {
      const path = mark.strokes
        .map((stroke) =>
          stroke
            .filter(isFinitePoint)
            .map((pt, idx) => {
              const p = fromUser(pt);
              return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`;
            })
            .join(' '),
        )
        .filter((segment) => segment.length > 0)
        .join(' ');
      if (path) {
        page.drawSvgPath(path, {
          x: 0,
          y: 0,
          borderColor: color,
          borderWidth,
          borderOpacity: opacity,
          borderLineCap: 1,
        });
      }
      continue;
    }

    if (!isFinitePoint(mark.start) || !isFinitePoint(mark.end)) continue;
    const p1 = fromUser(mark.start);
    const p2 = fromUser(mark.end);

    if (mark.kind === 'ellipse') {
      const rect = drawingBounds(p1, p2);
      if (rect.width < 1 || rect.height < 1) continue;
      page.drawEllipse({
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        xScale: rect.width / 2,
        yScale: rect.height / 2,
        borderColor: color,
        borderWidth,
        borderOpacity: opacity,
      });
      continue;
    }

    page.drawLine({ start: p1, end: p2, color, thickness: borderWidth, opacity });
    if (mark.kind === 'arrow') {
      const head = arrowHeadVertices(mark.start, mark.end, borderWidth);
      if (head) {
        const [a, tip, b] = head.map(fromUser) as [Point, Point, Point];
        page.drawLine({ start: a, end: tip, color, thickness: borderWidth, opacity });
        page.drawLine({ start: tip, end: b, color, thickness: borderWidth, opacity });
      }
    }
  }

  for (const item of measurements) {
    if (!isFinitePoint(item.start) || !isFinitePoint(item.end)) continue;
    const color = rgb(...parseHexColor(item.color));
    const p1 = fromUser(item.start);
    const p2 = fromUser(item.end);
    page.drawLine({ start: p1, end: p2, color, thickness: 1.5 });
    const label = formatMeasuredDistance(item.start, item.end, item.unit, item.scaleRatio).text;
    const carried = carriedFor(label, fonts, 'regular');
    page.drawText(label, {
      x: (p1.x + p2.x) / 2 + 4,
      y: (p1.y + p2.y) / 2 + 6,
      size: 9,
      font: carried?.font ?? fonts.regular,
      color,
    });
  }
}
