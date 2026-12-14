/**
 * Read-only storage breakdown of a PDF document ("Space Audit").
 *
 * Classifies indirect streams and objects into Images, Fonts, Content Streams,
 * and Other, counts embedded images and font programs, measures exact byte
 * savings available from duplicate streams, and reports unused resource entries.
 */
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

import { collectResourceUsage, countUnusedResources } from './pruneResources';

export interface SpaceUsageAudit {
  images: number;
  fonts: number;
  contentStreams: number;
  other: number;
  total: number;
  imageCount: number;
  fontCount: number;
  duplicateStreams: number;
  duplicateBytes: number;
  unusedResources: number;
}

const FRAME_TYPES = new Set(['/ObjStm', '/XRef']);

function tagOf(ref: PDFRef): string {
  return `${ref.objectNumber} ${ref.generationNumber}`;
}

function collectStreamRefs(
  context: PDFContext,
  obj: PDFObject | undefined,
  into: Set<string>,
): void {
  if (!obj) return;
  if (obj instanceof PDFRef) {
    into.add(tagOf(obj));
    return;
  }
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i += 1) {
      collectStreamRefs(context, obj.get(i), into);
    }
  }
}

function dictFingerprint(dict: PDFDict): string {
  const parts: string[] = [];
  for (const [key, val] of dict.entries()) {
    const name = key.asString();
    if (name === '/Length') continue;
    parts.push(`${name}:${val.toString()}`);
  }
  parts.sort();
  return parts.join('|');
}

function hashBytes(bytes: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i += 1) {
    h ^= bytes[i]!;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Audits byte usage of a loaded PDF document without mutating it.
 */
export function auditSpaceUsage(doc: PDFDocument): SpaceUsageAudit | null {
  if (!doc?.context?.enumerateIndirectObjects || typeof doc.getPages !== 'function') {
    return null;
  }
  const context = doc.context;
  const contentRefs = new Set<string>();
  const fontRefs = new Set<string>();
  const fontDictTags = new Set<string>();

  for (const page of doc.getPages()) {
    if (page?.node?.Contents) collectStreamRefs(context, page.node.Contents(), contentRefs);
  }

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict) {
      const typeName = object.get(PDFName.of('Type'));
      if (typeName instanceof PDFName && typeName.asString() === '/FontDescriptor') {
        for (const key of ['FontFile', 'FontFile2', 'FontFile3'] as const) {
          const fontStream = object.get(PDFName.of(key));
          if (fontStream instanceof PDFRef) fontRefs.add(tagOf(fontStream));
        }
      }
      if (typeName instanceof PDFName && typeName.asString() === '/Font') {
        fontDictTags.add(tagOf(ref));
      }
    }
  }

  let images = 0;
  let fonts = 0;
  let contentStreams = 0;
  let other = 0;
  let imageCount = 0;
  let fontCount = fontDictTags.size;
  let duplicateStreams = 0;
  let duplicateBytes = 0;

  const buckets = new Map<string, PDFRawStream[]>();

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const refTag = tagOf(ref);
    if (object instanceof PDFStream) {
      const size = object instanceof PDFRawStream ? object.contents.byteLength : object.sizeInBytes();
      const typeVal = object.dict.get(PDFName.of('Type'));
      const subVal = object.dict.get(PDFName.of('Subtype'));
      const typeStr = typeVal instanceof PDFName ? typeVal.asString() : '';
      const subStr = subVal instanceof PDFName ? subVal.asString() : '';

      if (subStr === '/Image') {
        images += size;
        imageCount += 1;
      } else if (
        fontRefs.has(refTag) ||
        subStr === '/Type1C' ||
        subStr === '/CIDFontType0C' ||
        subStr === '/OpenType'
      ) {
        fonts += size;
        if (fontDictTags.size === 0) fontCount += 1;
      } else if (contentRefs.has(refTag) || subStr === '/Form') {
        contentStreams += size;
      } else {
        other += size;
      }

      if (object instanceof PDFRawStream && size >= 16 && !FRAME_TYPES.has(typeStr) && typeStr !== '/Metadata') {
        const key = `${size}:${hashBytes(object.contents)}:${dictFingerprint(object.dict)}`;
        const group = buckets.get(key) ?? [];
        if (group.some((existing) => bytesEqual(existing.contents, object.contents))) {
          duplicateStreams += 1;
          duplicateBytes += size;
        } else {
          group.push(object);
          buckets.set(key, group);
        }
      }
    } else {
      other += object.sizeInBytes();
    }
  }

  const unusedResources = countUnusedResources(collectResourceUsage(doc));
  const total = images + fonts + contentStreams + other;

  return {
    images,
    fonts,
    contentStreams,
    other,
    total,
    imageCount,
    fontCount,
    duplicateStreams,
    duplicateBytes,
    unusedResources,
  };
}
