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
import { PDFDict, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

import { arrayOf, dictOf, entryOf } from './entries';
import type { PdfSource } from './exportTypes';
import { pdfTextOf } from './pdfText';

/** What the written file carries of optional content, counted. */
export interface OptionalContent {
  /** How many groups the layer configuration of the file names. */
  groups: number;
  /** How many of them the configuration the file carries keeps hidden. */
  hidden: number;
}

/** The layers a document keeps hidden. */
export interface HiddenLayers {
  /** The names of the groups the configuration keeps hidden. */
  names: Set<string>;
  /**
   * How many of the hidden groups carry no name. A group without a name cannot
   * be told from another, so the export cannot say which spans and which marks
   * it holds — and it refuses by name rather than write them out in the open.
   */
  unnamed: number;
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
  const hidden = hiddenLayersOf(sources);
  const groups = groupsOf(output.context, output.getPages());
  if (groups.size === 0 && hidden.names.size === 0) return null;
  const dictionary = output.context.obj({});
  if (groups.size > 0) {
    const listed = output.context.obj([]);
    const off = output.context.obj([]);
    for (const [name, ref] of groups) {
      listed.push(ref);
      if (hidden.names.has(name)) off.push(ref);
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
    const properties = dictOf(page.node, 'Properties');
    if (!properties) continue;
    for (const [, value] of properties.entries()) {
      const dict = value instanceof PDFDict ? value : context.lookupMaybe(value, PDFDict);
      const name = dict ? ocgNameOf(dict) : null;
      if (name !== null && !groups.has(name)) groups.set(name, value);
    }
  }
  return groups;
}

/** The layers the configuration of the first source keeps hidden. */
export function hiddenLayersOf(sources: readonly PdfSource[]): HiddenLayers {
  for (const source of sources) {
    const carried = dictOf(source.document.catalog, 'OCProperties');
    if (!carried) continue;
    const config = dictOf(carried, 'D');
    const off = config ? arrayOf(config, 'OFF') : undefined;
    if (!off) return { names: new Set(), unnamed: 0 };
    const hidden: HiddenLayers = { names: new Set(), unnamed: 0 };
    for (let index = 0; index < off.size(); index += 1) {
      const dict = off.lookupMaybe(index, PDFDict);
      const name = dict ? ocgNameOf(dict) : null;
      if (name === null) hidden.unnamed += 1;
      else hidden.names.add(name);
    }
    return hidden;
  }
  return { names: new Set(), unnamed: 0 };
}

/**
 * The /Name of a group, read through the value kinds the format names and
 * through a reference. The words are read the way a text string is read, so
 * that the group named in the configuration of a document and the same group
 * written into a content stream are one group.
 */
export function ocgNameOf(dict: PDFDict): string | null {
  const name = entryOf(dict, 'Name');
  if (name instanceof PDFName) return name.decodeText();
  if (name instanceof PDFString) return pdfTextOf(name.asBytes());
  if (name instanceof PDFHexString) return pdfTextOf(name.asBytes());
  return null;
}

/** How many groups of a carried configuration the file keeps hidden. */
function dictionarySizeOfHidden(dictionary: PDFDict): number {
  const config = dictOf(dictionary, 'D');
  return (config ? arrayOf(config, 'OFF') : undefined)?.size() ?? 0;
}
