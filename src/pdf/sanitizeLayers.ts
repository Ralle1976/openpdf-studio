/**
 * Optional-content (layer) sanitization for exported PDFs.
 *
 * Evaluates OCGs and OCMDs (including `/Usage` states, `/P` policies, `/VE`
 * expressions, and ref-based OCG identity), strips hidden marked-content blocks
 * and hidden Image XObject draws from page, Form XObject, annotation `/AP`,
 * Tiling Pattern (`/PatternType 1`), and `/ExtGState /SMask /G` streams in
 * linear O((V+E)*(K+1)) time, and removes hidden `/OC` annotations.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import { PdfError } from './document';
import { collectHiddenOcgs, isHiddenOcObject } from './optionalContent';
import type { HiddenOcgs, OcObjectMapper } from './optionalContent';
import { installStream, rebuilt, rebuiltDict, streamBytes } from './redactPatch';
import type { BlankSpan } from './redactPatch';
import type { PdfSource } from './exportTypes';

const EMPTY_KEYS: ReadonlySet<string> = new Set();

export interface HiddenLayerStripResult {
  layersRemoved: number;
  hiddenAnnotationsRemoved: number;
}

function subtypeNameOf(context: PDFContext, dict: PDFDict): string | null {
  const raw = dict.get(PDFName.of('Subtype'));
  const resolved = raw instanceof PDFRef ? context.lookup(raw) : raw;
  return resolved instanceof PDFName ? resolved.decodeText() : null;
}

function isTilingPattern(context: PDFContext, dict: PDFDict): boolean {
  const raw = dict.get(PDFName.of('PatternType'));
  const resolved = raw instanceof PDFRef ? context.lookup(raw) : raw;
  return resolved instanceof PDFNumber && resolved.asNumber() === 1;
}

function keyNamesOf(dict: PDFDict): Set<string> {
  const keys = new Set<string>();
  for (const [key] of dict.entries()) keys.add(key.decodeText());
  return keys;
}

function lookupStream(context: PDFContext, raw: PDFObject | undefined): PDFStream | undefined {
  const obj = raw && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFStream ? obj : undefined;
}

function lookupDict(context: PDFContext, raw: PDFObject | undefined): PDFDict | undefined {
  const obj = raw && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFDict ? obj : undefined;
}

function lookupArray(context: PDFContext, raw: PDFObject | undefined): PDFArray | undefined {
  const obj = raw && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFArray ? obj : undefined;
}

function hiddenPropertyNames(
  context: PDFContext,
  dict: PDFDict | undefined,
  hidden: HiddenOcgs,
): Set<string> {
  const propKeys = new Set<string>();
  if (!dict) return propKeys;
  for (const [key, val] of dict.entries()) {
    if (isHiddenOcObject(context, val, hidden)) propKeys.add(key.decodeText());
  }
  return propKeys;
}

/**
 * Strips `/OC /<propKey> BDC ... EMC` spans and `/<imgKey> Do` draws for hidden
 * layers and hidden Image XObjects. Throws `PdfError('unsupported', ...)` if
 * the stream cannot be parsed cleanly.
 */
function stripHiddenLayerSpans(
  bytes: Uint8Array | null,
  propKeys: ReadonlySet<string>,
  hiddenImageKeys: ReadonlySet<string>,
): BlankSpan[] {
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
      const tag = op.operands[0]?.kind === 'name' ? (op.operands[0].name ?? '') : '';
      const prop = op.operands[1]?.kind === 'name' ? (op.operands[1].name ?? '') : '';
      const isHidden = op.name === 'BDC' && tag === 'OC' && prop.length > 0 && propKeys.has(prop);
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
    } else if (
      hiddenDepth === 0 &&
      hiddenImageKeys.size > 0 &&
      op.name === 'Do' &&
      op.operands.length >= 1
    ) {
      const nameOp = op.operands[op.operands.length - 1];
      if (nameOp?.kind === 'name' && nameOp.name && hiddenImageKeys.has(nameOp.name)) {
        spans.push({ start: nameOp.start, end: op.end, put: '' });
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

function collectHiddenImages(
  context: PDFContext,
  xobjects: PDFDict | undefined,
  hidden: HiddenOcgs,
  hiddenImageStreams: Set<PDFStream>,
  pendingDeletes: Array<[PDFDict, PDFName]>,
): Set<string> {
  const hiddenKeys = new Set<string>();
  if (!xobjects) return hiddenKeys;
  for (const [xobjKey, raw] of xobjects.entries()) {
    const xobj = lookupStream(context, raw);
    if (!xobj || subtypeNameOf(context, xobj.dict) !== 'Image') continue;
    if (
      hiddenImageStreams.has(xobj) ||
      isHiddenOcObject(context, xobj.dict.get(PDFName.of('OC')), hidden)
    ) {
      hiddenImageStreams.add(xobj);
      hiddenKeys.add(xobjKey.decodeText());
      pendingDeletes.push([xobjects, xobjKey]);
    }
  }
  return hiddenKeys;
}

function pruneRefsFromFields(
  context: PDFContext,
  array: PDFArray,
  taken: Set<PDFRef>,
  seen: Set<PDFDict>,
): boolean {
  let removedAny = false;
  for (let i = array.size() - 1; i >= 0; i -= 1) {
    const raw = array.get(i);
    if (raw instanceof PDFRef && taken.has(raw)) {
      array.remove(i);
      removedAny = true;
      continue;
    }
    const field = lookupDict(context, raw);
    if (!field || seen.has(field)) continue;
    seen.add(field);
    const kids = lookupArray(context, field.get(PDFName.of('Kids')));
    if (!kids) continue;
    const childRemoved = pruneRefsFromFields(context, kids, taken, seen);
    if (childRemoved && kids.size() === 0) {
      array.remove(i);
      removedAny = true;
      if (raw instanceof PDFRef) taken.add(raw);
    }
  }
  return removedAny;
}

function stripOcAnnotations(output: PDFDocument, hidden: HiddenOcgs): number {
  const context = output.context;
  const takenRefs = new Set<PDFRef>();
  const hiddenDirect = new Set<PDFDict>();

  for (const page of output.getPages()) {
    const annots = lookupArray(context, page.node.get(PDFName.of('Annots')));
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i += 1) {
      const raw = annots.get(i);
      const dict = lookupDict(context, raw);
      if (!dict || !isHiddenOcObject(context, dict.get(PDFName.of('OC')), hidden)) continue;
      if (raw instanceof PDFRef) takenRefs.add(raw);
      else hiddenDirect.add(dict);
    }
  }

  if (takenRefs.size === 0 && hiddenDirect.size === 0) return 0;

  if (takenRefs.size > 0) {
    for (const page of output.getPages()) {
      const annots = lookupArray(context, page.node.get(PDFName.of('Annots')));
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i += 1) {
        const raw = annots.get(i);
        const dict = lookupDict(context, raw);
        if (!dict || subtypeNameOf(context, dict) !== 'Popup') continue;
        const parent = dict.get(PDFName.of('Parent'));
        if (parent instanceof PDFRef && takenRefs.has(parent)) {
          if (raw instanceof PDFRef) takenRefs.add(raw);
          else hiddenDirect.add(dict);
        }
      }
    }
  }

  let removed = 0;
  for (const page of output.getPages()) {
    const annots = lookupArray(context, page.node.get(PDFName.of('Annots')));
    if (!annots) continue;
    const kept: PDFObject[] = [];
    let changed = false;
    for (let i = 0; i < annots.size(); i += 1) {
      const raw = annots.get(i);
      const dict = lookupDict(context, raw);
      const drop =
        (raw instanceof PDFRef && takenRefs.has(raw)) || (dict !== undefined && hiddenDirect.has(dict));
      if (drop) {
        removed += 1;
        changed = true;
        continue;
      }
      if (dict && takenRefs.size > 0) {
        for (const linkKey of ['Popup', 'IRT', 'RT'] as const) {
          const target = dict.get(PDFName.of(linkKey));
          if (target instanceof PDFRef && takenRefs.has(target)) dict.delete(PDFName.of(linkKey));
        }
      }
      kept.push(raw);
    }
    if (changed) {
      if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
      else page.node.set(PDFName.of('Annots'), context.obj(kept));
    }
  }

  if (takenRefs.size > 0) {
    const acro = lookupDict(context, output.catalog.get(PDFName.of('AcroForm')));
    const fields = lookupArray(context, acro?.get(PDFName.of('Fields')));
    if (fields) pruneRefsFromFields(context, fields, takenRefs, new Set());
    for (const ref of takenRefs) context.delete(ref);
  }

  return removed;
}

export function stripHiddenLayersFromDoc(
  output: PDFDocument,
  sources: readonly PdfSource[],
  mapObject?: OcObjectMapper,
): HiddenLayerStripResult {
  const hidden = collectHiddenOcgs(output, sources, mapObject);
  const hiddenCount = Math.max(hidden.dicts.size, hidden.refs.size, hidden.names.size);
  const hasOcProperties =
    output.catalog.has(PDFName.of('OCProperties')) ||
    sources.some((source) => source.document.catalog.has(PDFName.of('OCProperties')));
  if (hiddenCount === 0 && !hasOcProperties) {
    return { layersRemoved: 0, hiddenAnnotationsRemoved: 0 };
  }

  const context = output.context;
  // Per-stream memoization keeps shared Form/Pattern/SMask/AP DAG traversal O((V+E)*(K+1)).
  const baseWalkedStreams = new Set<PDFStream>();
  const hiddenSubStreams = new Set<PDFStream>();
  const walkedKeysByStream = new Map<PDFStream, Set<string>>();
  const walkedImageKeysByStream = new Map<PDFStream, Set<string>>();
  const hiddenImageStreams = new Set<PDFStream>();
  // Defer /Properties & /XObject deletions until all pages/streams finish so
  // shared resource dictionaries still strip hidden keys on every consumer.
  const pendingDeletes: Array<[PDFDict, PDFName]> = [];
  const hiddenAnnotationsRemoved = stripOcAnnotations(output, hidden);
  let strippedAnyOc = hiddenAnnotationsRemoved > 0;

  const scrubNestedResources = (
    res: PDFDict | undefined,
    inheritedProps: ReadonlySet<string>,
    inheritedImageKeys: ReadonlySet<string>,
  ): void => {
    if (!res) return;
    const xobjects = lookupDict(context, res.get(PDFName.of('XObject')));
    if (xobjects) {
      for (const [key, raw] of xobjects.entries()) {
        const xobj = lookupStream(context, raw);
        if (xobj && subtypeNameOf(context, xobj.dict) === 'Form') {
          scrubSubStream(xobjects, key, xobj, inheritedProps, inheritedImageKeys);
        }
      }
    }
    const patterns = lookupDict(context, res.get(PDFName.of('Pattern')));
    if (patterns) {
      for (const [key, raw] of patterns.entries()) {
        const pat = lookupStream(context, raw);
        if (pat && isTilingPattern(context, pat.dict)) {
          scrubSubStream(patterns, key, pat, inheritedProps, inheritedImageKeys);
        }
      }
    }
    const extGs = lookupDict(context, res.get(PDFName.of('ExtGState')));
    if (extGs) {
      for (const [, rawGs] of extGs.entries()) {
        const gs = lookupDict(context, rawGs);
        const smask = lookupDict(context, gs?.get(PDFName.of('SMask')));
        const group = smask ? lookupStream(context, smask.get(PDFName.of('G'))) : undefined;
        if (smask && group) scrubSubStream(smask, PDFName.of('G'), group, inheritedProps, inheritedImageKeys);
      }
    }
  };

  const scrubSubStream = (
    holder: PDFDict,
    entryKey: PDFName,
    stream: PDFStream,
    inheritedProps: ReadonlySet<string>,
    inheritedImageKeys: ReadonlySet<string>,
  ): void => {
    if (hiddenSubStreams.has(stream)) return;

    const needsBaseWalk = !baseWalkedStreams.has(stream);
    const res = lookupDict(context, stream.dict.get(PDFName.of('Resources')));
    const propDict = lookupDict(context, res?.get(PDFName.of('Properties')));
    const nestedXObjects = lookupDict(context, res?.get(PDFName.of('XObject')));

    if (needsBaseWalk && isHiddenOcObject(context, stream.dict.get(PDFName.of('OC')), hidden)) {
      const freshDict = rebuiltDict(stream, context, 0);
      freshDict.delete(PDFName.of('OC'));
      freshDict.delete(PDFName.of('Resources'));
      const fresh = PDFRawStream.of(freshDict, new Uint8Array(0));
      installStream(context, holder, entryKey, stream, fresh);
      baseWalkedStreams.add(stream);
      baseWalkedStreams.add(fresh);
      hiddenSubStreams.add(stream);
      hiddenSubStreams.add(fresh);
      strippedAnyOc = true;
      return;
    }

    const ownProps = needsBaseWalk ? hiddenPropertyNames(context, propDict, hidden) : EMPTY_KEYS;
    const ownHiddenImages = needsBaseWalk
      ? collectHiddenImages(context, nestedXObjects, hidden, hiddenImageStreams, pendingDeletes)
      : EMPTY_KEYS;
    if (ownProps.size > 0 || ownHiddenImages.size > 0) strippedAnyOc = true;

    const ownPropNames = propDict && inheritedProps.size > 0 ? keyNamesOf(propDict) : EMPTY_KEYS;
    const walkedKeys = walkedKeysByStream.get(stream) ?? new Set<string>();
    const newKeys = new Set<string>();
    for (const k of inheritedProps) if (!walkedKeys.has(k) && !ownPropNames.has(k)) newKeys.add(k);
    for (const k of ownProps) if (!walkedKeys.has(k)) newKeys.add(k);

    // Inherit parent hidden image keys whenever the stream has no /XObject dict or does not shadow them.
    const ownXObjNames = nestedXObjects && inheritedImageKeys.size > 0 ? keyNamesOf(nestedXObjects) : EMPTY_KEYS;
    const walkedImages = walkedImageKeysByStream.get(stream) ?? new Set<string>();
    const newImageKeys = new Set<string>();
    for (const k of inheritedImageKeys) if (!walkedImages.has(k) && !ownXObjNames.has(k)) newImageKeys.add(k);
    for (const k of ownHiddenImages) if (!walkedImages.has(k)) newImageKeys.add(k);

    if (!needsBaseWalk && newKeys.size === 0 && newImageKeys.size === 0) return;

    let targetStream: PDFStream = stream;
    if (newKeys.size > 0 || newImageKeys.size > 0) {
      const bytes = streamBytes(stream);
      const spans = stripHiddenLayerSpans(bytes, newKeys, newImageKeys);
      if (spans.length > 0 && bytes) {
        const nextBytes = rebuilt(bytes, spans);
        const fresh = PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
        installStream(context, holder, entryKey, stream, fresh);
        targetStream = fresh;
        strippedAnyOc = true;
      }
      if (propDict) {
        for (const k of ownProps) pendingDeletes.push([propDict, PDFName.of(k)]);
      }
    }

    // Record walked state BEFORE recursing so diamonds and cycles terminate in O((V+E)*(K+1)).
    baseWalkedStreams.add(stream);
    baseWalkedStreams.add(targetStream);
    for (const k of newKeys) walkedKeys.add(k);
    walkedKeysByStream.set(stream, walkedKeys);
    walkedKeysByStream.set(targetStream, walkedKeys);
    for (const k of newImageKeys) walkedImages.add(k);
    walkedImageKeysByStream.set(stream, walkedImages);
    walkedImageKeysByStream.set(targetStream, walkedImages);

    scrubNestedResources(res, newKeys, newImageKeys);
  };

  for (const page of output.getPages()) {
    const pageProps = lookupDict(context, page.node.get(PDFName.of('Properties')));
    const res = lookupDict(context, page.node.getInheritableAttribute(PDFName.of('Resources')));
    const resProps = lookupDict(context, res?.get(PDFName.of('Properties')));
    const hiddenKeys = new Set([
      ...hiddenPropertyNames(context, pageProps, hidden),
      ...hiddenPropertyNames(context, resProps, hidden),
    ]);
    const xobjects = lookupDict(context, res?.get(PDFName.of('XObject')));
    const hiddenImageKeys = collectHiddenImages(context, xobjects, hidden, hiddenImageStreams, pendingDeletes);

    if (hiddenKeys.size > 0 || hiddenImageKeys.size > 0) {
      strippedAnyOc = true;
      const contents = page.node.Contents();
      const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
      const inArray = contents instanceof PDFArray;
      for (const [index, entry] of entries.entries()) {
        const stream = lookupStream(context, entry);
        if (!stream) continue;
        const bytes = streamBytes(stream);
        const spans = stripHiddenLayerSpans(bytes, hiddenKeys, hiddenImageKeys);
        if (spans.length > 0 && bytes) {
          const nextBytes = rebuilt(bytes, spans);
          const fresh = PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
          installStream(context, page.node, PDFName.of('Contents'), stream, fresh, inArray ? index : -1);
        }
      }
      for (const k of hiddenKeys) {
        const keyName = PDFName.of(k);
        if (pageProps) pendingDeletes.push([pageProps, keyName]);
        if (resProps) pendingDeletes.push([resProps, keyName]);
      }
    }

    scrubNestedResources(res, hiddenKeys, hiddenImageKeys);

    const annots = lookupArray(context, page.node.get(PDFName.of('Annots')));
    if (annots) {
      for (let i = 0; i < annots.size(); i += 1) {
        const ap = lookupDict(context, lookupDict(context, annots.get(i))?.get(PDFName.of('AP')));
        if (!ap) continue;
        for (const apKey of ['N', 'R', 'D'] as const) {
          const keyName = PDFName.of(apKey);
          const target = ap.get(keyName);
          const apStream = lookupStream(context, target);
          if (apStream) {
            scrubSubStream(ap, keyName, apStream, hiddenKeys, hiddenImageKeys);
            continue;
          }
          const stateDict = lookupDict(context, target);
          if (!stateDict) continue;
          for (const [stateKey, stateVal] of stateDict.entries()) {
            const stateStream = lookupStream(context, stateVal);
            if (stateStream) scrubSubStream(stateDict, stateKey, stateStream, hiddenKeys, hiddenImageKeys);
          }
        }
      }
    }
  }

  for (const [dict, key] of pendingDeletes) dict.delete(key);
  for (const imgStream of hiddenImageStreams) {
    const ref = context.getObjectRef(imgStream);
    if (ref) context.delete(ref);
  }

  if (hiddenCount === 0 && !strippedAnyOc) {
    return { layersRemoved: 0, hiddenAnnotationsRemoved: 0 };
  }

  output.catalog.delete(PDFName.of('OCProperties'));
  return {
    layersRemoved: Math.max(hiddenCount, strippedAnyOc ? 1 : 0),
    hiddenAnnotationsRemoved,
  };
}
