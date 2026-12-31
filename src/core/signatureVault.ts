/**
 * Signature & Initials Vault domain, smooth Bézier SVG path generation,
 * and pure RGBA paper-background transparency + ink-trimming engine.
 *
 * Framework-free and side-effect free so every geometry, raster cleanup,
 * and vault migration rule can be unit-tested without a DOM or canvas.
 */
import { uid } from './ids';
import {
  CONTROL_CHARS,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_STROKE_POINTS,
  MAX_STROKES,
  MAX_SVG_PATH_LENGTH,
  MAX_TEXT_LENGTH,
} from './keptParse';
import type { Point, Rect } from './types';

const RASTER_IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif|bmp|avif);/i;
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function sanitizeImageDataUrl(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > MAX_IMAGE_DATA_URL_LENGTH ||
    CONTROL_CHARS.test(value) ||
    !RASTER_IMAGE_DATA_URL.test(value)
  ) {
    return undefined;
  }
  return value;
}

function sanitizeSvgPath(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_SVG_PATH_LENGTH ||
    CONTROL_CHARS.test(value)
  ) {
    return undefined;
  }
  return value;
}

function sanitizeInkColor(value: unknown, fallback = DEFAULT_SIGNATURE_INK): string {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value : fallback;
}

function sanitizeStrokeWidth(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(8, Math.max(0.8, value))
    : undefined;
}

function sanitizeFontPreset(value: unknown): SignatureFontPreset | undefined {
  return SIGNATURE_TYPE_PRESETS.some((p) => p.id === value)
    ? (value as SignatureFontPreset)
    : undefined;
}

function sanitizeAspectRatio(value: unknown, fallback = 3): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(12, Math.max(0.25, value))
    : fallback;
}

function sanitizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_TEXT_LENGTH) : '';
}

export type SignatureKind = 'signature' | 'initials';
export type SignatureCreateMode = 'draw' | 'type' | 'image';
export type SignatureFontPreset =
  | 'classic-script'
  | 'fine-nib'
  | 'editorial-serif'
  | 'architect-sans';

export interface StrokePoint extends Point {
  /** Optional pointer pressure in 0..1. */
  pressure?: number;
  /** Optional timestamp in milliseconds for velocity smoothing. */
  t?: number;
}

export interface SignatureInkSwatch {
  id: string;
  label: string;
  hex: string;
}

export const SIGNATURE_INK_SWATCHES: readonly SignatureInkSwatch[] = [
  { id: 'black', label: 'Ink black', hex: '#14171d' },
  { id: 'blue', label: 'Fountain blue', hex: '#1a3e7a' },
  { id: 'teal', label: 'Deep teal', hex: '#0b5d55' },
  { id: 'crimson', label: 'Burgundy ink', hex: '#7c2222' },
] as const;

export const DEFAULT_SIGNATURE_INK = '#14171d';

export interface SignatureTypePresetSpec {
  id: SignatureFontPreset;
  label: string;
  fontFamily: string;
  fontStyle: 'italic' | 'normal';
  fontWeight: number;
  letterSpacing: string;
}

export const SIGNATURE_TYPE_PRESETS: readonly SignatureTypePresetSpec[] = [
  {
    id: 'classic-script',
    label: 'Classic script',
    fontFamily: "'Segoe Script', 'Brush Script MT', 'Apple Chancery', 'Snell Roundhand', cursive",
    fontStyle: 'italic',
    fontWeight: 400,
    letterSpacing: '0.01em',
  },
  {
    id: 'fine-nib',
    label: 'Fine nib',
    fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
    fontStyle: 'italic',
    fontWeight: 500,
    letterSpacing: '0.02em',
  },
  {
    id: 'editorial-serif',
    label: 'Editorial serif',
    fontFamily: "Georgia, 'Times New Roman', Times, serif",
    fontStyle: 'italic',
    fontWeight: 600,
    letterSpacing: '0.01em',
  },
  {
    id: 'architect-sans',
    label: 'Clean print',
    fontFamily: "'IBM Plex Sans Variable', 'IBM Plex Sans', system-ui, sans-serif",
    fontStyle: 'normal',
    fontWeight: 600,
    letterSpacing: '0.05em',
  },
] as const;

export const DEFAULT_FONT_PRESET: SignatureFontPreset = 'classic-script';

export function getTypePreset(id: SignatureFontPreset | undefined): SignatureTypePresetSpec {
  return SIGNATURE_TYPE_PRESETS.find((preset) => preset.id === id) ?? SIGNATURE_TYPE_PRESETS[0]!;
}

/**
 * Extended signature placement payload compatible with `SignatureDraft` (`{ strokes, text }`).
 */
export interface SignaturePayload {
  strokes: Point[][];
  text: string;
  kind?: SignatureKind;
  mode?: SignatureCreateMode;
  inkColor?: string;
  strokeWidth?: number;
  fontPreset?: SignatureFontPreset;
  svgPath?: string;
  imageDataUrl?: string;
  aspectRatio?: number;
  vaultId?: string;
}

export interface SavedSignature {
  id: string;
  name: string;
  kind: SignatureKind;
  mode: SignatureCreateMode;
  inkColor: string;
  strokeWidth?: number;
  /** Strokes normalized to 0..1 inside the signature box. */
  strokes: Point[][];
  /** Smooth quadratic Bézier SVG path in 520×180 viewBox space (for drawn strokes). */
  svgPath?: string;
  /** Typed signature text (for 'type' mode). */
  text: string;
  /** Calligraphic preset id (for 'type' mode). */
  fontPreset?: SignatureFontPreset;
  /** Transparent high-DPI PNG data URL (drawn, typed, or cleaned uploaded image). */
  imageDataUrl?: string;
  /** Width / height ratio (> 0). */
  aspectRatio: number;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export const SIGNATURE_VAULT_VERSION = 1;
export const SIGNATURE_VAULT_CAP = 20;

export interface SignatureVaultData {
  version: number;
  items: SavedSignature[];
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

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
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

/* ------------------------------------------------------------------ *
 * Signature & Initials Vault domain operations                       *
 * ------------------------------------------------------------------ */

export function createEmptyVault(): SignatureVaultData {
  return { version: SIGNATURE_VAULT_VERSION, items: [] };
}

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y)
  );
}

function normalizeStrokes(raw: unknown): Point[][] {
  if (!Array.isArray(raw)) return [];
  const out: Point[][] = [];
  for (const stroke of raw) {
    if (out.length >= MAX_STROKES) break;
    if (!Array.isArray(stroke)) continue;
    const points: Point[] = [];
    for (const pt of stroke) {
      if (points.length >= MAX_STROKE_POINTS) break;
      if (!isPoint(pt)) continue;
      points.push({ x: clamp01(pt.x), y: clamp01(pt.y) });
    }
    if (points.length > 0) out.push(points);
  }
  return out;
}

function normalizeSavedSignature(raw: unknown): SavedSignature | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return null;

  const strokes = normalizeStrokes(obj.strokes);
  const text = sanitizeText(obj.text);
  const imageDataUrl = sanitizeImageDataUrl(obj.imageDataUrl);
  const safeSvgPath =
    sanitizeSvgPath(obj.svgPath) ??
    (strokes.length > 0 ? sanitizeSvgPath(strokesToSvgPath(strokes)) : undefined);

  if (strokes.length === 0 && text.length === 0 && !imageDataUrl) return null;

  const kind: SignatureKind = obj.kind === 'initials' ? 'initials' : 'signature';
  const mode: SignatureCreateMode =
    obj.mode === 'type' || obj.mode === 'image' || obj.mode === 'draw'
      ? obj.mode
      : imageDataUrl && strokes.length === 0 && !text
        ? 'image'
        : text.length > 0 && strokes.length === 0
          ? 'type'
          : 'draw';

  const inkColor = sanitizeInkColor(obj.inkColor);
  const strokeWidth = sanitizeStrokeWidth(obj.strokeWidth);
  const fontPreset = sanitizeFontPreset(obj.fontPreset);
  const aspectRatio = sanitizeAspectRatio(obj.aspectRatio);

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 80)
      : text || (kind === 'initials' ? 'Initials' : 'Signature');

  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : 0;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : createdAt;

  return {
    id: obj.id,
    name,
    kind,
    mode,
    inkColor,
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    strokes,
    ...(safeSvgPath ? { svgPath: safeSvgPath } : {}),
    text,
    ...(fontPreset ? { fontPreset } : {}),
    ...(imageDataUrl ? { imageDataUrl } : {}),
    aspectRatio,
    isDefault: Boolean(obj.isDefault),
    createdAt,
    updatedAt,
  };
}

/** Ensures at most one default item per signature kind (`signature` / `initials`). */
function normalizeDefaults(items: SavedSignature[]): SavedSignature[] {
  const seenDefault = new Set<SignatureKind>();
  return items.map((item) => {
    if (!item.isDefault) return item;
    if (seenDefault.has(item.kind)) {
      return { ...item, isDefault: false };
    }
    seenDefault.add(item.kind);
    return item;
  });
}

/**
 * Parses and migrates persisted vault JSON safely.
 *
 * Handles corrupt JSON, missing fields, legacy array payloads, duplicate
 * defaults, and oversized arrays gracefully.
 */
export function parseSignatureVault(raw: string | null | undefined): SignatureVaultData {
  if (!raw || typeof raw !== 'string') return createEmptyVault();
  try {
    const parsed: unknown = JSON.parse(raw);
    const rawItems = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).items)
        ? ((parsed as Record<string, unknown>).items as unknown[])
        : null;

    if (!rawItems) return createEmptyVault();

    const seenIds = new Set<string>();
    const items: SavedSignature[] = [];
    for (const entry of rawItems) {
      const normalized = normalizeSavedSignature(entry);
      if (!normalized || seenIds.has(normalized.id)) continue;
      seenIds.add(normalized.id);
      items.push(normalized);
      if (items.length >= SIGNATURE_VAULT_CAP) break;
    }

    return {
      version: SIGNATURE_VAULT_VERSION,
      items: normalizeDefaults(items),
    };
  } catch {
    return createEmptyVault();
  }
}

export function serializeSignatureVault(vault: SignatureVaultData): string {
  return JSON.stringify({
    version: SIGNATURE_VAULT_VERSION,
    items: vault.items.slice(0, SIGNATURE_VAULT_CAP),
  });
}

export interface SaveSignatureInput {
  id?: string;
  name: string;
  kind: SignatureKind;
  mode: SignatureCreateMode;
  inkColor?: string;
  strokeWidth?: number;
  strokes?: Point[][];
  svgPath?: string;
  text?: string;
  fontPreset?: SignatureFontPreset;
  imageDataUrl?: string;
  aspectRatio?: number;
  isDefault?: boolean;
}

/**
 * Inserts or updates a signature/initials item in the vault, enforcing cap,
 * defaults, and boundary validation. When sanitized content is empty (no
 * strokes, text, or valid raster image), returns the original `vault`
 * unchanged without inserting an entry or demoting existing defaults.
 */
export function upsertSignature(
  vault: SignatureVaultData,
  input: SaveSignatureInput,
  now = Date.now(),
): { vault: SignatureVaultData; saved: SavedSignature } {
  const existingIndex = input.id ? vault.items.findIndex((item) => item.id === input.id) : -1;
  const existing = existingIndex >= 0 ? vault.items[existingIndex] : undefined;

  const strokes = normalizeStrokes(input.strokes ?? existing?.strokes ?? []);
  const text = sanitizeText(input.text ?? existing?.text ?? '');
  const imageDataUrl = sanitizeImageDataUrl(input.imageDataUrl ?? existing?.imageDataUrl);
  const safeSvgPath =
    sanitizeSvgPath(input.svgPath ?? existing?.svgPath) ??
    (strokes.length > 0 ? sanitizeSvgPath(strokesToSvgPath(strokes)) : undefined);
  const kind: SignatureKind = input.kind === 'initials' ? 'initials' : 'signature';
  const mode: SignatureCreateMode =
    input.mode === 'type' || input.mode === 'image' || input.mode === 'draw' ? input.mode : 'draw';
  const inkColor = sanitizeInkColor(input.inkColor, sanitizeInkColor(existing?.inkColor));
  const strokeWidth = sanitizeStrokeWidth(input.strokeWidth) ?? sanitizeStrokeWidth(existing?.strokeWidth);
  const fontPreset = sanitizeFontPreset(input.fontPreset) ?? sanitizeFontPreset(existing?.fontPreset);
  const aspectRatio = sanitizeAspectRatio(input.aspectRatio, sanitizeAspectRatio(existing?.aspectRatio));

  const hasContent = strokes.length > 0 || text.length > 0 || Boolean(imageDataUrl);
  const hasSameKindDefault = vault.items.some(
    (item) => item.kind === kind && item.isDefault && item.id !== existing?.id,
  );
  const isDefault = hasContent ? (input.isDefault ?? (existing?.isDefault || !hasSameKindDefault)) : false;

  const saved: SavedSignature = {
    id: existing?.id ?? input.id ?? uid('sig'),
    name: input.name.trim().slice(0, 80) || text || (kind === 'initials' ? 'Initials' : 'Signature'),
    kind,
    mode,
    inkColor,
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    strokes,
    ...(safeSvgPath ? { svgPath: safeSvgPath } : {}),
    text,
    ...(fontPreset ? { fontPreset } : {}),
    ...(imageDataUrl ? { imageDataUrl } : {}),
    aspectRatio,
    isDefault,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  if (!hasContent) {
    return { vault, saved };
  }

  let nextItems = vault.items.map((item) =>
    isDefault && item.kind === saved.kind && item.id !== saved.id
      ? { ...item, isDefault: false }
      : item,
  );

  if (existingIndex >= 0) {
    nextItems[existingIndex] = saved;
  } else {
    nextItems = [saved, ...nextItems];
  }

  // Enforce cap by evicting oldest non-default items first.
  while (nextItems.length > SIGNATURE_VAULT_CAP) {
    let evictIdx = -1;
    let oldestTs = Infinity;
    for (let i = 0; i < nextItems.length; i += 1) {
      const candidate = nextItems[i]!;
      if (candidate.id === saved.id || candidate.isDefault) continue;
      if (candidate.updatedAt < oldestTs) {
        oldestTs = candidate.updatedAt;
        evictIdx = i;
      }
    }
    if (evictIdx === -1) evictIdx = nextItems.length - 1;
    nextItems.splice(evictIdx, 1);
  }

  return {
    vault: { version: SIGNATURE_VAULT_VERSION, items: normalizeDefaults(nextItems) },
    saved,
  };
}

export function renameSignature(
  vault: SignatureVaultData,
  id: string,
  name: string,
  now = Date.now(),
): SignatureVaultData {
  const trimmed = name.trim().slice(0, 80);
  if (!trimmed) return vault;
  let changed = false;
  const items = vault.items.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    return { ...item, name: trimmed, updatedAt: now };
  });
  return changed ? { ...vault, items } : vault;
}

export function deleteSignature(vault: SignatureVaultData, id: string): SignatureVaultData {
  const target = vault.items.find((item) => item.id === id);
  if (!target) return vault;

  const remaining = vault.items.filter((item) => item.id !== id);
  if (target.isDefault) {
    const replacement = remaining.find((item) => item.kind === target.kind);
    if (replacement) {
      return {
        ...vault,
        items: remaining.map((item) =>
          item.id === replacement.id ? { ...item, isDefault: true } : item,
        ),
      };
    }
  }
  return { ...vault, items: remaining };
}

export function setDefaultSignature(
  vault: SignatureVaultData,
  id: string,
  now = Date.now(),
): SignatureVaultData {
  const target = vault.items.find((item) => item.id === id);
  if (!target) return vault;
  const items = vault.items.map((item) => {
    if (item.kind !== target.kind) return item;
    if (item.id === id) return { ...item, isDefault: true, updatedAt: now };
    return item.isDefault ? { ...item, isDefault: false } : item;
  });
  return { ...vault, items };
}

export function getDefaultSignature(
  vault: SignatureVaultData,
  kind?: SignatureKind,
): SavedSignature | null {
  const pool = kind ? vault.items.filter((item) => item.kind === kind) : vault.items;
  return pool.find((item) => item.isDefault) ?? pool[0] ?? null;
}

export function savedSignatureToPayload(item: SavedSignature): SignaturePayload {
  return {
    strokes: item.strokes,
    text: item.text,
    kind: item.kind,
    mode: item.mode,
    inkColor: item.inkColor,
    ...(item.strokeWidth !== undefined ? { strokeWidth: item.strokeWidth } : {}),
    ...(item.fontPreset ? { fontPreset: item.fontPreset } : {}),
    ...(item.svgPath ? { svgPath: item.svgPath } : {}),
    ...(item.imageDataUrl ? { imageDataUrl: item.imageDataUrl } : {}),
    aspectRatio: item.aspectRatio,
    vaultId: item.id,
  };
}
