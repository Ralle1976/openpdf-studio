/**
 * Runtime residual-text proof over exported bytes.
 *
 * Reads back every redacted page of a written PDF via `pdf.js`
 * `getTextContent()` and refuses the export whenever any non-whitespace text
 * item intersects a redaction rectangle.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { Rect } from '../core/types';
import { PdfError } from './document';
import { openViewer } from './render';

export interface RestTextRegion {
  /** Zero-based index of the page in the exported PDF. */
  page: number;
  /** Redaction rectangles in PDF user space of that page. */
  rects: readonly Rect[];
  /** Explicit non-redaction overlay strings added atop this export page (e.g. watermark). */
  overlayTexts?: readonly string[];
}

export interface RestTextRequest {
  bytes: Uint8Array;
  regions: readonly RestTextRegion[];
  password?: string | null;
  signal?: AbortSignal;
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

export function textItemBounds(item: TextItemLike): Rect | null {
  if (!item.str || !item.str.trim()) return null;
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = item.transform ?? [];
  const uxLen = Math.hypot(a, b);
  const vyLen = Math.hypot(c, d);
  const ux = uxLen > 0 ? a / uxLen : 1;
  const uy = uxLen > 0 ? b / uxLen : 0;
  const vx = vyLen > 0 ? c / vyLen : 0;
  const vy = vyLen > 0 ? d / vyLen : 1;
  const width = Math.max(0, item.width ?? 0);
  const height = Math.max(0, item.height ?? vyLen);

  // Measure across glyph body above baseline (avoiding tiny edge-touching on neighboring lines).
  const yLow = height * 0.1;
  const yHigh = height * 0.8;
  const corners = [
    { x: e + vx * yLow, y: f + vy * yLow },
    { x: e + ux * width + vx * yLow, y: f + uy * width + vy * yLow },
    { x: e + ux * width + vx * yHigh, y: f + uy * width + vy * yHigh },
    { x: e + vx * yHigh, y: f + vy * yHigh },
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

function strictlyOverlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function isAllowedOverlay(str: string, overlayTexts: readonly string[] | undefined): boolean {
  if (!overlayTexts || overlayTexts.length === 0) return false;
  const trimmed = str.trim();
  if (!trimmed) return false;
  return overlayTexts.some((overlay) => overlay === trimmed || overlay.includes(trimmed));
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');
}

/**
 * Verifies with an explicit PDF reader (`openViewer` in browser, `openDocument` in Node)
 * that zero non-overlay text items remain under any redaction rectangle.
 */
export async function verifyRestTextWith(
  request: RestTextRequest,
  open: (bytes: Uint8Array, password?: string) => Promise<PDFDocumentProxy>,
): Promise<void> {
  if (request.regions.length === 0) return;
  throwIfAborted(request.signal);
  const viewer = await open(request.bytes, request.password ?? undefined);
  try {
    for (const region of request.regions) {
      if (region.rects.length === 0) continue;
      throwIfAborted(request.signal);
      const page = await viewer.getPage(region.page + 1);
      const content = await page.getTextContent();
      for (const raw of content.items as TextItemLike[]) {
        const bounds = textItemBounds(raw);
        if (!bounds) continue;
        if (isAllowedOverlay(raw.str ?? '', region.overlayTexts)) continue;
        if (region.rects.some((rect) => strictlyOverlaps(bounds, rect))) {
          throw new PdfError(
            'unsupported',
            `Redaction verification failed on page ${region.page + 1}: residual text remained under a redaction box, so no file was written.`,
          );
        }
      }
    }
  } finally {
    await viewer.loadingTask?.destroy?.();
  }
}

/** Browser runtime residual-text verifier passed into every export path via `PixelProofOptions`. */
export async function verifyWrittenRestText(request: RestTextRequest): Promise<void> {
  return verifyRestTextWith(request, openViewer);
}
