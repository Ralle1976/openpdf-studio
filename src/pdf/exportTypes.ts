/**
 * The contract of an export: what goes in, what is asked for, what comes out.
 *
 * The shapes live beside the writer that fills them, but in a file of their
 * own: the writer is long, and the contract is what callers read.
 */
import type { PDFDocument } from '@cantoo/pdf-lib';

import type { PageRaster, Rect } from '../core/types';
import type { BatesConfig } from '../core/bates';
import type { FormValues } from '../core/acroform';
import type { ExportLoss } from '../core/exportLoss';
import type { HeaderFooterConfig } from '../core/headerFooter';
import type { PdfMetadata } from '../core/metadata';
import type { OutlineEntry } from '../core/outline';
import type { PdfAConformanceTarget } from '../core/pdfa';
import type { WatermarkConfig } from '../core/watermark';
import type { CompressImages } from './compressImages';
import type { PixelProofOptions, ProofReport } from './bakePlan';
import type { SanitizeOptions, SanitizeReport } from './sanitize';

/** Permissions written into an encrypted PDF export. All default to true (`/P -4`). */
export interface ExportPermissions {
  printing: boolean;
  copying: boolean;
  modifying: boolean;
}

export interface PdfSource {
  /** Stable id of the owning document. */
  docId: string;
  document: PDFDocument;
}

/** What an export does with the form and the pages of a document. */
export interface ExportOptions {
  /** The values the user entered, per document. */
  formValues?: Record<string, FormValues>;
  /** Bake the form fields into the pages instead of keeping them fillable. */
  flattenForms?: boolean;
  /** The Bates configuration; null when no stamp is applied. */
  bates?: BatesConfig | null;
  /** The indexes of the output pages that carry a Bates stamp. */
  batesPages?: readonly number[];
  /** The watermark; null when no mark is applied. */
  watermark?: WatermarkConfig | null;
  /** The indexes of the output pages that carry the watermark. */
  watermarkPages?: readonly number[];
  /** The properties the output carries. */
  metadata?: PdfMetadata | null;
  /** The output carries no properties at all. */
  stripMetadata?: boolean;
  /**
   * The password the file is sealed with. When all permissions stay granted,
   * the same password acts as owner password (`/P -4`).
   */
  password?: string;
  /** Optional explicit owner password when permissions are restricted. */
  ownerPassword?: string;
  /** Explicit reader permissions applied when `password` is set. Defaults to all true. */
  permissions?: ExportPermissions;
  /**
   * The picture of a page, asked for when the words under a redaction cannot
   * be cut out of the page itself.
   */
  pictureOfPage?: (request: PictureRequest) => Promise<PageRaster | null>;
  /**
   * The pictures of the pages are written again, smaller, and the page stays
   * a page: the words of it stay words. null leaves the pictures as they are.
   */
  compressImages?: CompressImages;
  /**
   * The ink of the burns is written in black: a redaction is black ink
   * already; the marks of a stamp, a watermark or a signature join it.
   */
  blackInkOnly?: boolean;
  /** Explicit opt-in removal of Invisible/Hidden/NoView annotations. */
  stripHiddenAnnotations?: boolean;
  /** Document sanitization bundle removing metadata, hidden layers/annots, attachments, scripts, and private keys. */
  sanitize?: SanitizeOptions | null;
  /** Prune unreferenced page resources and deduplicate identical streams before sweep. Defaults to true. */
  optimizeResources?: boolean;
  /** Custom AcroForm field tab order (field names in sequence). */
  formTabOrder?: readonly string[];
  /** Optional archival PDF/A conformance target. */
  pdfa?: PdfAConformanceTarget;
  /** Optional 6-slot Header & Footer specification. */
  headerFooter?: HeaderFooterConfig | null;
  /** Optional 0-based page indexes in the export receiving headers/footers. */
  headerFooterPages?: readonly number[];
  /** Source document filename for `<<Filename>>` token substitution. */
  filename?: string;
  /** Formatted date string for `<<Date>>` token substitution. */
  dateText?: string;
  /** Document bookmarks tree written into `/Outlines` on export. */
  outlines?: readonly OutlineEntry[];
  /**
   * The bookmarks of a file made of several sources, as a merge writes it:
   * `pageIndex` names a page of the file itself, not of the source. Stands in
   * for `outlines`.
   */
  fileOutlines?: readonly OutlineEntry[];
  /** Optional flattened audit metadata footer with deterministic SHA-256 digest preview on signed pages. */
  signatureAuditFooter?: boolean | { signer?: string; signedAt?: string };
  /** Live export progress callback. */
  onProgress?: (current: number, total: number, label?: string) => void;
  /**
   * The pixel proof of the pages whose words were hidden in a picture, and
   * the verifier of the written bake. The export is refused, by name, when
   * a page cannot be shown clean.
   */
  pixelProof?: PixelProofOptions;
}

/** What the export asks for when it needs the picture of a page. */
export interface PictureRequest {
  /** The document the page comes from. */
  sourceDocId: string;
  /** The index of the page inside that document. */
  sourceIndex: number;
  /** The rotation the page is shown at, in degrees clockwise. */
  rotation: number;
  /** The boxes the picture has to carry painted into it. */
  redactions: readonly Rect[];
}

/** What an export wrote and what it left behind. */
export interface ExportResult {
  /** The bytes of the file that was written. */
  bytes: Uint8Array;
  /** The kinds of loss the file carries, in the fixed order. */
  losses: ExportLoss[];
  /** The pages whose picture passed the pixel proof, with the scale it read them at. */
  proofs?: ProofReport[];
  /** How many marks the export kept translucent because black was asked of the ink alone. */
  translucentInk?: number;
  /** How many annotations the file carries under a flag that hides them from view. */
  hiddenAnnotations?: number;
  /** The file was sealed. The password itself is in no report and no record (AT-P2-B07). */
  sealed?: boolean;
  /** Effective permission flags written when sealed. */
  permissions?: ExportPermissions;
  /** Itemized sanitization counts when `sanitize` was requested. */
  sanitizeReport?: SanitizeReport;
  /** Unreferenced page resource entries removed prior to sweep. */
  resourcesPruned?: number;
  /** Duplicate indirect streams consolidated prior to sweep. */
  streamsDeduped?: number;
  /** True when Keep-the-words optimization found no smaller images and preserved originals. */
  compressionKeptOriginal?: boolean;
  /** PDF/A conformance mode applied during export, if enabled. */
  pdfa?: PdfAConformanceTarget;
  /**
   * What the redaction hygiene of the export took out and counted, and what
   * the file carries of optional content. Set when the export wrote a
   * redaction box (AT-P2-B06, AT-P2-B14).
   */
  redactionHygiene?: {
    /** Keys the redacted pages dropped: thumbnails, private data, metadata, attachments. */
    droppedPageKeys: number;
    /** Annotations that went because the note they answered went. */
    orphanAnnotations: number;
    /** Fields whose list of offered values the file no longer carries. */
    clearedOptions: number;
    /** How many optional-content groups the document carries. */
    contentGroups: number;
    /** How many of them are hidden in the layer configuration. */
    hiddenGroups: number;
  };
}
