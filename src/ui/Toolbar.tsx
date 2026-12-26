import { useEffect, useRef, useState } from 'react';

import { signatureVaultStore } from '../state/signatureVaultStore';
import { adjacentLiveIndex } from '../state/selectors';
import { useWords } from './locale';
import type { RibbonTab, ToolbarProps } from './ToolbarProps';
import { RIBBON_TABS } from './ToolbarProps';
import { ToolbarHeader } from './ToolbarHeader';
import { ToolbarActions } from './ToolbarActions';
import { ToolbarRibbon } from './ToolbarRibbon';
import { ToolbarHomeOps } from './ToolbarHomeOps';
import { ToolbarCommentOps } from './ToolbarCommentOps';
import { ToolbarOrganizeOps } from './ToolbarOrganizeOps';
import { ToolbarSignOps } from './ToolbarSignOps';
import { ToolbarProtectOps } from './ToolbarProtectOps';

export function Toolbar(props: ToolbarProps) {
  const {
    documentName,
    dirty,
    zoom,
    zoomMode,
    canUndo,
    canRedo,
    onOpen,
    onUndo,
    onRedo,
    onZoomIn,
    onZoomOut,
    onFitWidth,
    onFitPage,
    twoPages = false,
    coverPage = false,
    onToggleTwoPages,
    onToggleCoverPage,
    onSplit,
    onExtract,
    onMerge,
    onExport,
    onPrint,
    onShortcuts,
    onTemplates,
    onCompare,
    onOcr,
    clearAll,
    onClearAll,
    activePage = 0,
    totalPages = 0,
    deletedPages = [],
    onGoToPage,
    onSetZoom,
    onRotate,
    onDuplicate,
    onRemovePages,
    onRestorePages,
    deletedCount = 0,
    tool = null,
    onTool,
    color = '#000000',
    onColor,
    noteColor = '#000000',
    onNoteColor,
    onSelectStampPreset,
    onSignature,
    onInitials,
    onPlaceSavedSignature,
    vaultStore = signatureVaultStore,
    searchQuery = '',
    searchMatchesCount = 0,
    searchCursor = -1,
    onSearch,
    onMoveSearch,
    railOpen = true,
    inspectorOpen = true,
    onTogglePanel,
    onExportImages,
    onExportText,
    onOpenSection,
    selectionCount = 0,
    onSelectAll,
    onInvertSelection,
    onMoveSelected,
    onExportSelection,
    onRedactAllHits,
    highlightFields = false,
    onHighlightFields,
    showFormTabOrder = false,
    onToggleFormTabOrder,
    ribbonTab: controlledTab,
    onRibbonTab,
    ribbonOpen = true,
    onToggleRibbon,
  } = props;

  const findInput = useRef<HTMLInputElement>(null);
  const t = useWords();
  const [localTab, setLocalTab] = useState<RibbonTab>('home');
  const activeTab = controlledTab ?? localTab;
  const setTab = (next: RibbonTab) => {
    setLocalTab(next);
    onRibbonTab?.(next);
  };

  // The operations below need a document; without one they are switched off
  // instead of opening a dialog that has nothing to work on.
  const ready = documentName !== null;
  const deletedSet = new Set(deletedPages);
  const hasLivePages = ready && totalPages > 0 && deletedPages.length < totalPages;
  const prevLive = hasLivePages
    ? adjacentLiveIndex(totalPages, activePage, -1, (pos) => deletedSet.has(pos + 1))
    : null;
  const nextLive = hasLivePages
    ? adjacentLiveIndex(totalPages, activePage, 1, (pos) => deletedSet.has(pos + 1))
    : null;

  const [pageDraft, setPageDraft] = useState(hasLivePages ? String(activePage + 1) : '—');

  useEffect(() => {
    setPageDraft(hasLivePages ? String(activePage + 1) : '—');
  }, [hasLivePages, activePage]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
        if (!ready) return;
        event.preventDefault();
        findInput.current?.focus();
        findInput.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ready]);

  const commitPageJump = () => {
    if (!hasLivePages || !onGoToPage) return;
    const parsed = Number.parseInt(pageDraft, 10);
    if (Number.isNaN(parsed)) {
      setPageDraft(String(activePage + 1));
      return;
    }
    const clamped = Math.min(Math.max(parsed, 1), totalPages);
    if (deletedSet.has(clamped)) {
      setPageDraft(String(activePage + 1));
      return;
    }
    setPageDraft(String(clamped));
    onGoToPage(clamped - 1);
  };

  const searched = searchQuery.trim().length > 0;
  const shownHit = searchMatchesCount === 0 ? 0 : searchCursor + 1;

  const homeOps = (
    <ToolbarHomeOps
      onTool={onTool}
      tool={tool}
      onGoToPage={onGoToPage}
      onZoomIn={onZoomIn}
      onZoomOut={onZoomOut}
      onSetZoom={onSetZoom}
      onRotate={onRotate}
      onSplit={onSplit}
      onExtract={onExtract}
      onMerge={onMerge}
      onCompare={onCompare}
      onOcr={onOcr}
      ready={ready}
      zoom={zoom}
      zoomMode={zoomMode}
      twoPages={twoPages}
      coverPage={coverPage}
      onFitWidth={onFitWidth}
      onFitPage={onFitPage}
      onToggleTwoPages={onToggleTwoPages}
      onToggleCoverPage={onToggleCoverPage}
      hasLivePages={hasLivePages}
      prevLive={prevLive}
      nextLive={nextLive}
      pageDraft={pageDraft}
      setPageDraft={setPageDraft}
      commitPageJump={commitPageJump}
      totalPages={totalPages}
    />
  );

  const commentOps = (
    <ToolbarCommentOps
      onTool={onTool}
      tool={tool}
      onNoteColor={onNoteColor}
      onColor={onColor}
      drawStrokeWidth={props.drawStrokeWidth}
      onDrawStrokeWidth={props.onDrawStrokeWidth}
      onMeasureConfig={props.onMeasureConfig}
      color={color}
      noteColor={noteColor}
      ready={ready}
      measureUnit={props.measureUnit}
      measureScaleRatio={props.measureScaleRatio}
    />
  );

  const organizeOps = (
    <ToolbarOrganizeOps
      onRotate={onRotate}
      onDuplicate={onDuplicate}
      onRemovePages={onRemovePages}
      onRestorePages={onRestorePages}
      onTool={onTool}
      tool={tool}
      onSelectAll={onSelectAll}
      onInvertSelection={onInvertSelection}
      onMoveSelected={onMoveSelected}
      onExportSelection={onExportSelection}
      onSplit={onSplit}
      onExtract={onExtract}
      onMerge={onMerge}
      onCompare={onCompare}
      onOcr={onOcr}
      onTemplates={onTemplates}
      insertPagePreset={props.insertPagePreset}
      onInsertPagePreset={props.onInsertPagePreset}
      onInsertBlankPage={props.onInsertBlankPage}
      onInsertImages={props.onInsertImages}
      onReplacePageFromPdf={props.onReplacePageFromPdf}
      onReversePages={props.onReversePages}
      onOpenHeaderFooter={props.onOpenHeaderFooter}
      ready={ready}
      selectionCount={selectionCount}
      deletedCount={deletedCount}
    />
  );

  const signOps = (
    <ToolbarSignOps
      onTool={onTool}
      tool={tool}
      onSignature={onSignature}
      onInitials={onInitials}
      onPlaceSavedSignature={onPlaceSavedSignature}
      vaultStore={vaultStore}
      onSelectStampPreset={onSelectStampPreset}
      highlightFields={highlightFields}
      onHighlightFields={onHighlightFields}
      showFormTabOrder={showFormTabOrder}
      onToggleFormTabOrder={onToggleFormTabOrder}
      onOpenSection={onOpenSection}
      ready={ready}
    />
  );

  const protectOps = (
    <ToolbarProtectOps
      onRedactAllHits={onRedactAllHits}
      onOpenSection={onOpenSection}
      onExportImages={onExportImages}
      onExportText={onExportText}
      onOpenHeaderFooter={props.onOpenHeaderFooter}
      searchMatchesCount={searchMatchesCount}
      ready={ready}
    />
  );

  const ribbonChildren = (
    <>
      {activeTab === 'home' && homeOps}
      {activeTab === 'comment' && commentOps}
      {activeTab === 'organize' && organizeOps}
      {activeTab === 'sign' && signOps}
      {activeTab === 'protect' && protectOps}
    </>
  );

  return (
    <header className="toolbar">
      <div className="toolbar__header">
        <ToolbarHeader
          onOpen={onOpen}
          onTemplates={onTemplates}
          onUndo={onUndo}
          onRedo={onRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          onTogglePanel={onTogglePanel}
          railOpen={railOpen}
          inspectorOpen={inspectorOpen}
          onToggleRibbon={onToggleRibbon}
          ribbonOpen={ribbonOpen}
          onShortcuts={onShortcuts}
          ready={ready}
        />

        <div className="toolbar__document">
          <span className="toolbar__name">{documentName ?? t('No document')}</span>
          {dirty && (
            <span className="toolbar__dirty" data-testid="toolbar-dirty">
              {t('Unsaved')}
            </span>
          )}
        </div>

        <ToolbarActions
          findInputRef={findInput}
          onSearch={onSearch}
          onMoveSearch={onMoveSearch}
          searchQuery={searchQuery}
          searchMatchesCount={searchMatchesCount}
          clearAll={clearAll}
          onClearAll={onClearAll}
          onPrint={onPrint}
          onExport={onExport}
          ready={ready}
          searched={searched}
          shownHit={shownHit}
        />
      </div>

      {ribbonOpen && <ToolbarRibbon activeTab={activeTab} onTabChange={setTab}>{ribbonChildren}</ToolbarRibbon>}
    </header>
  );
}

export type { RibbonTab, ToolbarProps };
export { RIBBON_TABS };
