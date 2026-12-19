/**
 * Shared domain vocabulary for OpenPDF Studio.
 *
 * Everything in `src/core` is framework-free and side-effect free so it can be
 * unit-tested without a DOM, a canvas or a PDF engine.
 *
 * Geometry convention
 * -------------------
 * All rectangles and quads are expressed in **PDF user space** of the page:
 * points, origin bottom-left, y pointing up. That is the space the PDF format
 * itself uses, so an export never has to guess. The canvas converts to its own
 * screen space through the pdf.js viewport when it draws.
 */

import type { DrawingMark } from './drawing';
import type { DistanceMeasurement } from './measure';

export const MARKUP_KINDS = ['highlight', 'underline', 'strikeout', 'box', 'note'] as const;

export type MarkupKind = (typeof MARKUP_KINDS)[number];

/**
 * Ink that is burned into the exported PDF instead of being written as an
 * annotation. A burned layer cannot be switched off in a PDF reader — it is
 * part of the page, the way ink is part of paper.
 */
export const BURN_KINDS = ['text', 'stamp', 'watermark', 'signature', 'redaction'] as const;

export type BurnKind = (typeof BURN_KINDS)[number];

/** The turns a page can stand in, in degrees clockwise. */
export const ROTATIONS = [0, 90, 180, 270] as const;

/**
 * The tools that author a form field on the page. A field is not ink: it
 * stays interactive in the file, so the kinds are kept apart from the ones
 * that burn.
 */
export const FIELD_TOOLS = [
  'text-field',
  'checkbox-field',
  'dropdown-field',
  'radio-group',
  'signature-field',
] as const;

export type FieldTool = (typeof FIELD_TOOLS)[number];

/** The kinds of field the workbench authors on a page. */
export type FieldKind = 'text' | 'checkbox' | 'dropdown' | 'radio' | 'signature';

export const SIGNATURE_FONT_PRESETS = [
  'classic-script',
  'fine-nib',
  'editorial-serif',
  'architect-sans',
] as const;

export type SignatureFontPreset = (typeof SIGNATURE_FONT_PRESETS)[number];

export const QUICK_MARKS = ['check', 'cross', 'dot', 'circle', 'date'] as const;

export type QuickMarkKind = (typeof QUICK_MARKS)[number];

export type QuickMarkTool = `mark-${QuickMarkKind}`;

export const QUICK_MARK_TOOLS: readonly QuickMarkTool[] = [
  'mark-check',
  'mark-cross',
  'mark-dot',
  'mark-circle',
  'mark-date',
];

/** Every tool the canvas can arm. */
export type Tool =
  | MarkupKind
  | BurnKind
  | FieldTool
  | QuickMarkTool
  | 'crop'
  | 'edit-text'
  | 'draw-line'
  | 'draw-arrow'
  | 'draw-ellipse'
  | 'draw-ink'
  | 'measure-distance';

/** Font family match for inline PDF text replacement. */
export type TextEditFamily = 'sans' | 'serif' | 'mono';

/**
 * An inline replacement of an existing PDF text block, stored in PDF user space.
 */
export interface TextEdit {
  id: string;
  pageId: string;
  /** Visual rectangle covered by background fill and replacement text in PDF user space. */
  rect: Rect;
  /** Tighter original text bounds trimmed for safe content-stream cutting on export. */
  sourceRect: Rect;
  /** Baseline origin of the replacement text in PDF user space. */
  anchor: Point;
  /** Current replacement text authored by the user. */
  text: string;
  /** Original text read from the PDF page when the edit began. */
  originalText: string;
  fontSize: number;
  /** `#rrggbb` foreground ink colour. */
  color: string;
  /** `#rrggbb` background cover fill painted behind replacement text. */
  bgColor: string;
  fontFamily: TextEditFamily;
  bold: boolean;
  italic: boolean;
  /** Text direction in PDF user space, degrees counter-clockwise. */
  angle: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Axis-aligned rectangle in PDF user space. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One text-line segment, in PDF user space. */
export interface Quad {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * A single run of text taken from a page's text layer.
 * `x`/`y` are the baseline origin, `width`/`height` are user-space dimensions.
 */
export interface TextSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Markup {
  id: string;
  kind: MarkupKind;
  rect: Rect;
  /** `#rrggbb`. */
  color: string;
  /** 0..1 */
  opacity: number;
  /** Body of a `note` markup; empty for the other kinds. */
  text: string;
  /** Attribution shown on a note bubble. */
  author: string;
  /** Line-accurate quads; empty when the markup has no text-line geometry. */
  quads: Quad[];
}

export type RangeErrorCode = 'range-reversed' | 'range-not-a-number';

export interface RangeParseResult {
  /** Resolved 1-based page numbers, ascending and unique. */
  pages: number[];
  /** `null` when the expression is valid. */
  error: RangeErrorCode | null;
}

/** One source page that takes part in an export, with its own rotation and markup. */
export interface ExportPage {
  /** Identifier of the document the page comes from. */
  sourceDocId: string;
  /** Index of the page inside that document. */
  sourceIndex: number;
  /** Accumulated clockwise rotation in degrees: 0, 90, 180 or 270. */
  rotation: number;
  markups: Markup[];
  /** Ink that is burned into the page. */
  burns: BurnLayer[];
  /** The fields authored on the page; none until one is drawn. */
  fields?: PlacedField[];
  /** Inline edits replacing existing PDF text blocks on the page. */
  textEdits?: TextEdit[];
  /** Vector drawing markups authored on this page. */
  drawings?: DrawingMark[];
  /** Calibrated distance measurements placed on this page. */
  measurements?: DistanceMeasurement[];
  /** The part of the sheet the written page keeps (§4.24). */
  crop?: Rect;
  /** A rendered replacement of the page content, used for redaction. */
  raster?: PageRaster;
}

/** One page of a document as it is worked on: a slot in the page order. */
export interface PageEntry {
  /** Unique handle of the slot; a duplicated page gets a slot of its own. */
  id: string;
  /** Index of the page inside the source document. */
  sourceIndex: number;
  /** Accumulated clockwise rotation in degrees: 0, 90, 180 or 270. */
  rotation: number;
  /** The page is left out of every export. */
  deleted: boolean;
  markups: Markup[];
  burns: BurnLayer[];
  /** The fields authored on the page; none until one is drawn. */
  fields?: PlacedField[];
  /** Inline edits replacing existing PDF text blocks on the page. */
  textEdits?: TextEdit[];
  /** Vector drawing markups authored on this slot. */
  drawings?: DrawingMark[];
  /** Calibrated distance measurements authored on this slot. */
  measurements?: DistanceMeasurement[];
  /**
   * The part of the sheet the written page keeps, in PDF user space. A crop
   * is a view of the page, not a cut: what lies outside it stays in the file
   * (§4.24).
   */
  crop?: Rect;
}

/** A rectangle of whole pixels, inside the picture of a page. */
export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rendered page, used to bake redactions into the file. */
export interface PageRaster {
  /** The encoded picture of the page: a PNG or a JPEG. */
  bytes: Uint8Array;
  /** How the picture is encoded. */
  format: 'png' | 'jpeg';
  /** Width of the rendered page in points. */
  width: number;
  /** Height of the rendered page in points. */
  height: number;
  /** Width of the picture in pixels, after the budget of the canvas. */
  pixelWidth?: number;
  /** Height of the picture in pixels. */
  pixelHeight?: number;
  /** The scale the budget of the canvas granted, in pixels per point. */
  scale?: number;
  /** The redaction boxes painted into the picture, in whole pixels. */
  painted?: PixelRect[];
}

/**
 * Ink that is burned into the exported page.
 *
 * The geometry lives in PDF user space, so it survives a page rotation and a
 * round trip through the file format without a second conversion.
 */
export interface BurnLayer {
  id: string;
  kind: BurnKind;
  /** The slot of the page the layer belongs to. */
  pageId: string;
  /** Placement in PDF user space. */
  rect: Rect;
  /** Body of a text, stamp, watermark or typed signature. */
  text: string;
  /** Optional secondary line (for example a date or reviewer line on a stamp). */
  subline?: string;
  /** `#rrggbb`. */
  color: string;
  /** Font size in points. */
  fontSize: number;
  /** 0..1 */
  opacity: number;
  /** Direction of the text in PDF user space, in degrees counter-clockwise. */
  angle: number;
  /** Handwritten strokes in PDF user space, one polyline per pen stroke. */
  strokes: Point[][];
  /** Attribution of a signature. */
  author: string;
  /** Optional PNG/JPEG data URL for an image-based signature. */
  imageDataUrl?: string;
  /** Optional smooth SVG path in 520x180 viewBox space for drawn signatures. */
  svgPath?: string;
  /** Optional calligraphic font preset for typed signatures. */
  fontPreset?: SignatureFontPreset;
  /** Optional pen thickness in points for drawn signatures and quick marks. */
  strokeWidth?: number;
  /** Optional intrinsic width/height aspect ratio for proportion-locked resize. */
  aspectRatio?: number;
  /** Optional quick-mark glyph kind for Fill & Sign quick stamps. */
  quickMark?: QuickMarkKind;
  /** Preserves aspect ratio when resizing this layer interactively. */
  lockAspect?: boolean;
}

/**
 * A form field the workbench authored on a page.
 *
 * It is stored in the user space of the page like the ink is, so it survives
 * a turn of the page and a round trip through the file format. A radio group
 * lays its options out inside the rectangle; a signature field is the
 * rectangle itself.
 */
export interface PlacedField {
  id: string;
  kind: FieldKind;
  /** The name the field carries in the form of the exported file. */
  name: string;
  /** The options of a radio group or dropdown; empty for text, checkbox and signature fields. */
  options: string[];
  /** Placement in PDF user space. */
  rect: Rect;
  /** Whether the exported AcroForm field requires a value. */
  required?: boolean;
  /** Default value pre-filled in the exported field. */
  defaultValue?: string;
}

/** One document's contribution to a merge, with the pages in output order. */
export interface MergeEntry {
  docId: string;
  /** Source page indexes (0-based) in output order. */
  pageIndexes: number[];
}

/** A named group of pages produced by a split. */
export interface SplitPart {
  /** 1-based, inclusive page numbers in the source document. */
  from: number;
  to: number;
}
