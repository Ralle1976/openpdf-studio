/**
 * The helpers of the ink tests.
 *
 * An export of a foreign alphabet is proved the same way in every test: the
 * words are read back with the engine of the reader, the fonts of the file
 * are named, and the file is asked whether it carries a font program of its
 * own. The helpers stand here so the tests that prove an alphabet stay about
 * the alphabet.
 */
import { PDFDict, PDFDocument, PDFName, PDFStream } from '@cantoo/pdf-lib';

import type { BurnLayer } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { exportPdf } from '../../src/pdf/export';
import type { ExportResult } from '../../src/pdf/export';
import { formDocument, twoBlankPages } from '../fixtures';
import { openDocument } from '../engine';
import { exportPage, makeBurn, pageContent } from './support';

/** The words a page speaks, read back by the engine of the reader. */
export async function spokenText(bytes: Uint8Array): Promise<string> {
  const document = await openDocument(bytes);
  const page = await document.getPage(1);
  const content = await page.getTextContent();
  return content.items.map((item) => ('str' in item ? item.str : '')).join('');
}

/**
 * Whether the fonts of the file carry an embedded file of glyphs.
 *
 * The dicts of the file sit in object streams the byte search does not open,
 * so the proof is asked of the objects themselves.
 */
export function carriesGlyphFile(doc: PDFDocument): boolean {
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.lookupMaybe(PDFName.of('FontFile2'), PDFStream)) return true;
    const descriptor = object.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
    if (descriptor?.lookupMaybe(PDFName.of('FontFile2'), PDFStream)) return true;
  }
  return false;
}

/** The base names of the fonts a written file carries. */
export function fontNames(doc: PDFDocument): string[] {
  const names: string[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const baseFont = object.lookupMaybe(PDFName.of('BaseFont'), PDFName);
    if (baseFont) names.push(baseFont.asString());
  }
  return names;
}

/** Exports one page that carries one burned line of text. */
export async function burned(text: string, overrides: Partial<BurnLayer> = {}): Promise<Uint8Array> {
  const source = await PDFDocument.load(await twoBlankPages());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    [exportPage('doc', 0, 0, [], [makeBurn({ text, ...overrides })])],
  );
  return bytes;
}

/** Exports one page that carries the watermark of the export. */
export async function marked(
  watermark: Partial<typeof DEFAULT_WATERMARK>,
): Promise<Uint8Array> {
  const source = await PDFDocument.load(await twoBlankPages());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    [exportPage('doc', 0)],
    {
      watermark: { ...DEFAULT_WATERMARK, ...watermark },
      watermarkPages: [0],
    },
  );
  return bytes;
}

/** Exports one page of a form, with the values of the workbench. */
export async function filledForm(values: Record<string, string>): Promise<Uint8Array> {
  const source = await PDFDocument.load(await formDocument());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    [exportPage('doc', 0)],
    { formValues: { doc: values } },
  );
  return bytes;
}

/** Exports one page of a form with its values, the form flattened into the page. */
export async function flattenedForm(values: Record<string, string>): Promise<ExportResult> {
  const source = await PDFDocument.load(await formDocument());
  return exportPdf(
    [{ docId: 'doc', document: source }],
    [exportPage('doc', 0)],
    { formValues: { doc: values }, flattenForms: true },
  );
}

/** The typed line a page keeps as the actual text of its drawing. */
export function actualText(doc: PDFDocument, index: number): string {
  const match = pageContent(doc, index).match(/ActualText <([0-9A-F]+)>/);
  if (!match) return '';
  const hex = match[1]!;
  return String.fromCharCode(
    ...(hex.match(/.{4}/g) ?? []).slice(1).map((unit) => parseInt(unit, 16)),
  );
}
