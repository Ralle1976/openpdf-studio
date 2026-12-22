import { useEffect, useRef, useState } from 'react';

import { MARKUP_INK, NOTE_INK, NOTE_PRESETS } from '../core/palette';
import { DRAWING_STROKE_WIDTHS } from '../core/drawing';
import { MEASURE_SCALE_PRESETS } from '../core/measure';
import type { MeasureUnit } from '../core/measure';
import type { PageSizePreset } from '../core/pageOps';
import { STAMP_PRESETS, defaultStampDate, stampPresetLabel } from '../core/stamps';
import { savedSignatureToPayload, strokesToSvgPath } from '../core/signatureVault';
import type { SavedSignature } from '../core/signatureVault';
import type { BurnKind, MarkupKind, QuickMarkTool, Tool } from '../core/types';
import { ZOOM_MAX, ZOOM_MIN } from '../core/zoom';
import { signatureVaultStore, useSignatureVault } from '../state/signatureVaultStore';
import { adjacentLiveIndex } from '../state/selectors';
import type { SignatureVaultStore } from '../state/signatureVaultStore';
import type { SignatureDraft, ZoomMode } from '../state/types';
import { OrganizeBar } from './OrganizeBar';
import {
  BatesIcon,
  BoxShapeIcon,
  CheckboxFieldIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClearTrashIcon,
  CropIcon,
  CursorHandIcon,
  DropdownFieldIcon,
  EditTextIcon,
  ExportSaveIcon,
  ExtractIcon,
  FolderOpenIcon,
  HighlightIcon,
  InfoTabIcon,
  InitialsIcon,
  MergeIcon,
  PrintIcon,
  QuickCheckIcon,
  QuickCircleIcon,
  QuickCrossIcon,
  QuickDateIcon,
  QuickDotIcon,
  RadioFieldIcon,
  RedactIcon,
  RedoIcon,
  RibbonToolsIcon,
  SearchIcon,
  ShortcutsIcon,
  SidebarLeftIcon,
  SidebarRightIcon,
  SigFieldIcon,
  SignaturePenIcon,
  SlantedTextIcon,
  SplitIcon,
  StampIcon,
  StickyNoteIcon,
  StrikeoutIcon,
  TemplatesIcon,
  TextFieldIcon,
  TextTypeIcon,
  UnderlineIcon,
  UndoIcon,
  WatermarkIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './icons';
import { LocaleSwitch, useLocale, useWords } from './locale';
import { ToolbarCompareGroup } from './ToolbarCompareGroup';
import { ToolbarLayoutGroup } from './ToolbarLayoutGroup';
import { DeleteIcon, DuplicateIcon, MoveDownIcon, MoveUpIcon, RotateBackIcon, RotateForwardIcon } from './railIcons';
import { fillWords } from './words';

export type RibbonTab = 'home' | 'comment' | 'organize' | 'sign' | 'protect';

const ZOOM_PRESETS = [50, 75, 100, 125, 150, 200] as const;

const RIBBON_TABS: readonly { id: RibbonTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'comment', label: 'Comment' },
  { id: 'organize', label: 'Organize' },
  { id: 'sign', label: 'Fill & Sign' },
  { id: 'protect', label: 'Protect & Export' },
];

const MARKUP_ITEMS: readonly { kind: MarkupKind; label: string; key: string }[] = [
  { kind: 'highlight', label: 'Highlight', key: 'H' },
  { kind: 'underline', label: 'Underline', key: 'U' },
  { kind: 'strikeout', label: 'Strikeout', key: 'S' },
  { kind: 'box', label: 'Box', key: 'B' },
  { kind: 'note', label: 'Note', key: 'N' },
];

const BURN_ITEMS: readonly { kind: BurnKind; label: string; hint: string }[] = [
  { kind: 'text', label: 'Text', hint: 'Drag on the page' },
  { kind: 'stamp', label: 'Stamp', hint: 'Drag on the page' },
  { kind: 'watermark', label: 'Slanted text', hint: 'Click on the page' },
  { kind: 'redaction', label: 'Redact', hint: 'Drag over what to remove' },
];

const QUICK_MARK_ITEMS: readonly { tool: QuickMarkTool; label: string }[] = [
  { tool: 'mark-check', label: 'Checkmark' },
  { tool: 'mark-cross', label: 'Cross' },
  { tool: 'mark-dot', label: 'Dot' },
  { tool: 'mark-circle', label: 'Circle mark' },
  { tool: 'mark-date', label: 'Date stamp' },
];

function QuickMarkIcon({ tool }: { tool: QuickMarkTool }) {
  switch (tool) {
    case 'mark-check':
      return <QuickCheckIcon />;
    case 'mark-cross':
      return <QuickCrossIcon />;
    case 'mark-dot':
      return <QuickDotIcon />;
    case 'mark-circle':
      return <QuickCircleIcon />;
    case 'mark-date':
      return <QuickDateIcon />;
  }
}

function VaultThumb({ item }: { item: SavedSignature }) {
  if (item.imageDataUrl) {
    return <img className="toolbar__vaultimg" src={item.imageDataUrl} alt="" />;
  }
  if (item.svgPath || item.strokes.length > 0) {
    return (
      <svg className="toolbar__vaultsvg" viewBox="0 0 520 180" aria-hidden="true">
        <path
          d={item.svgPath ?? strokesToSvgPath(item.strokes)}
          fill="none"
          stroke={item.inkColor}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <span className="toolbar__vaulttxt" style={{ color: item.inkColor }}>
      {item.text || item.name}
    </span>
  );
}

function MarkupToolIcon({ kind }: { kind: MarkupKind }) {
  switch (kind) {
    case 'highlight':
      return <HighlightIcon />;
    case 'underline':
      return <UnderlineIcon />;
    case 'strikeout':
      return <StrikeoutIcon />;
    case 'box':
      return <BoxShapeIcon />;
    case 'note':
      return <StickyNoteIcon />;
  }
}

function BurnToolIcon({ kind }: { kind: BurnKind }) {
  switch (kind) {
    case 'text':
      return <TextTypeIcon />;
    case 'stamp':
      return <StampIcon />;
    case 'watermark':
      return <SlantedTextIcon />;
    case 'redaction':
      return <RedactIcon />;
  }
}

interface ToolbarProps {
  documentName: string | null;
  dirty: boolean;
  zoom: number;
  zoomMode: ZoomMode;
  canUndo: boolean;
  canRedo: boolean;
  onOpen: (files: File[]) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  /** The pages lie two beside each other, as in an open book (§12). */
  twoPages?: boolean;
  coverPage?: boolean;
  onToggleTwoPages: () => void;
  onToggleCoverPage: () => void;
  onSplit: () => void;
  onExtract: () => void;
  onMerge: () => void;
  onExport: () => void;
  onPrint: () => void;
  onShortcuts: () => void;
  onTemplates?: () => void;
  onCompare?: () => void;
  onOcr?: () => void;
  /** A document is open or the browser holds a kept copy: the way out of everything stands in the bar. */
  clearAll: boolean;
  onClearAll: () => void;
  activePage?: number;
  totalPages?: number;
  deletedPages?: readonly number[];
  onGoToPage?: (position: number) => void;
  onSetZoom?: (zoom: number) => void;
  onRotate?: (delta: 90 | -90) => void;
  onDuplicate?: () => void;
  onRemovePages?: () => void;
  onRestorePages?: () => void;
  deletedCount?: number;
  tool?: Tool | null;
  onTool?: (tool: Tool | null) => void;
  color?: string;
  onColor?: (color: string) => void;
  noteColor?: string;
  onNoteColor?: (color: string) => void;
  onSelectStampPreset?: (text: string, color: string, subline: string) => void;
  onSignature?: () => void;
  onInitials?: () => void;
  onPlaceSavedSignature?: (draft: SignatureDraft) => void;
  vaultStore?: SignatureVaultStore;
  searchQuery?: string;
  searchMatchesCount?: number;
  searchCursor?: number;
  onSearch?: (query: string) => void;
  onMoveSearch?: (delta: 1 | -1) => void;
  railOpen?: boolean;
  inspectorOpen?: boolean;
  onTogglePanel?: (panel: 'rail' | 'inspector') => void;
  onExportImages?: (format: 'png' | 'jpeg') => void;
  onOpenSection?: (heading: string) => void;
  selectionCount?: number;
  onSelectAll?: () => void;
  onInvertSelection?: () => void;
  onMoveSelected?: (direction: 'up' | 'down') => void;
  onExportSelection?: () => void;
  onRedactAllHits?: () => void;
  highlightFields?: boolean;
  onHighlightFields?: (highlight: boolean) => void;
  showFormTabOrder?: boolean;
  onToggleFormTabOrder?: (show: boolean) => void;
  ribbonTab?: RibbonTab;
  onRibbonTab?: (tab: RibbonTab) => void;
  ribbonOpen?: boolean;
  onToggleRibbon?: () => void;
  drawStrokeWidth?: number;
  onDrawStrokeWidth?: (width: number) => void;
  measureUnit?: MeasureUnit;
  measureScaleRatio?: number;
  onMeasureConfig?: (unit: MeasureUnit, scaleRatio: number) => void;
  insertPagePreset?: PageSizePreset;
  onInsertPagePreset?: (preset: PageSizePreset) => void;
  onInsertBlankPage?: (where: 'before' | 'after') => void;
  onInsertImages?: (files: File[], where: 'after') => void;
  onReplacePageFromPdf?: (file: File, pageNumber1Based: number) => void;
  onReversePages?: () => void;
  onOpenHeaderFooter?: () => void;
  onExportText?: (format: 'txt' | 'md') => void;
}

/**
 * Desktop PDF quick-access header and tabbed Acrobat-style ribbon.
 */
export function Toolbar({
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
  color = MARKUP_INK[0]?.color ?? '',
  onColor,
  noteColor = NOTE_INK.color,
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
  drawStrokeWidth = 2,
  onDrawStrokeWidth,
  measureUnit = 'mm',
  measureScaleRatio = 1,
  onMeasureConfig,
  insertPagePreset = 'match',
  onInsertPagePreset,
  onInsertBlankPage,
  onInsertImages,
  onReplacePageFromPdf,
  onReversePages,
  onOpenHeaderFooter,
  onExportText,
}: ToolbarProps) {
  const picker = useRef<HTMLInputElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const findTimer = useRef<number | null>(null);
  const t = useWords();
  const locale = useLocale();
  const vault = useSignatureVault(vaultStore);
  const [vaultOpen, setVaultOpen] = useState(false);
  const vaultWrapRef = useRef<HTMLDivElement>(null);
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
  const [findValue, setFindValue] = useState(searchQuery);

  useEffect(() => {
    setPageDraft(hasLivePages ? String(activePage + 1) : '—');
  }, [hasLivePages, activePage]);

  useEffect(() => {
    setFindValue(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (!vaultOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (vaultWrapRef.current && !vaultWrapRef.current.contains(event.target as Node)) {
        setVaultOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVaultOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [vaultOpen]);

  useEffect(
    () => () => {
      if (findTimer.current !== null) window.clearTimeout(findTimer.current);
    },
    [],
  );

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

  const scheduleFind = (next: string) => {
    setFindValue(next);
    if (!onSearch) return;
    if (findTimer.current !== null) window.clearTimeout(findTimer.current);
    findTimer.current = window.setTimeout(() => onSearch(next), 220);
  };

  const searched = searchQuery.trim().length > 0;
  const shownHit = searchMatchesCount === 0 ? 0 : searchCursor + 1;

  return (
    <header className="toolbar">
      <div className="toolbar__header">
        <div className="toolbar__brand">
          <span className="toolbar__mark" aria-hidden="true" />
          <span className="toolbar__title">OpenPDF Studio</span>
        </div>

        <div className="toolbar__qa" role="group" aria-label={t('Quick access')}>
          <input
            ref={picker}
            type="file"
            accept="application/pdf,.pdf,.opsession"
            className="visually-hidden"
            aria-label={t('Open a PDF')}
            tabIndex={-1}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              if (files.length > 0) onOpen(files);
              event.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Open document')}
            title={t('Open document')}
            onClick={() => picker.current?.click()}
          >
            <FolderOpenIcon />
            <span className="toolbar__btnlabel">{t('Open')}</span>
          </button>
          {onTemplates && (
            <button
              type="button"
              className="btn btn--ghost toolbar__btn"
              aria-label={t('Examples and templates')}
              title={t('Examples and templates')}
              onClick={onTemplates}
            >
              <TemplatesIcon />
              <span className="toolbar__btnlabel">{t('Templates')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Undo')}
            title={t('Undo')}
            onClick={onUndo}
            disabled={!canUndo}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Redo')}
            title={t('Redo')}
            onClick={onRedo}
            disabled={!canRedo}
          >
            <RedoIcon />
          </button>
          {onTogglePanel && (
            <span className="toolbar__sep" aria-hidden="true" />
          )}
          {onTogglePanel && (
            <>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Toggle thumbnail rail')}
                title={t('Toggle thumbnail rail')}
                aria-pressed={railOpen}
                onClick={() => onTogglePanel('rail')}
              >
                <SidebarLeftIcon />
              </button>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Toggle inspector')}
                title={t('Toggle inspector')}
                aria-pressed={inspectorOpen}
                disabled={!ready}
                onClick={() => onTogglePanel('inspector')}
              >
                <SidebarRightIcon />
              </button>
              <span className="toolbar__sep" aria-hidden="true" />
            </>
          )}
          {onToggleRibbon && (
            <button
              type="button"
              className="btn btn--ghost toolbar__btn toolbar__ribbontoggle"
              aria-label={t('Tools')}
              title={t('Tools')}
              aria-expanded={ribbonOpen}
              disabled={!ready}
              onClick={onToggleRibbon}
            >
              <RibbonToolsIcon />
              <span className="toolbar__btnlabel">{t('Tools')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost toolbar__btn"
            aria-label={t('Keyboard shortcuts')}
            title={t('Help & Keyboard Shortcuts')}
            onClick={onShortcuts}
          >
            <ShortcutsIcon />
            <span className="toolbar__btnlabel">{t('Help')}</span>
          </button>
        </div>

        <div className="toolbar__document">
          <span className="toolbar__name">{documentName ?? t('No document')}</span>
          {dirty && (
            <span className="toolbar__dirty" data-testid="toolbar-dirty">
              {t('Unsaved')}
            </span>
          )}
        </div>

        <div className="toolbar__actions">
          {onSearch && (
            <div className="toolbar__find">
              <SearchIcon />
              <input
                ref={findInput}
                type="search"
                className="input toolbar__find-input"
                aria-label={t('Quick find')}
                placeholder={t('Find (Ctrl+F)')}
                disabled={!ready}
                value={findValue}
                onChange={(event) => scheduleFind(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (findTimer.current !== null) window.clearTimeout(findTimer.current);
                    onSearch(findValue);
                  }
                }}
              />
              {ready && searched && (
                <span className="toolbar__findcount num" data-testid="toolbar-find-count">
                  {searchMatchesCount === 0
                    ? t('no hits')
                    : fillWords(t, '{n} of {m}', { n: shownHit, m: searchMatchesCount })}
                </span>
              )}
              {onMoveSearch && (
                <>
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Find previous')}
                    title={t('Find previous')}
                    disabled={!ready || searchMatchesCount === 0}
                    onClick={() => onMoveSearch(-1)}
                  >
                    <ChevronUpIcon />
                  </button>
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Find next')}
                    title={t('Find next')}
                    disabled={!ready || searchMatchesCount === 0}
                    onClick={() => onMoveSearch(1)}
                  >
                    <ChevronDownIcon />
                  </button>
                </>
              )}
            </div>
          )}

          {clearAll && (
            <button
              type="button"
              className="btn btn--danger toolbar__btn"
              aria-label={t('Close everything and clear this browser')}
              title={t('Close everything and clear this browser')}
              onClick={onClearAll}
            >
              <ClearTrashIcon />
              <span>{t('Clear all')}</span>
            </button>
          )}

          <LocaleSwitch />

          <div className="toolbar__export">
            <button
              type="button"
              className="btn toolbar__btn"
              aria-label={t('Print document')}
              title={t('Print document')}
              onClick={onPrint}
              disabled={!ready}
            >
              <PrintIcon />
              <span className="toolbar__btnlabel">{t('Print')}</span>
            </button>
            <button
              type="button"
              className="btn btn--primary toolbar__btn"
              aria-label={t('Export document')}
              title={t('Export document')}
              onClick={onExport}
              disabled={!ready}
            >
              <ExportSaveIcon />
              <span>{t('Export')}</span>
            </button>
          </div>
        </div>
      </div>

      {ribbonOpen && (
      <div className="toolbar__ribbon">
        <div className="toolbar__tabs" role="tablist" aria-label={t('Ribbon tabs')}>
          {RIBBON_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-label={t(tab.label)}
              aria-selected={activeTab === tab.id}
              className={`toolbar__tab${activeTab === tab.id ? ' toolbar__tab--active' : ''}`}
              onClick={() => setTab(tab.id)}
            >
              {t(tab.label)}
            </button>
          ))}
        </div>

        <div className="toolbar__ops" role="tabpanel" aria-label={t(RIBBON_TABS.find((tab) => tab.id === activeTab)?.label ?? 'Home')}>
          {activeTab === 'home' && (
            <>
              {onTool && (
                <div className="toolbar__group">
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Select and pan')}
                    title={t('Select and pan')}
                    aria-pressed={ready && tool === null}
                    disabled={!ready}
                    onClick={() => onTool(null)}
                  >
                    <CursorHandIcon />
                    <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Edit text')}
                    title={t('Click any text on the page to edit inline')}
                    aria-pressed={ready && tool === 'edit-text'}
                    disabled={!ready}
                    onClick={() => onTool(tool === 'edit-text' ? null : 'edit-text')}
                  >
                    <EditTextIcon />
                    <span className="toolbar__btnlabel">{t('Edit Text')}</span>
                  </button>
                </div>
              )}

              {onGoToPage && (
                <div className="toolbar__group toolbar__nav">
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Previous page')}
                    title={t('Previous page')}
                    disabled={!hasLivePages || prevLive === null}
                    onClick={() => prevLive !== null && onGoToPage(prevLive)}
                  >
                    <ChevronUpIcon />
                  </button>
                  <div className="toolbar__pagejump">
                    <input
                      type="text"
                      inputMode="numeric"
                      className="input toolbar__page-input num"
                      aria-label={t('Page jump')}
                      title={!hasLivePages ? t('Open a document to jump to a page') : t('Page jump')}
                      disabled={!hasLivePages}
                      value={hasLivePages ? pageDraft : '—'}
                      onChange={(event) => setPageDraft(event.target.value)}
                      onBlur={commitPageJump}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitPageJump();
                        }
                      }}
                    />
                    <span className="toolbar__pagetotal num">
                      {hasLivePages ? `/ ${totalPages}` : '/ —'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Next page')}
                    title={t('Next page')}
                    disabled={!hasLivePages || nextLive === null}
                    onClick={() => nextLive !== null && onGoToPage(nextLive)}
                  >
                    <ChevronDownIcon />
                  </button>
                </div>
              )}

              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn btn--icon"
                  aria-label={t('Zoom out')}
                  title={t('Zoom out')}
                  onClick={onZoomOut}
                  disabled={!ready || zoom <= ZOOM_MIN}
                >
                  <ZoomOutIcon />
                </button>
                {ready && (
                  <span className="toolbar__zoom num" data-testid="zoom-level">
                    {`${Math.round(zoom)}%`}
                  </span>
                )}
                {onSetZoom && (
                  <span className="toolbar__zoomwrap">
                    <select
                      className="input toolbar__zoomselect num"
                      aria-label={t('Zoom presets')}
                      title={t('Zoom presets')}
                      disabled={!ready}
                      value=""
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (Number.isFinite(next) && next > 0) onSetZoom(next);
                      }}
                    >
                      <option value="" disabled aria-hidden="true" />
                      {ZOOM_PRESETS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}%
                        </option>
                      ))}
                    </select>
                    <span className="toolbar__zoomcaret" aria-hidden="true">
                      <ChevronDownIcon />
                    </span>
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn--icon"
                  aria-label={t('Zoom in')}
                  title={t('Zoom in')}
                  onClick={onZoomIn}
                  disabled={!ready || zoom >= ZOOM_MAX}
                >
                  <ZoomInIcon />
                </button>
              </div>

              <ToolbarLayoutGroup
                ready={ready}
                zoomMode={zoomMode}
                twoPages={twoPages}
                coverPage={coverPage}
                onFitWidth={onFitWidth}
                onFitPage={onFitPage}
                onToggleTwoPages={onToggleTwoPages}
                onToggleCoverPage={onToggleCoverPage}
              />

              {onRotate && (
                <div className="toolbar__group">
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Rotate counter-clockwise')}
                    title={t('Rotate counter-clockwise')}
                    disabled={!ready}
                    onClick={() => onRotate(-90)}
                  >
                    <RotateBackIcon />
                  </button>
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={t('Rotate clockwise')}
                    title={t('Rotate clockwise')}
                    disabled={!ready}
                    onClick={() => onRotate(90)}
                  >
                    <RotateForwardIcon />
                  </button>
                </div>
              )}

              <div className="toolbar__pair">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Split document')}
                  title={t('Split document')}
                  onClick={onSplit}
                  disabled={!ready}
                >
                  <SplitIcon />
                  <span className="toolbar__btnlabel">{t('Split')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Extract pages')}
                  title={t('Extract pages')}
                  onClick={onExtract}
                  disabled={!ready}
                >
                  <ExtractIcon />
                  <span className="toolbar__btnlabel">{t('Extract')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Merge documents')}
                  title={t('Merge documents')}
                  onClick={onMerge}
                  disabled={!ready}
                >
                  <MergeIcon />
                  <span className="toolbar__btnlabel">{t('Merge')}</span>
                </button>
              </div>

              <ToolbarCompareGroup
                ready={ready}
                onCompare={onCompare}
                onOcr={onOcr}
                onTemplates={onTemplates}
              />
            </>
          )}

          {activeTab === 'comment' && (
            <>
              {onTool && (
                <div className="toolbar__group">
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Select and pan')}
                    aria-pressed={ready && tool === null}
                    disabled={!ready}
                    onClick={() => onTool(null)}
                  >
                    <CursorHandIcon />
                    <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
                  </button>
                </div>
              )}
              <div className="toolbar__group">
                {MARKUP_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={fillWords(t, '{label} ({key})', { label: t(item.label), key: item.key })}
                    aria-pressed={tool === item.kind}
                    disabled={!ready || !onTool}
                    onClick={() => onTool?.(tool === item.kind ? null : item.kind)}
                  >
                    <MarkupToolIcon kind={item.kind} />
                    <span className="toolbar__btnlabel">{t(item.label)}</span>
                  </button>
                ))}
              </div>
              {tool === 'note' && onNoteColor ? (
                <div className="toolbar__group toolbar__swatches" role="group" aria-label={t('Sticky note colour presets')}>
                  {NOTE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="swatch"
                      style={{ '--swatch': preset.ink.color } as React.CSSProperties}
                      aria-label={fillWords(t, '{label} note ink', { label: t(preset.label) })}
                      title={t(preset.label)}
                      aria-pressed={noteColor === preset.ink.color}
                      disabled={!ready}
                      onClick={() => onNoteColor(preset.ink.color)}
                    />
                  ))}
                </div>
              ) : (
                onColor && (
                  <div className="toolbar__group toolbar__swatches" role="group" aria-label={t('Markup colour')}>
                    {MARKUP_INK.map((swatch) => (
                      <button
                        key={swatch.color}
                        type="button"
                        className="swatch"
                        style={{ '--swatch': swatch.color } as React.CSSProperties}
                        aria-label={fillWords(t, '{name} ink', { name: t(swatch.name) })}
                        aria-pressed={color === swatch.color}
                        disabled={!ready}
                        onClick={() => onColor(swatch.color)}
                      />
                    ))}
                  </div>
                )
              )}
              {onTool && (
                <div className="toolbar__group" role="group" aria-label={t('Drawing and measure tools')}>
                  {(
                    [
                      ['draw-line', 'Line'],
                      ['draw-arrow', 'Arrow'],
                      ['draw-ellipse', 'Ellipse'],
                      ['draw-ink', 'Freehand ink'],
                      ['measure-distance', 'Measure'],
                    ] as const
                  ).map(([drawTool, label]) => (
                    <button
                      key={drawTool}
                      type="button"
                      className="btn toolbar__btn"
                      aria-label={t(label)}
                      aria-pressed={tool === drawTool}
                      disabled={!ready}
                      onClick={() => onTool(tool === drawTool ? null : drawTool)}
                    >
                      <span className="toolbar__btnlabel">{t(label)}</span>
                    </button>
                  ))}
                  {onDrawStrokeWidth && (
                    <select
                      className="input toolbar__zoomselect num"
                      aria-label={t('Stroke width')}
                      title={t('Stroke width')}
                      disabled={!ready}
                      value={drawStrokeWidth}
                      onChange={(event) => onDrawStrokeWidth(Number(event.target.value) || 2)}
                    >
                      {DRAWING_STROKE_WIDTHS.map((w) => (
                        <option key={w} value={w}>
                          {w} pt
                        </option>
                      ))}
                    </select>
                  )}
                  {onMeasureConfig && (
                    <select
                      className="input toolbar__zoomselect"
                      aria-label={t('Measurement scale')}
                      title={t('Measurement scale')}
                      disabled={!ready}
                      value={`${measureScaleRatio}:${measureUnit}`}
                      onChange={(event) => {
                        const [ratioRaw, unitRaw] = event.target.value.split(':');
                        onMeasureConfig((unitRaw as MeasureUnit) || 'mm', Number(ratioRaw) || 1);
                      }}
                    >
                      {MEASURE_SCALE_PRESETS.map((preset) => (
                        <option key={preset.id} value={`${preset.ratio}:${preset.unit}`}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'organize' && (
            <>
              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Rotate counter-clockwise')}
                  disabled={!ready || !onRotate}
                  onClick={() => onRotate?.(-90)}
                >
                  <RotateBackIcon />
                  <span className="toolbar__btnlabel">-90°</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Rotate clockwise')}
                  disabled={!ready || !onRotate}
                  onClick={() => onRotate?.(90)}
                >
                  <RotateForwardIcon />
                  <span className="toolbar__btnlabel">+90°</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Duplicate page')}
                  disabled={!ready || !onDuplicate}
                  onClick={() => onDuplicate?.()}
                >
                  <DuplicateIcon />
                  <span className="toolbar__btnlabel">{t('Duplicate')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Delete selected pages')}
                  disabled={!ready || !onRemovePages}
                  onClick={() => onRemovePages?.()}
                >
                  <DeleteIcon />
                  <span className="toolbar__btnlabel">{t('Delete')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Restore deleted pages')}
                  disabled={!ready || deletedCount === 0 || !onRestorePages}
                  onClick={() => onRestorePages?.()}
                >
                  <span>{t('Restore')}</span>
                </button>
              </div>
              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Crop page')}
                  aria-pressed={tool === 'crop'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'crop' ? null : 'crop')}
                >
                  <CropIcon />
                  <span className="toolbar__btnlabel">{t('Crop')}</span>
                </button>
              </div>
              <div className="toolbar__group">
                {onSelectAll && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Select all pages')}
                    disabled={!ready}
                    onClick={onSelectAll}
                  >
                    <span>{t('Select all')}</span>
                  </button>
                )}
                {onInvertSelection && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Invert selection')}
                    disabled={!ready}
                    onClick={onInvertSelection}
                  >
                    <span>{t('Invert')}</span>
                  </button>
                )}
                {onMoveSelected && (
                  <>
                    <button
                      type="button"
                      className="btn btn--icon"
                      aria-label={t('Move page up')}
                      title={t('Move page up')}
                      disabled={!ready}
                      onClick={() => onMoveSelected('up')}
                    >
                      <MoveUpIcon />
                    </button>
                    <button
                      type="button"
                      className="btn btn--icon"
                      aria-label={t('Move page down')}
                      title={t('Move page down')}
                      disabled={!ready}
                      onClick={() => onMoveSelected('down')}
                    >
                      <MoveDownIcon />
                    </button>
                  </>
                )}
                {onExportSelection && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Export selection')}
                    disabled={!ready || selectionCount === 0}
                    onClick={onExportSelection}
                  >
                    <span>
                      {selectionCount > 0
                        ? fillWords(t, 'Export selection ({n})', { n: selectionCount })
                        : t('Export selection')}
                    </span>
                  </button>
                )}
              </div>
              <div className="toolbar__pair">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Split document')}
                  onClick={onSplit}
                  disabled={!ready}
                >
                  <SplitIcon />
                  <span className="toolbar__btnlabel">{t('Split')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Extract pages')}
                  onClick={onExtract}
                  disabled={!ready}
                >
                  <ExtractIcon />
                  <span className="toolbar__btnlabel">{t('Extract')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Merge documents')}
                  onClick={onMerge}
                  disabled={!ready}
                >
                  <MergeIcon />
                  <span className="toolbar__btnlabel">{t('Merge')}</span>
                </button>
              </div>

              <ToolbarCompareGroup
                ready={ready}
                onCompare={onCompare}
                onOcr={onOcr}
                onTemplates={onTemplates}
              />
              {onInsertBlankPage &&
                onInsertImages &&
                onReplacePageFromPdf &&
                onReversePages &&
                onOpenHeaderFooter &&
                onInsertPagePreset && (
                  <OrganizeBar
                    ready={ready}
                    preset={insertPagePreset}
                    onPresetChange={onInsertPagePreset}
                    onInsertBlank={onInsertBlankPage}
                    onInsertImages={onInsertImages}
                    onReplacePageFromPdf={onReplacePageFromPdf}
                    onReverseOrder={onReversePages}
                    onOpenHeaderFooter={onOpenHeaderFooter}
                  />
                )}
            </>
          )}

          {activeTab === 'sign' && (
            <>
              {onTool && (
                <div className="toolbar__group">
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Select and pan')}
                    aria-pressed={ready && tool === null}
                    disabled={!ready}
                    onClick={() => onTool(null)}
                  >
                    <CursorHandIcon />
                    <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
                  </button>
                </div>
              )}
              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Signature (draw or type)')}
                  disabled={!ready || !onSignature}
                  onClick={() => onSignature?.()}
                >
                  <SignaturePenIcon />
                  <span className="toolbar__btnlabel">{t('Sign')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Create initials')}
                  disabled={!ready || (!onInitials && !onSignature)}
                  onClick={() => (onInitials ? onInitials() : onSignature?.())}
                >
                  <InitialsIcon />
                  <span className="toolbar__btnlabel">{t('Initials')}</span>
                </button>
                <div className="toolbar__vaultwrap" ref={vaultWrapRef}>
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Saved signatures')}
                    aria-expanded={vaultOpen}
                    aria-haspopup="true"
                    disabled={!ready}
                    onClick={() => setVaultOpen((open) => !open)}
                  >
                    <span className="toolbar__btnlabel">{t('Saved signatures')}</span>
                    {vault.items.length > 0 && (
                      <span className="toolbar__vaultcount num">{vault.items.length}</span>
                    )}
                    <ChevronDownIcon />
                  </button>
                  {vaultOpen && ready && (
                    <div
                      className="toolbar__popover"
                      role="region"
                      aria-label={t('Saved signatures')}
                    >
                      {vault.items.length === 0 ? (
                        <div className="toolbar__vaultempty">
                          <p>{t('No saved signatures yet.')}</p>
                          {onSignature && (
                            <button
                              type="button"
                              className="btn btn--primary"
                              onClick={() => {
                                setVaultOpen(false);
                                onSignature();
                              }}
                            >
                              {t('Create signature')}
                            </button>
                          )}
                        </div>
                      ) : (
                        <ul className="toolbar__vaultlist">
                          {vault.items.map((item) => (
                            <li key={item.id} className="toolbar__vaultrow">
                              <button
                                type="button"
                                className="toolbar__vaultuse"
                                aria-label={fillWords(t, 'Place saved {name}', { name: item.name })}
                                onClick={() => {
                                  onPlaceSavedSignature?.(savedSignatureToPayload(item));
                                  setVaultOpen(false);
                                }}
                              >
                                <span className="toolbar__vaultthumb">
                                  <VaultThumb item={item} />
                                </span>
                                <span className="toolbar__vaultmeta">
                                  <span className="toolbar__vaultname">{item.name}</span>
                                  <span className="toolbar__vaultkind">
                                    {t(item.kind === 'initials' ? 'Initials' : 'Signature')}
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                className="btn btn--danger toolbar__vaultdel"
                                aria-label={fillWords(t, 'Delete saved {name}', { name: item.name })}
                                onClick={() => vaultStore.remove(item.id)}
                              >
                                ×
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
                {vault.items.length > 0 && !vaultOpen && (
                  <div className="toolbar__sigstrip" role="group" aria-label={t('Saved signatures')}>
                    {vault.items.slice(0, 3).map((item) => (
                      <span key={item.id} className="toolbar__sigpair">
                        <button
                          type="button"
                          className="btn toolbar__sigchip"
                          aria-label={fillWords(t, 'Place saved {name}', { name: item.name })}
                          disabled={!ready}
                          onClick={() => onPlaceSavedSignature?.(savedSignatureToPayload(item))}
                        >
                          <span className="toolbar__sigchiplabel">{item.name}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger toolbar__sigchipdel"
                          aria-label={fillWords(t, 'Delete saved {name}', { name: item.name })}
                          disabled={!ready}
                          onClick={() => vaultStore.remove(item.id)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {onTool && (
                <div className="toolbar__group" role="group" aria-label={t('Quick marks')}>
                  {QUICK_MARK_ITEMS.map((item) => (
                    <button
                      key={item.tool}
                      type="button"
                      className="btn toolbar__btn"
                      aria-label={t(item.label)}
                      aria-pressed={tool === item.tool}
                      disabled={!ready}
                      onClick={() => onTool(tool === item.tool ? null : item.tool)}
                    >
                      <QuickMarkIcon tool={item.tool} />
                      <span className="toolbar__btnlabel">{t(item.label)}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="toolbar__group">
                {BURN_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={fillWords(t, '{label} ({hint})', { label: t(item.label), hint: t(item.hint) })}
                    aria-pressed={tool === item.kind}
                    disabled={!ready || !onTool}
                    onClick={() => onTool?.(tool === item.kind ? null : item.kind)}
                  >
                    <BurnToolIcon kind={item.kind} />
                    <span className="toolbar__btnlabel">{t(item.label)}</span>
                  </button>
                ))}
              </div>
              {onSelectStampPreset && (
                <div className="toolbar__group" role="group" aria-label={t('Stamp presets')}>
                  {STAMP_PRESETS.map((preset) => {
                    const label = stampPresetLabel(preset, locale);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className="btn toolbar__btn"
                        aria-label={fillWords(t, 'Stamp {label}', { label })}
                        disabled={!ready}
                        onClick={() => onSelectStampPreset(label, preset.color, defaultStampDate())}
                      >
                        <span
                          className="stamppresets__dot"
                          style={{ background: preset.color }}
                          aria-hidden="true"
                        />
                        <span className="toolbar__btnlabel">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={fillWords(t, '{label} ({hint})', {
                    label: t('Text field'),
                    hint: t('Drag on the page'),
                  })}
                  aria-pressed={tool === 'text-field'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'text-field' ? null : 'text-field')}
                >
                  <TextFieldIcon />
                  <span className="toolbar__btnlabel">{t('Text field')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={fillWords(t, '{label} ({hint})', {
                    label: t('Checkbox'),
                    hint: t('Drag on the page'),
                  })}
                  aria-pressed={tool === 'checkbox-field'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'checkbox-field' ? null : 'checkbox-field')}
                >
                  <CheckboxFieldIcon />
                  <span className="toolbar__btnlabel">{t('Checkbox')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={fillWords(t, '{label} ({hint})', {
                    label: t('Dropdown'),
                    hint: t('Drag on the page'),
                  })}
                  aria-pressed={tool === 'dropdown-field'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'dropdown-field' ? null : 'dropdown-field')}
                >
                  <DropdownFieldIcon />
                  <span className="toolbar__btnlabel">{t('Dropdown')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={fillWords(t, '{label} ({hint})', {
                    label: t('Radio group'),
                    hint: t('Drag on the page'),
                  })}
                  aria-pressed={tool === 'radio-group'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'radio-group' ? null : 'radio-group')}
                >
                  <RadioFieldIcon />
                  <span className="toolbar__btnlabel">{t('Radio group')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={fillWords(t, '{label} ({hint})', {
                    label: t('Signature field'),
                    hint: t('Drag on the page'),
                  })}
                  aria-pressed={tool === 'signature-field'}
                  disabled={!ready || !onTool}
                  onClick={() => onTool?.(tool === 'signature-field' ? null : 'signature-field')}
                >
                  <SigFieldIcon />
                  <span className="toolbar__btnlabel">{t('Signature field')}</span>
                </button>
              </div>
              <div className="toolbar__group">
                {onHighlightFields && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Highlight form fields')}
                    aria-pressed={Boolean(highlightFields)}
                    disabled={!ready}
                    onClick={() => onHighlightFields(!highlightFields)}
                  >
                    <span>{t('Highlight fields')}</span>
                  </button>
                )}
                {onToggleFormTabOrder && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Show tab order badges')}
                    aria-pressed={Boolean(showFormTabOrder)}
                    disabled={!ready}
                    onClick={() => onToggleFormTabOrder(!showFormTabOrder)}
                  >
                    <span>{t('Tab order')}</span>
                  </button>
                )}
                {onOpenSection && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Form fields')}
                    disabled={!ready}
                    onClick={() => onOpenSection('Form')}
                  >
                    <span>{t('Form')}</span>
                  </button>
                )}
              </div>
            </>
          )}

          {activeTab === 'protect' && (
            <>
              <div className="toolbar__group">
                {onRedactAllHits && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Redact all search hits')}
                    disabled={!ready || searchMatchesCount === 0}
                    onClick={onRedactAllHits}
                  >
                    <RedactIcon />
                    <span className="toolbar__btnlabel">
                      {searchMatchesCount > 0
                        ? fillWords(t, 'Redact all ({n})', { n: searchMatchesCount })
                        : t('Redact all hits')}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Sanitize and security')}
                  disabled={!ready || !onOpenSection}
                  onClick={() => onOpenSection?.('Export')}
                >
                  <span>{t('Sanitize and security')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Watermark on export')}
                  disabled={!ready || !onOpenSection}
                  onClick={() => onOpenSection?.('Watermark on export')}
                >
                  <WatermarkIcon />
                  <span className="toolbar__btnlabel">{t('Watermark on export')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Bates numbering')}
                  disabled={!ready || !onOpenSection}
                  onClick={() => onOpenSection?.('Bates numbering')}
                >
                  <BatesIcon />
                  <span className="toolbar__btnlabel">{t('Bates numbering')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Properties')}
                  disabled={!ready || !onOpenSection}
                  onClick={() => onOpenSection?.('Properties')}
                >
                  <InfoTabIcon />
                  <span className="toolbar__btnlabel">{t('Properties')}</span>
                </button>
              </div>
              <div className="toolbar__group">
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Export the pages as PNG')}
                  disabled={!ready || !onExportImages}
                  onClick={() => onExportImages?.('png')}
                >
                  <ExportSaveIcon />
                  <span className="toolbar__btnlabel">{t('Export as PNG')}</span>
                </button>
                <button
                  type="button"
                  className="btn toolbar__btn"
                  aria-label={t('Export the pages as JPG')}
                  disabled={!ready || !onExportImages}
                  onClick={() => onExportImages?.('jpeg')}
                >
                  <ExportSaveIcon />
                  <span className="toolbar__btnlabel">{t('Export as JPG')}</span>
                </button>
                {onOpenHeaderFooter && (
                  <button
                    type="button"
                    className="btn toolbar__btn"
                    aria-label={t('Header and footer')}
                    disabled={!ready}
                    onClick={onOpenHeaderFooter}
                  >
                    <span className="toolbar__btnlabel">{t('Header & Footer')}</span>
                  </button>
                )}
                {onExportText && (
                  <>
                    <button
                      type="button"
                      className="btn toolbar__btn"
                      aria-label={t('Extract text (.txt)')}
                      disabled={!ready}
                      onClick={() => onExportText('txt')}
                    >
                      <span className="toolbar__btnlabel">{t('Extract TXT')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn toolbar__btn"
                      aria-label={t('Extract text (.md)')}
                      disabled={!ready}
                      onClick={() => onExportText('md')}
                    >
                      <span className="toolbar__btnlabel">{t('Extract Markdown')}</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      )}
    </header>
  );
}
