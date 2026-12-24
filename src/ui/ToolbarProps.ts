import type { MeasureUnit } from '../core/measure';
import type { PageSizePreset } from '../core/pageOps';
import type { ZoomMode } from '../state/types';
import type { SignatureVaultStore } from '../state/signatureVaultStore';
import type { BurnKind, MarkupKind, QuickMarkTool, Tool } from '../core/types';
import type { SignatureDraft } from '../state/types';

export type RibbonTab = 'home' | 'comment' | 'organize' | 'sign' | 'protect';

export const RIBBON_TABS: readonly { id: RibbonTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'comment', label: 'Comment' },
  { id: 'organize', label: 'Organize' },
  { id: 'sign', label: 'Fill & Sign' },
  { id: 'protect', label: 'Protect & Export' },
];

export const ZOOM_PRESETS = [50, 75, 100, 125, 150, 200] as const;

export const MARKUP_ITEMS: readonly { kind: MarkupKind; label: string; key: string }[] = [
  { kind: 'highlight', label: 'Highlight', key: 'H' },
  { kind: 'underline', label: 'Underline', key: 'U' },
  { kind: 'strikeout', label: 'Strikeout', key: 'S' },
  { kind: 'box', label: 'Box', key: 'B' },
  { kind: 'note', label: 'Note', key: 'N' },
];

export const BURN_ITEMS: readonly { kind: BurnKind; label: string; hint: string }[] = [
  { kind: 'text', label: 'Text', hint: 'Drag on the page' },
  { kind: 'stamp', label: 'Stamp', hint: 'Drag on the page' },
  { kind: 'watermark', label: 'Slanted text', hint: 'Click on the page' },
  { kind: 'redaction', label: 'Redact', hint: 'Drag over what to remove' },
];

export const QUICK_MARK_ITEMS: readonly { tool: QuickMarkTool; label: string }[] = [
  { tool: 'mark-check', label: 'Checkmark' },
  { tool: 'mark-cross', label: 'Cross' },
  { tool: 'mark-dot', label: 'Dot' },
  { tool: 'mark-circle', label: 'Circle mark' },
  { tool: 'mark-date', label: 'Date stamp' },
];

export interface ToolbarProps {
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
