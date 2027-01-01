/**
 * Signature & Initials Vault domain.
 *
 * Framework-free and side-effect free so every vault rule can be unit-tested
 * without a DOM or canvas. The paths and the paper cleanup of the ink are
 * signatureInk.
 */
import { uid } from './ids';
import { isKeepableRaster } from './imageDataUrl';
import { clamp01, strokesToSvgPath } from './signatureInk';
import {
  CONTROL_CHARS,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_SVG_PATH_LENGTH,
  RASTER_IMAGE_DATA_URL,
} from './keptParse';
import type { Point } from './types';

function sanitizeImageDataUrl(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > MAX_IMAGE_DATA_URL_LENGTH ||
    CONTROL_CHARS.test(value) ||
    !RASTER_IMAGE_DATA_URL.test(value)
  ) {
    return undefined;
  }
  // The vault takes a signature by its type alone, so a PNG or JPEG it holds may not
  // decode. The header of an image names its size: one that names more than a
  // canvas takes is no image to place.
  return isKeepableRaster(value) ? value : undefined;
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

export type SignatureKind = 'signature' | 'initials';
export type SignatureCreateMode = 'draw' | 'type' | 'image';
export type SignatureFontPreset =
  | 'classic-script'
  | 'fine-nib'
  | 'editorial-serif'
  | 'architect-sans';
export type { StrokePoint } from './signatureInk';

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
    if (!Array.isArray(stroke)) continue;
    const points = stroke.filter(isPoint).map((pt) => ({ x: clamp01(pt.x), y: clamp01(pt.y) }));
    if (points.length > 0) out.push(points);
  }
  return out;
}

function normalizeSavedSignature(raw: unknown): SavedSignature | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return null;

  const strokes = normalizeStrokes(obj.strokes);
  const text = typeof obj.text === 'string' ? obj.text : '';
  const imageDataUrl = sanitizeImageDataUrl(obj.imageDataUrl);
  const safeSvgPath = sanitizeSvgPath(obj.svgPath);

  if (strokes.length === 0 && text.trim().length === 0 && !imageDataUrl) return null;

  const kind: SignatureKind = obj.kind === 'initials' ? 'initials' : 'signature';
  const mode: SignatureCreateMode =
    obj.mode === 'type' || obj.mode === 'image' || obj.mode === 'draw'
      ? obj.mode
      : imageDataUrl && strokes.length === 0 && !text
        ? 'image'
        : text.trim().length > 0 && strokes.length === 0
          ? 'type'
          : 'draw';

  const inkColor =
    typeof obj.inkColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(obj.inkColor)
      ? obj.inkColor
      : DEFAULT_SIGNATURE_INK;
  const strokeWidth =
    typeof obj.strokeWidth === 'number' && Number.isFinite(obj.strokeWidth) && obj.strokeWidth > 0
      ? Math.min(8, Math.max(0.8, obj.strokeWidth))
      : undefined;

  const fontPreset = SIGNATURE_TYPE_PRESETS.some((p) => p.id === obj.fontPreset)
    ? (obj.fontPreset as SignatureFontPreset)
    : undefined;

  const rawRatio = typeof obj.aspectRatio === 'number' && Number.isFinite(obj.aspectRatio) ? obj.aspectRatio : 3;
  const aspectRatio = Math.min(12, Math.max(0.25, rawRatio));

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 80)
      : text.trim() || (kind === 'initials' ? 'Initials' : 'Signature');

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
    ...(safeSvgPath
      ? { svgPath: safeSvgPath }
      : strokes.length > 0
        ? { svgPath: strokesToSvgPath(strokes) }
        : {}),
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
 * Inserts or updates a signature/initials item in the vault, enforcing cap & defaults.
 */
export function upsertSignature(
  vault: SignatureVaultData,
  input: SaveSignatureInput,
  now = Date.now(),
): { vault: SignatureVaultData; saved: SavedSignature } {
  const existingIndex = input.id ? vault.items.findIndex((item) => item.id === input.id) : -1;
  const existing = existingIndex >= 0 ? vault.items[existingIndex] : undefined;

  const strokes = normalizeStrokes(input.strokes ?? existing?.strokes ?? []);
  const text = (input.text ?? existing?.text ?? '').trim();
  const imageDataUrl = sanitizeImageDataUrl(input.imageDataUrl ?? existing?.imageDataUrl);
  const safeSvgPath = sanitizeSvgPath(input.svgPath ?? existing?.svgPath);
  const hasSameKindDefault = vault.items.some(
    (item) => item.kind === input.kind && item.isDefault && item.id !== existing?.id,
  );
  const isDefault = input.isDefault ?? (existing?.isDefault || !hasSameKindDefault);

  const saved: SavedSignature = {
    id: existing?.id ?? input.id ?? uid('sig'),
    name: input.name.trim().slice(0, 80) || text || (input.kind === 'initials' ? 'Initials' : 'Signature'),
    kind: input.kind,
    mode: input.mode,
    inkColor: input.inkColor ?? existing?.inkColor ?? DEFAULT_SIGNATURE_INK,
    ...(input.strokeWidth ?? existing?.strokeWidth
      ? { strokeWidth: input.strokeWidth ?? existing?.strokeWidth }
      : {}),
    strokes,
    ...(safeSvgPath
      ? { svgPath: safeSvgPath }
      : strokes.length > 0
        ? { svgPath: strokesToSvgPath(strokes) }
        : {}),
    text,
    ...(input.fontPreset ?? existing?.fontPreset
      ? { fontPreset: input.fontPreset ?? existing?.fontPreset }
      : {}),
    ...(imageDataUrl ? { imageDataUrl } : {}),
    aspectRatio: Math.min(12, Math.max(0.25, input.aspectRatio ?? existing?.aspectRatio ?? 3)),
    isDefault,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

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
