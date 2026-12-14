import type { PDFPage } from '@cantoo/pdf-lib';

import type { PageBox } from '../core/frame';
import type { BurnLayer } from '../core/types';

/** The crop box is the frame the export draws in. */
export function pageBox(page: PDFPage): PageBox {
  const box = page.getCropBox();
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

/** Numbers run over the stamped pages in output order. */
export function batesOffsetsOf(total: number, stamped: readonly number[]): Map<number, number> {
  const offsets = new Map<number, number>();
  const wanted = new Set(stamped);
  let offset = 0;
  for (let index = 0; index < total; index += 1) {
    if (!wanted.has(index)) continue;
    offsets.set(index, offset);
    offset += 1;
  }
  return offsets;
}

/** Opaque redaction ink is last, so no later burn can re-expose text in its box. */
export function redactionsLast(ink: readonly BurnLayer[]): BurnLayer[] {
  return [...ink.filter((burn) => burn.kind !== 'redaction'), ...ink.filter((burn) => burn.kind === 'redaction')];
}
