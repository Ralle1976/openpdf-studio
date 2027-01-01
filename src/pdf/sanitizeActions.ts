/**
 * The actions of a file, judged one by one.
 *
 * An action that runs a script or a program is not carried into a sanitized
 * file, and neither is a chain of /Next links that leads to one: the link to
 * it goes, and what nothing names after that is taken out by the sweep of the
 * export.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext } from '@cantoo/pdf-lib';

const ALLOWED_URI_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'ftp']);
const SAFE_ACTION_TYPES: ReadonlySet<string> = new Set(['GoTo', 'URI', 'Named']);
const NEXT = PDFName.of('Next');

function isScriptAddress(address: string): boolean {
  const compact = address.replace(/[\s\u0000-\u001f\u007f]/g, '');
  const colon = compact.indexOf(':');
  if (colon <= 0) return true;
  const rawScheme = compact.slice(0, colon);
  if (rawScheme.includes('%')) return true;
  return !ALLOWED_URI_SCHEMES.has(rawScheme.toLowerCase());
}

export function isUnsafeActionDict(context: PDFContext, dict: PDFDict): boolean {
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

/**
 * Cuts every /Next link that leads to an unsafe action, in the chain of
 * `first` and in every branch of it. The chain is walked over a list and not
 * by recursion: a file can write a chain longer than any call stack.
 *
 * An action is judged before it is recognised as seen, so one that two
 * branches name loses the link of the second branch too.
 *
 * Returns how many links were cut.
 */
export function sanitizeActionChain(context: PDFContext, first: PDFDict, seen: Set<PDFDict>): number {
  let removed = 0;
  const pending: PDFDict[] = [first];
  while (pending.length > 0) {
    const action = pending.pop()!;
    const nextRaw = action.get(NEXT);
    if (!nextRaw) continue;

    const next = nextRaw instanceof PDFRef ? context.lookup(nextRaw) : nextRaw;
    if (next instanceof PDFDict) {
      if (isUnsafeActionDict(context, next)) {
        action.delete(NEXT);
        removed += 1;
        continue;
      }
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(next);
      continue;
    }

    if (next instanceof PDFArray) {
      for (let index = next.size() - 1; index >= 0; index -= 1) {
        const itemRaw = next.get(index);
        const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
        if (!(item instanceof PDFDict)) continue;
        if (isUnsafeActionDict(context, item)) {
          next.remove(index);
          removed += 1;
          continue;
        }
        if (seen.has(item)) continue;
        seen.add(item);
        pending.push(item);
      }
      if (next.size() === 0) action.delete(NEXT);
    }
  }
  return removed;
}

/**
 * Judges the action an entry of `holder` names, and the chains behind it.
 * Returns how many actions went out.
 */
export function sanitizeActionEntry(context: PDFContext, holder: PDFDict, key: PDFName): number {
  const raw = holder.get(key);
  if (!raw) return 0;
  const resolved = raw instanceof PDFRef ? context.lookup(raw) : raw;

  if (resolved instanceof PDFDict) {
    if (isUnsafeActionDict(context, resolved)) {
      holder.delete(key);
      return 1;
    }
    return sanitizeActionChain(context, resolved, new Set([resolved]));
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
          removed += sanitizeActionChain(context, item, new Set([item]));
        }
      }
    }
    if (resolved.size() === 0) holder.delete(key);
    return removed;
  }

  return 0;
}
