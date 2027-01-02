import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PDFDocument } from '@cantoo/pdf-lib';

import type {
  BurnLayer,
  Markup,
  MergeEntry,
  PageEntry,
  PlacedField,
  Point,
  Rect,
  SignatureFontPreset,
  TextEdit,
  Tool,
} from '../core/types';
import type { DrawingMark } from '../core/drawing';
import type { HeaderFooterConfig } from '../core/headerFooter';
import type { DistanceMeasurement, MeasureUnit } from '../core/measure';
import type { PageSizePreset } from '../core/pageOps';
import type { SearchMatch } from '../core/search';
import type { FormField, FormValues } from '../core/acroform';
import type { BatesConfig, BatesScope } from '../core/bates';
import type { CompressionPreset } from '../core/compression';
import type { ExportLoss } from '../core/exportLoss';
import type { KeptDocument, KeptDrop, KeptExport, KeptNotice, KeepState, KeepStatus } from '../core/keep';
import type { PdfMetadata } from '../core/metadata';
import type { OutlineEntry } from '../core/outline';
import type { PdfAConformanceTarget, PdfAMode } from '../core/pdfa';
import type { WatermarkConfig } from '../core/watermark';
import type { ExportPermissions } from '../pdf/exportTypes';
import type { SanitizeReport } from '../pdf/sanitize';

export type { BatesScope } from '../core/bates';

export type ZoomMode = 'fixed' | 'fit-width' | 'fit-page';

/** The way the pages lie on the canvas (§12): one under the other, or two beside each other. */
export interface PageLayout {
  /** Whether the pages lie two beside each other, as in an open book. */
  twoPages: boolean;
  /** Whether the first page stands alone while two pages are shown. */
  coverPage: boolean;
}

/** What an export does with the form fields and the page stamps. */
export interface ExportSettings {
  /** The Bates configuration; null when no stamp is applied. */
  bates: BatesConfig | null;
  /** Which pages carry a stamp. */
  batesScope: BatesScope;
  /** Bake the form fields into the pages. */
  flattenForms: boolean;
  /** The values of the form fields, per document. */
  formValues: Record<string, FormValues>;
  /** The watermark; null when no mark is applied. */
  watermark: WatermarkConfig | null;
  /** The properties the output carries. */
  metadata: PdfMetadata | null;
  /** The output carries no properties at all. */
  stripMetadata: boolean;
  /** The preset that writes the pages as pictures; null keeps the pages as they are. */
  compression: CompressionPreset | null;
  /** The password the file is sealed with; null leaves the file open. */
  password: string | null;
  /** Permissions applied when sealing with a password. */
  permissions?: ExportPermissions;
  /** Strip hidden info, metadata, hidden layers/annots, attachments, and scripts. */
  sanitize?: boolean;
  /** The export burns translucent ink to black before it writes the pages. */
  blackInkOnly?: boolean;
  /** Custom AcroForm field tab order (field names in sequence). */
  formTabOrder?: readonly string[];
  /** Optional archival PDF/A conformance target. */
  pdfa?: PdfAConformanceTarget;
  /** 6-slot Header & Footer specification. */
  headerFooter?: HeaderFooterConfig | null;
  /** Formatted date string for header/footer `<<Date>>`. */
  dateText?: string;
  /** Source document filename for `<<Filename>>`. */
  filename?: string;
  /** Document bookmarks serialized to `/Outlines`. */
  outlines?: readonly OutlineEntry[];
  /** Breaks the export off; the signal of the run that asked for it. */
  signal?: AbortSignal;
  /** Live export progress callback. */
  onProgress?: (current: number, total: number, label?: string) => void;
}

/** What an export measured: the pages it proved and the ink it left behind. */
export interface ExportMetrics {
  /** `file` stands there when the export wrote several files: every file counts its pages from the first. */
  proofs: { file?: string; page: number; scale: number }[];
  hiddenAnnotations: number;
  translucentInk: number;
  /** The written files are sealed with AES-256 (revision 6); the report says what that means. */
  sealed?: boolean;
  permissions?: ExportPermissions;
  sanitize?: SanitizeReport;
  resourcesPruned?: number;
  streamsDeduped?: number;
  compressionKeptOriginal?: boolean;
  pdfa?: PdfAConformanceTarget;
  /** What the redaction hygiene of the written files took out and counted (AT-P2-B06, B18). */
  redaction?: {
    droppedPageKeys: number;
    orphanAnnotations: number;
    clearedOptions: number;
    contentGroups: number;
    hiddenGroups: number;
  };
}

/** The part of a document that undo and redo restore. */
export interface Snapshot {
  order: PageEntry[];
  selection: number[];
  formValues: FormValues;
  formTabOrder?: string[];
  metadata: PdfMetadata;
  /** Whether the export carries no properties of the document at all. */
  stripMetadata: boolean;
  /** Authored bookmarks snapshot for Undo/Redo. */
  outline?: OutlineEntry[];
}

export interface DocumentState {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  /** The file the document was opened from; the kept work stores a copy of it. */
  source: File;
  /** Source for every structural export. */
  pdf: PDFDocument;
  /** Source for every rendering. */
  viewer: PDFDocumentProxy;
  /** Page size in points, per original page index. */
  pageSizes: { width: number; height: number }[];
  /** The pages of the document in their current order. */
  order: PageEntry[];
  /** Selected positions inside `order`. */
  selection: number[];
  /** Anchor of the shift-range selection, a position inside `order`. */
  anchor: number | null;
  /** Active position inside `order`. */
  active: number;
  /** The fields of the interactive form, empty when the document has none. */
  formFields: FormField[];
  /** How many fields of the form the reader did not read; they are said by their count and never worked with. */
  formUnread: number;
  /** The values the user entered, keyed by the name of the field. */
  formValues: FormValues;
  /** Custom tab order of editable form fields (field names in sequence). */
  formTabOrder?: string[];
  /** The properties of the document, as the file carries them and as the user changed them. */
  metadata: PdfMetadata;
  /** Whether the export carries no properties of this document at all. */
  stripMetadata: boolean;
  /** The bookmarks of the document. */
  outline: OutlineEntry[];
  /** The content the document had when it was opened; the dirty check compares against it. */
  initial: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
}

/** The hits of the last search, with the one that is currently shown. */
export interface SearchState {
  query: string;
  matches: SearchMatch[];
  /** Index of the current match inside `matches`; -1 when there is none. */
  cursor: number;
}

/** A signature that was drawn, typed, or uploaded and waits to be placed on a page. */
export interface SignatureDraft {
  /** Handwritten strokes, normalized to the signature box. */
  strokes: Point[][];
  /** The typed name; empty for a handwritten or image signature. */
  text: string;
  kind?: 'signature' | 'initials';
  mode?: 'draw' | 'type' | 'image';
  inkColor?: string;
  fontPreset?: SignatureFontPreset;
  svgPath?: string;
  imageDataUrl?: string;
  aspectRatio?: number;
  strokeWidth?: number;
  vaultId?: string;
}

export interface SessionState extends PageLayout {
  docs: Record<string, DocumentState>;
  /** Document ids in load order. */
  order: string[];
  activeDocId: string | null;
  tool: Tool | null;
  color: string;
  /** Ink colour carried by newly placed sticky notes. */
  noteColor: string;
  /** Font size of a new text layer, in points. */
  fontSize: number;
  /** The text a new text layer, stamp or watermark carries. */
  burnText: string;
  /** Optional secondary line (date or reviewer) placed inside a stamp. */
  burnSubline: string;
  /** The colour of the burned ink. */
  burnColor: string;
  zoom: number;
  zoomMode: ZoomMode;
  railOpen: boolean;
  inspectorOpen: boolean;
  mergeQueue: MergeEntry[];
  search: SearchState;
  /** A signature waiting for the page it belongs to. */
  pendingSignature: SignatureDraft | null;
  /** How the Bates stamps are numbered and where they sit. */
  bates: BatesConfig;
  /** Whether the export carries Bates stamps. */
  batesEnabled: boolean;
  /** Which pages carry a Bates stamp. */
  batesScope: BatesScope;
  /** Whether the export bakes the form fields into the pages. */
  flattenForms: boolean;
  /** Show 1..N form tab-order badges directly on interactive widgets. */
  showFormTabOrder: boolean;
  /** PDF/A archival preflight / export target ('off' | 'pdfa-1b' | 'pdfa-2b'). */
  pdfaMode: PdfAMode;
  /** How the watermark of the export reads and where it sits. */
  watermark: WatermarkConfig;
  /** Whether the export carries a watermark. */
  watermarkEnabled: boolean;
  /** The preset that makes the written file smaller. */
  compression: CompressionPreset;
  /** The password the export seals the file with; empty leaves it open. */
  exportPassword: string;
  /** Permissions written into a password-sealed export. */
  exportPermissions: ExportPermissions;
  /** Strip hidden layers, hidden notes, metadata, scripts, and attachments on export. */
  sanitizeOnExport: boolean;
  /** The file that asks for a password before it opens; null takes the question away. */
  passwordRequest: PasswordRequest | null;
  /** Work kept on a sealed file (§4.22): it waits for the password, and is not lost work. */
  waiting: SealedWork[];
  /** What became of keeping the unsaved work in the browser. */
  keep: KeepState;
  /** What the last start brought back, or could not. */
  notice: KeptNotice | null;
  /** What the last export left behind; null when it said nothing. */
  exportWarning: ExportLoss[] | null;
  /** Whether the next export burns translucent ink to black alone. */
  exportBlackInkOnly: boolean;
  /** Default stroke width for vector drawing markups. */
  drawStrokeWidth: number;
  /** Measurement display unit for calibrated distance tool. */
  measureUnit: MeasureUnit;
  /** Architectural scale factor applied over sheet distance. */
  measureScaleRatio: number;
  /** Default insert-page preset (a4, letter, match). */
  insertPagePreset: PageSizePreset;
  /** 6-slot Header & Footer editor configuration. */
  headerFooter: HeaderFooterConfig;
  /** Whether a file is being written right now. */
  exportRunning: boolean;
  /** Live export progress readout while exporting. */
  exportProgress: { current: number; total: number; label: string } | null;
  /** The measurements of the last export; null when they said nothing. */
  exportMetrics: ExportMetrics | null;
  error: string | null;
}

/** The file that asks for a password before it opens. */
export interface PasswordRequest {
  file: File;
  /** Whether a password was given and did not open the file. */
  wrong: boolean;
  /** The files behind it in the drop, opened after this one is settled. */
  rest: File[];
  /** The question stands for work that was kept on the file (§4.22). */
  kept?: SealedWork;
}

/**
 * Work kept on a file that opens with its password and no other way (§4.22).
 *
 * The password is not part of it, and nothing of the session holds one: the
 * work waits until the user gives the word.
 */
export interface SealedWork {
  kept: KeptDocument;
  /** The file as it was kept. */
  file: File;
  /**
   * The work stands in the slot of this browser, and every record names it
   * until it comes back or is thrown away. Else it came out of a session file,
   * which holds it whatever becomes of the session.
   */
  inSlot: boolean;
}

export type Action =
  | { type: 'doc/open'; doc: Omit<DocumentState, 'initial'> }
  | { type: 'doc/close'; id: string }
  | {
      /** The password the export seals files with; empty seals none. */
      type: 'exportPassword/set';
      password: string;
    }
  | {
      type: 'exportPermissions/set';
      permissions: Partial<ExportPermissions>;
    }
  | {
      type: 'exportSanitize/set';
      sanitize: boolean;
    }
  | {
      /** The file that asks for its password; null takes the question away. */
      type: 'password/ask';
      request: PasswordRequest | null;
    }
  | {
      /**
       * The password opened the file of work that waited: the work stands on
       * the document as it was kept, unsaved. Without a document the work does
       * not fit the file, and is named as lost.
       */
      type: 'sealed/settle';
      waiting: SealedWork;
      doc: DocumentState | null;
    }
  | {
      /** The work that waited for its password is thrown away, or discarded with the keeping. */
      type: 'sealed/clear';
    }
  | { type: 'doc/saved'; id: string; saved: Snapshot }
  | {
      /** The kept work joins the open documents. */
      type: 'session/restore';
      docs: DocumentState[];
      activeId: string | null;
      settings: KeptExport;
      lost: string[];
      /** The work of the record that waits for the password of its file. */
      sealed: SealedWork[];
      /** What the boundary of the record could not keep (§2.13). */
      dropped?: KeptDrop[];
    }
  | { type: 'keep/set'; status: KeepStatus; unkept: string[] }
  | { type: 'notice/set'; notice: KeptNotice | null }
  | {
      /**
       * What the last export left behind; null takes the message away.
       */
      type: 'exportWarning/set';
      losses: ExportLoss[] | null;
    }
  | {
      /** Whether the next export burns the translucent ink to black alone. */
      type: 'exportBlackInk/set';
      blackInkOnly: boolean;
    }
  | {
      /** Whether a file is being written right now. */
      type: 'exportRunning/set';
      running: boolean;
    }
  | {
      type: 'exportProgress/set';
      progress: { current: number; total: number; label: string } | null;
    }
  | {
      type: 'drawStrokeWidth/set';
      width: number;
    }
  | {
      type: 'measureConfig/set';
      unit?: MeasureUnit;
      scaleRatio?: number;
    }
  | {
      type: 'insertPreset/set';
      preset: PageSizePreset;
    }
  | {
      type: 'headerFooter/set';
      config: Partial<HeaderFooterConfig>;
    }
  | { type: 'doc/reverse' }
  | {
      type: 'doc/pages/replaceWithAppended';
      position: number;
      pdf: PDFDocument;
      viewer: PDFDocumentProxy;
      source: File;
      sizeBytes: number;
      pageCount: number;
      pageSizes: { width: number; height: number }[];
      appendedSourceIndex: number;
    }
  | {
      type: 'doc/pages/insertAppended';
      atPosition: number;
      pdf: PDFDocument;
      viewer: PDFDocumentProxy;
      source: File;
      sizeBytes: number;
      pageCount: number;
      pageSizes: { width: number; height: number }[];
      inserted: PageEntry[];
    }
  | { type: 'doc/drawing/add'; pageId: string; drawing: DrawingMark }
  | { type: 'doc/drawing/remove'; id: string }
  | { type: 'doc/measure/add'; pageId: string; measurement: DistanceMeasurement }
  | { type: 'doc/measure/remove'; id: string }
  | { type: 'doc/outline/edit'; outline: OutlineEntry[] }
  | {
      /** The measurements of the last export; null takes them away. */
      type: 'exportMetrics/set';
      metrics: ExportMetrics | null;
    }
  | { type: 'doc/activate'; id: string }
  | { type: 'doc/select'; selection: number[]; anchor: number | null }
  | { type: 'doc/active'; position: number }
  | { type: 'doc/rotate'; delta: 90 | -90 }
  | { type: 'doc/delete' }
  | { type: 'doc/restore' }
  | { type: 'doc/move'; direction: 'up' | 'down' }
  | { type: 'doc/reorder'; from: number; to: number; positions?: number[] }
  | { type: 'doc/duplicate' }
  | {
      /** The part of each page the written file keeps; null clears the crop. */
      type: 'doc/crop';
      crops: readonly { pageId: string; rect: Rect | null }[];
    }
  | { type: 'doc/markup/add'; pageId: string; markup: Markup }
  | { type: 'doc/markup/update'; id: string; patch: Partial<Markup> }
  | { type: 'doc/markup/remove'; id: string }
  | { type: 'doc/burn/add'; layer: BurnLayer }
  | { type: 'doc/burn/addBatch'; layers: BurnLayer[] }
  | { type: 'doc/burn/update'; id: string; patch: Partial<BurnLayer> }
  | { type: 'doc/burn/remove'; id: string }
  | { type: 'doc/field/add'; pageId: string; field: PlacedField }
  | { type: 'doc/field/update'; id: string; patch: Partial<PlacedField> }
  | { type: 'doc/field/remove'; id: string }
  | { type: 'doc/textEdit/add'; pageId: string; edit: TextEdit }
  | { type: 'doc/textEdit/update'; id: string; patch: Partial<TextEdit> }
  | { type: 'doc/textEdit/remove'; id: string }
  | { type: 'doc/form/set'; name: string; value: string }
  | { type: 'doc/form/reset'; name: string }
  | { type: 'doc/form/resetAll' }
  | { type: 'doc/form/tabOrder'; order: string[] }
  | { type: 'doc/metadata/set'; patch: Partial<PdfMetadata> }
  | { type: 'doc/metadata/strip' }
  | { type: 'doc/metadata/restore' }
  | { type: 'doc/outline/set'; id: string; outline: OutlineEntry[] }
  | { type: 'doc/undo' }
  | { type: 'doc/redo' }
  | { type: 'tool/set'; tool: Tool | null }
  | { type: 'color/set'; color: string }
  | { type: 'noteColor/set'; color: string }
  | { type: 'size/set'; fontSize: number }
  | { type: 'burn/text'; text: string }
  | { type: 'burn/subline'; subline: string }
  | { type: 'burn/color'; color: string }
  | { type: 'zoom/set'; zoom: number; mode: ZoomMode }
  | { type: 'layout/set'; twoPages: boolean; coverPage: boolean }
  | { type: 'panel/toggle'; panel: 'rail' | 'inspector' }
  | { type: 'merge/set'; entries: MergeEntry[] }
  | { type: 'search/set'; query: string; matches: SearchMatch[] }
  | { type: 'search/move'; delta: 1 | -1 }
  | { type: 'signature/set'; draft: SignatureDraft | null }
  | { type: 'bates/set'; config: Partial<BatesConfig> }
  | { type: 'bates/toggle'; enabled: boolean }
  | { type: 'bates/scope'; scope: BatesScope }
  | { type: 'watermark/set'; config: Partial<WatermarkConfig> }
  | { type: 'watermark/toggle'; enabled: boolean }
  | { type: 'form/flatten'; flatten: boolean }
  | { type: 'form/tabOrderOverlay'; show: boolean }
  | { type: 'pdfa/set'; mode: PdfAMode }
  | { type: 'compression/set'; preset: CompressionPreset }
  | { type: 'error/set'; message: string | null };
