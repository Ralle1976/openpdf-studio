import { Fragment, useMemo, useRef } from 'react';

import type { PageBox } from '../core/frame';
import type { DrawingKind } from '../core/drawing';
import type { MeasureUnit } from '../core/measure';
import type { BurnLayer, FieldKind, MarkupKind, Point, Quad, Rect, TextEdit, Tool } from '../core/types';
import type { SearchMatch } from '../core/search';
import { spreadPlace } from '../core/spread';
import type { RailPage } from '../state/selectors';
import type { DocumentState, SignatureDraft } from '../state/types';
import { PageSheet } from './PageSheet';
import { useWords } from './locale';
import { useActivePage } from './useActivePage';
import { useCanvasSize } from './useCanvasSize';
import type { CanvasSize } from './useViewport';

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
  onSelectBurn?: (id: string | null) => void;
  onUpdateBurn?: (id: string, patch: Partial<BurnLayer>) => void;
  onRemoveBurn?: (id: string) => void;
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
  onSize?: (size: CanvasSize) => void;
  /** The pages lie two beside each other, as in an open book (§12). */
  twoPages?: boolean;
  /** With two pages, the first page stands alone. */
  coverPage?: boolean;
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
 * All pages lie in one continuous column with a gap between them, or two
 * beside each other in the book view (§12); the page under the middle of the
 * viewport is the active one.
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
  onSelectBurn,
  onUpdateBurn,
  onRemoveBurn,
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
  twoPages = false,
  coverPage = false,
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
  const pointAt = useActivePage(scrollport, container, activePosition, `${twoPages}:${coverPage}`, onActivate);

  useCanvasSize(scrollport, container, onSize);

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
      <div className={twoPages ? 'canvas__pages canvas__pages--two' : 'canvas__pages'} ref={container}>
        {pages.map((page, at) => {
          const place = twoPages ? spreadPlace(at, pages.length, coverPage) : null;
          return (
            <Fragment key={page.position}>
              <div data-position={page.position} className={place ? `canvas__slot canvas__slot--${place}` : 'canvas__slot'}>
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
                  onSelectBurn={onSelectBurn}
                  onUpdateBurn={onUpdateBurn}
                  onRemoveBurn={onRemoveBurn}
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
              {/* A spread is one line of the stack; the break ends it. */}
              {place && place !== 'left' && at < pages.length - 1 && <span className="canvas__break" aria-hidden="true" />}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
