/**
 * The writers that cut a document into several files.
 *
 * A range expression names pages; a split names the beginnings of the parts.
 * Both write what they name and leave the rest of the document where it is.
 */
import { parseRange } from '../core/range';
import { equalChunkParts } from '../core/pageOps';
import { splitPlan } from '../core/split';
import { splitByRanges } from '../core/extract';
import type { ExportResult } from '../pdf/export';
import { exportName, exportPages } from './delivery';
import type { DocumentState, ExportSettings } from './types';

/** A file one of the writers here writes: what the export measured, under its file name. */
export type WrittenPart = Omit<ExportResult, 'proofs'> & {
  name: string;
  /** Every page proven in this file, named by the file: each file counts its pages from the first. */
  proofs?: (NonNullable<ExportResult['proofs']>[number] & { file: string })[];
};

/** The result of one written file, under the name it is written as. */
function named(written: ExportResult, name: string): WrittenPart {
  return { ...written, name, proofs: written.proofs?.map((proof) => ({ ...proof, file: name })) };
}

/**
 * The parts a separator expression produces, as ready to write files.
 *
 * A part whose pages are all deleted holds nothing to write, so it produces no
 * file; the parts that hold a page keep the number of the plan.
 */
export async function splitIntoParts(
  doc: DocumentState,
  separator: string,
  settings?: ExportSettings,
): Promise<WrittenPart[]> {
  const plan = splitPlan(separator, doc.order.length);
  if (plan.error) return [];

  const parts: WrittenPart[] = [];
  for (const [index, part] of plan.parts.entries()) {
    const positions = [];
    for (let page = part.from; page <= part.to; page += 1) positions.push(page - 1);
    const written = await exportPages(doc, positions, settings);
    if (!written.bytes.length) continue;
    parts.push(named(written, exportName(doc.name, `part-${index + 1}`)));
  }
  return parts;
}

/**
 * The pages a range expression names, written into one file.
 *
 * A range whose pages are all deleted names nothing to write.
 */
export async function extractRange(
  doc: DocumentState,
  expression: string,
  settings?: ExportSettings,
): Promise<WrittenPart | null> {
  const parsed = parseRange(expression, doc.order.length);
  if (parsed.error || parsed.pages.length === 0) return null;

  const positions = parsed.pages.map((page) => page - 1);
  const written = await exportPages(doc, positions, settings);
  if (!written.bytes.length) return null;
  return named(written, exportName(doc.name, 'extracted'));
}

/**
 * The files a range expression produces: one per range of the expression.
 *
 * A range whose pages are all deleted holds nothing to write, so it produces
 * no file at all.
 */
export async function splitIntoRanges(
  doc: DocumentState,
  expression: string,
  settings?: ExportSettings,
): Promise<WrittenPart[]> {
  const plan = splitByRanges(expression, doc.order.length);
  if (plan.error || plan.parts.length === 0) return [];

  const files: WrittenPart[] = [];
  for (const part of plan.parts) {
    const positions = [];
    for (let page = part.from; page <= part.to; page += 1) positions.push(page - 1);
    const written = await exportPages(doc, positions, settings);
    if (!written.bytes.length) continue;
    files.push(named(written, exportName(doc.name, `pages-${part.from}-${part.to}`)));
  }
  return files;
}

/**
 * Splits a document into equal N-page chunks, omitting chunks whose pages are all deleted.
 */
export async function splitIntoChunks(
  doc: DocumentState,
  pagesPerChunk: number,
  settings?: ExportSettings,
): Promise<WrittenPart[]> {
  const plan = equalChunkParts(doc.order.length, pagesPerChunk);
  if (plan.error || plan.parts.length === 0) return [];

  const parts: WrittenPart[] = [];
  for (const [index, part] of plan.parts.entries()) {
    const positions = [];
    for (let page = part.from; page <= part.to; page += 1) positions.push(page - 1);
    const written = await exportPages(doc, positions, settings);
    if (!written.bytes.length) continue;
    parts.push(named(written, exportName(doc.name, `chunk-${index + 1}-p${part.from}-${part.to}`)));
  }
  return filesOfParts(parts);
}

function filesOfParts(parts: WrittenPart[]): WrittenPart[] {
  return parts;
}
