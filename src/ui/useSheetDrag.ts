import { useState } from 'react';
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

import { buildLineQuads, isTrivialRect, normalizeRect, rectToQuad, resolveMarkupKind } from '../core/markup';
import { clampCrop } from '../core/crop';
import { FIELD_TOOLS } from '../core/types';
import type { BurnLayer, FieldKind, FieldTool, MarkupKind, Point, Quad, Rect, Tool } from '../core/types';
import { readTextSpans } from '../pdf/render';
import type { SignatureDraft } from '../state/types';
import { draggedLayer, isBurnTool, signatureLayer, watermarkLayer } from './sheetInk';
import type { InkSettings, SheetPlacement } from './sheetInk';

/** The kind of field a field tool authors on the page. */
const FIELD_KINDS: Record<FieldTool, FieldKind> = {
  'text-field': 'text',
  'checkbox-field': 'checkbox',
  'dropdown-field': 'dropdown',
  'radio-group': 'radio',
  'signature-field': 'signature',
};

/** Reports whether a tool authors a field of the form instead of ink. */
function isFieldTool(tool: Tool): tool is FieldTool {
  return (FIELD_TOOLS as readonly string[]).includes(tool);
}

/** A drag in progress: where the pointer went down and where it is now, in pixels. */
export interface Drag {
  start: Point;
  end: Point;
}

/** What the sheet needs to turn its pointer into ink and markup. */
export interface SheetDragOptions {
  tool: Tool | null;
  /** The page the sheet shows, which gives new ink its placement. */
  placement: SheetPlacement;
  ink: InkSettings;
  /** A signature that waits to be placed on the page. */
  signature: SignatureDraft | null;
  /** The position of the page in the document, which a click activates. */
  position: number;
  proxy: React.RefObject<PDFPageProxy | null>;
  viewport: React.RefObject<PageViewport | null>;
  onAddMarkup: (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => void;
  onAddBurn: (layer: BurnLayer) => void;
  /** Authors a field of the form on the page the sheet shows. */
  onAddField: (pageId: string, kind: FieldKind, rect: Rect) => void;
  /** Keeps the part of the page the written file carries. */
  onCrop: (pageId: string, rect: Rect) => void;
  onActivate: (position: number) => void;
}

/** The pointer handlers of the canvas of a sheet, and the drag they are making. */
export interface SheetDrag {
  /** The drag that is on the way, null while the pointer is up. */
  drag: Drag | null;
  pointerDown: React.PointerEventHandler<HTMLCanvasElement>;
  pointerMove: React.PointerEventHandler<HTMLCanvasElement>;
  pointerUp: React.PointerEventHandler<HTMLCanvasElement>;
  pointerCancel: React.PointerEventHandler<HTMLCanvasElement>;
}

/**
 * Turns the pointer of the canvas into ink and markup.
 *
 * A pointer that goes down activates the page. The watermark tool places its
 * watermark at once, the signature tool places the signature under the
 * pointer, and every other tool drags a rectangle that is committed when the
 * pointer is released. The rectangle is measured in pixels and handed over in
 * the user space of the page.
 */
export function useSheetDrag(options: SheetDragOptions): SheetDrag {
  const { tool, placement, ink, signature, position, proxy, viewport, onAddMarkup, onAddBurn, onAddField, onCrop, onActivate } =
    options;
  const [drag, setDrag] = useState<Drag | null>(null);

  const toUserSpace = (point: Point): Point => {
    const view = viewport.current;
    if (!view) return point;
    const [x = 0, y = 0] = view.convertToPdfPoint(point.x, point.y);
    return { x, y };
  };

  const localPoint = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  const commit = async () => {
    const current = drag;
    setDrag(null);
    if (!current || !tool) return;

    // The threshold of §3.2.3 is a gesture the user makes, so it is measured
    // in the pixels of the sheet — a drag of four pixels at 200 % is two
    // points on the page and is still a drag.
    if (isTrivialRect(normalizeRect(current.start, current.end))) return;

    const rect = normalizeRect(toUserSpace(current.start), toUserSpace(current.end));

    // A crop is no ink and no field: the rectangle is the part of the sheet
    // the written page keeps, narrowed by the free edge of the source.
    if (tool === 'crop') {
      const crop = clampCrop(rect, placement.box);
      if (crop) onCrop(placement.pageId, crop);
      return;
    }

    // The tools of the form author a field, not ink: the rectangle is the
    // place the field takes in the file, and it stays interactive there.
    if (isFieldTool(tool)) {
      onAddField(placement.pageId, FIELD_KINDS[tool], rect);
      return;
    }

    if (isBurnTool(tool)) {
      onAddBurn(draggedLayer(tool, rect, placement, ink));
      return;
    }

    if (tool === 'edit-text') return;

    const loaded = proxy.current;
    const spans = loaded ? await readTextSpans(loaded) : [];
    const lineQuads = buildLineQuads(spans, rect);
    const kind = resolveMarkupKind(tool, lineQuads);
    const quads = lineQuads.length > 0 ? lineQuads : [rectToQuad(rect)];
    onAddMarkup(placement.pageId, kind, rect, quads);
  };

  return {
    drag,
    pointerDown: (event) => {
      onActivate(position);
      if (!tool || tool === 'edit-text') return;

      if (tool === 'watermark') {
        onAddBurn(watermarkLayer(placement, ink));
        return;
      }

      if (tool === 'signature') {
        if (signature) onAddBurn(signatureLayer(toUserSpace(localPoint(event)), signature, placement));
        return;
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      const point = localPoint(event);
      setDrag({ start: point, end: point });
    },
    pointerMove: (event) => {
      if (!drag) return;
      setDrag({ ...drag, end: localPoint(event) });
    },
    pointerUp: () => {
      if (drag) void commit();
    },
    pointerCancel: () => setDrag(null),
  };
}
