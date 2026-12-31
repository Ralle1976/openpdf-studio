/**
 * The optional content of a document: its layers, and whether they show.
 *
 * The export builds a fresh catalog and copies no /OCProperties of its own;
 * a reader then draws a group its catalog does not list, so the words of a
 * layer the author had hidden are shown in the written file (C6). The hidden
 * state of every contributing source travels across (including `/D /BaseState
 * /OFF` and `/Usage` `/ViewState /OFF` / `/ExportState /OFF` configurations),
 * so a hidden layer stays hidden (AT-P2-B13) — and the report counts what the
 * document carries, because stripping it destroys content the user may have
 * meant to keep and is the owner's decision, not the export's (AT-P2-B06).
 *
 * The groups of the written file are the ones its copied pages and nested Form
 * XObjects name in their `/Properties` (or directly via `/OC`); hidden OCGs
 * are tracked primarily by object identity (`PDFRef` / `PDFDict`) with `/Name`
 * fallback for unmapped cross-context sources.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNull, PDFRef, PDFStream, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject, PDFPageLeaf } from '@cantoo/pdf-lib';

import type { PdfSource } from './exportTypes';

const MAX_VE_DEPTH = 32;

/** Maps a source-document PDFObject to its copied target (`null` if unreferenced, `undefined` if unmapped). */
export type OcObjectMapper = (from: PDFDocument, obj: PDFObject) => PDFObject | null | undefined;

/** What the written file carries of optional content, counted. */
export interface OptionalContent {
  /** How many groups the layer configuration of the file names. */
  groups: number;
  /** How many of them the configuration the file carries keeps hidden. */
  hidden: number;
}

/**
 * Resolved hidden optional-content state for a target document context.
 * Object identity (`refs`/`dicts`) takes precedence over `/Name` fallback so
 * nameless OCGs and duplicate-name OCGs with mixed visibility resolve cleanly.
 */
export interface HiddenOcgs {
  refs: Set<PDFRef>;
  dicts: Set<PDFDict>;
  knownRefs: Set<PDFRef>;
  knownDicts: Set<PDFDict>;
  names: Set<string>;
  /** Fallback `/Name` lookup used only when source refs were not mapped into target context. */
  fallbackNames: Set<string>;
}

interface DiscoveredGroup {
  ref: PDFObject;
}

function resolveDict(raw: PDFObject | undefined, context?: PDFContext): PDFDict | undefined {
  const obj = raw && context && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFDict ? obj : undefined;
}

function resolveArray(raw: PDFObject | undefined, context?: PDFContext): PDFArray | undefined {
  const obj = raw && context && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFArray ? obj : undefined;
}

function resolveStream(raw: PDFObject | undefined, context?: PDFContext): PDFStream | undefined {
  const obj = raw && context && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFStream ? obj : undefined;
}

function resolveNameText(raw: PDFObject | undefined, context?: PDFContext): string | null {
  const obj = raw && context && raw instanceof PDFRef ? context.lookup(raw) : raw;
  return obj instanceof PDFName ? obj.decodeText() : null;
}

/**
 * Returns `true` when an OCG's `/Usage` dictionary marks it hidden for display
 * (`/View /ViewState /OFF`) or export (`/Export /ExportState /OFF`).
 */
export function hasHiddenUsage(dict: PDFDict, context?: PDFContext): boolean {
  const usage = resolveDict(dict.get(PDFName.of('Usage')), context);
  if (!usage) return false;
  const view = resolveDict(usage.get(PDFName.of('View')), context);
  if (resolveNameText(view?.get(PDFName.of('ViewState')), context) === 'OFF') return true;
  const exp = resolveDict(usage.get(PDFName.of('Export')), context);
  return resolveNameText(exp?.get(PDFName.of('ExportState')), context) === 'OFF';
}

/**
 * Writes the /OCProperties of the output from the configurations of all
 * contributing sources, and says what the file carries. Null when no source
 * names a configuration and no page or Form XObject names a group.
 */
export function carryOptionalContent(
  output: PDFDocument,
  sources: readonly PdfSource[],
  mapObject?: OcObjectMapper,
): OptionalContent | null {
  const hidden = collectHiddenOcgs(output, sources, mapObject);
  const groups = groupsOf(output.context, output.getPages());
  const hasHidden = hidden.refs.size > 0 || hidden.dicts.size > 0 || hidden.names.size > 0;
  if (groups.length === 0 && !hasHidden) return null;
  const dictionary = output.context.obj({});
  if (groups.length > 0) {
    const listed = output.context.obj([]);
    const off = output.context.obj([]);
    for (const { ref } of groups) {
      listed.push(ref);
      if (isHiddenOcObject(output.context, ref, hidden)) off.push(ref);
    }
    dictionary.set(PDFName.of('OCGs'), listed);
    const config = output.context.obj({});
    if (off.size() > 0) config.set(PDFName.of('OFF'), off);
    dictionary.set(PDFName.of('D'), config);
  }
  output.catalog.set(PDFName.of('OCProperties'), dictionary);
  return { groups: groups.length, hidden: dictionarySizeOfHidden(dictionary) };
}

function collectOcgEntry(
  context: PDFContext,
  value: PDFObject,
  groups: DiscoveredGroup[],
  seenDicts: Set<PDFDict>,
): void {
  const dict = resolveDict(value, context);
  if (!dict || seenDicts.has(dict)) return;
  const name = ocgNameOf(dict, context);
  if (name !== null || resolveNameText(dict.get(PDFName.of('Type')), context) === 'OCG') {
    seenDicts.add(dict);
    groups.push({ ref: value });
    return;
  }
  // Optional Content Membership Dictionary (/Type /OCMD) may reference OCGs via /OCGs.
  const ocgs = dict.get(PDFName.of('OCGs'));
  if (!ocgs) return;
  seenDicts.add(dict);
  const resolved = ocgs instanceof PDFArray || ocgs instanceof PDFDict ? ocgs : context.lookup(ocgs);
  if (resolved instanceof PDFArray) {
    for (let i = 0; i < resolved.size(); i += 1) {
      const item = resolved.get(i);
      if (item) collectOcgEntry(context, item, groups, seenDicts);
    }
  } else if (resolved instanceof PDFDict) {
    collectOcgEntry(context, ocgs, groups, seenDicts);
  }
}

function collectFromProperties(
  context: PDFContext,
  properties: PDFDict | undefined,
  groups: DiscoveredGroup[],
  seenDicts: Set<PDFDict>,
): void {
  if (!properties) return;
  for (const [, value] of properties.entries()) {
    collectOcgEntry(context, value, groups, seenDicts);
  }
}

function collectFromResources(
  context: PDFContext,
  resources: PDFDict | undefined,
  groups: DiscoveredGroup[],
  seenDicts: Set<PDFDict>,
  seenStreams: Set<PDFStream>,
): void {
  if (!resources) return;
  collectFromProperties(context, resolveDict(resources.get(PDFName.of('Properties')), context), groups, seenDicts);
  const xobjects = resolveDict(resources.get(PDFName.of('XObject')), context);
  if (!xobjects) return;
  for (const [, raw] of xobjects.entries()) {
    const xobj = resolveStream(raw, context);
    if (!xobj || seenStreams.has(xobj)) continue;
    if (resolveNameText(xobj.dict.get(PDFName.of('Subtype')), context) !== 'Form') continue;
    seenStreams.add(xobj);
    const directOc = xobj.dict.get(PDFName.of('OC'));
    if (directOc) collectOcgEntry(context, directOc, groups, seenDicts);
    collectFromResources(context, resolveDict(xobj.dict.get(PDFName.of('Resources')), context), groups, seenDicts, seenStreams);
  }
}

/** The groups of the pages and nested Form XObjects of the output. */
function groupsOf(context: PDFContext, pages: { node: PDFPageLeaf }[]): DiscoveredGroup[] {
  const groups: DiscoveredGroup[] = [];
  const seenDicts = new Set<PDFDict>();
  const seenStreams = new Set<PDFStream>();
  for (const page of pages) {
    collectFromProperties(context, resolveDict(page.node.get(PDFName.of('Properties')), context), groups, seenDicts);
    collectFromResources(context, page.node.Resources(), groups, seenDicts, seenStreams);
  }
  return groups;
}

function collectHiddenFromDoc(
  doc: PDFDocument,
  targetContext: PDFContext,
  mapObject: OcObjectMapper | undefined,
  hidden: HiddenOcgs,
): void {
  const srcContext = doc.context;
  const carried = resolveDict(doc.catalog.get(PDFName.of('OCProperties')), srcContext);
  if (!carried) return;

  const sameContext = srcContext === targetContext;
  const resolveTarget = (raw: PDFObject): { ref?: PDFRef; dict?: PDFDict; unmapped?: boolean } => {
    const mapped = sameContext ? raw : mapObject?.(doc, raw);
    if (mapped === undefined) return { unmapped: true };
    if (mapped instanceof PDFRef) return { ref: mapped, dict: resolveDict(mapped, targetContext) };
    if (mapped instanceof PDFDict) return { ref: targetContext.getObjectRef(mapped), dict: mapped };
    return {};
  };

  const recordKnown = (raw: PDFObject): void => {
    const { ref, dict } = resolveTarget(raw);
    if (ref) hidden.knownRefs.add(ref);
    if (dict) hidden.knownDicts.add(dict);
  };

  const recordHidden = (raw: PDFObject, srcDict: PDFDict): void => {
    const { ref, dict, unmapped } = resolveTarget(raw);
    if (ref) { hidden.refs.add(ref); hidden.knownRefs.add(ref); }
    if (dict) { hidden.dicts.add(dict); hidden.knownDicts.add(dict); }
    const name = ocgNameOf(srcDict, srcContext);
    if (name !== null) {
      hidden.names.add(name);
      if (unmapped) hidden.fallbackNames.add(name);
    }
  };

  const config = resolveDict(carried.get(PDFName.of('D')), srcContext);
  const baseState = resolveNameText(config?.get(PDFName.of('BaseState')), srcContext);
  const onArray = resolveArray(config?.get(PDFName.of('ON')), srcContext);
  const onSet = new Set<PDFObject>();

  if (onArray) {
    for (let i = 0; i < onArray.size(); i += 1) {
      const raw = onArray.get(i);
      const srcDict = resolveDict(raw, srcContext);
      if (!srcDict) continue;
      onSet.add(raw);
      onSet.add(srcDict);
      recordKnown(raw);
      if (hasHiddenUsage(srcDict, srcContext)) recordHidden(raw, srcDict);
    }
  }

  const allOcgs = resolveArray(carried.get(PDFName.of('OCGs')), srcContext);
  if (allOcgs) {
    for (let i = 0; i < allOcgs.size(); i += 1) {
      const raw = allOcgs.get(i);
      const srcDict = resolveDict(raw, srcContext);
      if (!srcDict) continue;
      recordKnown(raw);
      const hiddenByBase = baseState === 'OFF' && !onSet.has(raw) && !onSet.has(srcDict);
      if (hiddenByBase || hasHiddenUsage(srcDict, srcContext)) recordHidden(raw, srcDict);
    }
  }

  const offArray = resolveArray(config?.get(PDFName.of('OFF')), srcContext);
  if (offArray) {
    for (let i = 0; i < offArray.size(); i += 1) {
      const raw = offArray.get(i);
      const srcDict = resolveDict(raw, srcContext);
      if (srcDict) recordHidden(raw, srcDict);
    }
  }
}

/**
 * Collects hidden OCGs across `output` and all contributing `sources` by
 * target-context object identity (`PDFRef` / `PDFDict`) plus `/Name` fallback.
 */
export function collectHiddenOcgs(
  output: PDFDocument,
  sources: readonly PdfSource[],
  mapObject?: OcObjectMapper,
): HiddenOcgs {
  const hidden: HiddenOcgs = {
    refs: new Set(),
    dicts: new Set(),
    knownRefs: new Set(),
    knownDicts: new Set(),
    names: new Set(),
    fallbackNames: new Set(),
  };
  for (const source of sources) {
    collectHiddenFromDoc(source.document, output.context, mapObject, hidden);
  }
  collectHiddenFromDoc(output, output.context, undefined, hidden);
  return hidden;
}

/**
 * The names of the groups that any contributing source configuration keeps
 * hidden — accounting for `/D /OFF`, `/D /BaseState /OFF`, and `/Usage` states.
 */
export function hiddenNamesOf(sources: readonly PdfSource[]): Set<string> {
  const names = new Set<string>();
  for (const source of sources) {
    const hidden = collectHiddenOcgs(source.document, []);
    for (const name of hidden.names) names.add(name);
  }
  return names;
}

/** The /Name of a group, read through the value kinds the format names. */
export function ocgNameOf(dict: PDFDict, context?: PDFContext): string | null {
  const raw = dict.get(PDFName.of('Name'));
  const name = context && raw instanceof PDFRef ? context.lookup(raw) : raw;
  if (name instanceof PDFName) return name.decodeText();
  if (name instanceof PDFString) return name.decodeText();
  if (name instanceof PDFHexString) return name.decodeText();
  return null;
}

/** How many groups of a carried configuration the file keeps hidden. */
function dictionarySizeOfHidden(dictionary: PDFDict): number {
  const config = resolveDict(dictionary.get(PDFName.of('D')), dictionary.context);
  return resolveArray(config?.get(PDFName.of('OFF')), dictionary.context)?.size() ?? 0;
}

function isOcgDictHidden(
  context: PDFContext,
  raw: PDFObject,
  dict: PDFDict,
  hidden: HiddenOcgs | ReadonlySet<string>,
): boolean {
  if (hasHiddenUsage(dict, context)) return true;
  if (!('refs' in hidden)) {
    const name = ocgNameOf(dict, context);
    return name !== null && hidden.has(name);
  }
  const ref = raw instanceof PDFRef ? raw : context.getObjectRef(dict);
  if ((ref && hidden.refs.has(ref)) || hidden.dicts.has(dict)) return true;
  if ((ref && hidden.knownRefs.has(ref)) || hidden.knownDicts.has(dict)) return false;
  const name = ocgNameOf(dict, context);
  return name !== null && hidden.fallbackNames.has(name);
}

function isKnownOrValidOcg(
  context: PDFContext,
  raw: PDFObject,
  dict: PDFDict,
  hidden: HiddenOcgs | ReadonlySet<string>,
): boolean {
  if (ocgNameOf(dict, context) !== null) return true;
  if (resolveNameText(dict.get(PDFName.of('Type')), context) === 'OCG') return true;
  if ('refs' in hidden) {
    const ref = raw instanceof PDFRef ? raw : context.getObjectRef(dict);
    if ((ref && hidden.knownRefs.has(ref)) || hidden.knownDicts.has(dict)) return true;
  }
  return false;
}

/**
 * Evaluates a PDF 1.6 OCMD `/VE` visibility expression as 3-state logic:
 * `true` (visible), `false` (hidden), or `null` (malformed / cyclic / too deep).
 * Propagating `null` ensures `/Not` never flips an error into fail-open visibility,
 * and `memo` keeps shared `/VE` DAG evaluation strictly linear O(V+E).
 */
function evalVisibilityExpression(
  context: PDFContext,
  node: PDFObject | undefined,
  hidden: HiddenOcgs | ReadonlySet<string>,
  visiting: Set<PDFObject>,
  memo: Map<PDFObject, boolean | null>,
  depth: number,
): boolean | null {
  if (!node || depth > MAX_VE_DEPTH) return null;
  const resolved = node instanceof PDFRef ? context.lookup(node) : node;
  if (!resolved) return null;

  if (resolved instanceof PDFDict) {
    if (isOcgDictHidden(context, node, resolved, hidden)) return false;
    return isKnownOrValidOcg(context, node, resolved, hidden) ? true : null;
  }
  if (!(resolved instanceof PDFArray) || resolved.size() < 2) return null;
  if (memo.has(resolved)) return memo.get(resolved)!;
  if (visiting.has(resolved)) return null;

  visiting.add(resolved);
  let result: boolean | null = null;
  try {
    const opName = resolveNameText(resolved.get(0), context);
    if (!opName) return null;
    if (opName === 'Not') {
      if (resolved.size() !== 2) return null;
      const inner = evalVisibilityExpression(context, resolved.get(1), hidden, visiting, memo, depth + 1);
      result = inner === null ? null : !inner;
    } else if (opName === 'And') {
      let hasUnknown = false;
      result = true;
      for (let i = 1; i < resolved.size(); i += 1) {
        const sub = evalVisibilityExpression(context, resolved.get(i), hidden, visiting, memo, depth + 1);
        if (sub === false) {
          result = false;
          break;
        }
        if (sub === null) hasUnknown = true;
      }
      if (result === true && hasUnknown) result = null;
    } else if (opName === 'Or') {
      let hasUnknown = false;
      result = false;
      for (let i = 1; i < resolved.size(); i += 1) {
        const sub = evalVisibilityExpression(context, resolved.get(i), hidden, visiting, memo, depth + 1);
        if (sub === true) {
          result = true;
          break;
        }
        if (sub === null) hasUnknown = true;
      }
      if (result === false && hasUnknown) result = null;
    }
    memo.set(resolved, result);
    return result;
  } finally {
    visiting.delete(resolved);
  }
}

/**
 * Returns `true` when an OCG or OCMD dictionary evaluates as hidden under the
 * active layer configuration. Empty `/OCGs []`, unknown policies, or malformed
 * `/VE` expressions fail closed (hidden) so content cannot reappear after
 * `/OCProperties` is deleted.
 */
export function isHiddenOcObject(
  context: PDFContext,
  raw: PDFObject | undefined,
  hidden: HiddenOcgs | ReadonlySet<string>,
): boolean {
  if (!raw) return false;
  const dict = resolveDict(raw, context);
  if (!dict) return false;

  // Per ISO 32000-1 Table 100, /VE takes precedence over /OCGs and /P.
  if (dict.has(PDFName.of('VE'))) {
    return evalVisibilityExpression(context, dict.get(PDFName.of('VE')), hidden, new Set(), new Map(), 0) !== true;
  }

  const ocgs = dict.get(PDFName.of('OCGs'));
  if (ocgs) {
    const resolved = ocgs instanceof PDFArray || ocgs instanceof PDFDict ? ocgs : context.lookup(ocgs);
    const states: boolean[] = [];
    const evalMember = (item: PDFObject, target: PDFDict): boolean | null => {
      if (isOcgDictHidden(context, item, target, hidden)) return false;
      return isKnownOrValidOcg(context, item, target, hidden) ? true : null;
    };

    if (resolved instanceof PDFDict) {
      const state = evalMember(ocgs, resolved);
      if (state === null) return true;
      states.push(state);
    } else if (resolved instanceof PDFArray) {
      for (let i = 0; i < resolved.size(); i += 1) {
        const item = resolved.get(i);
        if (!item || item === PDFNull) continue;
        const target = item instanceof PDFRef ? context.lookup(item) : item;
        // Per ISO 32000-1 §7.3.10, dangling refs resolve to null and are ignored.
        if (!target || target === PDFNull) continue;
        if (!(target instanceof PDFDict)) return true;
        const state = evalMember(item, target);
        if (state === null) return true;
        states.push(state);
      }
    } else {
      return true;
    }
    // Empty /OCGs [] fails closed to match pdf.js AnyOn/AnyOff/default hiding.
    if (states.length === 0) return true;

    const rawPolicy = dict.get(PDFName.of('P'));
    const policy = rawPolicy ? resolveNameText(rawPolicy, context) : 'AnyOn';

    if (policy === 'AnyOn') return !states.some(Boolean);
    if (policy === 'AllOn') return !states.every(Boolean);
    if (policy === 'AnyOff') return !states.some((on) => !on);
    if (policy === 'AllOff') return !states.every((on) => !on);
    return true;
  }

  return isOcgDictHidden(context, raw, dict, hidden);
}
