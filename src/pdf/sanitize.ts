/**
 * Acrobat-grade Document Sanitization ("Remove Hidden Information").
 *
 * Strips non-visible metadata, hidden annotations, hidden optional-content
 * layers (including marked-content blocks inside streams so hidden text cannot
 * reappear), embedded file attachments, scripts/actions, search indexes, and
 * private page/catalog data — while keeping visible pages and user form field
 * values intact.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

import { stripHiddenAnnotations } from './hiddenFlags';
import { clearMetadata } from './metadata';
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
 * Annotation subtypes that carry a file in the document: the attachment
 * itself, and the media kinds whose asset or target travels as a stream or a
 * file specification of the annotation.
 */
const FILE_BEARING_SUBTYPES: ReadonlySet<string> = new Set(['FileAttachment', 'RichMedia', 'Sound', 'Movie', 'Screen', '3D']);

/** Takes the associated files (/AF) off a dictionary and returns how many it named. */
function takeAssociatedFiles(dict: PDFDict): number {
  const count = Math.max(1, dict.lookupMaybe(PDFName.of('AF'), PDFArray)?.size() ?? 1);
  dict.delete(PDFName.of('AF'));
  return count;
}

const ALLOWED_URI_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'ftp']);
const SAFE_ACTION_TYPES: ReadonlySet<string> = new Set(['GoTo', 'URI', 'Named']);

function isScriptAddress(address: string): boolean {
  const compact = address.replace(/[\s\u0000-\u001f\u007f]/g, '');
  const colon = compact.indexOf(':');
  if (colon <= 0) return true;
  const rawScheme = compact.slice(0, colon);
  if (rawScheme.includes('%')) return true;
  return !ALLOWED_URI_SCHEMES.has(rawScheme.toLowerCase());
}

function isUnsafeActionDict(context: PDFContext, dict: PDFDict): boolean {
  if (dict.has(PDFName.of('JS'))) return true;

  const rawS = dict.get(PDFName.of('S'));
  const s = rawS instanceof PDFRef ? context.lookup(rawS) : rawS;
  if (!(s instanceof PDFName)) return true;

  const actionType = s.decodeText();
  if (!SAFE_ACTION_TYPES.has(actionType)) return true;

  if (actionType === 'URI') {
    const rawUri = dict.get(PDFName.of('URI'));
    const uri = rawUri instanceof PDFRef ? context.lookup(rawUri) : rawUri;
    if (uri instanceof PDFString || uri instanceof PDFHexString) {
      return isScriptAddress(uri.decodeText());
    }
    return true;
  }

  return false;
}

function sanitizeNextChain(context: PDFContext, action: PDFDict, seen: Set<PDFDict>): number {
  const nextKey = PDFName.of('Next');
  const nextRaw = action.get(nextKey);
  if (!nextRaw) return 0;

  const nextObj = nextRaw instanceof PDFRef ? context.lookup(nextRaw) : nextRaw;
  if (nextObj instanceof PDFDict) {
    if (seen.has(nextObj)) return 0;
    seen.add(nextObj);
    if (isUnsafeActionDict(context, nextObj)) {
      action.delete(nextKey);
      return 1;
    }
    return sanitizeNextChain(context, nextObj, seen);
  }

  if (nextObj instanceof PDFArray) {
    let removed = 0;
    for (let i = nextObj.size() - 1; i >= 0; i -= 1) {
      const itemRaw = nextObj.get(i);
      const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
      if (item instanceof PDFDict) {
        if (seen.has(item)) continue;
        seen.add(item);
        if (isUnsafeActionDict(context, item)) {
          nextObj.remove(i);
          removed += 1;
        } else {
          removed += sanitizeNextChain(context, item, seen);
        }
      }
    }
    if (nextObj.size() === 0) action.delete(nextKey);
    return removed;
  }

  return 0;
}

function sanitizeActionEntry(context: PDFContext, holder: PDFDict, key: PDFName): number {
  const raw = holder.get(key);
  if (!raw) return 0;
  const resolved = raw instanceof PDFRef ? context.lookup(raw) : raw;

  if (resolved instanceof PDFDict) {
    if (isUnsafeActionDict(context, resolved)) {
      holder.delete(key);
      return 1;
    }
    return sanitizeNextChain(context, resolved, new Set([resolved]));
  }

  if (resolved instanceof PDFArray) {
    let removed = 0;
    for (let i = resolved.size() - 1; i >= 0; i -= 1) {
      const itemRaw = resolved.get(i);
      const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
      if (item instanceof PDFDict) {
        if (isUnsafeActionDict(context, item)) {
          resolved.remove(i);
          removed += 1;
        } else {
          removed += sanitizeNextChain(context, item, new Set([item]));
        }
      }
    }
    if (resolved.size() === 0) holder.delete(key);
    return removed;
  }

  return 0;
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

  if (doHiddenAnnots) {
    report.hiddenAnnotationsRemoved = stripHiddenAnnotations(output);
  }

  if (doHiddenLayers) {
    report.hiddenLayersRemoved = stripHiddenLayersFromDoc(output, sources);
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
      report.attachmentsRemoved += takeAssociatedFiles(output.catalog);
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
        report.attachmentsRemoved += takeAssociatedFiles(page.node);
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
          // The subtype may stand behind a reference, as any value of the file may.
          if (FILE_BEARING_SUBTYPES.has(dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() ?? '')) {
            report.attachmentsRemoved += 1;
            changed = true;
            continue;
          }
          if (dict.has(PDFName.of('AF'))) {
            report.attachmentsRemoved += takeAssociatedFiles(dict);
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
        if (field.has(PDFName.of('AF'))) {
          report.attachmentsRemoved += takeAssociatedFiles(field);
        }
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
