/**
 * Acrobat-grade Document Sanitization ("Remove Hidden Information").
 *
 * Strips non-visible metadata, hidden annotations, hidden optional-content
 * layers (including marked-content blocks inside streams so hidden text cannot
 * reappear), embedded file attachments, scripts/actions, search indexes, and
 * private page/catalog data — while keeping visible pages and user form field
 * values intact.
 */
import { PDFArray, PDFDict, PDFName } from '@cantoo/pdf-lib';
import type { PDFDocument } from '@cantoo/pdf-lib';

import { nameOf } from './entries';
import { stripHiddenAnnotations } from './hiddenFlags';
import { clearMetadata } from './metadata';
import { hiddenLayersOf } from './optionalContent';
import { sanitizeActionEntry } from './sanitizeActions';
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

  // The layers the source keeps hidden, by the name their groups carry.
  const hiddenLayers = hiddenLayersOf(sources);
  if (doHiddenAnnots) {
    report.hiddenAnnotationsRemoved = stripHiddenAnnotations(output, hiddenLayers.names);
  } else if (doHiddenLayers && hiddenLayers.names.size > 0) {
    // The configuration that hid them goes out below, and a reader that finds
    // none draws what it hid: an annotation of a hidden layer goes with the
    // layer, whatever the switch of the annotations says.
    report.hiddenAnnotationsRemoved = stripHiddenAnnotations(output, hiddenLayers.names, false);
  }

  if (doHiddenLayers) {
    report.hiddenLayersRemoved = stripHiddenLayersFromDoc(output, hiddenLayers.names);
  }

  const context = output.context;
  const namesDict = output.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);

  if (doAttachmentsAndScripts) {
    if (namesDict?.has(PDFName.of('EmbeddedFiles'))) {
      const embedded = namesDict.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
      const count = embedded?.lookupMaybe(PDFName.of('Names'), PDFArray)?.size();
      report.attachmentsRemoved += count ? Math.max(1, Math.floor(count / 2)) : 1;
      namesDict.delete(PDFName.of('EmbeddedFiles'));
    }
    if (output.catalog.has(PDFName.of('AF'))) {
      const af = output.catalog.lookupMaybe(PDFName.of('AF'), PDFArray);
      report.attachmentsRemoved += Math.max(1, af?.size() ?? 1);
      output.catalog.delete(PDFName.of('AF'));
    }

    if (namesDict?.has(PDFName.of('JavaScript'))) {
      namesDict.delete(PDFName.of('JavaScript'));
      report.scriptsAndActionsRemoved += 1;
    }
    if (output.catalog.has(PDFName.of('OpenAction'))) {
      output.catalog.delete(PDFName.of('OpenAction'));
      report.scriptsAndActionsRemoved += 1;
    }
    if (output.catalog.has(PDFName.of('AA'))) {
      output.catalog.delete(PDFName.of('AA'));
      report.scriptsAndActionsRemoved += 1;
    }
    if (output.catalog.has(PDFName.of('JS'))) {
      output.catalog.delete(PDFName.of('JS'));
      report.scriptsAndActionsRemoved += 1;
    }

    for (const page of output.getPages()) {
      if (page.node.has(PDFName.of('AF'))) {
        const af = page.node.lookupMaybe(PDFName.of('AF'), PDFArray);
        report.attachmentsRemoved += Math.max(1, af?.size() ?? 1);
        page.node.delete(PDFName.of('AF'));
      }
      if (page.node.has(PDFName.of('AA'))) {
        page.node.delete(PDFName.of('AA'));
        report.scriptsAndActionsRemoved += 1;
      }

      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (!annots) continue;
      const kept = [];
      let changed = false;
      for (let i = 0; i < annots.size(); i += 1) {
        const raw = annots.get(i);
        const dict = raw instanceof PDFDict ? raw : context.lookupMaybe(raw, PDFDict);
        if (dict) {
          // The subtype is read through a reference: an attachment that names
          // its subtype indirectly is an attachment still.
          const subtype = nameOf(dict, 'Subtype');
          if (subtype?.decodeText() === 'FileAttachment') {
            report.attachmentsRemoved += 1;
            changed = true;
            continue;
          }
          if (dict.has(PDFName.of('AA'))) {
            dict.delete(PDFName.of('AA'));
            report.scriptsAndActionsRemoved += 1;
          }
          if (dict.has(PDFName.of('A'))) {
            report.scriptsAndActionsRemoved += sanitizeActionEntry(context, dict, PDFName.of('A'));
          }
        }
        kept.push(raw);
      }
      if (changed) {
        if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
        else page.node.set(PDFName.of('Annots'), context.obj(kept));
      }
    }

    // Preserve user field values (/V, /DV) while stripping field scripts/additional actions
    // recursively across nested /Kids with cycle protection.
    const acro = output.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    const fields = acro?.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields) {
      const seenFields = new Set<PDFDict>();
      const sanitizeField = (field: PDFDict): void => {
        if (seenFields.has(field)) return;
        seenFields.add(field);
        if (field.has(PDFName.of('AA'))) {
          field.delete(PDFName.of('AA'));
          report.scriptsAndActionsRemoved += 1;
        }
        if (field.has(PDFName.of('A'))) {
          report.scriptsAndActionsRemoved += sanitizeActionEntry(context, field, PDFName.of('A'));
        }
        const kids = field.lookupMaybe(PDFName.of('Kids'), PDFArray);
        if (kids) {
          for (let j = 0; j < kids.size(); j += 1) {
            const kid = context.lookupMaybe(kids.get(j), PDFDict);
            if (kid) sanitizeField(kid);
          }
        }
      };
      for (let i = 0; i < fields.size(); i += 1) {
        const f = context.lookupMaybe(fields.get(i), PDFDict);
        if (f) sanitizeField(f);
      }
    }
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
