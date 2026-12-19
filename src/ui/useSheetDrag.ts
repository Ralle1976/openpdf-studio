import { useRef, useState } from 'react';
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

import { buildLineQuads, isTrivialRect, normalizeRect, rectToQuad, resolveMarkupKind } from '../core/markup';
import { clampCrop } from '../core/crop';
import type { DrawingKind } from '../core/drawing';
import { FIELD_TOOLS, QUICK_MARK_TOOLS } from '../core/types';
import type {
  BurnLayer,
  FieldKind,
  FieldTool,
  MarkupKind,
  Point,
  Quad,
  QuickMarkTool,
  Rect,
  Tool,
} from '../core/types';
import { readTextSpans } from '../pdf/render';
import type { SignatureDraft } from '../state/types';
import { draggedLayer, isBurnTool, quickMarkLayer, signatureLayer, watermarkLayer } from './sheetInk';
import type { InkSettings, SheetPlacement } from './sheetInk';

const FIELD_KINDS: Record<FieldTool, FieldKind> = {
  'text-field': 'text',
  'checkbox-field': 'checkbox',
  'dropdown-field': 'dropdown',
  'radio-group': 'radio',
  'signature-field': 'signature',
};

const DRAW_KINDS: Partial<Record<Tool, DrawingKind>> = {
  'draw-line': 'line',
  'draw-arrow': 'arrow',
  'draw-ellipse': 'ellipse',
  'draw-ink': 'ink',
};

function isFieldTool(tool: Tool): tool is FieldTool {
  return (FIELD_TOOLS as readonly string[]).includes(tool);
}

function isQuickMarkTool(tool: Tool): tool is QuickMarkTool {
  return (QUICK_MARK_TOOLS as readonly string[]).includes(tool);
}

export function isVectorTool(tool: Tool | null): boolean {
  return tool !== null && (tool in DRAW_KINDS || tool === 'measure-distance');
}

/** A drag in progress: start, current end, and captured freehand points in pixels. */
export interface Drag {
  start: Point;
  end: Point;
  points: Point[];
}

export interface SheetDragOptions {
  tool: Tool | null;
  placement: SheetPlacement;
  ink: InkSettings;
  signature: SignatureDraft | null;
  position: number;
  proxy: React.RefObject<PDFPageProxy | null>;
  viewport: React.RefObject<PageViewport | null>;
  onAddMarkup: (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => void;
  onAddBurn: (layer: BurnLayer) => void;
  onAddField: (pageId: string, kind: FieldKind, rect: Rect) => void;
  onCrop: (pageId: string, rect: Rect) => void;
  onAddDrawing?: (
    pageId: string,
    kind: DrawingKind,
    start: Point,
    end: Point,
    strokes?: Point[][],
  ) => void;
  onAddMeasurement?: (pageId: string, start: Point, end: Point) => void;
  onActivate: (position: number) => void;
  onClearBurnSelection?: () => void;
}

export interface SheetDrag {
  drag: Drag | null;
  toUserPoint: (point: Point) => Point;
  pointerDown: React.PointerEventHandler<HTMLCanvasElement>;
  pointerMove: React.PointerEventHandler<HTMLCanvasElement>;
  pointerUp: React.PointerEventHandler<HTMLCanvasElement>;
  pointerCancel: React.PointerEventHandler<HTMLCanvasElement>;
}

/**
 * Turns canvas pointer gestures into markup, fields, burned layers, drawings, and measurements.
 */
export function useSheetDrag(options: SheetDragOptions): SheetDrag {
  const {
    tool,
    placement,
    ink,
    signature,
    position,
    proxy,
    viewport,
    onAddMarkup,
    onAddBurn,
    onAddField,
    onCrop,
    onAddDrawing,
    onAddMeasurement,
    onActivate,
    onClearBurnSelection,
  } = options;
  const [drag, setDrag] = useState<Drag | null>(null);
  const strokeRef = useRef<Point[]>([]);

  const toUserPoint = (point: Point): Point => {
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
    const captured = strokeRef.current;
    strokeRef.current = [];
    setDrag(null);
    if (!current || !tool) return;

    if (tool === 'measure-distance') {
      if (Math.hypot(current.end.x - current.start.x, current.end.y - current.start.y) < 5) return;
      onAddMeasurement?.(placement.pageId, toUserPoint(current.start), toUserPoint(current.end));
      return;
    }

    const drawKind = DRAW_KINDS[tool];
    if (drawKind) {
      if (drawKind === 'ink') {
        const pts = captured.length >= 2 ? captured : [current.start, current.end];
        const totalMove = pts.reduce(
          (acc, pt, idx) =>
            idx === 0 ? 0 : acc + Math.hypot(pt.x - pts[idx - 1]!.x, pt.y - pts[idx - 1]!.y),
          0,
        );
        if (totalMove < 4) return;
        const userPts = pts.map(toUserPoint);
        onAddDrawing?.(
          placement.pageId,
          'ink',
          userPts[0]!,
          userPts[userPts.length - 1]!,
          [userPts],
        );
        return;
      }
      if (drawKind === 'ellipse') {
        if (isTrivialRect(normalizeRect(current.start, current.end))) return;
      } else if (Math.hypot(current.end.x - current.start.x, current.end.y - current.start.y) < 5) {
        return;
      }
      onAddDrawing?.(placement.pageId, drawKind, toUserPoint(current.start), toUserPoint(current.end));
      return;
    }

    if (isTrivialRect(normalizeRect(current.start, current.end))) return;

    const rect = normalizeRect(toUserPoint(current.start), toUserPoint(current.end));

    if (tool === 'crop') {
      const crop = clampCrop(rect, placement.box);
      if (crop) onCrop(placement.pageId, crop);
      return;
    }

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
    const kind = resolveMarkupKind(tool as MarkupKind, lineQuads);
    const quads = lineQuads.length > 0 ? lineQuads : [rectToQuad(rect)];
    onAddMarkup(placement.pageId, kind, rect, quads);
  };

  return {
    drag,
    toUserPoint,
    pointerDown: (event) => {
      onActivate(position);
      if (!tool) {
        onClearBurnSelection?.();
        return;
      }
      if (tool === 'edit-text') return;

      if (tool === 'watermark') {
        onAddBurn(watermarkLayer(placement, ink));
        return;
      }

      if (tool === 'signature') {
        if (signature) onAddBurn(signatureLayer(toUserPoint(localPoint(event)), signature, placement));
        return;
      }

      if (isQuickMarkTool(tool)) {
        onAddBurn(quickMarkLayer(tool, toUserPoint(localPoint(event)), placement, ink.color));
        return;
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      const point = localPoint(event);
      strokeRef.current = [point];
      setDrag({ start: point, end: point, points: [point] });
    },
    pointerMove: (event) => {
      if (!drag) return;
      const pt = localPoint(event);
      if (tool === 'draw-ink') strokeRef.current.push(pt);
      setDrag({
        start: drag.start,
        end: pt,
        points: tool === 'draw-ink' ? [...strokeRef.current] : [],
      });
    },
    pointerUp: () => {
      if (drag) void commit();
    },
    pointerCancel: () => {
      strokeRef.current = [];
      setDrag(null);
    },
  };
}
