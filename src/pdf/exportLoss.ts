/**
 * What an export left behind, found in the documents it wrote from.
 *
 * The export writes a new file. This module looks at the source documents and
 * says what the new file cannot carry: the parts that hang on the document and
 * not on its pages, the fields of a form the export does not write, and what
 * stood on a page that was flattened into a picture.
 */
import { PDFArray, PDFDict, PDFName, PDFRef } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

import { orderLosses } from '../core/exportLoss';
import type { ExportLoss } from '../core/exportLoss';
import type { ExportPage } from '../core/types';
import { readForm } from './formRead';
import type { FormSource } from './formRead';

/** A document the export writes from. */
export interface LossSource {
  docId: string;
  document: PDFDocument;
}

/** The pages of one document that the export takes from it. */
interface PagesOfDoc {
  /** The pages of the document the export takes. */
  exported: Set<number>;
  /** The pages of the document the export takes as a picture. */
  flattened: Set<number>;
}

/**
 * The kinds of loss over all the documents the export writes from.
 *
 * A document that contributes no page names nothing: what is left behind is
 * left behind with the document, and the document is not in the file.
 */
export function exportLosses(
  sources: readonly LossSource[],
  pages: readonly ExportPage[],
): ExportLoss[] {
  const byDocId = new Map(sources.map((source) => [source.docId, source]));
  const taken = new Map<string, PagesOfDoc>();

  for (const entry of pages) {
    const seen = taken.get(entry.sourceDocId) ?? { exported: new Set(), flattened: new Set() };
    seen.exported.add(entry.sourceIndex);
    if (entry.raster) seen.flattened.add(entry.sourceIndex);
    taken.set(entry.sourceDocId, seen);
  }

  const found = new Set<ExportLoss>();
  for (const [docId, seen] of taken) {
    const source = byDocId.get(docId);
    if (!source) continue;
    for (const loss of documentLosses(source.document)) found.add(loss);
    const form = readForm(source.document);
    for (const loss of formLosses(form, seen)) found.add(loss);
    for (const loss of pageLosses(source.document, form, seen)) found.add(loss);
  }

  return orderLosses(found);
}

/**
 * The parts of a document that do not travel with its pages.
 */
function documentLosses(document: PDFDocument): ExportLoss[] {
  const catalog = document.catalog;
  const losses: ExportLoss[] = [];

  if (catalog.has(PDFName.of('Outlines'))) losses.push('bookmarks');
  const names = catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  if (names?.has(PDFName.of('EmbeddedFiles'))) losses.push('attachments');
  if (catalog.has(PDFName.of('PageLabels'))) losses.push('page-labels');
  if (catalog.has(PDFName.of('StructTreeRoot'))) losses.push('tags');

  return losses;
}

/**
 * The fields of a form the export does not carry.
 *
 * A field whose every page is a picture is gone with the picture, and is
 * named by its page. A field that lies on a page the export keeps is named by
 * its kind: the export does not write a button or a signature field, and a
 * signature that was signed does not hold for a file that was written again.
 * A radio group is written, so it is named only when its choice is lost: no
 * widget of the group stands on a page the export keeps, or the choice of the
 * field is a word no kept widget speaks. A field the reader did not read is
 * not written again: it stays on its page the way the file drew it.
 */
function formLosses(form: FormSource | null, seen: PagesOfDoc): ExportLoss[] {
  if (!form) return [];
  const losses: ExportLoss[] = [];
  if (form.unread > 0) losses.push('fields-not-read');

  for (const field of form.fields) {
    const pages = field.widgets.map((widget) => widget.pageIndex);
    if (pages.length > 0 && pages.every((page) => seen.flattened.has(page))) {
      losses.push('fields-on-flattened-pages');
      continue;
    }
    if (field.kind === 'button') losses.push('buttons');
    else if (field.kind === 'signature') {
      losses.push('signature-fields');
      if (field.signed) losses.push('signatures');
    } else if (field.kind === 'radio' && choiceLost(field, seen)) {
      losses.push('radio-groups');
    }
  }

  return losses;
}

/**
 * Whether the choice of a radio group does not travel with the export.
 *
 * The group is written with the widgets that stand on pages the export keeps,
 * and it is set to the choice of the field only if one of them speaks it.
 */
function choiceLost(field: FormSource['fields'][number], seen: PagesOfDoc): boolean {
  const traveling = field.widgets.filter(
    (widget) => seen.exported.has(widget.pageIndex) && !seen.flattened.has(widget.pageIndex),
  );
  if (traveling.length === 0) return true;
  return field.value.length > 0 && !traveling.some((widget) => widget.onValue === field.value);
}

/**
 * What the pages of a document lost on their own.
 *
 * A flattened page takes its links and its notes into the picture, and a link
 * on a page the export keeps loses its target when that page is not in the
 * file.
 */
function pageLosses(
  document: PDFDocument,
  form: FormSource | null,
  seen: PagesOfDoc,
): ExportLoss[] {
  const losses: ExportLoss[] = [];
  const widgets = widgetIndexesOf(form);

  for (const index of seen.flattened) {
    const others = annotationsOf(document, index).filter(
      (annotation) => !widgets.get(index)?.has(annotation.place),
    );
    if (others.length > 0) losses.push('annotations-on-flattened-pages');
  }

  for (const index of seen.exported) {
    if (seen.flattened.has(index)) continue;
    for (const annotation of annotationsOf(document, index)) {
      const target = linkTarget(document, annotation.dict);
      if (target >= 0 && !seen.exported.has(target)) {
        losses.push('links-to-pages');
        break;
      }
    }
  }

  return losses;
}

/**
 * The places in the annotation list of a page that belong to a field.
 */
function widgetIndexesOf(form: FormSource | null): Map<number, Set<number>> {
  const indexes = new Map<number, Set<number>>();
  if (!form) return indexes;
  for (const field of form.fields) {
    for (const widget of field.widgets) {
      if (widget.annotIndex < 0) continue;
      const places = indexes.get(widget.pageIndex) ?? new Set<number>();
      places.add(widget.annotIndex);
      indexes.set(widget.pageIndex, places);
    }
  }
  return indexes;
}

/**
 * An annotation of a page, and the place it stands at in the list.
 */
interface Annotation {
  /** The place in the annotation list of the page. */
  place: number;
  dict: PDFDict;
}

/**
 * The annotations of a page of a document.
 */
function annotationsOf(document: PDFDocument, pageIndex: number): Annotation[] {
  const page = document.getPages()[pageIndex];
  if (!page) return [];
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return [];

  const annotations: Annotation[] = [];
  for (let index = 0; index < annots.size(); index += 1) {
    const entry = annots.get(index);
    const dict = entry instanceof PDFDict ? entry : document.context.lookup(entry);
    if (dict instanceof PDFDict) annotations.push({ place: index, dict });
  }
  return annotations;
}

/**
 * The page of the document a link leads to, or -1 when it leads elsewhere.
 *
 * A link to a page of another document, to a place in the world or to
 * nothing at all leads elsewhere; only a jump into the same document has a
 * page here.
 */
function linkTarget(document: PDFDocument, annotation: PDFDict): number {
  const context = document.context;
  const destination = destinationOf(context, annotation);
  if (!(destination instanceof PDFArray) || destination.size() === 0) return -1;

  const first = destination.get(0);
  if (!(first instanceof PDFRef)) return -1;

  const pages = document.getPages();
  return pages.findIndex((page) => sameRef(page.ref, first));
}

/**
 * The place a link leads to, however it names it.
 */
function destinationOf(context: PDFContext, annotation: PDFDict): PDFObject | undefined {
  const named = annotation.get(PDFName.of('Dest'));
  if (named) return resolve(context, named);

  const action = resolve(context, annotation.get(PDFName.of('A')));
  if (!(action instanceof PDFDict)) return undefined;
  const type = resolve(context, action.get(PDFName.of('S')));
  if (!(type instanceof PDFName) || type.asString() !== '/GoTo') return undefined;
  return resolve(context, action.get(PDFName.of('D')));
}

function resolve(context: PDFContext, object: PDFObject | undefined): PDFObject | undefined {
  return object instanceof PDFRef ? context.lookup(object) : object;
}

function sameRef(a: PDFRef, b: PDFRef): boolean {
  return a.objectNumber === b.objectNumber && a.generationNumber === b.generationNumber;
}
