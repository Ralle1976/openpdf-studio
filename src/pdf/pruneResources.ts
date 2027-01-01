/**
 * Pruning unreferenced entries from page and Form XObject `/Resources` dicts.
 *
 * Content streams and XObjects accumulate leftover font, image, pattern,
 * shading, graphics-state, color-space and property names after edits or cuts.
 * This module walks page content streams and reachable Form XObjects using
 * `readOperators` so unused keys are removed cleanly before unreachable-object
 * sweeping runs. Any resource dict whose stream fails syntax parsing is
 * left untouched so non-standard streams stay intact.
 */
import { PDFArray, PDFDict, PDFName, PDFObject, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import { nameOf } from './entries';
import { streamBytes } from './redactPatch';

export const RESOURCE_KINDS = [
  'Font',
  'XObject',
  'ExtGState',
  'ColorSpace',
  'Pattern',
  'Shading',
  'Properties',
] as const;

export type ResourceKind = (typeof RESOURCE_KINDS)[number];

interface UsageRecord {
  used: Record<ResourceKind, Set<string>>;
  tainted: boolean;
}

export interface ResourceUsageMap {
  records: Map<PDFDict, UsageRecord>;
}

function emptyUsage(): UsageRecord {
  return {
    used: {
      Font: new Set(),
      XObject: new Set(),
      ExtGState: new Set(),
      ColorSpace: new Set(),
      Pattern: new Set(),
      Shading: new Set(),
      Properties: new Set(),
    },
    tainted: false,
  };
}

function lookupDict(context: PDFContext, raw: PDFObject | undefined): PDFDict | null {
  if (!raw) return null;
  if (raw instanceof PDFDict) return raw;
  if (raw instanceof PDFRef) return context.lookupMaybe(raw, PDFDict) ?? null;
  return null;
}

function lookupStream(context: PDFContext, raw: PDFObject | undefined): PDFStream | null {
  if (!raw) return null;
  if (raw instanceof PDFStream) return raw;
  if (raw instanceof PDFRef) return context.lookupMaybe(raw, PDFStream) ?? null;
  return null;
}

function decodedStreamBytes(stream: PDFStream): Uint8Array | null {
  if (stream.dict.has(PDFName.of('F'))) return null;
  if (stream instanceof PDFRawStream) return streamBytes(stream);
  const unencoded = (stream as PDFStream & { getUnencodedContents?: () => Uint8Array }).getUnencodedContents;
  if (typeof unencoded === 'function') {
    try {
      return unencoded.call(stream);
    } catch {
      return null;
    }
  }
  return streamBytes(stream);
}

function recordFor(map: Map<PDFDict, UsageRecord>, dict: PDFDict): UsageRecord {
  let rec = map.get(dict);
  if (!rec) {
    rec = emptyUsage();
    map.set(dict, rec);
  }
  return rec;
}

function resolveSubEntry(
  context: PDFContext,
  resources: PDFDict,
  kind: ResourceKind,
  name: string,
): PDFObject | undefined {
  const sub = resources.lookupMaybe(PDFName.of(kind), PDFDict);
  if (!sub) return undefined;
  const exact = sub.get(PDFName.of(name));
  if (exact) return exact;
  for (const [k, v] of sub.entries()) {
    if (k.decodeText() === name) return v;
  }
  void context;
  return undefined;
}

function scanStream(
  context: PDFContext,
  bytes: Uint8Array | null,
  resources: PDFDict,
  usage: Map<PDFDict, UsageRecord>,
  seenStreams: Set<PDFObject>,
): void {
  const rec = recordFor(usage, resources);
  if (!bytes) {
    rec.tainted = true;
    return;
  }
  let operators;
  try {
    operators = readOperators(bytes);
  } catch {
    rec.tainted = true;
    return;
  }

  for (const op of operators) {
    const first = op.operands[0];
    const last = op.operands[op.operands.length - 1];
    switch (op.name) {
      case 'Tf': {
        if (first?.kind === 'name' && first.name) rec.used.Font.add(first.name);
        break;
      }
      case 'Do': {
        if (first?.kind === 'name' && first.name) {
          rec.used.XObject.add(first.name);
          const raw = resolveSubEntry(context, resources, 'XObject', first.name);
          const xobj = lookupStream(context, raw);
          if (xobj && !seenStreams.has(xobj)) {
            // The subtype can stand under a number of its own: a form that
            // names it indirectly is a form still.
            const sub = nameOf(xobj.dict, 'Subtype');
            if (sub?.decodeText() === 'Form') {
              seenStreams.add(xobj);
              const formRes = xobj.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
              scanStream(context, decodedStreamBytes(xobj), formRes, usage, seenStreams);
            }
          }
        }
        break;
      }
      case 'gs': {
        if (first?.kind === 'name' && first.name) {
          rec.used.ExtGState.add(first.name);
          const gs = lookupDict(context, resolveSubEntry(context, resources, 'ExtGState', first.name));
          if (gs) {
            const fontArr = gs.lookupMaybe(PDFName.of('Font'), PDFArray);
            const fName = fontArr?.get(0);
            if (fName instanceof PDFName) rec.used.Font.add(fName.decodeText());
            const smask = gs.lookupMaybe(PDFName.of('SMask'), PDFDict);
            const group = smask ? lookupStream(context, smask.get(PDFName.of('G'))) : null;
            if (group && !seenStreams.has(group)) {
              seenStreams.add(group);
              const formRes = group.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
              scanStream(context, decodedStreamBytes(group), formRes, usage, seenStreams);
            }
          }
        }
        break;
      }
      case 'CS':
      case 'cs': {
        if (first?.kind === 'name' && first.name) rec.used.ColorSpace.add(first.name);
        break;
      }
      case 'SCN':
      case 'scn': {
        if (last?.kind === 'name' && last.name) {
          rec.used.Pattern.add(last.name);
          const pat = lookupStream(context, resolveSubEntry(context, resources, 'Pattern', last.name));
          if (pat && !seenStreams.has(pat)) {
            seenStreams.add(pat);
            const patRes = pat.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
            scanStream(context, decodedStreamBytes(pat), patRes, usage, seenStreams);
          }
        }
        break;
      }
      case 'sh': {
        if (first?.kind === 'name' && first.name) rec.used.Shading.add(first.name);
        break;
      }
      case 'BDC':
      case 'DP': {
        const second = op.operands[1];
        if (second?.kind === 'name' && second.name) rec.used.Properties.add(second.name);
        break;
      }
    }
  }
}

/**
 * Collects which resource names each page/Form `/Resources` dictionary
 * actually references in its streams. Dicts touched by unparseable streams
 * are marked `tainted` and skipped during pruning.
 */
export function collectResourceUsage(doc: PDFDocument): ResourceUsageMap {
  const usage = new Map<PDFDict, UsageRecord>();
  const context = doc.context;
  const seenStreams = new Set<PDFObject>();

  // AcroForm /DR serves widget appearance generation and must never be pruned.
  const acroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const acroDr = acroForm?.lookupMaybe(PDFName.of('DR'), PDFDict);
  if (acroDr) recordFor(usage, acroDr).tainted = true;

  for (const page of doc.getPages()) {
    const resources = page.node.Resources();
    if (!resources) continue;
    recordFor(usage, resources);

    const contents = page.node.Contents();
    const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    for (const entry of entries) {
      const stream = lookupStream(context, entry);
      if (!stream) continue;
      if (seenStreams.has(stream)) continue;
      seenStreams.add(stream);
      scanStream(context, decodedStreamBytes(stream), resources, usage, seenStreams);
    }

    // Also inspect annotation appearance Form streams so any shared page resources remain intact.
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots) {
      for (let i = 0; i < annots.size(); i += 1) {
        const annot = lookupDict(context, annots.get(i));
        const ap = annot?.lookupMaybe(PDFName.of('AP'), PDFDict);
        if (!ap) continue;
        for (const key of ['N', 'R', 'D'] as const) {
          const target = ap.get(PDFName.of(key));
          const stream = lookupStream(context, target);
          if (stream && !seenStreams.has(stream)) {
            seenStreams.add(stream);
            const apRes = stream.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
            scanStream(context, decodedStreamBytes(stream), apRes, usage, seenStreams);
          } else {
            const subDict = lookupDict(context, target);
            if (subDict) {
              for (const [, stateObj] of subDict.entries()) {
                const stateStream = lookupStream(context, stateObj);
                if (stateStream && !seenStreams.has(stateStream)) {
                  seenStreams.add(stateStream);
                  const apRes = stateStream.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
                  scanStream(context, decodedStreamBytes(stateStream), apRes, usage, seenStreams);
                }
              }
            }
          }
        }
      }
    }
  }

  return { records: usage };
}

/**
 * Counts how many resource entries in non-tainted resource dictionaries are
 * never referenced by any scanned stream.
 */
export function countUnusedResources(usage: ResourceUsageMap): number {
  let unused = 0;
  for (const [resources, record] of usage.records) {
    if (record.tainted) continue;
    for (const kind of RESOURCE_KINDS) {
      const sub = resources.lookupMaybe(PDFName.of(kind), PDFDict);
      if (!sub) continue;
      for (const [key] of sub.entries()) {
        if (!record.used[kind].has(key.decodeText())) unused += 1;
      }
    }
  }
  return unused;
}

/**
 * Deletes unreferenced resource entries from page/Form `/Resources` dictionaries
 * and returns the count of removed entries. Pairs cleanly before `sweepUnreachable`.
 */
export function pruneUnusedResources(doc: PDFDocument): number {
  const usage = collectResourceUsage(doc);
  let pruned = 0;
  for (const [resources, record] of usage.records) {
    if (record.tainted) continue;
    for (const kind of RESOURCE_KINDS) {
      const sub = resources.lookupMaybe(PDFName.of(kind), PDFDict);
      if (!sub) continue;
      const dead: PDFName[] = [];
      for (const [key] of sub.entries()) {
        if (!record.used[kind].has(key.decodeText())) dead.push(key);
      }
      for (const key of dead) {
        sub.delete(key);
        pruned += 1;
      }
    }
  }
  return pruned;
}
