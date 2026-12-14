import { normalizeFieldName } from '../core/acroform';
import type { Tool } from '../core/types';
import { useActions } from '../state/actions';
import { useCommands } from '../state/commands';
import type { DocumentState, SessionState } from '../state/types';
import { DocumentPanels } from './DocumentPanels';
import { Inspector } from './Inspector';

interface WorkbenchInspectorProps {
  state: SessionState;
  doc: DocumentState;
  /** The markup the user picked in the inspector. */
  selectedMarkupId: string | null;
  /** The burned layer the user picked in the inspector. */
  selectedBurnId: string | null;
  onSelectMarkup: (id: string | null) => void;
  onSelectBurn: (id: string | null) => void;
  /** Removes a markup and clears the hold the inspector has on it. */
  onRemoveMarkup: (id: string) => void;
  /** Brings the page of a bookmark into view. */
  onOpenOutline: (entry: { pageIndex: number | null }) => void;
  /** Opens the dialog that places a signature on a page. */
  onSignature: () => void;
  highlightFields?: boolean;
  onHighlightFields?: (highlight: boolean) => void;
  activeFieldName?: string | null;
  onFocusField?: (name: string | null) => void;
  onLocateField?: (name: string, pageIndex: number) => void;
  focusSection?: { heading: string; seq: number } | null;
  onOpenHeaderFooter?: () => void;
}

/**
 * The right column of the workbench: the inspector and the panels that belong
 * to the open document.
 */
export function WorkbenchInspector({
  state,
  doc,
  selectedMarkupId,
  selectedBurnId,
  onSelectMarkup,
  onSelectBurn,
  onRemoveMarkup,
  onOpenOutline,
  onSignature,
  highlightFields,
  onHighlightFields,
  activeFieldName,
  onFocusField,
  onLocateField,
  focusSection,
  onOpenHeaderFooter,
}: WorkbenchInspectorProps) {
  const actions = useActions();
  const commands = useCommands();

  return (
    <Inspector
      state={state}
      doc={doc}
      selectedMarkupId={selectedMarkupId}
      selectedBurnId={selectedBurnId}
      onSelectMarkup={onSelectMarkup}
      onSelectBurn={onSelectBurn}
      onTool={(tool: Tool | null) => commands.setTool(tool)}
      onColor={commands.setColor}
      onNoteColor={commands.setNoteColor}
      onFontSize={commands.setFontSize}
      onBurnText={commands.setBurnText}
      onBurnSubline={commands.setBurnSubline}
      onBurnColor={commands.setBurnColor}
      onUpdateMarkup={commands.updateMarkup}
      onRemoveMarkup={onRemoveMarkup}
      onUpdateBurn={commands.updateBurn}
      onRemoveBurn={commands.removeBurn}
      onActivateDocument={commands.activateDocument}
      onCloseDocument={actions.closeDocument}
      onRotate={commands.rotate}
      onDuplicate={commands.duplicatePages}
      onRemovePages={commands.removePages}
      onRestorePages={commands.restorePages}
      onResetCrop={() => {
        const entry = doc.order[doc.active];
        if (entry) commands.cropPage(entry.id, null);
      }}
      onSearch={(query) => void actions.runSearch(query)}
      onMoveSearch={commands.moveSearch}
      onRedactAllHits={() => {
        actions.redactAllSearchHits();
      }}
      onSignature={onSignature}
      onExportRange={(expression) => void actions.exportRange(expression)}
      onCompression={commands.setCompression}
      onExportPassword={commands.setExportPassword}
      onExportPermissions={commands.setExportPermissions}
      onSanitize={commands.setSanitizeOnExport}
      onBlackInkOnly={commands.setBlackInk}
      onPdfaMode={commands.setPdfaMode}
      onExportImages={(format, opts) => void actions.exportPageImages(format, opts)}
      onCancelExport={() => void actions.cancelExport()}
      onExportText={(format) => void actions.exportTextDocument(format)}
      onOpenHeaderFooter={onOpenHeaderFooter}
      panels={
        <DocumentPanels
          state={state}
          doc={doc}
          onFieldChange={commands.setFieldValue}
          onFieldReset={commands.resetField}
          onResetAllFields={commands.resetAllFields}
          onRenameField={(id, name) =>
            actions.updateField(id, { name: normalizeFieldName(name, 'Field') })
          }
          onFieldOptions={(id, options) => actions.updateField(id, { options })}
          onUpdateField={actions.updateField}
          onRemoveField={actions.removeField}
          onFlattenForms={commands.setFlattenForms}
          onTabOrderChange={commands.setFormTabOrder}
          onToggleTabOrder={commands.setShowFormTabOrder}
          onBatesConfig={commands.setBates}
          onBatesEnabled={commands.setBatesEnabled}
          onBatesScope={commands.setBatesScope}
          onWatermarkConfig={commands.setWatermark}
          onWatermarkEnabled={commands.setWatermarkEnabled}
          onMetadataChange={commands.setMetadata}
          onStripMetadata={commands.stripMetadata}
          onRestoreMetadata={commands.restoreMetadata}
          onOpenOutline={onOpenOutline}
          onAddBookmark={actions.addBookmark}
          onRenameBookmark={actions.renameBookmark}
          onDeleteBookmark={actions.deleteBookmark}
          onMoveBookmark={actions.moveBookmark}
          onIndentBookmark={actions.indentBookmark}
          onOutdentBookmark={actions.outdentBookmark}
          highlightFields={highlightFields}
          onHighlightFields={onHighlightFields}
          activeFieldName={activeFieldName}
          onFocusField={onFocusField}
          onLocateField={onLocateField}
        />
      }
      onKeeping={actions.setKeepingOff}
      onSaveSession={() => void actions.saveSession()}
      focusSection={focusSection}
    />
  );
}
