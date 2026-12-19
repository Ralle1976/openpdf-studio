/**
 * The ink a sheet burns into its page.
 *
 * A layer keeps its placement in the user space of the page, so the sheet
 * hands over where it lies: the page it shows, its box and its rotation.
 */
import { createBurnLayer } from '../core/burn';
import type { BurnDraft } from '../core/burn';
import {
  displayedRectToUser,
  displayedSize,
  displayedToUser,
  userToDisplayed,
} from '../core/frame';
import type { PageBox } from '../core/frame';
import { uid } from '../core/ids';
import { defaultStampDate } from '../core/stamps';
import { QUICK_MARK_TOOLS } from '../core/types';
import type {
  BurnKind,
  BurnLayer,
  Point,
  QuickMarkKind,
  QuickMarkTool,
  Rect,
  Tool,
} from '../core/types';
import type { SignatureDraft } from '../state/types';

/** The tools that burn their ink into the page instead of annotating it. */
const BURN_TOOLS: readonly BurnKind[] = ['text', 'stamp', 'watermark', 'signature', 'redaction'];

/** Default size of a placed signature, in points. */
const SIGNATURE_WIDTH = 180;
const SIGNATURE_HEIGHT = 60;
const INITIALS_WIDTH = 84;
const DEFAULT_INK_COLOR = '#1b1f27';

/** Where a sheet lies: the page it shows and the box the page is cut to. */
export interface SheetPlacement {
  pageId: string;
  /** The crop box of the page, in points. */
  box: PageBox;
  rotation: number;
}

/** The text, size, optional subline and colour the inspector has chosen for new ink. */
export interface InkSettings {
  text: string;
  subline?: string;
  fontSize: number;
  color: string;
}

/**
 * Reports whether a tool burns its ink into the page.
 */
export function isBurnTool(tool: Tool): tool is BurnKind {
  return BURN_TOOLS.includes(tool as BurnKind);
}

/**
 * Reports whether a tool is one of the Fill & Sign quick marks.
 */
export function isQuickMarkTool(tool: Tool | null): tool is QuickMarkTool {
  return tool !== null && (QUICK_MARK_TOOLS as readonly string[]).includes(tool);
}

/** Creates a layer on the page of the sheet, placed in the user space of the page. */
function place(placement: SheetPlacement, draft: Omit<BurnDraft, 'box' | 'rotation'>): BurnLayer {
  const created = createBurnLayer(uid('burn'), {
    ...draft,
    box: placement.box,
    rotation: placement.rotation,
  });
  created.pageId = placement.pageId;
  return created;
}

function clampDisplayedBox(
  center: Point,
  width: number,
  height: number,
  pageSize: { width: number; height: number },
): Rect {
  const safeW = Math.min(width, Math.max(12, pageSize.width));
  const safeH = Math.min(height, Math.max(12, pageSize.height));
  const x = Math.min(Math.max(0, pageSize.width - safeW), Math.max(0, center.x - safeW / 2));
  const y = Math.min(Math.max(0, pageSize.height - safeH), Math.max(0, center.y - safeH / 2));
  return { x, y, width: safeW, height: safeH };
}

/** The layer a drag with a burning tool leaves between its two corners. */
export function draggedLayer(
  tool: BurnKind,
  rect: Rect,
  placement: SheetPlacement,
  ink: InkSettings,
): BurnLayer {
  const subline = tool === 'stamp' && ink.subline?.trim() ? ink.subline.trim() : undefined;
  return place(placement, {
    kind: tool,
    rect,
    text: ink.text,
    ...(subline !== undefined ? { subline } : {}),
    color: tool === 'redaction' ? '#000000' : ink.color,
    fontSize: tool === 'watermark' ? Math.max(ink.fontSize, 36) : ink.fontSize,
    opacity: tool === 'watermark' ? 0.35 : 1,
  });
}

/**
 * The layer of a watermark. It covers the whole sheet, so the place the
 * pointer was does not matter.
 */
export function watermarkLayer(placement: SheetPlacement, ink: InkSettings): BurnLayer {
  const { box } = placement;
  return place(placement, {
    kind: 'watermark',
    rect: { x: box.x, y: box.y, width: box.width, height: box.height },
    text: ink.text,
    color: ink.color,
    fontSize: Math.max(ink.fontSize, 36),
    opacity: 0.35,
  });
}

/**
 * The layer of a signature or initials, centred on the clicked point with
 * aspect-ratio preservation across rotations.
 */
export function signatureLayer(
  point: Point,
  signature: SignatureDraft,
  placement: SheetPlacement,
): BurnLayer {
  const isLegacyPlain =
    placement.rotation === 0 &&
    signature.aspectRatio === undefined &&
    signature.imageDataUrl === undefined &&
    signature.inkColor === undefined &&
    signature.fontPreset === undefined &&
    signature.svgPath === undefined &&
    signature.strokeWidth === undefined &&
    signature.kind === undefined &&
    signature.mode === undefined;

  if (isLegacyPlain) {
    const rect: Rect = {
      x: point.x - SIGNATURE_WIDTH / 2,
      y: point.y - SIGNATURE_HEIGHT / 2,
      width: SIGNATURE_WIDTH,
      height: SIGNATURE_HEIGHT,
    };
    const strokes = signature.strokes.map((stroke) =>
      stroke.map((strokePoint) => ({
        x: rect.x + strokePoint.x * rect.width,
        y: rect.y + strokePoint.y * rect.height,
      })),
    );

    return place(placement, {
      kind: 'signature',
      rect,
      text: signature.text,
      color: '#14171d',
      fontSize: 24,
      opacity: 1,
      strokes,
    });
  }

  const ratio =
    signature.aspectRatio && Number.isFinite(signature.aspectRatio) && signature.aspectRatio > 0
      ? Math.min(8, Math.max(0.25, signature.aspectRatio))
      : signature.kind === 'initials'
        ? 1.8
        : 3;

  const baseW = signature.kind === 'initials' ? INITIALS_WIDTH : SIGNATURE_WIDTH;
  let dispW = baseW;
  let dispH = Math.round((baseW / ratio) * 10) / 10;
  if (dispH > 120) {
    dispH = 120;
    dispW = Math.round(120 * ratio * 10) / 10;
  }
  if (dispH < 20) {
    dispH = 20;
    dispW = Math.round(20 * ratio * 10) / 10;
  }

  const pageSize = displayedSize(placement.box, placement.rotation);
  const dispCenter = userToDisplayed(placement.box, placement.rotation, point);
  const dispRect = clampDisplayedBox(dispCenter, dispW, dispH, pageSize);
  const rect = displayedRectToUser(placement.box, placement.rotation, dispRect);

  // SignaturePad strokes have y=0 at top, y=1 at bottom; displayed PDF space has y=0 at bottom.
  const strokes = signature.strokes.map((stroke) =>
    stroke.map((strokePoint) =>
      displayedToUser(placement.box, placement.rotation, {
        x: dispRect.x + strokePoint.x * dispRect.width,
        y: dispRect.y + (1 - strokePoint.y) * dispRect.height,
      }),
    ),
  );

  const fontSize = Math.min(36, Math.max(12, Math.round(dispRect.height * 0.65)));
  const created = place(placement, {
    kind: 'signature',
    rect,
    text: signature.text,
    color: signature.inkColor || '#14171d',
    fontSize,
    opacity: 1,
    strokes,
  });

  if (signature.imageDataUrl) created.imageDataUrl = signature.imageDataUrl;
  if (signature.svgPath) created.svgPath = signature.svgPath;
  if (signature.fontPreset) created.fontPreset = signature.fontPreset;
  if (signature.strokeWidth !== undefined) created.strokeWidth = signature.strokeWidth;
  created.aspectRatio = ratio;
  created.lockAspect = true;
  return created;
}

/**
 * Places a Fill & Sign quick mark (checkmark, cross, dot, circle, or date)
 * centred on the clicked user-space point, upright in displayed space.
 */
export function quickMarkLayer(
  tool: QuickMarkTool,
  point: Point,
  placement: SheetPlacement,
  inkOrColor: string | Partial<InkSettings> = {},
  dateText?: string,
): BurnLayer {
  const ink: Partial<InkSettings> =
    typeof inkOrColor === 'string' ? { color: inkOrColor } : inkOrColor;
  const quickMark = tool.slice(5) as QuickMarkKind;
  const pageSize = displayedSize(placement.box, placement.rotation);
  const dispCenter = userToDisplayed(placement.box, placement.rotation, point);
  const color = ink.color?.trim() || DEFAULT_INK_COLOR;
  const fontSize = Math.max(8, Math.min(36, ink.fontSize ?? 12));

  let dispW = 20;
  let dispH = 20;
  let text = '';
  let normStrokes: Point[][] = [];
  let strokeWidth: number | undefined;
  let lockAspect = true;

  switch (quickMark) {
    case 'check':
      text = '✓';
      strokeWidth = 2.2;
      normStrokes = [
        [
          { x: 0.16, y: 0.48 },
          { x: 0.42, y: 0.22 },
          { x: 0.86, y: 0.78 },
        ],
      ];
      break;
    case 'cross':
      text = '✕';
      strokeWidth = 2.2;
      normStrokes = [
        [
          { x: 0.2, y: 0.2 },
          { x: 0.8, y: 0.8 },
        ],
        [
          { x: 0.2, y: 0.8 },
          { x: 0.8, y: 0.2 },
        ],
      ];
      break;
    case 'dot':
      dispW = 14;
      dispH = 14;
      text = '•';
      break;
    case 'circle':
      dispW = 24;
      dispH = 24;
      text = '○';
      strokeWidth = 2;
      break;
    case 'date': {
      text = (dateText ?? defaultStampDate()).trim() || defaultStampDate();
      dispW = Math.max(76, Math.round(text.length * fontSize * 0.64));
      dispH = Math.max(18, Math.round(fontSize * 1.5));
      lockAspect = false;
      break;
    }
  }

  const dispRect = clampDisplayedBox(dispCenter, dispW, dispH, pageSize);
  const rect = displayedRectToUser(placement.box, placement.rotation, dispRect);
  const strokes = normStrokes.map((stroke) =>
    stroke.map((pt) =>
      displayedToUser(placement.box, placement.rotation, {
        x: dispRect.x + pt.x * dispRect.width,
        y: dispRect.y + pt.y * dispRect.height,
      }),
    ),
  );

  const created = place(placement, {
    kind: 'signature',
    rect,
    text,
    color,
    fontSize,
    opacity: 1,
    strokes,
  });

  created.quickMark = quickMark;
  if (strokeWidth !== undefined) created.strokeWidth = strokeWidth;
  if (lockAspect) {
    created.aspectRatio = dispW / dispH;
    created.lockAspect = true;
  }
  return created;
}
