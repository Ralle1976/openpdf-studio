/**
 * Acrobat-grade Document Sanitization ("Remove Hidden Information").
 *
 * Strips non-visible metadata, hidden annotations, hidden optional-content
 * layers (including OCG/OCMD marked-content blocks, hidden Image/Form XObjects,
 * and hidden `/OC` annotations), embedded file attachments, scripts/actions,
 * search indexes, and private page/catalog data — while keeping visible pages
 * and user form field values intact.
 */
import { PDFDict, PDFName } from '@cantoo/pdf-lib';
import type { PDFDocument } from '@cantoo/pdf-lib';

import { stripHiddenAnnotations } from './hiddenFlags';
import { clearMetadata } from './metadata';
import type { OcObjectMapper } from './optionalContent';
import { stripAttachmentsAndScripts } from './sanitizeActions';
import { stripHiddenLayersFromDoc } from './sanitizeLayers';
import type { PdfSource } from './exportTypes';

export interface SanitizeOptions {
  metadata?: boolean;
  hiddenAnnotations?: boolean;
  hiddenLayers?: boolean;
  attachmentsAndScripts?: boolean;
  privateData?: boolean;
}

export interface SanitizeReport {
  metadataCleared: number;
  hiddenAnnotationsRemoved: number;
  hiddenLayersRemoved: number;
  attachmentsRemoved: number;
  scriptsAndActionsRemoved: number;
  privatePageKeysRemoved: number;
  searchIndexesRemoved: number;
}

const PRIVATE_PAGE_KEYS = [
  'PieceInfo',
  'Thumb',
  'Metadata',
  'LastModified',
  'PZ',
  'AF',
  'SpiderInfo',
  'SeparationInfo',
  'PresSteps',
  'AA',
] as const;

const METADATA_INFO_KEYS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'] as const;

function hasAnyMetadata(doc: PDFDocument): boolean {
  if (doc.catalog.has(PDFName.of('Metadata'))) return true;
  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef ? doc.context.lookupMaybe(infoRef, PDFDict) : undefined;
  if (!info) return false;
  return METADATA_INFO_KEYS.some((key) => info.has(PDFName.of(key)));
}

/**
 * Sanitizes an exported `PDFDocument` according to `options`, returning exact
 * per-category counts of removed artifacts.
 */
export function sanitizeDocument(
  output: PDFDocument,
  sources: readonly PdfSource[],
  options: SanitizeOptions,
  mapObject?: OcObjectMapper,
): SanitizeReport {
  const doMeta = options.metadata ?? true;
  const doHiddenAnnots = options.hiddenAnnotations ?? true;
  const doHiddenLayers = options.hiddenLayers ?? true;
  const doAttachmentsAndScripts = options.attachmentsAndScripts ?? true;
  const doPrivateData = options.privateData ?? true;

  const report: SanitizeReport = {
    metadataCleared: 0,
    hiddenAnnotationsRemoved: 0,
    hiddenLayersRemoved: 0,
    attachmentsRemoved: 0,
    scriptsAndActionsRemoved: 0,
    privatePageKeysRemoved: 0,
    searchIndexesRemoved: 0,
  };

  if (doMeta && (hasAnyMetadata(output) || sources.some((source) => hasAnyMetadata(source.document)))) {
    clearMetadata(output);
    report.metadataCleared = 1;
  }

  if (doHiddenAnnots) {
    report.hiddenAnnotationsRemoved = stripHiddenAnnotations(output);
  }

  if (doHiddenLayers) {
    const layers = stripHiddenLayersFromDoc(output, sources, mapObject);
    report.hiddenLayersRemoved = layers.layersRemoved;
    report.hiddenAnnotationsRemoved += layers.hiddenAnnotationsRemoved;
  }

  const namesDict = output.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);

  if (doAttachmentsAndScripts) {
    const counts = stripAttachmentsAndScripts(output, namesDict);
    report.attachmentsRemoved = counts.attachmentsRemoved;
    report.scriptsAndActionsRemoved = counts.scriptsAndActionsRemoved;
  }

  if (doPrivateData) {
    for (const key of ['PieceInfo', 'SpiderInfo'] as const) {
      if (output.catalog.has(PDFName.of(key))) {
        output.catalog.delete(PDFName.of(key));
        report.privatePageKeysRemoved += 1;
      }
    }
    if (namesDict?.has(PDFName.of('IDS'))) {
      namesDict.delete(PDFName.of('IDS'));
      report.searchIndexesRemoved += 1;
    }
    if (output.catalog.has(PDFName.of('Collection'))) {
      output.catalog.delete(PDFName.of('Collection'));
      report.searchIndexesRemoved += 1;
    }

    for (const page of output.getPages()) {
      for (const key of PRIVATE_PAGE_KEYS) {
        if (page.node.has(PDFName.of(key))) {
          page.node.delete(PDFName.of(key));
          report.privatePageKeysRemoved += 1;
        }
      }
    }
  }

  return report;
}
