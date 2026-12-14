/**
 * Deduplicating identical indirect streams across pages and forms.
 *
 * Merged documents or multi-page imports frequently carry repeated logos,
 * fonts, or form XObjects under separate object numbers. Replacing identical
 * duplicates with the canonical `PDFRef` and then running `sweepUnreachable`
 * shrinks the output bytes losslessly.
 */
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef } from '@cantoo/pdf-lib';
import type { PDFDocument } from '@cantoo/pdf-lib';

const SKIP_TYPES = new Set(['/ObjStm', '/XRef', '/Metadata', '/Catalog', '/Page']);
const MIN_STREAM_BYTES = 16;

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

function refKey(ref: PDFRef): string {
  return `${ref.objectNumber}:${ref.generationNumber}`;
}

/**
 * Rewrites pointers from duplicate indirect `PDFRawStream`s to the first
 * canonical stream with identical dictionary entries (excluding `/Length`) and
 * byte-for-byte identical contents. Returns the number of deduplicated refs.
 * Pair with `sweepUnreachable(doc)` afterwards to drop unreferenced objects.
 */
export function dedupeIdenticalStreams(doc: PDFDocument): number {
  const context = doc.context;
  const buckets = new Map<string, Array<{ ref: PDFRef; stream: PDFRawStream }>>();
  const alias = new Map<string, PDFRef>();

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    if (object.contents.byteLength < MIN_STREAM_BYTES) continue;
    const typeVal = object.dict.get(PDFName.of('Type'));
    const typeStr = typeVal instanceof PDFName ? typeVal.asString() : '';
    if (SKIP_TYPES.has(typeStr)) continue;

    const key = `${object.contents.byteLength}:${hashBytes(object.contents)}:${dictFingerprint(object.dict)}`;
    const group = buckets.get(key) ?? [];
    const match = group.find((item) => bytesEqual(item.stream.contents, object.contents));
    if (match) {
      alias.set(refKey(ref), match.ref);
    } else {
      group.push({ ref, stream: object });
      buckets.set(key, group);
    }
  }

  if (alias.size === 0) return 0;

  const visited = new Set<unknown>();
  const rewriteContainer = (container: unknown): void => {
    if (!container || visited.has(container)) return;
    visited.add(container);

    if (container instanceof PDFDict) {
      for (const [k, v] of container.entries()) {
        if (v instanceof PDFRef) {
          const replacement = alias.get(refKey(v));
          if (replacement) container.set(k, replacement);
        } else {
          rewriteContainer(v);
        }
      }
    } else if (container instanceof PDFArray) {
      for (let i = 0; i < container.size(); i += 1) {
        const v = container.get(i);
        if (v instanceof PDFRef) {
          const replacement = alias.get(refKey(v));
          if (replacement) container.set(i, replacement);
        } else {
          rewriteContainer(v);
        }
      }
    } else if (container instanceof PDFRawStream) {
      rewriteContainer(container.dict);
    }
  };

  for (const [, object] of context.enumerateIndirectObjects()) {
    rewriteContainer(object);
  }

  return alias.size;
}
