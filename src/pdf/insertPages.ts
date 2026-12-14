/**
 * Structural PDF page insertion & replacement helpers for Organize Pages Pro (Wave P4).
 *
 * Appends new pages at the end of a fresh cloned PDFDocument so existing page
 * indices remain intact for deterministic Undo/Redo inside DocumentState.
 */
import { PDFDocument } from '@cantoo/pdf-lib';

import { fitImageToPage, resolveInsertPageSize } from '../core/pageOps';
import type { PageSizePreset } from '../core/pageOps';
import { loadPdf } from './document';
import type { ImageFile } from './startDocuments';

export interface AppendedPagesResult {
  bytes: Uint8Array;
  pdf: PDFDocument;
  sourceIndices: number[];
}

async function cloneEditablePdf(sourcePdf: PDFDocument): Promise<PDFDocument> {
  const bytes = await sourcePdf.save({ addDefaultPage: false, updateFieldAppearances: false });
  return PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
}

/**
 * Appends a single blank page to a fresh copy of `currentPdf` and returns
 * the updated bytes, document handle, and new 0-based source index.
 */
export async function appendBlankPage(
  currentPdf: PDFDocument,
  preset: PageSizePreset,
  activeSize?: { width: number; height: number } | null,
): Promise<AppendedPagesResult> {
  const pdf = await cloneEditablePdf(currentPdf);
  const dims = resolveInsertPageSize(preset, activeSize);
  const sourceIndex = pdf.getPageCount();
  pdf.addPage([dims.width, dims.height]);
  const bytes = await pdf.save({ addDefaultPage: false, updateFieldAppearances: false });
  return { bytes, pdf, sourceIndices: [sourceIndex] };
}

/**
 * Appends one PDF page per local PNG/JPG image scaled cleanly within target bounds.
 */
export async function appendImagePages(
  currentPdf: PDFDocument,
  images: readonly ImageFile[],
  preset: PageSizePreset,
  activeSize?: { width: number; height: number } | null,
): Promise<AppendedPagesResult> {
  if (images.length === 0) {
    const bytes = await currentPdf.save({ addDefaultPage: false, updateFieldAppearances: false });
    return { bytes, pdf: currentPdf, sourceIndices: [] };
  }
  const pdf = await cloneEditablePdf(currentPdf);
  const dims = resolveInsertPageSize(preset, activeSize);
  const sourceIndices: number[] = [];

  for (const img of images) {
    const embedded =
      img.kind === 'jpeg' ? await pdf.embedJpg(img.bytes) : await pdf.embedPng(img.bytes);
    const box = fitImageToPage(embedded.width, embedded.height, dims.width, dims.height);
    const page = pdf.addPage([dims.width, dims.height]);
    page.drawImage(embedded, box);
    sourceIndices.push(pdf.getPageCount() - 1);
  }
  const bytes = await pdf.save({ addDefaultPage: false, updateFieldAppearances: false });
  return { bytes, pdf, sourceIndices };
}

/**
 * Appends one selected 0-based page from another local PDF into a copy of `currentPdf`
 * (used cleanly for replacing or inserting from another PDF while preserving Undo).
 */
export async function appendPageFromPdf(
  currentPdf: PDFDocument,
  otherPdfBytes: Uint8Array,
  otherPageIndex: number,
  password?: string,
): Promise<AppendedPagesResult> {
  const other = await loadPdf(otherPdfBytes, { password });
  if (otherPageIndex < 0 || otherPageIndex >= other.getPageCount()) {
    throw new Error(`Source page ${otherPageIndex + 1} does not exist in selected PDF.`);
  }
  const pdf = await cloneEditablePdf(currentPdf);
  const sourceIndex = pdf.getPageCount();
  const [copied] = await pdf.copyPages(other, [otherPageIndex]);
  pdf.addPage(copied!);
  const bytes = await pdf.save({ addDefaultPage: false, updateFieldAppearances: false });
  return { bytes, pdf, sourceIndices: [sourceIndex] };
}
