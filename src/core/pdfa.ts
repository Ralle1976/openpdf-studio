/**
 * PDF/A-1b and PDF/A-2b archival preflight types and pure checklist labels.
 *
 * Checks reflect archival conformance requirements (ISO 19005-1 / ISO 19005-2):
 * embedded fonts, no encryption, descriptive metadata/title, opacity constraints
 * (opaque output for PDF/A-1b), and annotation/form appearance readiness.
 */
export type PdfAMode = 'off' | 'pdfa-1b' | 'pdfa-2b';

export type PdfAConformanceTarget = Exclude<PdfAMode, 'off'>;

export type PdfACheckStatus = 'pass' | 'warn' | 'fail';

export type PdfACheckId =
  | 'encryption'
  | 'metadata'
  | 'fonts'
  | 'transparency'
  | 'annotations';

export interface PdfACheckItem {
  id: PdfACheckId;
  status: PdfACheckStatus;
  /** Short diagnostic counts or reason code rendered alongside localized labels. */
  detail?: string;
}

export interface PdfAPreflightReport {
  target: PdfAConformanceTarget;
  overall: PdfACheckStatus;
  checks: PdfACheckItem[];
}

export function isPdfAMode(mode: PdfAMode): mode is PdfAConformanceTarget {
  return mode === 'pdfa-1b' || mode === 'pdfa-2b';
}

export function pdfaLevelLabel(target: PdfAConformanceTarget): string {
  return target === 'pdfa-1b' ? 'PDF/A-1b' : 'PDF/A-2b';
}
