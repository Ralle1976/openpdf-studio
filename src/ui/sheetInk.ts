/**
 * The ink a sheet burns into its page.
 *
 * A layer keeps its placement in the user space of the page, so the sheet
 * hands over where it lies: the page it shows, its box and its rotation.
 */
import { createBurnLayer } from '../core/burn';
import { uid } from '../core/ids';
import type { BurnDraft } from '../core/burn';
import type { PageBox } from '../core/frame';
import type { BurnKind, BurnLayer, Point, Rect, Tool } from '../core/types';
import type { SignatureDraft } from '../state/types';

/** The tools that burn their ink into the page instead of annotating it. */
const BURN_TOOLS: readonly BurnKind[] = ['text', 'stamp', 'watermark', 'signature', 'redaction'];

/** The size of a placed signature, in points. */
const SIGNATURE_WIDTH = 180;
const SIGNATURE_HEIGHT = 60;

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

/** The layer of a signature, placed with its centre on the point that was clicked. */
export function signatureLayer(
  point: Point,
  signature: SignatureDraft,
  placement: SheetPlacement,
): BurnLayer {
  const rect: Rect = {
    x: point.x - SIGNATURE_WIDTH / 2,
    y: point.y - SIGNATURE_HEIGHT / 2,
    width: SIGNATURE_WIDTH,
    height: SIGNATURE_HEIGHT,
  };
  // The strokes are stored relative to the signature box, so they follow it.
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
