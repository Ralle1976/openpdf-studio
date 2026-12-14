/**
 * Cutting the text out from under a redaction.
 *
 * A black box drawn over a page hides a text from the eye and from nothing
 * else: the glyphs stay in the file, and a reader can lift them out again. A
 * redaction that keeps its promise has to remove the text objects under the
 * box from the page's content stream itself.
 *
 * This module walks a page's content streams, and the form XObjects they
 * draw, and finds the text-showing operators whose glyphs land inside a
 * redaction box. It asks whether a page can be cut at all, and it cuts:
 * the strings under the boxes leave the stream, and a kerning of the same
 * advance takes their place, so the text is gone from the file instead of
 * only from the eye - and the words beside the box keep their places.
 *
 * The walk itself stands in `redactWalk.ts`; this file is the page's seam —
 * the two questions a redaction asks, and the streams the answers rewrite.
 */
import { PDFArray, PDFName, PDFRawStream, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFPage } from '@cantoo/pdf-lib';

import type { Rect } from '../core/types';
import { rebuilt, rebuiltDict } from './redactPatch';
import { drawsWords } from './redactPatterns';
import { installStream, streamBytes } from './redactPatch';
import { IDENTITY } from './redactGlyphs';
import { walkStream } from './redactWalk';
import type { StreamEdit, WalkState } from './redactWalk';

/**
 * The text under the boxes can be cut out of this page.
 *
 * The probe walks the page the way the cut walks it and refuses the same
 * pages; the caller turns a refusal into the picture of the page instead.
 */
export function canCutRedactedText(page: PDFPage, redactions: readonly Rect[]): boolean {
  return !walkPage(page, redactions).refused;
}

/**
 * Cuts the text under the boxes out of the page's content stream.
 *
 * The strings under a box leave the stream, and the text matrix moves on by
 * their advance: the glyphs are gone from the file, and the rest of the page
 * keeps its text where it stood. False when the walker
 * refused the page; a refusal changes nothing, and the caller falls back to
 * the picture of the page.
 */
export function cutRedactedText(page: PDFPage, redactions: readonly Rect[]): boolean {
  const walked = walkPage(page, redactions);
  if (walked.refused) return false;
  const context = page.node.context;
  for (const edit of walked.edits) {
    const data = rebuilt(edit.bytes, edit.spans);
    const fresh = PDFRawStream.of(rebuiltDict(edit.old, context, data.length), data);
    edit.install(fresh);
  }
  return true;
}

/**
 * Walks a page, its content streams and the form XObjects they draw, and
 * returns the streams to rewrite, or a refusal.
 */
function walkPage(page: PDFPage, redactions: readonly Rect[]): { refused: true } | { refused: false; edits: StreamEdit[] } {
  if (redactions.length === 0) return { refused: false, edits: [] };

  const context: PDFContext = page.node.context;
  const state: WalkState = {
    context,
    redactions,
    fonts: new Map(),
    forms: new Map(),
    edits: [],
  };
  const resources = page.node.Resources() ?? null;
  // A pattern is a stream of its own that the page paints with. The walk does
  // not follow it, and the words it draws would stay in the file: a page with
  // such a pattern is refused, and the picture of the page hides them.
  if (drawsWords(resources)) return { refused: true };
  const contents = page.node.Contents();
  const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];

  const edits: StreamEdit[] = [];
  const inArray = contents instanceof PDFArray;
  for (const [index, entry] of entries.entries()) {
    const stream = entry instanceof PDFStream ? entry : context.lookupMaybe(entry, PDFStream);
    if (!stream) continue;
    const bytes = streamBytes(stream);
    const walk = walkStream(bytes, state, resources, IDENTITY, 0);
    if (walk.refused) return { refused: true };
    if (walk.spans.length > 0) {
      edits.push({
        bytes: bytes!,
        spans: walk.spans,
        old: stream,
        install: (fresh) =>
          installStream(context, page.node, PDFName.of('Contents'), stream, fresh, inArray ? index : -1),
      });
    }
  }
  return { refused: false, edits: [...state.edits, ...edits] };
}
