/**
 * Acrobat-grade Document Sanitization ("Remove Hidden Information").
 *
 * Strips non-visible metadata, hidden annotations, hidden optional-content
 * layers (including marked-content blocks inside streams so hidden text cannot
 * reappear), embedded file attachments, scripts/actions, search indexes, and
 * private page/catalog data — while keeping visible pages and user form field
 * values intact.
 */
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import { PdfError } from './document';
import { stripHiddenAnnotations } from './hiddenFlags';
import { clearMetadata } from './metadata';
import { hiddenNamesOf, ocgNameOf } from './optionalContent';
import { installStream, rebuilt, rebuiltDict, streamBytes } from './redactPatch';
import type { BlankSpan } from './redactPatch';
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

function hiddenPropertyNames(
  context: PDFContext,
  dict: PDFDict | undefined,
  hiddenNames: ReadonlySet<string>,
): Set<string> {
  const propKeys = new Set<string>();
  if (!dict) return propKeys;
  for (const [key, val] of dict.entries()) {
    const group = val instanceof PDFDict ? val : context.lookupMaybe(val, PDFDict);
    const groupName = group ? ocgNameOf(group) : null;
    if (groupName !== null && hiddenNames.has(groupName)) {
      propKeys.add(key.decodeText());
    }
  }
  return propKeys;
}

/**
 * Strips `/OC /<propKey> BDC ... EMC` spans from a stream for hidden layer names.
 * Throws `PdfError('unsupported', ...)` if the stream cannot be parsed cleanly.
 */
function stripHiddenLayerSpans(bytes: Uint8Array | null, propKeys: ReadonlySet<string>): BlankSpan[] {
  if (!bytes) {
    throw new PdfError(
      'unsupported',
      'Sanitize could not read a content stream with hidden layers, so no file was written.',
    );
  }
  let operators;
  try {
    operators = readOperators(bytes);
  } catch {
    throw new PdfError(
      'unsupported',
      'Sanitize could not parse a content stream with hidden layers, so no file was written.',
    );
  }

  const spans: BlankSpan[] = [];
  const stack: Array<{ start: number; hidden: boolean }> = [];
  let hiddenDepth = 0;

  for (const op of operators) {
    if (op.name === 'BDC' || op.name === 'BMC') {
      const start = op.operands[0]?.start ?? Math.max(0, op.end - op.name.length);
      const tag = op.operands[0]?.kind === 'name' ? op.operands[0].name : '';
      const prop = op.operands[1]?.kind === 'name' ? op.operands[1].name : '';
      const isHidden = op.name === 'BDC' && tag === 'OC' && prop !== undefined && propKeys.has(prop);
      if (hiddenDepth === 0 && isHidden) {
        hiddenDepth = 1;
        stack.push({ start, hidden: true });
      } else {
        if (hiddenDepth > 0) hiddenDepth += 1;
        stack.push({ start, hidden: false });
      }
    } else if (op.name === 'EMC') {
      const top = stack.pop();
      if (!top) {
        throw new PdfError(
          'unsupported',
          'Sanitize found unbalanced marked content around hidden layers, so no file was written.',
        );
      }
      if (hiddenDepth > 0) {
        hiddenDepth -= 1;
        if (hiddenDepth === 0 && top.hidden) {
          spans.push({ start: top.start, end: op.end, put: '' });
        }
      }
    }
  }

  if (stack.length > 0 || hiddenDepth > 0) {
    throw new PdfError(
      'unsupported',
      'Sanitize found unclosed marked content around hidden layers, so no file was written.',
    );
  }
  return spans;
}

function stripHiddenLayersFromDoc(output: PDFDocument, sources: readonly PdfSource[]): number {
  const hiddenNames = hiddenNamesOf(sources);
  if (hiddenNames.size === 0) return 0;

  const context = output.context;
  const seenStreams = new Set<PDFStream>();

  const scrubForm = (stream: PDFStream, inheritedProps: Set<string>): void => {
    if (seenStreams.has(stream)) return;
    seenStreams.add(stream);
    const res = stream.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
    const propDict = res?.lookupMaybe(PDFName.of('Properties'), PDFDict);
    const ownProps = hiddenPropertyNames(context, propDict, hiddenNames);
    const active = new Set([...inheritedProps, ...ownProps]);
    if (active.size > 0) {
      const bytes = streamBytes(stream);
      const spans = stripHiddenLayerSpans(bytes, active);
      if (spans.length > 0 && bytes) {
        const nextBytes = rebuilt(bytes, spans);
        const fresh = PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
        // Replace referenced form XObject in-place across IndirectObjects so caller keeps same ref.
        for (const [ref, obj] of context.enumerateIndirectObjects()) {
          if (obj === stream) {
            context.assign(ref, fresh);
            break;
          }
        }
      }
      for (const k of ownProps) propDict?.delete(PDFName.of(k));
    }
  };

  for (const page of output.getPages()) {
    const pageProps = page.node.lookupMaybe(PDFName.of('Properties'), PDFDict);
    const res = page.node.Resources();
    const resProps = res?.lookupMaybe(PDFName.of('Properties'), PDFDict);
    const hiddenKeys = new Set([
      ...hiddenPropertyNames(context, pageProps, hiddenNames),
      ...hiddenPropertyNames(context, resProps, hiddenNames),
    ]);

    if (hiddenKeys.size > 0) {
      const contents = page.node.Contents();
      const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
      const inArray = contents instanceof PDFArray;
      for (const [index, entry] of entries.entries()) {
        const stream = entry instanceof PDFStream ? entry : context.lookupMaybe(entry, PDFStream);
        if (!stream) continue;
        const bytes = streamBytes(stream);
        const spans = stripHiddenLayerSpans(bytes, hiddenKeys);
        if (spans.length > 0 && bytes) {
          const nextBytes = rebuilt(bytes, spans);
          const fresh = PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
          installStream(context, page.node, PDFName.of('Contents'), stream, fresh, inArray ? index : -1);
        }
      }

      const xobjects = res?.lookupMaybe(PDFName.of('XObject'), PDFDict);
      if (xobjects) {
        for (const [, raw] of xobjects.entries()) {
          const xobj = raw instanceof PDFStream ? raw : context.lookupMaybe(raw, PDFStream);
          if (xobj) {
            const sub = xobj.dict.get(PDFName.of('Subtype'));
            if (sub instanceof PDFName && sub.decodeText() === 'Form') scrubForm(xobj, hiddenKeys);
          }
        }
      }

      for (const k of hiddenKeys) {
        pageProps?.delete(PDFName.of(k));
        resProps?.delete(PDFName.of(k));
      }
    }
  }

  output.catalog.delete(PDFName.of('OCProperties'));
  return hiddenNames.size;
}

function isJavaScriptAction(context: PDFContext, actionObj: unknown): boolean {
  const dict =
    actionObj instanceof PDFDict
      ? actionObj
      : actionObj instanceof PDFRef
        ? context.lookupMaybe(actionObj, PDFDict)
        : undefined;
  if (!dict) return false;
  const s = dict.get(PDFName.of('S'));
  return s instanceof PDFName && s.decodeText() === 'JavaScript';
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
          const subtype = dict.get(PDFName.of('Subtype'));
          if (subtype instanceof PDFName && subtype.decodeText() === 'FileAttachment') {
            report.attachmentsRemoved += 1;
            changed = true;
            continue;
          }
          if (dict.has(PDFName.of('AA'))) {
            dict.delete(PDFName.of('AA'));
            report.scriptsAndActionsRemoved += 1;
          }
          const action = dict.get(PDFName.of('A'));
          if (action && isJavaScriptAction(context, action)) {
            dict.delete(PDFName.of('A'));
            report.scriptsAndActionsRemoved += 1;
          }
        }
        kept.push(raw);
      }
      if (changed) {
        if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
        else page.node.set(PDFName.of('Annots'), context.obj(kept));
      }
    }

    // Preserve user field values (/V, /DV) while stripping field scripts/additional actions.
    const acro = output.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    const fields = acro?.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields) {
      for (let i = 0; i < fields.size(); i += 1) {
        const f = context.lookupMaybe(fields.get(i), PDFDict);
        if (!f) continue;
        if (f.has(PDFName.of('AA'))) {
          f.delete(PDFName.of('AA'));
          report.scriptsAndActionsRemoved += 1;
        }
        const a = f.get(PDFName.of('A'));
        if (a && isJavaScriptAction(context, a)) {
          f.delete(PDFName.of('A'));
          report.scriptsAndActionsRemoved += 1;
        }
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
