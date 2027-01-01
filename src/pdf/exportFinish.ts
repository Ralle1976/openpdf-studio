/**
 * What the export writes into the catalog once the pages stand: the
 * properties of the document, the removal of hidden information, the layer
 * configuration, and the packet PDF/A asks for.
 */
import type { PDFDocument } from '@cantoo/pdf-lib';

import type { ExportOptions, PdfSource } from './exportTypes';
import { PdfError } from './document';
import { stripHiddenAnnotations } from './hiddenFlags';
import { clearMetadata, writeMetadata } from './metadata';
import { carryOptionalContent } from './optionalContent';
import type { HiddenLayers } from './optionalContent';
import { writePdfAXmpMetadata } from './pdfaXmp';
import { sanitizeDocument } from './sanitize';
import type { SanitizeReport } from './sanitize';

export function finishCatalog(
  output: PDFDocument,
  sources: readonly PdfSource[],
  options: ExportOptions,
  hygiene: { contentGroups: number; hiddenGroups: number },
  hiddenLayers: HiddenLayers,
): SanitizeReport | undefined {
  // A layer the source keeps hidden and whose group carries no name: the
  // export cannot say which spans and which marks that layer holds. Writing
  // the file would put the words of that layer in the open, or leave a mark
  // the user asked to strip, so the export refuses by name.
  if (hiddenLayers.unnamed > 0 && takesTheHiddenMarks(options)) {
    throw new PdfError(
      'unsupported',
      'The export found a hidden layer it cannot name, so it cannot say what that layer hides; no file was written.',
    );
  }
  // PDF/A asks for an XMP packet and not for the properties of the source:
  // where the metadata goes, the packet names the workbench and nothing else.
  const metadataGoes = options.stripMetadata || Boolean(options.sanitize && (options.sanitize.metadata ?? true));
  const writtenMetadata = metadataGoes ? null : options.metadata;
  const sanitize = options.sanitize;
  let report: SanitizeReport | undefined;

  if (sanitize) {
    // PDF/A cannot carry a hidden mark; the switch is on whatever the bundle says.
    const bundle = options.pdfa ? { ...sanitize, hiddenAnnotations: true } : sanitize;
    if (bundle.metadata === false) {
      if (options.stripMetadata) {
        clearMetadata(output);
      } else if (writtenMetadata) {
        writeMetadata(output, writtenMetadata);
      }
    }
    report = sanitizeDocument(output, sources, bundle);
    // A hidden layer stays hidden when its spans are not taken out: the layer
    // configuration of the source travels, and the report counts what the
    // file carries of it (C6, AT-P2-B06, B13).
    if (bundle.hiddenLayers === false) carryHiddenLayers(output, sources, hygiene);
  } else {
    if (options.stripMetadata) {
      clearMetadata(output);
    } else if (writtenMetadata) {
      writeMetadata(output, writtenMetadata);
    }
    if (options.stripHiddenAnnotations || options.pdfa) stripHiddenAnnotations(output, hiddenLayers.names);
    carryHiddenLayers(output, sources, hygiene);
  }

  if (options.pdfa) writePdfAXmpMetadata(output, options.pdfa, writtenMetadata);
  return report;
}

/**
 * Whether the export takes the hidden marks out of the file: the layer
 * configuration goes with them, and a mark of a layer that cannot be named
 * would stay behind the strip the user asked for.
 */
function takesTheHiddenMarks(options: ExportOptions): boolean {
  const sanitize = options.sanitize;
  if (sanitize) {
    if ((sanitize.hiddenLayers ?? true) === false) return false;
    return Boolean(options.pdfa || (sanitize.hiddenAnnotations ?? true));
  }
  return Boolean(options.stripHiddenAnnotations || options.pdfa);
}

function carryHiddenLayers(
  output: PDFDocument,
  sources: readonly PdfSource[],
  hygiene: { contentGroups: number; hiddenGroups: number },
): void {
  const optionalContent = carryOptionalContent(output, sources);
  if (!optionalContent) return;
  hygiene.contentGroups = optionalContent.groups;
  hygiene.hiddenGroups = optionalContent.hidden;
}
