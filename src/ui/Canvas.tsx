import { useEffect, useMemo, useRef } from 'react';

import type { PageBox } from '../core/frame';
import { pageUnderMiddle, visibleHeight, type PageSpan } from '../core/scroll';
import type { DrawingKind } from '../core/drawing';
import type { MeasureUnit } from '../core/measure';
import type { BurnLayer, FieldKind, MarkupKind, Point, Quad, Rect, TextEdit, Tool } from '../core/types';
import type { SearchMatch } from '../core/search';
import type { RailPage } from '../state/selectors';
import type { DocumentState, SignatureDraft } from '../state/types';
import { PageSheet } from './PageSheet';
import { useWords } from './locale';

interface CanvasProps {
  doc: DocumentState;
  /** The pages of the document in their current order, deleted ones removed. */
  pages: RailPage[];
  /** The crop box of every page of the source document. */
  boxes: PageBox[];
  /** Zoom in percent. */
  zoom: number;
  tool: Tool | null;
  burnText: string;
  burnSubline?: string;
  fontSize: number;
  color: string;
  /** A signature that waits to be placed on the page. */
  signature: SignatureDraft | null;
  /** The hits of the search. */
  matches: readonly SearchMatch[];
  selectedBurnId: string | null;
  activePosition: number;
  onAddMarkup: (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => void;
  onAddBurn: (layer: BurnLayer) => void;
  /** Authors a field of the form on a page. */
  onAddField: (pageId: string, kind: FieldKind, rect: Rect) => void;
  onAddTextEdit?: (pageId: string, edit: TextEdit) => void;
  onUpdateTextEdit?: (id: string, patch: Partial<TextEdit>) => void;
  onRemoveTextEdit?: (id: string) => void;
  /** Keeps the part of the page the written file carries. */
  onCrop: (pageId: string, rect: Rect) => void;
  onActivate: (position: number) => void;
  /** Brings the page of a link into view. */
  onGoToPage: (position: number) => void;
  /** Reports the space the canvas offers, so the fit modes have a reference. */
  onSize?: (size: { width: number; height: number }) => void;
  highlightFields?: boolean;
  showFormTabOrder?: boolean;
  activeFieldName?: string | null;
  focusFieldRequest?: { name: string; seq: number } | null;
  onFieldChange?: (name: string, value: string) => void;
  onFocusField?: (name: string | null) => void;
  drawStrokeWidth?: number;
  measureUnit?: MeasureUnit;
  measureScaleRatio?: number;
  onAddDrawing?: (
    pageId: string,
    kind: DrawingKind,
    start: Point,
    end: Point,
    strokes?: Point[][],
  ) => void;
  onAddMeasurement?: (pageId: string, start: Point, end: Point) => void;
}

/**
 * The page canvas.
 *
 * All pages lie in one continuous column with a gap between them; the page
 * under the middle of the viewport is the active one.
 */
export function Canvas({
  doc,
  pages,
  boxes,
  zoom,
  tool,
  burnText,
  burnSubline,
  fontSize,
  color,
  signature,
  matches,
  selectedBurnId,
  activePosition,
  onAddMarkup,
  onAddBurn,
  onAddField,
  onAddTextEdit,
  onUpdateTextEdit,
  onRemoveTextEdit,
  onCrop,
  onActivate,
  onGoToPage,
  onSize,
  highlightFields,
  showFormTabOrder,
  activeFieldName,
  focusFieldRequest,
  onFieldChange,
  onFocusField,
  drawStrokeWidth,
  measureUnit,
  measureScaleRatio,
  onAddDrawing,
  onAddMeasurement,
}: CanvasProps) {
  const t = useWords();
  const scrollport = useRef<HTMLElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const lastPosition = useRef(activePosition);
  // The page the canvas shows already: it was pointed at, or it came under
  // the middle by scrolling. A scroll to it would move it away from there.
  const reached = useRef<number | null>(null);
  // The page the canvas was last sent to. At the end of a document it never
  // reaches the middle of the port; it keeps the lead while most of it is in view.
  const aimed = useRef<number | null>(null);
  const rest = useRef<number | null>(null);

  /** Where the pages lie, counted from the top edge of the port. */
  const spans = (): PageSpan[] => {
    const port = scrollport.current;
    const stack = container.current;
    if (!port || !stack) return [];
    const edge = port.getBoundingClientRect().top;
    return [...stack.children].map((slot) => {
      const box = slot.getBoundingClientRect();
      return {
        position: Number((slot as HTMLElement).dataset.position),
        top: box.top - edge,
        bottom: box.bottom - edge,
      };
    });
  };

  useEffect(() => {
    if (lastPosition.current === activePosition) return;
    lastPosition.current = activePosition;
    if (reached.current === activePosition) {
      reached.current = null;
      return;
    }
    aimed.current = activePosition;
    const sheet = container.current?.querySelector(`[data-position="${activePosition}"]`);
    sheet?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activePosition]);

  // The page under the middle of the port becomes the active one once the
  // scrolling rests. On its way to a page the canvas passes other pages, and
  // the page it was sent to keeps the lead while most of it is in view.
  useEffect(() => {
    const port = scrollport.current;
    if (!port) return;
    const wait = () => {
      window.clearTimeout(rest.current ?? undefined);
      rest.current = window.setTimeout(() => {
        const laid = spans();
        const height = port.clientHeight;
        const page = laid.find((span) => span.position === aimed.current);
        aimed.current = null;
        if (page && visibleHeight(page, height) * 2 >= page.bottom - page.top) return;
        const position = pageUnderMiddle(laid, height / 2);
        if (position === null || position === lastPosition.current) return;
        reached.current = position;
        onActivate(position);
      }, 150);
    };
    port.addEventListener('scroll', wait, { passive: true });
    return () => {
      port.removeEventListener('scroll', wait);
      window.clearTimeout(rest.current ?? undefined);
    };
  }, [onActivate]);

  // A page under the pointer is in view; the canvas stays still while the
  // pointer works on it.
  const pointAt = (position: number) => {
    aimed.current = null;
    reached.current = position;
    onActivate(position);
  };

  // The room a page may fill is the scrollport without the padding of the
  // page stack. The stack itself grows with its pages, so its height says
  // nothing about what is visible.
  useEffect(() => {
    const port = scrollport.current;
    const stack = container.current;
    if (!port || !stack || !onSize) return;
    const report = () => {
      const padding = getComputedStyle(stack);
      const inset = (side: string) => Number.parseFloat(side) || 0;
      onSize({
        width: port.clientWidth - inset(padding.paddingLeft) - inset(padding.paddingRight),
        height: port.clientHeight - inset(padding.paddingTop) - inset(padding.paddingBottom),
      });
    };
    report();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', report);
      return () => window.removeEventListener('resize', report);
    }
    const observer = new ResizeObserver(report);
    observer.observe(port);
    observer.observe(stack);
    return () => observer.disconnect();
  }, [onSize]);

  const scale = zoom / 100;

  const hitsByPage = useMemo(() => {
    const map = new Map<number, Rect[]>();
    for (const match of matches) {
      const list = map.get(match.pageIndex) ?? [];
      list.push(match.rect);
      map.set(match.pageIndex, list);
    }
    return map;
  }, [matches]);

  return (
    <section
      className="canvas"
      role="region"
      aria-label={t('Page canvas')}
      aria-live="polite"
      ref={scrollport}
    >
      <div className="canvas__pages" ref={container}>
        {pages.map((page) => (
          <div key={page.position} data-position={page.position} className="canvas__slot">
            <PageSheet
              doc={doc}
              page={page}
              box={boxes[page.sourceIndex] ?? { x: 0, y: 0, width: 595, height: 842 }}
              scale={scale}
              tool={tool}
              burnText={burnText}
              burnSubline={burnSubline}
              fontSize={fontSize}
              color={color}
              signature={signature}
              hits={hitsByPage.get(page.sourceIndex) ?? []}
              selectedBurnId={selectedBurnId}
              onAddMarkup={onAddMarkup}
              onAddBurn={onAddBurn}
              onAddField={onAddField}
              onAddTextEdit={onAddTextEdit}
              onUpdateTextEdit={onUpdateTextEdit}
              onRemoveTextEdit={onRemoveTextEdit}
              onCrop={onCrop}
              onActivate={pointAt}
              onGoToPage={onGoToPage}
              highlightFields={highlightFields}
              showFormTabOrder={showFormTabOrder}
              activeFieldName={activeFieldName}
              focusFieldRequest={focusFieldRequest}
              onFieldChange={onFieldChange}
              onFocusField={onFocusField}
              drawStrokeWidth={drawStrokeWidth}
              measureUnit={measureUnit}
              measureScaleRatio={measureScaleRatio}
              onAddDrawing={onAddDrawing}
              onAddMeasurement={onAddMeasurement}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
