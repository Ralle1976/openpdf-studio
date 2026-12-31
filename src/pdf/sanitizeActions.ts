/**
 * Action, script, URI, and attachment sanitization for exported PDFs.
 *
 * Keeps safe navigation links (`/GoTo`, `/Named`, allow-listed `/URI`) while
 * stripping JavaScript, launch/submit/external actions, malformed URIs,
 * unsafe `/Next` chains (including those attached to nested safe actions),
 * embedded files, and AcroForm field triggers.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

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
const SKIPPED_NESTED_KEYS: ReadonlySet<string> = new Set(['Next', 'Parent', 'Kids']);

export interface AttachmentsAndScriptsCounts {
  attachmentsRemoved: number;
  scriptsAndActionsRemoved: number;
}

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

function collectArrayDicts(
  context: PDFContext,
  arr: PDFArray,
  out: PDFDict[],
  seenArrays: Set<PDFArray>,
): void {
  if (seenArrays.has(arr)) return;
  seenArrays.add(arr);
  for (let i = 0; i < arr.size(); i += 1) {
    const itemRaw = arr.get(i);
    const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
    if (item instanceof PDFDict) {
      out.push(item);
    } else if (item instanceof PDFArray) {
      collectArrayDicts(context, item, out, seenArrays);
    }
  }
}

function forEachNestedCandidate(
  context: PDFContext,
  dict: PDFDict,
  visit: (candidate: PDFDict) => boolean,
): boolean {
  for (const [key, rawVal] of dict.entries()) {
    const keyName = key.decodeText();
    if (SKIPPED_NESTED_KEYS.has(keyName)) continue;
    const val = rawVal instanceof PDFRef ? context.lookup(rawVal) : rawVal;
    if (val instanceof PDFDict) {
      // Only skip /P when it points to a real Page structural dict, never an action.
      if (keyName === 'P' && !isActionLikeDict(context, val) && isStructuralDict(context, val)) continue;
      if (visit(val)) return true;
    } else if (val instanceof PDFArray) {
      const items: PDFDict[] = [];
      collectArrayDicts(context, val, items, new Set());
      for (const item of items) {
        if (visit(item)) return true;
      }
    }
  }
  return false;
}

function hasNestedUnsafeAction(context: PDFContext, dict: PDFDict, seen: Set<PDFDict>): boolean {
  return forEachNestedCandidate(context, dict, (candidate) => {
    if (seen.has(candidate)) return false;
    // Check action-like dicts BEFORE structural dicts so `/Type /Font` spoofing cannot bypass.
    if (isActionLikeDict(context, candidate)) {
      return isUnsafeActionDict(context, candidate, seen);
    }
    if (isStructuralDict(context, candidate)) return false;
    seen.add(candidate);
    return hasNestedUnsafeAction(context, candidate, seen);
  });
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

/**
 * Recursively strips unsafe `/Next` entries from `action` and from any nested
 * safe action dictionaries (e.g., `/O`, sub-dicts, or arrays) so chained
 * scripts cannot hide beneath an otherwise safe action.
 */
function sanitizeNextChain(context: PDFContext, action: PDFDict, seen: Set<PDFDict>): number {
  let removed = 0;
  const nextKey = PDFName.of('Next');
  const nextRaw = action.get(nextKey);

  if (nextRaw) {
    const nextObj = nextRaw instanceof PDFRef ? context.lookup(nextRaw) : nextRaw;
    if (nextObj instanceof PDFDict) {
      if (isUnsafeActionDict(context, nextObj)) {
        action.delete(nextKey);
        removed += 1;
      } else if (!seen.has(nextObj)) {
        seen.add(nextObj);
        removed += sanitizeNextChain(context, nextObj, seen);
      }
    } else if (nextObj instanceof PDFArray) {
      for (let i = nextObj.size() - 1; i >= 0; i -= 1) {
        const itemRaw = nextObj.get(i);
        const item = itemRaw instanceof PDFRef ? context.lookup(itemRaw) : itemRaw;
        if (!(item instanceof PDFDict)) continue;
        if (isUnsafeActionDict(context, item)) {
          nextObj.remove(i);
          removed += 1;
        } else if (!seen.has(item)) {
          seen.add(item);
          removed += sanitizeNextChain(context, item, seen);
        }
      }
      if (nextObj.size() === 0) action.delete(nextKey);
    }
  }

  // Recurse into nested sub-dicts/arrays (e.g. `/O << /S /GoTo /Next ... >>`).
  forEachNestedCandidate(context, action, (candidate) => {
    if (seen.has(candidate)) return false;
    if (!isActionLikeDict(context, candidate) && isStructuralDict(context, candidate)) return false;
    seen.add(candidate);
    removed += sanitizeNextChain(context, candidate, seen);
    return false;
  });

  return removed;
}

export function sanitizeActionEntry(context: PDFContext, holder: PDFDict, key: PDFName): number {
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
      if (!(item instanceof PDFDict)) continue;
      if (isUnsafeActionDict(context, item)) {
        resolved.remove(i);
        removed += 1;
      } else {
        removed += sanitizeNextChain(context, item, new Set([item]));
      }
    }
    if (resolved.size() === 0) holder.delete(key);
    return removed;
  }

  return 0;
}

/**
 * Strips embedded files, catalog/page/annotation scripts and unsafe actions,
 * and AcroForm field triggers while preserving user form field values (`/V`).
 */
export function stripAttachmentsAndScripts(
  output: PDFDocument,
  namesDict: PDFDict | undefined,
): AttachmentsAndScriptsCounts {
  const context = output.context;
  let attachmentsRemoved = 0;
  let scriptsAndActionsRemoved = 0;

  if (namesDict?.has(PDFName.of('EmbeddedFiles'))) {
    const embedded = namesDict.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
    const count = embedded?.lookupMaybe(PDFName.of('Names'), PDFArray)?.size();
    attachmentsRemoved += count ? Math.max(1, Math.floor(count / 2)) : 1;
    namesDict.delete(PDFName.of('EmbeddedFiles'));
  }
  if (output.catalog.has(PDFName.of('AF'))) {
    const af = output.catalog.lookupMaybe(PDFName.of('AF'), PDFArray);
    attachmentsRemoved += Math.max(1, af?.size() ?? 1);
    output.catalog.delete(PDFName.of('AF'));
  }

  if (namesDict?.has(PDFName.of('JavaScript'))) {
    namesDict.delete(PDFName.of('JavaScript'));
    scriptsAndActionsRemoved += 1;
  }
  for (const key of ['OpenAction', 'AA', 'JS'] as const) {
    if (output.catalog.has(PDFName.of(key))) {
      output.catalog.delete(PDFName.of(key));
      scriptsAndActionsRemoved += 1;
    }
  }

  for (const page of output.getPages()) {
    if (page.node.has(PDFName.of('AF'))) {
      const af = page.node.lookupMaybe(PDFName.of('AF'), PDFArray);
      attachmentsRemoved += Math.max(1, af?.size() ?? 1);
      page.node.delete(PDFName.of('AF'));
    }
    if (page.node.has(PDFName.of('AA'))) {
      page.node.delete(PDFName.of('AA'));
      scriptsAndActionsRemoved += 1;
    }

    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    const kept = [];
    let changed = false;
    for (let i = 0; i < annots.size(); i += 1) {
      const raw = annots.get(i);
      const dict = raw instanceof PDFDict ? raw : context.lookupMaybe(raw, PDFDict);
      if (dict) {
        const rawSubtype = dict.get(PDFName.of('Subtype'));
        const subtype = rawSubtype instanceof PDFRef ? context.lookup(rawSubtype) : rawSubtype;
        if (subtype instanceof PDFName && subtype.decodeText() === 'FileAttachment') {
          attachmentsRemoved += 1;
          changed = true;
          continue;
        }
        if (dict.has(PDFName.of('AA'))) {
          dict.delete(PDFName.of('AA'));
          scriptsAndActionsRemoved += 1;
        }
        if (dict.has(PDFName.of('A'))) {
          scriptsAndActionsRemoved += sanitizeActionEntry(context, dict, PDFName.of('A'));
        }
        if (dict.has(PDFName.of('PA'))) {
          scriptsAndActionsRemoved += sanitizeActionEntry(context, dict, PDFName.of('PA'));
        }
      }
      kept.push(raw);
    }
    if (changed) {
      if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
      else page.node.set(PDFName.of('Annots'), context.obj(kept));
    }
  }

  // Preserve user field values (/V, /DV) while stripping field triggers across /Kids.
  const acro = output.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const fields = acro?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (fields) {
    const seenFields = new Set<PDFDict>();
    const sanitizeField = (field: PDFDict): void => {
      if (seenFields.has(field)) return;
      seenFields.add(field);
      if (field.has(PDFName.of('AA'))) {
        field.delete(PDFName.of('AA'));
        scriptsAndActionsRemoved += 1;
      }
      if (field.has(PDFName.of('A'))) {
        scriptsAndActionsRemoved += sanitizeActionEntry(context, field, PDFName.of('A'));
      }
      if (field.has(PDFName.of('PA'))) {
        scriptsAndActionsRemoved += sanitizeActionEntry(context, field, PDFName.of('PA'));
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

  return { attachmentsRemoved, scriptsAndActionsRemoved };
}
