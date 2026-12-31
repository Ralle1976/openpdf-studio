import { useEffect, useRef, useState } from 'react';
import { displayedSize } from '../core/frame';
import type { PageBox } from '../core/frame';
import { pageFormWidgets } from '../core/formLayout';
import { resolveForm, typedChange } from '../core/formCalc';
import { resolveTabOrder } from '../core/formTabOrder';
import type { DrawingKind } from '../core/drawing';
import type { MeasureUnit } from '../core/measure';
import type { BurnLayer, FieldKind, MarkupKind, Point, Quad, Rect, TextEdit, Tool } from '../core/types';
import { typedValues } from '../core/typedValue';
import { sanitizeLinkUrl } from '../pdf/links';
import type { PageLink } from '../pdf/links';
import { positionOfSource } from '../state/selectors';
import type { RailPage } from '../state/selectors';
import type { DocumentState, SignatureDraft } from '../state/types';
import { PageBurnEditLayer } from './PageBurnEditLayer';
import { PageFormLayer } from './PageFormLayer';
import { PageOverlay } from './PageOverlay';
import { PageTextEditLayer } from './PageTextEditLayer';
import { usePagePaint } from './usePagePaint';
import { usePageText } from './usePageText';
import { isVectorTool, useSheetDrag } from './useSheetDrag';
import { useWords } from './locale';
import { fillWords } from './words';

interface PageSheetProps {
  doc: DocumentState;
  page: RailPage;
  /** The crop box of the page, in points. */
  box: PageBox;
  /** Zoom factor, 1 = 100 %. */
  scale: number;
  tool: Tool | null;
  /** The text a new text layer, stamp or watermark carries. */
  burnText: string;
  burnSubline?: string;
  fontSize: number;
  color: string;
  /** A signature that waits to be placed on the page. */
  signature: SignatureDraft | null;
  /** The rectangles of the search hits on this page. */
  hits: readonly Rect[];
  selectedBurnId: string | null;
  onSelectBurn?: (id: string | null) => void;
  onUpdateBurn?: (id: string, patch: Partial<BurnLayer>) => void;
  onRemoveBurn?: (id: string) => void;
  onAddMarkup: (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => void;
  onAddBurn: (layer: BurnLayer) => void;
  /** Authors a field of the form on the page. */
  onAddField: (pageId: string, kind: FieldKind, rect: Rect) => void;
  /** Authors or adjusts an inline text edit directly over existing PDF words. */
  onAddTextEdit?: (pageId: string, edit: TextEdit) => void;
  onUpdateTextEdit?: (id: string, patch: Partial<TextEdit>) => void;
  onRemoveTextEdit?: (id: string) => void;
  /** Keeps the part of the page the written file carries. */
  onCrop: (pageId: string, rect: Rect) => void;
  onActivate: (position: number) => void;
  /** Brings the page of a link into view. */
  onGoToPage: (position: number) => void;
  /** Highlights interactive AcroForm fields directly on the sheet. */
  highlightFields?: boolean;
  /** Shows 1..N tab-order badges on interactive AcroForm widgets. */
  showFormTabOrder?: boolean;
  /** Field currently focused across the page and the inspector. */
  activeFieldName?: string | null;
  /** Requests focus on a field widget living on this sheet. */
  focusFieldRequest?: { name: string; seq: number } | null;
  /** Updates the value of an interactive AcroForm field from the sheet. */
  onFieldChange?: (name: string, value: string) => void;
  /** Tracks which form field currently holds focus. */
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
 * One sheet of paper on the bench.
 *
 * The canvas holds the rendered page, the words of the page lie over it as
 * invisible text so that they can be selected and copied, the links of the
 * page stand over the words as boxes that can be pressed, and the overlay
 * above them holds the markups, the burned ink and the hits of the search.
 */
export function PageSheet({
  doc,
  page,
  box,
  scale,
  tool,
  burnText,
  burnSubline = '',
  fontSize,
  color,
  signature,
  hits,
  selectedBurnId,
  onSelectBurn,
  onUpdateBurn,
  onRemoveBurn,
  onAddMarkup,
  onAddBurn,
  onAddField,
  onAddTextEdit,
  onUpdateTextEdit,
  onRemoveTextEdit,
  onCrop,
  onActivate,
  onGoToPage,
  highlightFields = true,
  showFormTabOrder = false,
  activeFieldName = null,
  focusFieldRequest = null,
  onFieldChange,
  onFocusField,
  drawStrokeWidth = 2,
  measureUnit = 'mm',
  measureScaleRatio = 1,
  onAddDrawing,
  onAddMeasurement,
}: PageSheetProps) {
  const t = useWords();
  const sheetRef = useRef<HTMLDivElement>(null);
  // Render pages near the viewport lazily (like Thumbnail) so long documents do
  // not decode hundreds of canvases and text layers simultaneously on open.
  const [nearViewport, setNearViewport] = useState(
    () => page.position < 6 || page.active || typeof IntersectionObserver === 'undefined',
  );
  useEffect(() => {
    if (page.active) setNearViewport(true);
  }, [page.active]);
  useEffect(() => {
    if (nearViewport) return;
    const node = sheetRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [nearViewport]);

  const { canvas, proxy, viewport, size, painted, failed } = usePagePaint(doc, page, scale, nearViewport);
  const reserved = displayedSize(box, page.rotation);
  const reservedWidth = Math.max(1, Math.round(reserved.width * scale));
  const reservedHeight = Math.max(1, Math.round(reserved.height * scale));
  const { container: words, links } = usePageText(doc, page, scale, nearViewport);
  const resolvedTabOrder = resolveTabOrder(doc.formTabOrder, doc.formFields, doc.order, doc.pageSizes);
  // The values with every calculation run.
  const form = resolveForm(doc.formFields, doc.formValues);
  const formWidgets = pageFormWidgets(
    doc.formFields,
    page.sourceIndex,
    box,
    page.rotation,
    page.entry.crop,
    resolvedTabOrder,
  );
  // A link names a page of the source file; the workbench knows the pages by
  // the place they stand in the rail.
  const goToSource = (sourceIndex: number) => {
    const position = positionOfSource(doc, sourceIndex);
    if (position >= 0) onGoToPage(position);
  };
  const { drag, toUserPoint, pointerDown, pointerMove, pointerUp, pointerCancel } = useSheetDrag({
    tool,
    placement: { pageId: page.entry.id, box, rotation: page.rotation },
    ink: { text: burnText, subline: burnSubline, fontSize, color },
    signature,
    position: page.position,
    proxy,
    viewport,
    onAddMarkup,
    onAddBurn,
    onAddField,
    onCrop,
    onAddDrawing,
    onAddMeasurement,
    onActivate,
    onClearBurnSelection: () => onSelectBurn?.(null),
  });

  const vectorDrag = drag && isVectorTool(tool);
  const drawPreview = vectorDrag
    ? {
        tool,
        startScreen: drag.start,
        endScreen: drag.end,
        strokesScreen: drag.points.length > 0 ? [drag.points] : undefined,
        startUser: toUserPoint(drag.start),
        endUser: toUserPoint(drag.end),
        color,
        strokeWidth: drawStrokeWidth,
        measureUnit,
        measureScaleRatio,
      }
    : null;

  return (
      <div
        ref={sheetRef}
        className="sheet"
        data-page={page.sourceIndex}
        data-tool={tool ?? undefined}
        style={{ minWidth: reservedWidth, minHeight: reservedHeight }}
      >
        <canvas
          ref={canvas}
          className="sheet__canvas"
          style={{ width: size.width, height: size.height }}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerCancel}
        />

        <div ref={words} className="sheet__text" />

        <div className="sheet__links">
          {links.map((link, index) => (
            <PageLinkBox key={index} link={link} onGoToPage={goToSource} />
          ))}
        </div>

        {!painted && !failed && (
          <div
            className="sheet__loading"
            role="status"
            aria-label={t('Rendering page')}
            style={{ width: reservedWidth, height: reservedHeight }}
          >
            <span className="sheet__loading-card">{t('Rendering page')}</span>
          </div>
        )}

        {failed && (
          <div
            className="sheet__unavailable"
            style={{
              width: reservedWidth,
              height: reservedHeight,
            }}
          >
            <span>{t('page unavailable')}</span>
          </div>
        )}

      <PageOverlay
        entry={page.entry}
        box={box}
        rotation={page.rotation}
        viewport={viewport.current}
        width={size.width}
        height={size.height}
        scale={scale}
        hits={hits}
        selectedBurnId={selectedBurnId}
        crop={page.entry.crop}
        typed={typedValues(doc.formFields, form.values, page.sourceIndex)}
        drawPreview={drawPreview}
      />

      {onFieldChange && (
        <PageFormLayer
          pageId={page.entry.id}
          pageNumber={page.number}
          widgets={formWidgets}
          values={form.values}
          viewport={viewport.current}
          scale={scale}
          highlight={highlightFields}
          showTabOrder={showFormTabOrder}
          tabOrder={resolvedTabOrder}
          activeFieldName={activeFieldName}
          focusRequest={focusFieldRequest}
          disabled={tool !== null}
          onChange={typedChange(form, onFieldChange)}
          onFocusField={onFocusField ?? (() => undefined)}
        />
      )}

      {onSelectBurn && onUpdateBurn && onRemoveBurn && (
        <PageBurnEditLayer
          burns={page.entry.burns}
          box={box}
          rotation={page.rotation}
          viewport={viewport.current}
          scale={scale}
          disabled={tool !== null}
          selectedBurnId={selectedBurnId}
          onSelectBurn={onSelectBurn}
          onUpdateBurn={onUpdateBurn}
          onRemoveBurn={onRemoveBurn}
        />
      )}

      {onAddTextEdit && onUpdateTextEdit && onRemoveTextEdit && (
        <PageTextEditLayer
          pageId={page.entry.id}
          active={tool === 'edit-text'}
          painted={painted}
          edits={page.entry.textEdits ?? []}
          proxy={proxy}
          canvas={canvas}
          viewport={viewport}
          scale={scale}
          onAddTextEdit={onAddTextEdit}
          onUpdateTextEdit={onUpdateTextEdit}
          onRemoveTextEdit={onRemoveTextEdit}
        />
      )}

      {drag && !vectorDrag && (
        <svg
          className="sheet__overlay sheet__overlay--pending"
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          aria-hidden="true"
        >
          <rect
            className="mark mark--pending"
            x={Math.min(drag.start.x, drag.end.x)}
            y={Math.min(drag.start.y, drag.end.y)}
            width={Math.abs(drag.end.x - drag.start.x)}
            height={Math.abs(drag.end.y - drag.start.y)}
          />
        </svg>
      )}
    </div>
  );
}

/**
 * One link of the page, as a box over the words.
 *
 * A link that opens an address is an anchor; a link that jumps to a page of
 * the same document stays in the document and is a box that answers to the
 * pointer and to the keyboard.
 */
function PageLinkBox({ link, onGoToPage }: { link: PageLink; onGoToPage: (position: number) => void }) {
  const t = useWords();
  const style = {
    left: `${link.box.x}px`,
    top: `${link.box.y}px`,
    width: `${link.box.width}px`,
    height: `${link.box.height}px`,
  };

  if (link.url !== null) {
    const safeUrl = sanitizeLinkUrl(link.url);
    if (!safeUrl) return null;
    return (
      <a
        className="sheet__link"
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={fillWords(t, 'Open {url}', { url: safeUrl })}
        style={style}
        onClick={(event) => event.stopPropagation()}
      >
        {safeUrl}
      </a>
    );
  }

  const target = link.page ?? 0;
  return (
    <a
      className="sheet__link"
      role="link"
      tabIndex={0}
      aria-label={fillWords(t, 'Go to page {n}', { n: target + 1 })}
      style={style}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onGoToPage(target);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        onGoToPage(target);
      }}
    >
      {fillWords(t, 'Page {n}', { n: target + 1 })}
    </a>
  );
}
