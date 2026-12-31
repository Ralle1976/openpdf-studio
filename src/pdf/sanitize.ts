/**
 * Acrobat-grade Document Sanitization ("Remove Hidden Information").
 *
 * Strips non-visible metadata, hidden annotations, hidden optional-content
 * layers (including marked-content blocks inside streams so hidden text cannot
 * reappear), embedded file attachments, scripts/actions, search indexes, and
 * private page/catalog data — while keeping visible pages and user form field
 * values intact.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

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

function isHiddenOcObject(
  context: PDFContext,
  raw: PDFObject | undefined,
  hiddenNames: ReadonlySet<string>,
): boolean {
  if (!raw) return false;
  const dict = raw instanceof PDFDict ? raw : context.lookupMaybe(raw, PDFDict);
  if (!dict) return false;
  const name = ocgNameOf(dict);
  if (name !== null && hiddenNames.has(name)) return true;
  // Optional Content Membership Dictionary (/Type /OCMD)
  const ocgs = dict.get(PDFName.of('OCGs'));
  if (!ocgs) return false;
  const resolved = ocgs instanceof PDFArray || ocgs instanceof PDFDict ? ocgs : context.lookup(ocgs);
  if (resolved instanceof PDFDict) {
    const ocgName = ocgNameOf(resolved);
    return ocgName !== null && hiddenNames.has(ocgName);
  }
  if (resolved instanceof PDFArray) {
    for (let i = 0; i < resolved.size(); i += 1) {
      const entry = resolved.lookupMaybe(i, PDFDict);
      const entryName = entry ? ocgNameOf(entry) : null;
      if (entryName !== null && hiddenNames.has(entryName)) return true;
    }
  }
  return false;
}

function stripHiddenLayersFromDoc(output: PDFDocument, sources: readonly PdfSource[]): number {
  const hiddenNames = hiddenNamesOf(sources);
  if (hiddenNames.size === 0) return 0;

  const context = output.context;
  // Track which property keys have already been stripped from each stream so
  // shared Form XObjects are scrubbed under every inherited key set without
  // infinite recursion on cyclic XObject graphs.
  const walkedStreams = new Set<PDFStream>();
  const strippedStreamKeys = new Map<PDFStream, Set<string>>();

  const scrubForm = (
    holder: PDFDict,
    entryKey: PDFName,
    stream: PDFStream,
    inheritedProps: ReadonlySet<string>,
    visiting: Set<PDFStream>,
  ): void => {
    if (visiting.has(stream)) return;
    visiting.add(stream);
    try {
      const res = stream.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
      const propDict = res?.lookupMaybe(PDFName.of('Properties'), PDFDict);
      const ownProps = hiddenPropertyNames(context, propDict, hiddenNames);
      const active = new Set([...inheritedProps, ...ownProps]);

      let targetStream: PDFStream = stream;

      if (isHiddenOcObject(context, stream.dict.get(PDFName.of('OC')), hiddenNames)) {
        const emptyBytes = new Uint8Array(0);
        const freshDict = rebuiltDict(stream, context, 0);
        freshDict.delete(PDFName.of('OC'));
        freshDict.delete(PDFName.of('Resources'));
        const fresh = PDFRawStream.of(freshDict, emptyBytes);
        installStream(context, holder, entryKey, stream, fresh);
        targetStream = fresh;
        walkedStreams.add(stream);
        walkedStreams.add(fresh);
        for (const k of ownProps) propDict?.delete(PDFName.of(k));
        return;
      }

      if (active.size > 0) {
        const alreadyStripped = strippedStreamKeys.get(stream) ?? new Set<string>();
        const unstripped = new Set<string>();
        for (const k of active) {
          if (!alreadyStripped.has(k)) unstripped.add(k);
        }
        if (unstripped.size > 0) {
          const bytes = streamBytes(stream);
          const spans = stripHiddenLayerSpans(bytes, unstripped);
          if (spans.length > 0 && bytes) {
            const nextBytes = rebuilt(bytes, spans);
            const fresh = PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
            installStream(context, holder, entryKey, stream, fresh);
            targetStream = fresh;
          }
          for (const k of unstripped) alreadyStripped.add(k);
          strippedStreamKeys.set(stream, alreadyStripped);
          strippedStreamKeys.set(targetStream, alreadyStripped);
        }
        for (const k of ownProps) propDict?.delete(PDFName.of(k));
      }

      const alreadyWalked = walkedStreams.has(stream) && active.size === 0;
      if (alreadyWalked) return;
      walkedStreams.add(stream);
      walkedStreams.add(targetStream);

      const nestedXObjects = res?.lookupMaybe(PDFName.of('XObject'), PDFDict);
      if (nestedXObjects) {
        for (const [nestedKey, raw] of nestedXObjects.entries()) {
          const xobj = raw instanceof PDFStream ? raw : context.lookupMaybe(raw, PDFStream);
          if (!xobj) continue;
          const sub = xobj.dict.get(PDFName.of('Subtype'));
          if (sub instanceof PDFName && sub.decodeText() === 'Form') {
            scrubForm(nestedXObjects, nestedKey, xobj, active, visiting);
          }
        }
      }
    } finally {
      visiting.delete(stream);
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

      for (const k of hiddenKeys) {
        pageProps?.delete(PDFName.of(k));
        resProps?.delete(PDFName.of(k));
      }
    }

    // Always inspect page Form XObjects recursively — even when the page itself
    // declares no hidden /Properties keys — because Form XObjects may define
    // their own hidden OCGs in their own /Resources/Properties or via /OC.
    const xobjects = res?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xobjects) {
      for (const [xobjKey, raw] of xobjects.entries()) {
        const xobj = raw instanceof PDFStream ? raw : context.lookupMaybe(raw, PDFStream);
        if (!xobj) continue;
        const sub = xobj.dict.get(PDFName.of('Subtype'));
        if (sub instanceof PDFName && sub.decodeText() === 'Form') {
          scrubForm(xobjects, xobjKey, xobj, hiddenKeys, new Set());
        }
      }
    }
  }

  output.catalog.delete(PDFName.of('OCProperties'));
  return hiddenNames.size;
}

const ALLOWED_URI_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'ftp']);
const SAFE_ACTION_TYPES: ReadonlySet<string> = new Set(['GoTo', 'URI', 'Named']);
const NON_ACTION_DICT_TYPES: ReadonlySet<string> = new Set([
  'Page',
  'Pages',
  'Catalog',
  'Font',
  'XObject',
  'ExtGState',
  'OCG',
  'OCMD',
]);
const SKIPPED_NESTED_KEYS: ReadonlySet<string> = new Set(['Next', 'Parent', 'P', 'Kids']);

function isScriptAddress(address: string): boolean {
  if (/[\u0000-\u001f\u007f]/.test(address)) return true;
  const compact = address.replace(/\s+/g, '');
  const colon = compact.indexOf(':');
  if (colon <= 0) return true;
  const rawScheme = compact.slice(0, colon);
  if (rawScheme.includes('%')) return true;
  return !ALLOWED_URI_SCHEMES.has(rawScheme.toLowerCase());
}

function isActionLikeDict(context: PDFContext, dict: PDFDict): boolean {
  if (dict.has(PDFName.of('JS')) || dict.has(PDFName.of('S')) || dict.has(PDFName.of('URI'))) {
    return true;
  }
  const rawType = dict.get(PDFName.of('Type'));
  const type = rawType instanceof PDFRef ? context.lookup(rawType) : rawType;
  return type instanceof PDFName && type.decodeText() === 'Action';
}

function isStructuralDict(context: PDFContext, dict: PDFDict): boolean {
  const rawType = dict.get(PDFName.of('Type'));
  const type = rawType instanceof PDFRef ? context.lookup(rawType) : rawType;
  return type instanceof PDFName && NON_ACTION_DICT_TYPES.has(type.decodeText());
}

function hasNestedUnsafeAction(context: PDFContext, dict: PDFDict, seen: Set<PDFDict>): boolean {
  for (const [key, rawVal] of dict.entries()) {
    const keyName = key.decodeText();
    if (SKIPPED_NESTED_KEYS.has(keyName)) continue;
    const val = rawVal instanceof PDFRef ? context.lookup(rawVal) : rawVal;
    if (val instanceof PDFDict) {
      if (seen.has(val) || isStructuralDict(context, val)) continue;
      if (isActionLikeDict(context, val)) {
        if (isUnsafeActionDict(context, val, seen)) return true;
      } else {
        seen.add(val);
        if (hasNestedUnsafeAction(context, val, seen)) return true;
      }
    } else if (val instanceof PDFArray) {
      for (let i = 0; i < val.size(); i += 1) {
        const itemRaw = val.get(i);
        const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
        if (!(item instanceof PDFDict) || seen.has(item) || isStructuralDict(context, item)) continue;
        if (isActionLikeDict(context, item)) {
          if (isUnsafeActionDict(context, item, seen)) return true;
        } else {
          seen.add(item);
          if (hasNestedUnsafeAction(context, item, seen)) return true;
        }
      }
    }
  }
  return false;
}

function isUnsafeActionDict(
  context: PDFContext,
  dict: PDFDict,
  seen: Set<PDFDict> = new Set(),
): boolean {
  if (seen.has(dict)) return false;
  seen.add(dict);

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
      if (isScriptAddress(uri.decodeText())) return true;
    } else {
      return true;
    }
  }

  return hasNestedUnsafeAction(context, dict, seen);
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
          if (dict.has(PDFName.of('A'))) {
            report.scriptsAndActionsRemoved += sanitizeActionEntry(context, dict, PDFName.of('A'));
          }
          if (dict.has(PDFName.of('PA'))) {
            report.scriptsAndActionsRemoved += sanitizeActionEntry(context, dict, PDFName.of('PA'));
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
        if (field.has(PDFName.of('PA'))) {
          report.scriptsAndActionsRemoved += sanitizeActionEntry(context, field, PDFName.of('PA'));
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
