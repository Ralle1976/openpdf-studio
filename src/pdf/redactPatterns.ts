/**
 * The patterns a page paints with, and whether the cut may follow the page.
 *
 * A tiling pattern is a content stream of its own. The cut of `redact.ts`
 * walks the streams of a page and of the forms it draws, and it does not
 * walk a pattern: the words a pattern draws would stay in the file while the
 * page counts as cut, under the black box. A page that can paint with a
 * pattern which hides something is therefore refused, and the caller writes
 * the picture of the page, which takes every pixel under the boxes with it.
 *
 * A pattern is named in the resources of the stream that paints with it, or
 * it travels inside an extended graphics state, as the stroke pattern of it.
 * Both ways into a page are read here.
 */
import { PDFDict, PDFName, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFObject } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import type { Operator } from './contentStream';
import { streamBytes } from './redactPatch';

/**
 * Whether the resources carry a pattern that hides something.
 *
 * A pattern that draws no word, and nothing that may carry one, hides
 * nothing and is left alone. A pattern that cannot be read is a pattern
 * whose words the walk cannot rule out.
 */
export function drawsWords(resources: PDFDict | null): boolean {
  if (!resources) return false;
  const context = resources.context;
  const carried: PDFObject[] = [];
  for (const [, entry] of resources.lookupMaybe(PDFName.of('Pattern'), PDFDict)?.entries() ?? []) {
    carried.push(entry);
  }
  for (const [, entry] of resources.lookupMaybe(PDFName.of('ExtGState'), PDFDict)?.entries() ?? []) {
    const state = entry instanceof PDFRef ? context.lookup(entry) : entry;
    if (!(state instanceof PDFDict)) continue;
    // The stroke pattern of the state: one pattern, or the patterns a colour
    // operator of the page names.
    const stroke = state.lookup(PDFName.of('Pattern'));
    if (stroke instanceof PDFDict) {
      for (const [, pattern] of stroke.entries()) carried.push(pattern);
    } else if (stroke) {
      carried.push(stroke);
    }
  }
  for (const entry of carried) {
    const resolved = entry instanceof PDFRef ? context.lookup(entry) : entry;
    if (resolved instanceof PDFStream && hides(resolved)) return true;
  }
  return false;
}

/**
 * Whether a pattern hides something the walk cannot follow: a word, a form
 * or an image that may carry one, or a colour that may be a pattern of its
 * own.
 */
function hides(pattern: PDFStream): boolean {
  const bytes = streamBytes(pattern);
  if (!bytes) return true;
  try {
    return readOperators(bytes).some((operator) => HIDING_OPERATORS.has(operator.name) || paintsPattern(operator));
  } catch {
    return true;
  }
}

/**
 * The operators that put words on a page or draw what may carry them.
 */
const HIDING_OPERATORS = new Set(['Tj', 'TJ', "'", '"', 'Do', 'BI']);

/**
 * Whether a colour operator chooses a pattern: by the name it ends with, or
 * with no operand at all, which takes the pattern of the graphics state.
 */
function paintsPattern(operator: Operator): boolean {
  if (!['sc', 'scn', 'SC', 'SCN'].includes(operator.name)) return false;
  return operator.operands.length === 0 || operator.operands.at(-1)?.kind === 'name';
}
