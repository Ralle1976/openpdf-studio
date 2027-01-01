/**
 * Pure geometry transforms for moving, resizing, and nudging placed BurnLayers.
 *
 * Framework-free and side-effect free so interactive stamp manipulation can be
 * unit-tested without a DOM or PDF engine.
 */
import { strokesCarryInk } from './burn';
import { displayedRect, displayedRectToUser, displayedSize, displayedToUser } from './frame';
import type { PageBox } from './frame';
import type { BurnLayer, Point, Rect } from './types';

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export const MIN_BURN_SIZE = 12;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * Converts a user-space rectangle to normalized `[0..1]` displayed page
 * coordinates (`x` left-to-right, `y` bottom-to-top).
 */
export function toNormalizedRect(rect: Rect, box: PageBox, rotation: number): Rect {
  const size = displayedSize(box, rotation);
  const pageW = Math.max(1, size.width);
  const pageH = Math.max(1, size.height);
  const disp = displayedRect(box, rotation, rect);
  const x = clamp01(disp.x / pageW);
  const y = clamp01(disp.y / pageH);
  const width = Math.min(1 - x, Math.max(0, disp.width / pageW));
  const height = Math.min(1 - y, Math.max(0, disp.height / pageH));
  return { x, y, width, height };
}

/**
 * Converts normalized `[0..1]` displayed page coordinates back into a PDF
 * user-space rectangle for the given page box and rotation.
 */
export function fromNormalizedRect(norm: Rect, box: PageBox, rotation: number): Rect {
  const size = displayedSize(box, rotation);
  const x = clamp01(norm.x);
  const y = clamp01(norm.y);
  const width = Math.min(1 - x, Math.max(0, norm.width));
  const height = Math.min(1 - y, Math.max(0, norm.height));
  return displayedRectToUser(box, rotation, {
    x: x * size.width,
    y: y * size.height,
    width: width * size.width,
    height: height * size.height,
  });
}

/**
 * Reports whether a burn layer can be moved/resized directly on the canvas.
 * Watermarks cover the entire page and redactions are security masks.
 */
export function isInteractiveBurn(layer: BurnLayer): boolean {
  return layer.kind === 'signature' || layer.kind === 'stamp' || layer.kind === 'text';
}

/**
 * Proportionally maps polyline strokes from `fromRect` into `toRect`.
 */
export function scaleStrokesToRect(
  strokes: readonly (readonly Point[])[],
  fromRect: Rect,
  toRect: Rect,
): Point[][] {
  if (strokes.length === 0) return [];
  const safeFromW = fromRect.width > 0 ? fromRect.width : 1;
  const safeFromH = fromRect.height > 0 ? fromRect.height : 1;

  return strokes.map((stroke) =>
    stroke.map((pt) => {
      const nx = (pt.x - fromRect.x) / safeFromW;
      const ny = (pt.y - fromRect.y) / safeFromH;
      return {
        x: toRect.x + nx * toRect.width,
        y: toRect.y + ny * toRect.height,
      };
    }),
  );
}

/**
 * Translates a burn layer and its strokes in PDF user space, optionally clamped
 * inside the page crop box.
 */
export function translateBurnLayer(
  layer: BurnLayer,
  deltaUser: Point,
  box?: PageBox,
): BurnLayer {
  let nextX = layer.rect.x + deltaUser.x;
  let nextY = layer.rect.y + deltaUser.y;

  if (box) {
    const minX = box.x;
    const maxX = Math.max(minX, box.x + box.width - layer.rect.width);
    const minY = box.y;
    const maxY = Math.max(minY, box.y + box.height - layer.rect.height);
    nextX = Math.min(maxX, Math.max(minX, nextX));
    nextY = Math.min(maxY, Math.max(minY, nextY));
  }

  const dx = nextX - layer.rect.x;
  const dy = nextY - layer.rect.y;
  const nextRect: Rect = { ...layer.rect, x: nextX, y: nextY };
  const nextStrokes = layer.strokes.map((stroke) =>
    stroke.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
  );

  return {
    ...layer,
    rect: nextRect,
    strokes: nextStrokes,
  };
}

export interface ResizeRectOptions {
  minSize?: number;
  preserveAspect?: boolean;
  aspectRatio?: number;
  maxBounds?: Rect;
}

/**
 * Resizes a rectangle in PDF displayed space (origin bottom-left, y pointing up).
 */
export function resizeDisplayedRect(
  rect: Rect,
  handle: ResizeHandle,
  deltaDisplayed: Point,
  options: ResizeRectOptions = {},
): Rect {
  const minSize = options.minSize ?? MIN_BURN_SIZE;
  let left = rect.x;
  let bottom = rect.y;
  let right = rect.x + rect.width;
  let top = rect.y + rect.height;

  const anchorLeft = handle === 'ne' || handle === 'se';
  const anchorBottom = handle === 'nw' || handle === 'ne';

  if (handle === 'nw' || handle === 'sw') left += deltaDisplayed.x;
  else right += deltaDisplayed.x;

  if (handle === 'nw' || handle === 'ne') top += deltaDisplayed.y;
  else bottom += deltaDisplayed.y;

  let width = right - left;
  let height = top - bottom;

  if (width < minSize) {
    width = minSize;
    if (anchorLeft) right = left + width;
    else left = right - width;
  }

  if (height < minSize) {
    height = minSize;
    if (anchorBottom) top = bottom + height;
    else bottom = top - height;
  }

  if (options.preserveAspect) {
    const ratio =
      options.aspectRatio && Number.isFinite(options.aspectRatio) && options.aspectRatio > 0
        ? options.aspectRatio
        : rect.width / Math.max(1, rect.height);
    const safeRatio = Math.min(12, Math.max(0.15, ratio));
    const widthDrivenH = width / safeRatio;
    const heightDrivenW = height * safeRatio;

    if (Math.abs(deltaDisplayed.x) >= Math.abs(deltaDisplayed.y)) {
      height = Math.max(minSize, widthDrivenH);
      width = height * safeRatio;
    } else {
      width = Math.max(minSize, heightDrivenW);
      height = width / safeRatio;
    }

    if (anchorLeft) right = left + width;
    else left = right - width;

    if (anchorBottom) top = bottom + height;
    else bottom = top - height;
  }

  if (options.maxBounds) {
    const max = options.maxBounds;
    left = Math.max(max.x, left);
    bottom = Math.max(max.y, bottom);
    right = Math.min(max.x + max.width, right);
    top = Math.min(max.y + max.height, top);
    width = Math.max(minSize, right - left);
    height = Math.max(minSize, top - bottom);
  }

  return {
    x: left,
    y: bottom,
    width: Math.max(minSize, width),
    height: Math.max(minSize, height),
  };
}

/**
 * Resizes a burn layer from a displayed-space corner handle drag, converting back
 * into PDF user space and scaling strokes and text size proportionally.
 */
export function resizeBurnLayer(
  layer: BurnLayer,
  handle: ResizeHandle,
  deltaDisplayed: Point,
  box: PageBox,
  rotation: number,
  preserveAspect?: boolean,
): BurnLayer {
  const currentDisplayed = displayedRect(box, rotation, layer.rect);
  const keepAspect =
    preserveAspect ?? (layer.kind === 'signature' || Boolean(layer.imageDataUrl));
  const aspectRatio =
    layer.aspectRatio && Number.isFinite(layer.aspectRatio) && layer.aspectRatio > 0
      ? layer.aspectRatio
      : currentDisplayed.width / Math.max(1, currentDisplayed.height);

  const nextDisplayed = resizeDisplayedRect(currentDisplayed, handle, deltaDisplayed, {
    preserveAspect: keepAspect,
    aspectRatio,
    maxBounds: {
      x: 0,
      y: 0,
      width: rotation === 90 || rotation === 270 ? box.height : box.width,
      height: rotation === 90 || rotation === 270 ? box.width : box.height,
    },
  });

  const nextUserRect = displayedRectToUser(box, rotation, nextDisplayed);
  const nextStrokes = scaleStrokesToRect(layer.strokes, layer.rect, nextUserRect);

  const scaleH = nextDisplayed.height / Math.max(1, currentDisplayed.height);
  const scalesFont =
    layer.kind === 'text' ||
    layer.quickMark === 'date' ||
    (layer.kind === 'signature' && !strokesCarryInk(layer.strokes) && !layer.imageDataUrl);
  const nextFontSize = scalesFont
    ? Math.max(6, Math.min(144, Math.round(layer.fontSize * scaleH * 10) / 10))
    : layer.fontSize;

  return {
    ...layer,
    rect: nextUserRect,
    strokes: nextStrokes,
    fontSize: nextFontSize,
  };
}

/**
 * Nudges a burn layer by `stepDisplayed` points in displayed space (`up` = +Y).
 */
export function nudgeBurnLayer(
  layer: BurnLayer,
  direction: 'left' | 'right' | 'up' | 'down',
  stepDisplayed: number,
  box: PageBox,
  rotation: number,
): BurnLayer {
  const dxDisp = direction === 'left' ? -stepDisplayed : direction === 'right' ? stepDisplayed : 0;
  const dyDisp = direction === 'up' ? stepDisplayed : direction === 'down' ? -stepDisplayed : 0;

  const originUser = displayedToUser(box, rotation, { x: 0, y: 0 });
  const shiftedUser = displayedToUser(box, rotation, { x: dxDisp, y: dyDisp });

  return translateBurnLayer(
    layer,
    { x: shiftedUser.x - originUser.x, y: shiftedUser.y - originUser.y },
    box,
  );
}
