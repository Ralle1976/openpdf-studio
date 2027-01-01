/**
 * Smooth Bézier SVG path generation, and the pure RGBA paper-background
 * transparency & ink-trimming engine of a signature.
 *
 * Framework-free and side-effect free so every geometry and raster cleanup
 * rule can be unit-tested without a DOM or canvas. The vault that keeps the
 * signatures is signatureVault.
 */
import type { Point, Rect } from './types';

/** A point of a stroke, with what the pointer said about it. */
export interface StrokePoint extends Point {
  /** Optional pointer pressure in 0..1. */
  pressure?: number;
  /** Optional timestamp in milliseconds for velocity smoothing. */
  t?: number;
}

export interface CleanPaperOptions {
  /** Explicit luminance threshold override (0..255). When omitted, estimated adaptively from borders. */
  threshold?: number;
  /** Feather transition band width in luminance units. Default 26. */
  softness?: number;
  /** Optional `#rrggbb` tint applied to surviving ink pixels. */
  tintHex?: string;
  /** Padding in pixels kept around the ink bounding box when trimming. Default 4. */
  trimPadding?: number;
}

export interface CleanPaperResult {
  /** Trimmed RGBA pixel buffer with transparent background. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Ink bounding box in source pixel coordinates, or null if no ink remained. */
  trimBox: Rect | null;
  /** Fraction (0..1) of source pixels whose alpha became 0. */
  removedRatio: number;
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const clampByte = (v: number): number => Math.min(255, Math.max(0, Math.round(v)));

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Generates smooth quadratic Bézier SVG path data from normalized 0..1 strokes.
 *
 * Uses midpoint quadratic interpolation (`M p0 Q p1 mid12 ... L pn`) so
 * hand-drawn polylines render as fluid calligraphic curves without jagged corners.
 */
export function strokesToSvgPath(
  strokes: readonly (readonly StrokePoint[])[],
  width = 520,
  height = 180,
): string {
  const commands: string[] = [];

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    const p0 = stroke[0]!;
    const x0 = p0.x * width;
    const y0 = p0.y * height;

    if (stroke.length === 1) {
      commands.push(`M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${(x0 + 0.01).toFixed(2)} ${y0.toFixed(2)}`);
      continue;
    }

    if (stroke.length === 2) {
      const p1 = stroke[1]!;
      commands.push(
        `M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${(p1.x * width).toFixed(2)} ${(p1.y * height).toFixed(2)}`,
      );
      continue;
    }

    const parts: string[] = [`M ${x0.toFixed(2)} ${y0.toFixed(2)}`];
    for (let i = 1; i < stroke.length - 1; i += 1) {
      const curr = stroke[i]!;
      const next = stroke[i + 1]!;
      const cx = curr.x * width;
      const cy = curr.y * height;
      const mx = ((curr.x + next.x) * 0.5) * width;
      const my = ((curr.y + next.y) * 0.5) * height;
      parts.push(`Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`);
    }
    const last = stroke[stroke.length - 1]!;
    parts.push(`L ${(last.x * width).toFixed(2)} ${(last.y * height).toFixed(2)}`);
    commands.push(parts.join(' '));
  }

  return commands.join(' ');
}

/**
 * Computes smoothed stroke widths per sample point from optional pointer pressure
 * and inter-sample velocity.
 */
export function computeStrokeWidths(
  stroke: readonly StrokePoint[],
  baseWidth = 2.4,
): number[] {
  if (stroke.length === 0) return [];
  const minW = baseWidth * 0.58;
  const maxW = baseWidth * 1.42;
  const widths: number[] = [];
  let prevWidth = baseWidth;

  for (let i = 0; i < stroke.length; i += 1) {
    const pt = stroke[i]!;
    let target = baseWidth;

    if (typeof pt.pressure === 'number' && Number.isFinite(pt.pressure) && pt.pressure > 0 && pt.pressure <= 1) {
      target = minW + pt.pressure * (maxW - minW);
    } else if (i > 0) {
      const prev = stroke[i - 1]!;
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      const dist = Math.hypot(dx, dy);
      const dt =
        typeof pt.t === 'number' && typeof prev.t === 'number' && pt.t > prev.t
          ? pt.t - prev.t
          : 16;
      // Normalized units per ms; brisk strokes taper gently, slow curves stay fuller.
      const velocity = dist / Math.max(1, dt);
      const factor = clamp01(1 - velocity * 14);
      target = minW + factor * (maxW - minW) * 0.78;
    }

    const smoothed = i === 0 ? target : prevWidth * 0.65 + target * 0.35;
    widths.push(Number(smoothed.toFixed(2)));
    prevWidth = smoothed;
  }

  return widths;
}

/**
 * Computes the tight bounding box of normalized strokes and returns trimmed
 * 0..1 normalized strokes plus their visual aspect ratio (`width / height`).
 */
export function trimStrokesBoundingBox(
  strokes: readonly (readonly StrokePoint[])[],
  pad = 0.03,
  referenceWidth = 520,
  referenceHeight = 180,
): { strokes: Point[][]; bounds: Rect; aspectRatio: number } {
  const flat = strokes.flat();
  if (flat.length === 0) {
    return {
      strokes: [],
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      aspectRatio: referenceWidth / referenceHeight,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of flat) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  if (!Number.isFinite(minX)) {
    return {
      strokes: [],
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      aspectRatio: referenceWidth / referenceHeight,
    };
  }

  const rawW = Math.max(0.02, maxX - minX);
  const rawH = Math.max(0.02, maxY - minY);
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(1, maxX + pad);
  const y1 = Math.min(1, maxY + pad);
  const boxW = Math.max(0.02, x1 - x0);
  const boxH = Math.max(0.02, y1 - y0);

  const normalized = strokes
    .filter((s) => s.length > 0)
    .map((stroke) =>
      stroke.map((pt) => ({
        x: clamp01((pt.x - x0) / boxW),
        y: clamp01((pt.y - y0) / boxH),
      })),
    );

  const pixelW = rawW * referenceWidth;
  const pixelH = rawH * referenceHeight;
  const aspectRatio = Math.min(8, Math.max(0.6, pixelW / Math.max(12, pixelH)));

  return {
    strokes: normalized,
    bounds: { x: x0, y: y0, width: boxW, height: boxH },
    aspectRatio,
  };
}

/**
 * Finds the tight bounding box of non-transparent ink pixels in an RGBA buffer.
 */
export function findInkBoundingBox(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 8,
  padding = 0,
): Rect | null {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return null;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const alpha = rgba[rowOffset + x * 4 + 3] ?? 0;
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = Math.max(0, Math.floor(padding));
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const right = Math.min(width - 1, maxX + pad);
  const bottom = Math.min(height - 1, maxY + pad);

  return {
    x,
    y,
    width: right - x + 1,
    height: bottom - y + 1,
  };
}

/**
 * Crops an RGBA pixel buffer to the specified pixel rectangle.
 */
export function cropRgbaBuffer(
  rgba: Uint8ClampedArray,
  sourceWidth: number,
  rect: Rect,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rect.width * rect.height * 4);
  for (let row = 0; row < rect.height; row += 1) {
    const srcStart = ((rect.y + row) * sourceWidth + rect.x) * 4;
    const dstStart = row * rect.width * 4;
    out.set(rgba.subarray(srcStart, srcStart + rect.width * 4), dstStart);
  }
  return out;
}

/**
 * Estimates the paper background luminance from the border pixels of an RGBA image.
 */
function estimatePaperLuminance(rgba: Uint8ClampedArray, width: number, height: number): number {
  const samples: number[] = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  const pushSample = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    const a = rgba[idx + 3] ?? 0;
    if (a < 200) return;
    const r = rgba[idx] ?? 255;
    const g = rgba[idx + 1] ?? 255;
    const b = rgba[idx + 2] ?? 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum >= 145 && chroma <= 55) samples.push(lum);
  };

  for (let x = 0; x < width; x += stepX) {
    pushSample(x, 0);
    if (height > 1) pushSample(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushSample(0, y);
    if (width > 1) pushSample(width - 1, y);
  }

  if (samples.length === 0) return 245;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length * 0.65)] ?? 245;
}

/**
 * Converts white/gray/off-white scanner paper backgrounds into true alpha
 * transparency using adaptive luminance + chroma thresholding, de-haloing
 * anti-aliased ink edges and trimming tightly to the ink bounding box.
 */
export function cleanPaperBackground(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: CleanPaperOptions = {},
): CleanPaperResult {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return {
      data: new Uint8ClampedArray(0),
      width: 0,
      height: 0,
      trimBox: null,
      removedRatio: 1,
    };
  }

  const totalPixels = width * height;
  const working = new Uint8ClampedArray(rgba.subarray(0, totalPixels * 4));
  const bgLum = estimatePaperLuminance(working, width, height);
  const cutoff =
    typeof options.threshold === 'number' && Number.isFinite(options.threshold)
      ? Math.min(250, Math.max(120, options.threshold))
      : Math.min(234, Math.max(168, bgLum - 28));
  const softness = Math.max(4, options.softness ?? 26);
  const softHigh = Math.min(252, cutoff + 6);
  const softLow = Math.max(0, cutoff - softness);
  const tint = options.tintHex ? parseHexRgb(options.tintHex) : null;

  let removedCount = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const idx = i * 4;
    const origAlpha = working[idx + 3] ?? 0;
    if (origAlpha <= 4) {
      working[idx + 3] = 0;
      removedCount += 1;
      continue;
    }

    const r = working[idx] ?? 0;
    const g = working[idx + 1] ?? 0;
    const b = working[idx + 2] ?? 0;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    // Saturated ink (e.g. blue ballpoint pen) keeps a lower paper score so it survives.
    const paperScore = lum - chroma * 1.15;

    if (paperScore >= softHigh && chroma < 52) {
      working[idx + 3] = 0;
      removedCount += 1;
      continue;
    }

    let inkFactor = 1;
    if (paperScore > softLow && softHigh > softLow) {
      inkFactor = clamp01((softHigh - paperScore) / (softHigh - softLow));
    }

    const nextAlpha = clampByte((origAlpha / 255) * inkFactor * 255);
    if (nextAlpha <= 4) {
      working[idx + 3] = 0;
      removedCount += 1;
      continue;
    }

    if (tint) {
      working[idx] = tint[0];
      working[idx + 1] = tint[1];
      working[idx + 2] = tint[2];
    } else if (inkFactor < 0.99 && inkFactor > 0.05) {
      // Un-matte partially transparent edge pixels against paper so edges have no white halo.
      const paper = Math.max(200, bgLum);
      working[idx] = clampByte((r - paper * (1 - inkFactor)) / inkFactor);
      working[idx + 1] = clampByte((g - paper * (1 - inkFactor)) / inkFactor);
      working[idx + 2] = clampByte((b - paper * (1 - inkFactor)) / inkFactor);
    }

    working[idx + 3] = nextAlpha;
  }

  const trimPadding = options.trimPadding ?? 4;
  const trimBox = findInkBoundingBox(working, width, height, 8, trimPadding);
  if (!trimBox) {
    return {
      data: new Uint8ClampedArray(0),
      width: 0,
      height: 0,
      trimBox: null,
      removedRatio: 1,
    };
  }

  const cropped = cropRgbaBuffer(working, width, trimBox);
  return {
    data: cropped,
    width: trimBox.width,
    height: trimBox.height,
    trimBox,
    removedRatio: removedCount / totalPixels,
  };
}
