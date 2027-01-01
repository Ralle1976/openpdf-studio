/**
 * Browser canvas rasterizer and uploaded-image paper-background transparency
 * cleaner for signatures and initials.
 *
 * Delegates all pixel math and bounding-box trimming to `src/core/signatureInk.ts`
 * and converts cleanly to transparent high-DPI PNG data URLs.
 */
import { MAX_IMAGE_DATA_URL_LENGTH } from '../core/keptRecord';
import {
  cleanPaperBackground,
  computeStrokeWidths,
  cropRgbaBuffer,
  findInkBoundingBox,
} from '../core/signatureInk';
import type { CleanPaperOptions } from '../core/signatureInk';
import { DEFAULT_SIGNATURE_INK, getTypePreset } from '../core/signatureVault';
import type { SignatureFontPreset, StrokePoint } from '../core/signatureVault';
import type { Point } from '../core/types';

export const MAX_SIGNATURE_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_SIGNATURE_RASTER_DIM = 1200;

export type SignatureImageErrorCode =
  | 'unsupported-type'
  | 'file-too-large'
  | 'image-unreadable'
  | 'no-ink-detected';

export class SignatureImageError extends Error {
  readonly code: SignatureImageErrorCode;

  constructor(code: SignatureImageErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface CleanedSignatureImage {
  dataUrl: string;
  originalDataUrl?: string;
  width: number;
  height: number;
  aspectRatio: number;
  removedRatio: number;
}

const SUPPORTED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

export function isSupportedSignatureImageFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = file.type.toLowerCase();
  if (SUPPORTED_MIME.has(mime)) return true;
  return /\.(png|jpe?g|webp|svg)$/i.test(file.name);
}

function createCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function canvasToBoundedPngDataUrl(canvas: HTMLCanvasElement): string | null {
  if (typeof canvas.toDataURL !== 'function') return null;
  let current = canvas;
  let dataUrl = current.toDataURL('image/png');
  for (let step = 0; step < 4 && dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH; step += 1) {
    const nextW = Math.max(1, Math.round(current.width * 0.75));
    const nextH = Math.max(1, Math.round(current.height * 0.75));
    if (nextW === current.width && nextH === current.height) break;
    const scaled = createCanvas(nextW, nextH);
    const sctx = scaled?.getContext('2d');
    if (!scaled || !sctx || typeof sctx.drawImage !== 'function') break;
    sctx.drawImage(current, 0, 0, nextW, nextH);
    current = scaled;
    dataUrl = current.toDataURL('image/png');
  }
  return dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH ? dataUrl : null;
}

function putRgbaToDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string | null {
  const out = createCanvas(width, height);
  if (!out) return null;
  const ctx = out.getContext('2d');
  if (!ctx || typeof ctx.putImageData !== 'function' || typeof out.toDataURL !== 'function') {
    return null;
  }
  const imageData = ctx.createImageData(width, height);
  imageData.data.set(rgba);
  ctx.putImageData(imageData, 0, 0);
  return canvasToBoundedPngDataUrl(out);
}

/**
 * Removes white/gray paper background from a rendered canvas and trims tightly
 * to the remaining ink bounding box.
 */
export function cleanSignatureCanvas(
  canvas: HTMLCanvasElement,
  options: CleanPaperOptions = {},
): CleanedSignatureImage | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.getImageData !== 'function') return null;
  if (canvas.width <= 0 || canvas.height <= 0) return null;

  const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const cleaned = cleanPaperBackground(source.data, canvas.width, canvas.height, options);
  if (!cleaned.trimBox || cleaned.width <= 0 || cleaned.height <= 0) return null;

  const dataUrl = putRgbaToDataUrl(cleaned.data, cleaned.width, cleaned.height);
  if (!dataUrl) return null;

  return {
    dataUrl,
    width: cleaned.width,
    height: cleaned.height,
    aspectRatio: cleaned.width / Math.max(1, cleaned.height),
    removedRatio: cleaned.removedRatio,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new SignatureImageError('image-unreadable'));
    };
    reader.onerror = () => reject(new SignatureImageError('image-unreadable'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new SignatureImageError('image-unreadable'));
    img.src = src;
  });
}

export interface CleanImageFileOptions extends CleanPaperOptions {
  /** Whether to run paper-background transparency removal. Default true. */
  removeBackground?: boolean;
}

/**
 * Decodes an uploaded PNG/JPG/WebP/SVG signature file, optionally removes
 * white/gray scanner backgrounds into true alpha transparency, trims to ink,
 * and exports a compact transparent PNG data URL.
 */
export async function cleanSignatureImageFile(
  file: File,
  options: CleanImageFileOptions = {},
): Promise<CleanedSignatureImage> {
  if (!isSupportedSignatureImageFile(file)) {
    throw new SignatureImageError('unsupported-type');
  }
  if (file.size > MAX_SIGNATURE_IMAGE_BYTES) {
    throw new SignatureImageError('file-too-large');
  }

  let objectUrl: string | null = null;
  try {
    const src =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? (objectUrl = URL.createObjectURL(file))
        : await readFileAsDataUrl(file);

    const img = await loadImageElement(src);
    const natW = img.naturalWidth || img.width || 0;
    const natH = img.naturalHeight || img.height || 0;
    if (natW <= 0 || natH <= 0) {
      throw new SignatureImageError('image-unreadable');
    }

    const scale = Math.min(1, MAX_SIGNATURE_RASTER_DIM / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const work = createCanvas(targetW, targetH);
    const ctx = work?.getContext('2d');
    if (!work || !ctx) throw new SignatureImageError('image-unreadable');

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const originalDataUrl =
      typeof work.toDataURL === 'function' ? work.toDataURL('image/png') : undefined;

    if (options.removeBackground === false) {
      const raw = ctx.getImageData(0, 0, targetW, targetH);
      const box = findInkBoundingBox(raw.data, targetW, targetH, 4, options.trimPadding ?? 4);
      if (!box) throw new SignatureImageError('no-ink-detected');
      const cropped = cropRgbaBuffer(raw.data, targetW, box);
      const dataUrl = putRgbaToDataUrl(cropped, box.width, box.height);
      if (!dataUrl) throw new SignatureImageError('image-unreadable');
      return {
        dataUrl,
        ...(originalDataUrl ? { originalDataUrl } : {}),
        width: box.width,
        height: box.height,
        aspectRatio: box.width / Math.max(1, box.height),
        removedRatio: 0,
      };
    }

    const cleaned = cleanSignatureCanvas(work, options);
    if (!cleaned) {
      throw new SignatureImageError('no-ink-detected');
    }
    return {
      ...cleaned,
      ...(originalDataUrl ? { originalDataUrl } : {}),
    };
  } finally {
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Paints smooth quadratic Bézier strokes onto a 2D context with pressure/velocity
 * width modulation. Shared by the interactive SignaturePad and high-DPI PNG export.
 */
export function paintSmoothStrokes(
  context: CanvasRenderingContext2D,
  strokes: readonly (readonly StrokePoint[])[],
  width: number,
  height: number,
  baseInkWidth = 2.2,
): void {
  context.clearRect(0, 0, width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (const stroke of strokes) {
    const first = stroke[0];
    if (!first) continue;

    if (stroke.length === 1) {
      context.lineWidth = baseInkWidth;
      context.beginPath();
      context.moveTo(first.x * width, first.y * height);
      context.lineTo(first.x * width, first.y * height);
      context.stroke();
      continue;
    }

    if (stroke.length === 2) {
      const second = stroke[1]!;
      context.lineWidth = baseInkWidth;
      context.beginPath();
      context.moveTo(first.x * width, first.y * height);
      context.lineTo(second.x * width, second.y * height);
      context.stroke();
      continue;
    }

    const widths = computeStrokeWidths(stroke, baseInkWidth);
    let prevMidX = first.x * width;
    let prevMidY = first.y * height;

    for (let index = 1; index < stroke.length - 1; index += 1) {
      const curr = stroke[index]!;
      const next = stroke[index + 1]!;
      const cx = curr.x * width;
      const cy = curr.y * height;
      const midX = ((curr.x + next.x) * 0.5) * width;
      const midY = ((curr.y + next.y) * 0.5) * height;

      context.lineWidth = widths[index] ?? baseInkWidth;
      context.beginPath();
      context.moveTo(prevMidX, prevMidY);
      context.quadraticCurveTo(cx, cy, midX, midY);
      context.stroke();

      prevMidX = midX;
      prevMidY = midY;
    }

    const last = stroke[stroke.length - 1]!;
    context.lineWidth = widths[stroke.length - 1] ?? baseInkWidth;
    context.beginPath();
    context.moveTo(prevMidX, prevMidY);
    context.lineTo(last.x * width, last.y * height);
    context.stroke();
  }
}

/**
 * Rasterizes drawn strokes into a trimmed high-DPI transparent PNG data URL.
 */
export function rasterizeStrokesToPng(
  strokes: readonly (readonly Point[])[],
  inkColor = DEFAULT_SIGNATURE_INK,
  padWidth = 520,
  padHeight = 180,
  scale = 2,
  baseStrokeWidth = 2.2,
): CleanedSignatureImage | null {
  if (strokes.length === 0) return null;
  const w = Math.round(padWidth * scale);
  const h = Math.round(padHeight * scale);
  const canvas = createCanvas(w, h);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx || typeof canvas.toDataURL !== 'function') return null;

  ctx.strokeStyle = inkColor;
  paintSmoothStrokes(ctx, strokes, w, h, baseStrokeWidth * scale);

  if (typeof ctx.getImageData === 'function') {
    const raw = ctx.getImageData(0, 0, w, h);
    const box = findInkBoundingBox(raw.data, w, h, 4, Math.round(6 * scale));
    if (box) {
      const cropped = cropRgbaBuffer(raw.data, w, box);
      const dataUrl = putRgbaToDataUrl(cropped, box.width, box.height);
      if (dataUrl) {
        return {
          dataUrl,
          width: box.width,
          height: box.height,
          aspectRatio: box.width / Math.max(1, box.height),
          removedRatio: 0,
        };
      }
    }
  }

  const fallbackUrl = canvasToBoundedPngDataUrl(canvas);
  if (!fallbackUrl) return null;
  return {
    dataUrl: fallbackUrl,
    width: w,
    height: h,
    aspectRatio: w / Math.max(1, h),
    removedRatio: 0,
  };
}

/**
 * Rasterizes a calligraphic typed signature preset into a trimmed high-DPI
 * transparent PNG data URL.
 */
export function rasterizeTypedSignatureToPng(
  text: string,
  presetId: SignatureFontPreset,
  inkColor = DEFAULT_SIGNATURE_INK,
): CleanedSignatureImage | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const preset = getTypePreset(presetId);
  const w = 960;
  const h = 280;
  const canvas = createCanvas(w, h);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx || typeof canvas.toDataURL !== 'function') return null;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  let fontSize = 112;
  const setFont = (size: number) => {
    ctx.font = `${preset.fontStyle === 'italic' ? 'italic ' : ''}${preset.fontWeight} ${size}px ${preset.fontFamily}`;
  };
  setFont(fontSize);

  if (typeof ctx.measureText === 'function') {
    const measured = ctx.measureText(trimmed).width;
    if (measured > w - 48) {
      fontSize = Math.max(28, Math.floor((fontSize * (w - 48)) / measured));
      setFont(fontSize);
    }
  }

  ctx.fillText(trimmed, w / 2, h / 2);

  if (typeof ctx.getImageData === 'function') {
    const raw = ctx.getImageData(0, 0, w, h);
    const box = findInkBoundingBox(raw.data, w, h, 4, 12);
    if (box) {
      const cropped = cropRgbaBuffer(raw.data, w, box);
      const dataUrl = putRgbaToDataUrl(cropped, box.width, box.height);
      if (dataUrl) {
        return {
          dataUrl,
          width: box.width,
          height: box.height,
          aspectRatio: box.width / Math.max(1, box.height),
          removedRatio: 0,
        };
      }
    }
  }

  const fallbackUrl = canvasToBoundedPngDataUrl(canvas);
  if (!fallbackUrl) return null;
  return {
    dataUrl: fallbackUrl,
    width: w,
    height: h,
    aspectRatio: w / Math.max(1, h),
    removedRatio: 0,
  };
}
