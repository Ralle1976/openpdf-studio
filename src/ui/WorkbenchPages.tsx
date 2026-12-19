import type { PageBox } from '../core/frame';
import type { MarkupKind, Quad, Rect } from '../core/types';
import { useActions } from '../state/actions';
import { useCommands } from '../state/commands';
import type { RailPage } from '../state/selectors';
import type { DocumentState, SessionState } from '../state/types';
import { Canvas } from './Canvas';
import { PageRail } from './PageRail';
import type { SelectMode } from './PageRail';
import type { CanvasSize } from './useViewport';

interface WorkbenchPagesProps {
  state: SessionState;
  doc: DocumentState;
  /** The pages of the document in their current order, deleted ones included. */
  pages: RailPage[];
  /** The crop box of every page of the source document. */
  boxes: PageBox[];
  /** The burned layer the user picked in the inspector. */
  selectedBurnId: string | null;
  onSelectBurn?: (id: string | null) => void;
  onAddBurn?: (layer: import('../core/types').BurnLayer) => void;
  /** Lays a markup the sheet drew down on the page it belongs to. */
  onAddMarkup: (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => void;
  /** Selects a page in the rail: alone, toggled or as a range. */
  onSelect: (position: number, mode: SelectMode) => void;
  /** Brings the page of a link into view. */
  onGoToPage: (position: number) => void;
  /** Brings the page of a bookmark into view. */
  onOpenOutline?: (entry: { pageIndex: number | null }) => void;
  /** Reports the space the canvas offers, so the fit modes have a reference. */
  onSize: (size: CanvasSize) => void;
  highlightFields?: boolean;
  activeFieldName?: string | null;
  focusFieldRequest?: { name: string; seq: number } | null;
  onFocusField?: (name: string | null) => void;
}

/**
 * The middle of the workbench: the rail with the thumbnails and the canvas
 * with the pages.
 *
 * The rail can be closed, the canvas cannot — it is the document itself.
 */
export function WorkbenchPages({
  state,
  doc,
  pages,
  boxes,
  selectedBurnId,
  onSelectBurn,
  onAddBurn,
  onAddMarkup,
  onSelect,
  onGoToPage,
  onOpenOutline,
  onSize,
  highlightFields,
  activeFieldName,
  focusFieldRequest,
  onFocusField,
}: WorkbenchPagesProps) {
  const actions = useActions();
  const commands = useCommands();
  const visible = pages.filter((page) => !page.deleted);

  return (
    <>
      {state.railOpen && (
        <PageRail
          doc={doc}
          pages={pages}
          boxes={boxes}
          onSelect={onSelect}
          onRotate={commands.rotate}
          onDuplicate={commands.duplicatePages}
          onRemove={commands.removePages}
          onMove={commands.moveSelected}
          onReorder={commands.reorderPages}
          onOpenOutline={onOpenOutline}
        />
      )}
      <Canvas
        doc={doc}
        pages={visible}
        boxes={boxes}
        zoom={state.zoom}
        tool={state.tool}
        burnText={state.burnText}
        burnSubline={state.burnSubline}
        fontSize={state.fontSize}
        color={state.burnColor}
        signature={state.pendingSignature}
        matches={state.search.matches}
        selectedBurnId={selectedBurnId}
        onSelectBurn={onSelectBurn}
        onUpdateBurn={commands.updateBurn}
        onRemoveBurn={(id) => {
          commands.removeBurn(id);
          if (selectedBurnId === id) onSelectBurn?.(null);
        }}
        activePosition={doc.active}
        twoPages={state.twoPages}
        coverPage={state.coverPage}
        onAddMarkup={onAddMarkup}
        onAddBurn={onAddBurn ?? actions.addBurn}
        onAddField={actions.addField}
        onAddTextEdit={actions.addTextEdit}
        onUpdateTextEdit={actions.updateTextEdit}
        onRemoveTextEdit={actions.removeTextEdit}
        onCrop={commands.cropPage}
        onActivate={commands.setActivePage}
        onGoToPage={onGoToPage}
        onSize={onSize}
        highlightFields={highlightFields}
        showFormTabOrder={state.showFormTabOrder}
        activeFieldName={activeFieldName}
        focusFieldRequest={focusFieldRequest}
        onFieldChange={commands.setFieldValue}
        onFocusField={onFocusField}
        drawStrokeWidth={state.drawStrokeWidth}
        measureUnit={state.measureUnit}
        measureScaleRatio={state.measureScaleRatio}
        onAddDrawing={actions.addDrawing}
        onAddMeasurement={actions.addMeasurement}
      />
    </>
  );
}
