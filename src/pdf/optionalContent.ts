/**
 * The optional content of a document: its layers, and whether they show.
 *
 * The export builds a fresh catalog and copies no /OCProperties of its own;
 * a reader then draws a group its catalog does not list, so the words of a
 * layer the author had hidden are shown in the written file (C6). The hidden
 * state of every contributing source travels across (including `/D /BaseState
 * /OFF` configurations), so a hidden layer stays hidden (AT-P2-B13) — and the
 * report counts what the document carries, because stripping it destroys
 * content the user may have meant to keep and is the owner's decision, not the
 * export's (AT-P2-B06).
 *
 * The groups of the written file are the ones its copied pages and nested Form
 * XObjects name in their `/Properties` (or directly via `/OC`); the
 * configuration is read out of the sources and set beside them, so the written
 * file names the groups it carries itself.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNull, PDFRef, PDFStream, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject, PDFPageLeaf } from '@cantoo/pdf-lib';

import type { PdfSource } from './exportTypes';

const MAX_VE_DEPTH = 32;

/** What the written file carries of optional content, counted. */
export interface OptionalContent {
  /** How many groups the layer configuration of the file names. */
  groups: number;
  /** How many of them the configuration the file carries keeps hidden. */
  hidden: number;
}

interface DiscoveredGroup {
  name: string;
  ref: PDFObject;
}

/**
 * Writes the /OCProperties of the output from the configurations of all
 * contributing sources, and says what the file carries. Null when no source
 * names a configuration and no page or Form XObject names a group.
 */
export function carryOptionalContent(
  output: PDFDocument,
  sources: readonly PdfSource[],
): OptionalContent | null {
  const hiddenNames = hiddenNamesOf(sources);
  const groups = groupsOf(output.context, output.getPages());
  if (groups.length === 0 && hiddenNames.size === 0) return null;
  const dictionary = output.context.obj({});
  if (groups.length > 0) {
    const listed = output.context.obj([]);
    const off = output.context.obj([]);
    for (const { name, ref } of groups) {
      listed.push(ref);
      if (hiddenNames.has(name)) off.push(ref);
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
  const dict = value instanceof PDFDict ? value : context.lookupMaybe(value, PDFDict);
  if (!dict || seenDicts.has(dict)) return;
  const name = ocgNameOf(dict);
  if (name !== null) {
    seenDicts.add(dict);
    groups.push({ name, ref: value });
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
  collectFromProperties(context, resources.lookupMaybe(PDFName.of('Properties'), PDFDict), groups, seenDicts);
  const xobjects = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobjects) return;
  for (const [, raw] of xobjects.entries()) {
    const xobj = raw instanceof PDFStream ? raw : context.lookupMaybe(raw, PDFStream);
    if (!xobj || seenStreams.has(xobj)) continue;
    const sub = xobj.dict.get(PDFName.of('Subtype'));
    if (!(sub instanceof PDFName && sub.decodeText() === 'Form')) continue;
    seenStreams.add(xobj);
    const directOc = xobj.dict.get(PDFName.of('OC'));
    if (directOc) collectOcgEntry(context, directOc, groups, seenDicts);
    const formRes = xobj.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
    collectFromResources(context, formRes, groups, seenDicts, seenStreams);
  }
}

/** The groups of the pages and nested Form XObjects of the output. */
function groupsOf(context: PDFContext, pages: { node: PDFPageLeaf }[]): DiscoveredGroup[] {
  const groups: DiscoveredGroup[] = [];
  const seenDicts = new Set<PDFDict>();
  const seenStreams = new Set<PDFStream>();
  for (const page of pages) {
    collectFromProperties(context, page.node.lookupMaybe(PDFName.of('Properties'), PDFDict), groups, seenDicts);
    collectFromResources(context, page.node.Resources(), groups, seenDicts, seenStreams);
  }
  return groups;
}

function collectOcgNamesFromArray(arr: PDFArray | undefined): Set<string> {
  const names = new Set<string>();
  if (!arr) return names;
  for (let index = 0; index < arr.size(); index += 1) {
    const dict = arr.lookupMaybe(index, PDFDict);
    const name = dict ? ocgNameOf(dict) : null;
    if (name !== null) names.add(name);
  }
  return names;
}

/**
 * The names of the groups that any contributing source configuration keeps
 * hidden — accounting for both `/D /OFF` lists and `/D /BaseState /OFF`
 * configurations (where every OCG outside `/D /ON` is hidden).
 */
export function hiddenNamesOf(sources: readonly PdfSource[]): Set<string> {
  const hidden = new Set<string>();
  for (const source of sources) {
    const carried = source.document.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    if (!carried) continue;
    const config = carried.lookupMaybe(PDFName.of('D'), PDFDict);
    if (!config) continue;

    const baseState = config.lookupMaybe(PDFName.of('BaseState'), PDFName)?.decodeText();
    if (baseState === 'OFF') {
      const onNames = collectOcgNamesFromArray(config.lookupMaybe(PDFName.of('ON'), PDFArray));
      const allNames = collectOcgNamesFromArray(carried.lookupMaybe(PDFName.of('OCGs'), PDFArray));
      for (const name of allNames) {
        if (!onNames.has(name)) hidden.add(name);
      }
    }

    const offNames = collectOcgNamesFromArray(config.lookupMaybe(PDFName.of('OFF'), PDFArray));
    for (const name of offNames) {
      hidden.add(name);
    }
  }
  return hidden;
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
  const config = dictionary.lookupMaybe(PDFName.of('D'), PDFDict);
  return config?.lookupMaybe(PDFName.of('OFF'), PDFArray)?.size() ?? 0;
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
  hiddenNames: ReadonlySet<string>,
  visiting: Set<PDFObject>,
  memo: Map<PDFObject, boolean | null>,
  depth: number,
): boolean | null {
  if (!node || depth > MAX_VE_DEPTH) return null;
  const resolved = node instanceof PDFRef ? context.lookup(node) : node;
  if (!resolved) return null;

  if (resolved instanceof PDFDict) {
    const name = ocgNameOf(resolved, context);
    return name === null ? null : !hiddenNames.has(name);
  }
  if (!(resolved instanceof PDFArray) || resolved.size() < 2) return null;
  if (memo.has(resolved)) return memo.get(resolved)!;
  if (visiting.has(resolved)) return null;

  visiting.add(resolved);
  let result: boolean | null = null;
  try {
    const opRaw = resolved.get(0);
    const op = opRaw instanceof PDFRef ? context.lookup(opRaw) : opRaw;
    if (!(op instanceof PDFName)) return null;
    const opName = op.decodeText();
    if (opName === 'Not') {
      if (resolved.size() !== 2) return null;
      const inner = evalVisibilityExpression(context, resolved.get(1), hiddenNames, visiting, memo, depth + 1);
      result = inner === null ? null : !inner;
    } else if (opName === 'And') {
      let hasUnknown = false;
      result = true;
      for (let i = 1; i < resolved.size(); i += 1) {
        const sub = evalVisibilityExpression(context, resolved.get(i), hiddenNames, visiting, memo, depth + 1);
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
        const sub = evalVisibilityExpression(context, resolved.get(i), hiddenNames, visiting, memo, depth + 1);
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
 * active layer configuration. Unknown policies or malformed `/VE` expressions
 * fail closed (hidden) so content cannot reappear after `/OCProperties` is
 * deleted.
 */
export function isHiddenOcObject(
  context: PDFContext,
  raw: PDFObject | undefined,
  hiddenNames: ReadonlySet<string>,
): boolean {
  if (!raw) return false;
  const dict = raw instanceof PDFDict ? raw : context.lookupMaybe(raw, PDFDict);
  if (!dict) return false;

  // Per ISO 32000-1 Table 100, /VE takes precedence over /OCGs and /P.
  if (dict.has(PDFName.of('VE'))) {
    const visible = evalVisibilityExpression(
      context,
      dict.get(PDFName.of('VE')),
      hiddenNames,
      new Set(),
      new Map(),
      0,
    );
    return visible !== true;
  }

  const ocgs = dict.get(PDFName.of('OCGs'));
  if (ocgs) {
    const resolved = ocgs instanceof PDFArray || ocgs instanceof PDFDict ? ocgs : context.lookup(ocgs);
    const states: boolean[] = [];
    if (resolved instanceof PDFDict) {
      const name = ocgNameOf(resolved, context);
      states.push(name !== null && !hiddenNames.has(name));
    } else if (resolved instanceof PDFArray) {
      for (let i = 0; i < resolved.size(); i += 1) {
        const item = resolved.get(i);
        if (!item || item === PDFNull) continue;
        const target = item instanceof PDFRef ? context.lookup(item) : item;
        if (target === PDFNull) continue;
        if (!(target instanceof PDFDict)) {
          // Malformed non-null, non-dict OCG entry fails closed.
          states.push(false);
          continue;
        }
        const name = ocgNameOf(target, context);
        states.push(name !== null && !hiddenNames.has(name));
      }
    } else {
      return true;
    }
    if (states.length === 0) return false;

    const rawPolicy = dict.get(PDFName.of('P'));
    const policyObj = rawPolicy instanceof PDFRef ? context.lookup(rawPolicy) : rawPolicy;
    const policy = rawPolicy
      ? policyObj instanceof PDFName
        ? policyObj.decodeText()
        : null
      : 'AnyOn';

    if (policy === 'AnyOn') return !states.some(Boolean);
    if (policy === 'AllOn') return !states.every(Boolean);
    if (policy === 'AnyOff') return !states.some((on) => !on);
    if (policy === 'AllOff') return !states.every((on) => !on);
    return true;
  }

  const name = ocgNameOf(dict, context);
  return name !== null && hiddenNames.has(name);
}
