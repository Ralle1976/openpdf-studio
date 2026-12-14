import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { CompressionPreset } from '../core/compression';
import { paperName } from '../core/paper';
import { isPdfAMode } from '../core/pdfa';
import type { PdfAMode } from '../core/pdfa';
import type { BurnLayer, Markup, Tool } from '../core/types';
import type { ExportPermissions } from '../pdf/exportTypes';
import { auditPdfAConformance } from '../pdf/pdfaAudit';
import { auditSpaceUsage } from '../pdf/spaceAudit';
import { unsavedDocuments } from '../state/keepRecord';
import { burnEntries, exportSettings, markupEntries } from '../state/selectors';
import type { DocumentState, SessionState } from '../state/types';
import { ExportPanel } from './ExportPanel';
import { FindPanel } from './FindPanel';
import { InspectorBurnedLayers, InspectorBurnTools } from './InspectorBurn';
import { InspectorDocuments } from './InspectorDocuments';
import { InspectorFieldTools } from './InspectorField';
import { InspectorGroup } from './InspectorGroup';
import { InspectorMarkupTools, InspectorSelectedMarkup } from './InspectorMarkup';
import { InspectorPage } from './InspectorPage';
import { KeepSwitch } from './KeepSwitch';
import { MarkupList } from './MarkupList';
import { useWords } from './locale';

type InspectorTab = 'all' | 'markup' | 'sign' | 'forms' | 'export';

const INSPECTOR_TABS: readonly { id: InspectorTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'markup', label: 'Markup' },
  { id: 'sign', label: 'Sign' },
  { id: 'forms', label: 'Forms' },
  { id: 'export', label: 'Export' },
];

interface InspectorProps {
  state: SessionState;
  doc: DocumentState | null;
  selectedMarkupId: string | null;
  selectedBurnId: string | null;
  onSelectMarkup: (id: string | null) => void;
  onSelectBurn: (id: string | null) => void;
  onTool: (tool: Tool | null) => void;
  onColor: (color: string) => void;
  onNoteColor?: (color: string) => void;
  onFontSize: (size: number) => void;
  onBurnText: (text: string) => void;
  onBurnSubline?: (subline: string) => void;
  onBurnColor: (color: string) => void;
  onUpdateMarkup: (id: string, patch: Partial<Markup>) => void;
  onRemoveMarkup: (id: string) => void;
  onUpdateBurn: (id: string, patch: Partial<BurnLayer>) => void;
  onRemoveBurn: (id: string) => void;
  onActivateDocument: (id: string) => void;
  onCloseDocument: (id: string) => void;
  onRotate: (delta: 90 | -90) => void;
  onDuplicate: () => void;
  onRemovePages: () => void;
  onRestorePages: () => void;
  /** Takes the crop off the active page. */
  onResetCrop: () => void;
  onSearch: (query: string) => void;
  onMoveSearch: (delta: 1 | -1) => void;
  onRedactAllHits?: () => void;
  onSignature: () => void;
  onExportRange: (expression: string) => void;
  /** The preset that makes the written file smaller. */
  onCompression: (preset: CompressionPreset) => void;
  /** The password the next export seals the file with; empty seals none. */
  onExportPassword: (password: string) => void;
  onExportPermissions?: (patch: Partial<ExportPermissions>) => void;
  onSanitize?: (sanitize: boolean) => void;
  onBlackInkOnly: (blackInkOnly: boolean) => void;
  onPdfaMode?: (mode: PdfAMode) => void;
  /** Writes every page of the document as a picture of its own. */
  onExportImages: (
    format: 'png' | 'jpeg',
    options?: { dpi?: 150 | 300; scope?: 'all' | 'selected'; zip?: boolean },
  ) => void;
  onCancelExport?: () => void;
  onExportText?: (format: 'txt' | 'md') => void;
  onOpenHeaderFooter?: () => void;
  /** The panels that belong to the open document. */
  panels: ReactNode;
  /** Throws the switch of the keeping. */
  onKeeping: (off: boolean) => void;
  /** Writes the session of the unsaved work into one file (§2.17). */
  onSaveSession: () => void;
  /** External request to jump to a specific inspector section heading. */
  focusSection?: { heading: string; seq: number } | null;
}

/**
 * The inspector: a structured Acrobat-style pane with focused section tabs.
 */
export function Inspector({
  state,
  doc,
  selectedMarkupId,
  selectedBurnId,
  onSelectMarkup,
  onSelectBurn,
  onTool,
  onColor,
  onNoteColor,
  onFontSize,
  onBurnText,
  onBurnSubline,
  onBurnColor,
  onUpdateMarkup,
  onRemoveMarkup,
  onUpdateBurn,
  onRemoveBurn,
  onActivateDocument,
  onCloseDocument,
  onRotate,
  onDuplicate,
  onRemovePages,
  onRestorePages,
  onResetCrop,
  onSearch,
  onMoveSearch,
  onRedactAllHits,
  onSignature,
  onExportRange,
  onCompression,
  onExportPassword,
  onExportPermissions,
  onSanitize,
  onBlackInkOnly,
  onPdfaMode,
  onExportImages,
  onCancelExport,
  onExportText,
  onOpenHeaderFooter,
  panels,
  onKeeping,
  onSaveSession,
  focusSection,
}: InspectorProps) {
  const t = useWords();
  const root = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<InspectorTab>('all');
  const entries = doc ? markupEntries(doc) : [];
  const burns = doc ? burnEntries(doc) : [];
  const selected = entries.find((entry) => entry.markup.id === selectedMarkupId) ?? null;
  const size = doc ? doc.pageSizes[doc.order[doc.active]?.sourceIndex ?? 0] : undefined;
  const format = size ? paperName(size.width, size.height) : null;
  const activeEntry = doc ? doc.order[doc.active] : undefined;
  const deletedCount = doc ? doc.order.filter((entry) => entry.deleted).length : 0;
  const canSaveSession = unsavedDocuments(state).length > 0 || state.waiting.length > 0;
  const spaceAudit = useMemo(() => (doc ? auditSpaceUsage(doc.pdf) : null), [doc?.id, doc?.pdf]);
  const pdfaReport = useMemo(
    () => (doc && isPdfAMode(state.pdfaMode) ? auditPdfAConformance(doc, exportSettings(state), state.pdfaMode) : null),
    [doc, state],
  );

  useEffect(() => {
    if (!focusSection) return;
    setTab('all');
    const raf = requestAnimationFrame(() => {
      const container = root.current;
      if (!container) return;
      const targetHeading = t(focusSection.heading);
      const heading = [...container.querySelectorAll('h2')].find(
        (candidate) => candidate.textContent?.trim() === targetHeading || candidate.textContent?.trim() === focusSection.heading,
      );
      if (!heading) return;
      const details = heading.closest('details');
      if (details) details.open = true;
      const top =
        heading.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop;
      container.scrollTop = Math.max(0, top - 52);
    });
    return () => cancelAnimationFrame(raf);
  }, [focusSection, t]);

  const showMarkup = tab === 'all' || tab === 'markup';
  const showSign = tab === 'all' || tab === 'sign';
  const showForms = tab === 'all' || tab === 'forms';
  const showExport = tab === 'all' || tab === 'export';

  return (
    <aside className="inspector" aria-label={t('Inspector')} ref={root}>
      <div className="inspector__tabs" role="tablist" aria-label={t('Inspector sections')}>
        {INSPECTOR_TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-label={t(entry.label)}
            aria-selected={tab === entry.id}
            className={`inspector__tab${tab === entry.id ? ' inspector__tab--active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {t(entry.label)}
          </button>
        ))}
      </div>

      {showMarkup && (
        <InspectorMarkupTools
          tool={state.tool}
          color={state.color}
          noteColor={state.noteColor}
          onTool={onTool}
          onColor={onColor}
          onNoteColor={onNoteColor}
        />
      )}

      {showSign && (
        <InspectorBurnTools
          tool={state.tool}
          text={state.burnText}
          subline={state.burnSubline}
          fontSize={state.fontSize}
          color={state.burnColor}
          onTool={onTool}
          onText={onBurnText}
          onSubline={onBurnSubline}
          onFontSize={onFontSize}
          onColor={onBurnColor}
          onSignature={onSignature}
        />
      )}

      {showForms && <InspectorFieldTools tool={state.tool} onTool={onTool} />}

      {showMarkup && (
        <InspectorSelectedMarkup
          selected={selected}
          onUpdateMarkup={onUpdateMarkup}
          onRemoveMarkup={onRemoveMarkup}
          onSelectMarkup={onSelectMarkup}
        />
      )}

      {doc && (tab === 'all' || tab === 'export') && (
        <InspectorPage
          size={size}
          format={format}
          crop={activeEntry?.crop ?? null}
          tool={state.tool}
          onTool={onTool}
          onRotate={onRotate}
          onDuplicate={onDuplicate}
          onRemovePages={onRemovePages}
          onRestorePages={onRestorePages}
          onResetCrop={onResetCrop}
          deletedCount={deletedCount}
          onExportRange={onExportRange}
        />
      )}

      {doc && tab === 'all' && (
        <InspectorGroup label="Find" open>
          <FindPanel
            query={state.search.query}
            matches={state.search.matches}
            cursor={state.search.cursor}
            onSearch={onSearch}
            onMove={onMoveSearch}
            onRedactAll={onRedactAllHits}
          />
        </InspectorGroup>
      )}

      {showMarkup && (
        <InspectorGroup label="Markups" open={tab === 'markup' || undefined}>
          <MarkupList
            entries={entries}
            selectedId={selectedMarkupId}
            onSelect={onSelectMarkup}
            onRemove={onRemoveMarkup}
          />
        </InspectorGroup>
      )}

      {showSign && (
        <InspectorBurnedLayers
          entries={burns}
          selectedId={selectedBurnId}
          onSelect={onSelectBurn}
          onUpdate={onUpdateBurn}
          onRemove={onRemoveBurn}
        />
      )}

      {tab === 'all' && state.order.length > 0 && (
        <InspectorDocuments
          state={state}
          onActivateDocument={onActivateDocument}
          onCloseDocument={onCloseDocument}
        />
      )}

      {doc && (tab === 'all' || tab === 'forms' || tab === 'export') && panels}

      {doc && showExport && (
        <InspectorGroup label="Export" open={tab === 'export' || undefined}>
          <ExportPanel
            compression={state.compression}
            onCompression={onCompression}
            password={state.exportPassword}
            onPassword={onExportPassword}
            permissions={state.exportPermissions}
            onPermissions={onExportPermissions}
            sanitize={state.sanitizeOnExport}
            onSanitize={onSanitize}
            audit={spaceAudit}
            blackInkOnly={state.exportBlackInkOnly}
            onBlackInkOnly={onBlackInkOnly}
            pdfaMode={state.pdfaMode}
            onPdfaMode={onPdfaMode}
            pdfaReport={pdfaReport}
            onImages={onExportImages}
            selectionCount={doc.selection.length}
            exportRunning={state.exportRunning}
            exportProgress={state.exportProgress}
            onCancelExport={onCancelExport}
            onExportText={onExportText}
            onOpenHeaderFooter={onOpenHeaderFooter}
          />
        </InspectorGroup>
      )}

      {doc && showExport && (
        <InspectorGroup label="Keeping" open>
          <KeepSwitch off={state.keep.status === 'off'} onChange={onKeeping} />
          <button type="button" className="btn" onClick={onSaveSession} disabled={!canSaveSession}>
            {t('Save the session')}
          </button>
          <p className="inspector__note">
            {t(
              'Writes the open documents with their unsaved work into one file, to carry them to another machine.',
            )}
          </p>
        </InspectorGroup>
      )}
    </aside>
  );
}
