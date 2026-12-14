import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

import type { Point, Rect, TextEditFamily } from '../core/types';

export interface EditableTextBlock {
  key: string;
  text: string;
  /** Visual cover rectangle in PDF user space. */
  rect: Rect;
  /** Trimmed rectangle in PDF user space safe for stream cutting. */
  sourceRect: Rect;
  /** Text baseline anchor in PDF user space. */
  anchor: Point;
  fontSize: number;
  fontFamily: TextEditFamily;
  bold: boolean;
  italic: boolean;
  angle: number;
}

interface RawRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  angle: number;
  fontName: string;
  family: TextEditFamily;
  bold: boolean;
  italic: boolean;
}

function classifyFont(fontName: string, styleFamily?: string): {
  family: TextEditFamily;
  bold: boolean;
  italic: boolean;
} {
  const probe = `${fontName} ${styleFamily ?? ''}`.toLowerCase();
  const family: TextEditFamily =
    /courier|mono|consolas|menlo|dejavu sans mono|liberation mono|code/.test(probe)
      ? 'mono'
      : !/sans-serif/.test(probe) && /times|serif|georgia|garamond|cambria|palatino/.test(probe)
        ? 'serif'
        : 'sans';
  const bold = /bold|black|heavy|demi|semibold|\b700\b|\b800\b|\b900\b/.test(probe);
  const italic = /italic|oblique|slant/.test(probe);
  return { family, bold, italic };
}

function toHex(r: number, g: number, b: number): string {
  const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function normalizeAngle(rad: number): number {
  const deg = Math.round((rad * 180) / Math.PI);
  const mod = ((deg % 360) + 360) % 360;
  return mod > 180 ? mod - 360 : mod;
}

function trimSourceRect(rect: Rect, fontSize: number): Rect {
  const vPad = Math.min(rect.height * 0.16, Math.max(0.5, fontSize * 0.14));
  const hPad = Math.min(rect.width * 0.04, 1);
  return {
    x: rect.x + hPad,
    y: rect.y + vPad,
    width: Math.max(1, rect.width - hPad * 2),
    height: Math.max(1, rect.height - vPad * 2),
  };
}

/**
 * Extracts clickable, line/cell-grouped editable text blocks from a PDF page
 * in PDF user space.
 */
export async function readEditableTextBlocks(page: PDFPageProxy): Promise<EditableTextBlock[]> {
  const content = await page.getTextContent();
  const styles = (content.styles ?? {}) as Record<string, { fontFamily?: string }>;
  const runs: RawRun[] = [];

  for (const item of content.items) {
    if (!('str' in item) || !item.str || item.str.trim().length === 0) continue;
    const t = item.transform;
    const x = t[4] ?? 0;
    const y = t[5] ?? 0;
    const width = item.width ?? 0;
    const fontSize = Math.max(4, Math.hypot(t[2] ?? 0, t[3] ?? 0) || Math.hypot(t[0] ?? 0, t[1] ?? 0) || item.height || 11);
    const height = Math.max(fontSize, item.height || fontSize);
    if (![x, y, width, height, fontSize].every(Number.isFinite) || width <= 0) continue;

    const angle = normalizeAngle(Math.atan2(t[1] ?? 0, t[0] ?? 1));
    const fontName = 'fontName' in item && typeof item.fontName === 'string' ? item.fontName : '';
    const face = classifyFont(fontName, styles[fontName]?.fontFamily);
    runs.push({
      str: item.str,
      x,
      y,
      width,
      height,
      fontSize,
      angle,
      fontName,
      ...face,
    });
  }

  // Group horizontal runs sharing baseline, angle, font characteristics, and tight spacing.
  const horizontal = runs.filter((run) => Math.abs(run.angle) <= 2);
  const angled = runs.filter((run) => Math.abs(run.angle) > 2);

  horizontal.sort((a, b) => b.y - a.y || a.x - b.x);

  const grouped: RawRun[][] = [];
  for (const run of horizontal) {
    const prevGroup = grouped[grouped.length - 1];
    if (prevGroup) {
      const tail = prevGroup[prevGroup.length - 1]!;
      const sameBaseline = Math.abs(tail.y - run.y) <= Math.max(2, tail.fontSize * 0.35);
      const sameStyle =
        Math.abs(tail.fontSize - run.fontSize) <= 1.2 &&
        tail.bold === run.bold &&
        tail.italic === run.italic &&
        tail.family === run.family;
      const gap = run.x - (tail.x + tail.width);
      // Split at wide column gaps so table columns stay independently editable.
      if (sameBaseline && sameStyle && gap >= -run.fontSize * 0.5 && gap <= run.fontSize * 0.9) {
        prevGroup.push(run);
        continue;
      }
    }
    grouped.push([run]);
  }

  for (const run of angled) grouped.push([run]);

  return grouped.map((group, index) => {
    const first = group[0]!;
    let text = first.str;
    for (let i = 1; i < group.length; i += 1) {
      const prev = group[i - 1]!;
      const cur = group[i]!;
      const gap = cur.x - (prev.x + prev.width);
      const needsSpace = gap > cur.fontSize * 0.16 && !prev.str.endsWith(' ') && !cur.str.startsWith(' ');
      text += (needsSpace ? ' ' : '') + cur.str;
    }

    const fontSize = Math.round(
      (group.reduce((sum, item) => sum + item.fontSize, 0) / group.length) * 10,
    ) / 10;
    const minX = Math.min(...group.map((item) => item.x));
    const maxX = Math.max(...group.map((item) => item.x + item.width));
    const baselineY = first.y;
    const descent = fontSize * 0.24;
    const ascent = fontSize * 0.96;

    const sourceRect: Rect = trimSourceRect(
      {
        x: minX,
        y: baselineY - descent,
        width: Math.max(4, maxX - minX),
        height: descent + ascent,
      },
      fontSize,
    );

    const rect: Rect = {
      x: minX - 1.5,
      y: baselineY - descent - 1,
      width: Math.max(8, maxX - minX + 3),
      height: descent + ascent + 2,
    };

    return {
      key: `${index}-${Math.round(minX)}-${Math.round(baselineY)}`,
      text: text.trim(),
      rect,
      sourceRect,
      anchor: { x: first.x, y: baselineY },
      fontSize,
      fontFamily: first.family,
      bold: first.bold,
      italic: first.italic,
      angle: first.angle,
    };
  });
}

/**
 * Samples the rendered canvas around a block rectangle to infer foreground ink
 * and background cover colour without blocking on dark/tinted headers.
 */
export function sampleBlockColors(
  canvas: HTMLCanvasElement | null,
  viewport: PageViewport | null,
  rect: Rect,
): { color: string; bgColor: string } {
  const fallback = { color: '#1a1d24', bgColor: '#ffffff' };
  if (!canvas || !viewport) return fallback;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) return fallback;

  const scaleX = canvas.width / Math.max(1, viewport.width);
  const scaleY = canvas.height / Math.max(1, viewport.height);
  const [x0 = 0, y0 = 0] = viewport.convertToViewportPoint(rect.x, rect.y);
  const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(rect.x + rect.width, rect.y + rect.height);

  const left = Math.max(0, Math.floor(Math.min(x0, x1) * scaleX));
  const top = Math.max(0, Math.floor(Math.min(y0, y1) * scaleY));
  const right = Math.min(canvas.width, Math.ceil(Math.max(x0, x1) * scaleX));
  const bottom = Math.min(canvas.height, Math.ceil(Math.max(y0, y1) * scaleY));
  const w = right - left;
  const h = bottom - top;
  if (w <= 2 || h <= 2) return fallback;

  try {
    const data = ctx.getImageData(left, top, w, h).data;
    // Edge border pixels capture the background fill reliably.
    const bgBuckets = new Map<string, { count: number; r: number; g: number; b: number }>();
    const samplePixel = (px: number, py: number) => {
      const idx = (py * w + px) * 4;
      const r = data[idx] ?? 255;
      const g = data[idx + 1] ?? 255;
      const b = data[idx + 2] ?? 255;
      const key = `${Math.round(r / 16)}-${Math.round(g / 16)}-${Math.round(b / 16)}`;
      const entry = bgBuckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
      entry.count += 1;
      entry.r += r;
      entry.g += g;
      entry.b += b;
      bgBuckets.set(key, entry);
    };

    const stepX = Math.max(1, Math.floor(w / 16));
    for (let px = 0; px < w; px += stepX) {
      samplePixel(px, 0);
      samplePixel(px, h - 1);
    }
    const stepY = Math.max(1, Math.floor(h / 8));
    for (let py = 0; py < h; py += stepY) {
      samplePixel(0, py);
      samplePixel(w - 1, py);
    }

    let dominant = { count: 0, r: 255, g: 255, b: 255 };
    for (const bucket of bgBuckets.values()) {
      if (bucket.count > dominant.count) dominant = bucket;
    }
    const bgR = dominant.count > 0 ? dominant.r / dominant.count : 255;
    const bgG = dominant.count > 0 ? dominant.g / dominant.count : 255;
    const bgB = dominant.count > 0 ? dominant.b / dominant.count : 255;

    // Pick the interior pixel with the highest contrast distance against background.
    let bestDist = 0;
    let fg = { r: 26, g: 29, b: 36 };
    const iStepX = Math.max(1, Math.floor(w / 24));
    const iStepY = Math.max(1, Math.floor(h / 12));
    for (let py = 0; py < h; py += iStepY) {
      for (let px = 0; px < w; px += iStepX) {
        const idx = (py * w + px) * 4;
        const r = data[idx] ?? 0;
        const g = data[idx + 1] ?? 0;
        const b = data[idx + 2] ?? 0;
        const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
        if (dist > bestDist) {
          bestDist = dist;
          fg = { r, g, b };
        }
      }
    }

    return {
      color: bestDist > 60 ? toHex(fg.r, fg.g, fg.b) : '#1a1d24',
      bgColor: toHex(bgR, bgG, bgB),
    };
  } catch {
    return fallback;
  }
}
