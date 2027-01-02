import type { JSX } from 'react';

import { changedFields } from '../core/acroform';
import type { BatesConfig } from '../core/bates';
import { resolveForm, typedChange } from '../core/formCalc';
import type { PdfMetadata } from '../core/metadata';
import type { OutlineEntry } from '../core/outline';
import type { PlacedField } from '../core/types';
import type { WatermarkConfig } from '../core/watermark';
import { fieldEntries } from '../state/selectors';
import type { BatesScope, DocumentState, SessionState } from '../state/types';
import { BatesPanel } from './BatesPanel';
import { FormCheckPanel } from './FormCheckPanel';
import { FormPanel } from './FormPanel';
import { InspectorGroup } from './InspectorGroup';
import { MetadataPanel } from './MetadataPanel';
import { OutlinePanel } from './OutlinePanel';
import { SignaturesPanel } from './SignaturesPanel';
import { WatermarkPanel } from './WatermarkPanel';

interface DocumentPanelsProps {
  state: SessionState;
  doc: DocumentState;
  onFieldChange: (name: string, value: string) => void;
  onFieldReset: (name: string) => void;
  onResetAllFields?: () => void;
  /** Renames a field the workbench authored. */
  onRenameField: (id: string, name: string) => void;
  /** Lays new options into a radio group the workbench authored. */
  onFieldOptions: (id: string, options: string[]) => void;
  /** Updates properties on a field the workbench authored. */
  onUpdateField?: (id: string, patch: Partial<PlacedField>) => void;
  /** Takes a field the workbench authored off its page. */
  onRemoveField: (id: string) => void;
  onFlattenForms: (flatten: boolean) => void;
  onTabOrderChange?: (order: string[]) => void;
  onToggleTabOrder?: (show: boolean) => void;
  onBatesConfig: (config: Partial<BatesConfig>) => void;
  onBatesEnabled: (enabled: boolean) => void;
  onBatesScope: (scope: BatesScope) => void;
  onWatermarkConfig: (config: Partial<WatermarkConfig>) => void;
  onWatermarkEnabled: (enabled: boolean) => void;
  onMetadataChange: (patch: Partial<PdfMetadata>) => void;
  onStripMetadata: () => void;
  onRestoreMetadata: () => void;
  onOpenOutline: (entry: OutlineEntry) => void;
  onAddBookmark?: (title?: string, afterId?: string | null) => void;
  onRenameBookmark?: (id: string, title: string) => void;
  onDeleteBookmark?: (id: string) => void;
  onMoveBookmark?: (id: string, direction: 'up' | 'down') => void;
  onIndentBookmark?: (id: string) => void;
  onOutdentBookmark?: (id: string) => void;
  highlightFields?: boolean;
  onHighlightFields?: (highlight: boolean) => void;
  activeFieldName?: string | null;
  onFocusField?: (name: string | null) => void;
  onLocateField?: (name: string, pageIndex: number) => void;
}

/**
 * The panels that belong to the open document: its form, its bookmarks, the
 * stamp the export carries, the watermark of the export and the properties of
 * the file.
 */
export function DocumentPanels({
  state,
  doc,
  onFieldChange,
  onFieldReset,
  onResetAllFields,
  onRenameField,
  onFieldOptions,
  onUpdateField,
  onRemoveField,
  onFlattenForms,
  onTabOrderChange,
  onToggleTabOrder,
  onBatesConfig,
  onBatesEnabled,
  onBatesScope,
  onWatermarkConfig,
  onWatermarkEnabled,
  onMetadataChange,
  onStripMetadata,
  onRestoreMetadata,
  onOpenOutline,
  onAddBookmark,
  onRenameBookmark,
  onDeleteBookmark,
  onMoveBookmark,
  onIndentBookmark,
  onOutdentBookmark,
  highlightFields,
  onHighlightFields,
  activeFieldName,
  onFocusField,
  onLocateField,
}: DocumentPanelsProps): JSX.Element {
  // The values with every calculation run.
  const form = resolveForm(doc.formFields, doc.formValues);
  // A field the form calculates shows its computed value and takes no typing.
  const shown = doc.formFields.map((field) =>
    form.calculated.has(field.name) ? { ...field, readOnly: true } : field,
  );

  return (
    <>
      <InspectorGroup label="Form" open={doc.formFields.length > 0 || undefined}>
        <FormPanel
          fields={shown}
          values={form.values}
          changed={changedFields(doc.formFields, form.values)}
          flatten={state.flattenForms}
          onChange={typedChange(form, onFieldChange)}
          onReset={onFieldReset}
          onResetAll={onResetAllFields}
          onFlatten={onFlattenForms}
          placed={fieldEntries(doc).map((entry) => entry.field)}
          onRenameField={onRenameField}
          onFieldOptions={onFieldOptions}
          onUpdateField={onUpdateField}
          onRemoveField={onRemoveField}
          highlight={highlightFields}
          onHighlight={onHighlightFields}
          activeFieldName={activeFieldName}
          onFocusField={onFocusField}
          onLocateField={onLocateField}
          tabOrder={doc.formTabOrder}
          showTabOrder={state.showFormTabOrder}
          onToggleTabOrder={onToggleTabOrder}
          onTabOrderChange={onTabOrderChange}
          order={doc.order}
          pageSizes={doc.pageSizes}
        />
      </InspectorGroup>

      <FormCheckPanel
        fields={doc.formFields}
        form={form}
        unread={doc.formUnread}
        onLocateField={onLocateField}
      />
      <SignaturesPanel doc={doc} onLocateField={onLocateField} />

      <InspectorGroup label="Bookmarks">
        <OutlinePanel
          entries={doc.outline}
          onOpen={onOpenOutline}
          activePageNumber={doc.active + 1}
          onAddBookmark={onAddBookmark}
          onRenameBookmark={onRenameBookmark}
          onDeleteBookmark={onDeleteBookmark}
          onMoveBookmark={onMoveBookmark}
          onIndentBookmark={onIndentBookmark}
          onOutdentBookmark={onOutdentBookmark}
        />
      </InspectorGroup>

      <InspectorGroup label="Bates numbering">
        <BatesPanel
          config={state.bates}
          enabled={state.batesEnabled}
          scope={state.batesScope}
          onConfig={onBatesConfig}
          onEnabled={onBatesEnabled}
          onScope={onBatesScope}
        />
      </InspectorGroup>

      <InspectorGroup label="Watermark on export">
        <WatermarkPanel
          config={state.watermark}
          enabled={state.watermarkEnabled}
          pageCount={doc.order.filter((entry) => !entry.deleted).length}
          onConfig={onWatermarkConfig}
          onEnabled={onWatermarkEnabled}
        />
      </InspectorGroup>

      <InspectorGroup label="Properties">
        <MetadataPanel
          metadata={doc.metadata}
          strip={doc.stripMetadata}
          onChange={onMetadataChange}
          onStrip={onStripMetadata}
          onRestore={onRestoreMetadata}
        />
      </InspectorGroup>
    </>
  );
}
