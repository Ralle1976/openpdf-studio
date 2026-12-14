/**
 * The optional content of a document: its layers, and whether they show.
 *
 * The export builds a fresh catalog and copies no /OCProperties of its own;
 * a reader then draws a group its catalog does not list, so the words of a
 * layer the author had hidden are shown in the written file (C6). The
 * configuration of the first source that carries one travels across, so a
 * hidden layer stays hidden (AT-P2-B13) — and the report counts what the
 * document carries, because stripping it destroys content the user may have
 * meant to keep and is the owner's decision, not the export's (AT-P2-B06).
 *
 * The groups of the written file are the ones its copied pages name in
 * their /Properties; the configuration is read out of the source and set
 * beside them, so the written file names the groups it carries itself.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

import type { PdfSource } from './exportTypes';

/** What the written file carries of optional content, counted. */
export interface OptionalContent {
  /** How many groups the layer configuration of the file names. */
  groups: number;
  /** How many of them the configuration the file carries keeps hidden. */
  hidden: number;
}

/**
 * Writes the /OCProperties of the output from the configuration of the
 * first source that carries one, and says what the file carries. Null when
 * no source names a configuration and no page names a group.
 */
export function carryOptionalContent(
  output: PDFDocument,
  sources: readonly PdfSource[],
): OptionalContent | null {
  const hiddenNames = hiddenNamesOf(sources);
  const groups = groupsOf(output.context, output.getPages());
  if (groups.size === 0 && hiddenNames.size === 0) return null;
  const dictionary = output.context.obj({});
  if (groups.size > 0) {
    const listed = output.context.obj([]);
    const off = output.context.obj([]);
    for (const [name, ref] of groups) {
      listed.push(ref);
      if (hiddenNames.has(name)) off.push(ref);
    }
    dictionary.set(PDFName.of('OCGs'), listed);
    const config = output.context.obj({});
    if (off.size() > 0) config.set(PDFName.of('OFF'), off);
    dictionary.set(PDFName.of('D'), config);
  }
  output.catalog.set(PDFName.of('OCProperties'), dictionary);
  return { groups: groups.size, hidden: dictionarySizeOfHidden(dictionary) };
}

/** The groups of the pages of the output, by the name their dict carries. */
function groupsOf(context: PDFContext, pages: { node: PDFDict }[]): Map<string, PDFObject> {
  const groups = new Map<string, PDFObject>();
  for (const page of pages) {
    const properties = page.node.lookupMaybe(PDFName.of('Properties'), PDFDict);
    if (!properties) continue;
    for (const [, value] of properties.entries()) {
      const dict = value instanceof PDFDict ? value : context.lookupMaybe(value, PDFDict);
      const name = dict ? nameOf(dict) : null;
      if (name !== null && !groups.has(name)) groups.set(name, value);
    }
  }
  return groups;
}

/** The names of the groups the configuration of the first source keeps hidden. */
export function hiddenNamesOf(sources: readonly PdfSource[]): Set<string> {
  for (const source of sources) {
    const carried = source.document.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    if (!carried) continue;
    const config = carried.lookupMaybe(PDFName.of('D'), PDFDict);
    const off = config?.lookupMaybe(PDFName.of('OFF'), PDFArray);
    if (!off) return new Set();
    const hidden = new Set<string>();
    for (let index = 0; index < off.size(); index += 1) {
      const dict = off.lookupMaybe(index, PDFDict);
      const name = dict ? ocgNameOf(dict) : null;
      if (name !== null) hidden.add(name);
    }
    return hidden;
  }
  return new Set();
}

/** The /Name of a group, read through the value kinds the format names. */
export function ocgNameOf(dict: PDFDict): string | null {
  const name = dict.get(PDFName.of('Name'));
  if (name instanceof PDFName) return name.asString().replace(/^\//, '');
  if (name instanceof PDFString) return name.asString();
  if (name instanceof PDFHexString) return name.decodeText();
  return null;
}

/** The /Name of a group, read through the value kinds the format names. */
function nameOf(dict: PDFDict): string | null {
  return ocgNameOf(dict);
}

/** How many groups of a carried configuration the file keeps hidden. */
function dictionarySizeOfHidden(dictionary: PDFDict): number {
  const config = dictionary.lookupMaybe(PDFName.of('D'), PDFDict);
  return config?.lookupMaybe(PDFName.of('OFF'), PDFArray)?.size() ?? 0;
}
