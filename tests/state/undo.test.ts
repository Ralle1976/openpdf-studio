/**
 * The undo model (§3.1).
 *
 * Undo works on the state of the document and not on the command that changed
 * it: a markup that was taken off the page and a burned layer that was removed
 * both come back with one undo — in the exported file as well as on the page.
 */
import { describe, expect, it } from 'vitest';

import type { PDFDocument } from '@cantoo/pdf-lib';

import type { BurnLayer, Markup } from '../../src/core/types';
import { loadPdf } from '../../src/pdf/document';
import { exportPages } from '../../src/state/delivery';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { threePages } from '../fixtures';
import { annotationCount, pageText } from '../pdf/support';
import { makeDocState } from './fixture';

const MARKUP: Markup = {
  id: 'markup-1',
  kind: 'highlight',
  rect: { x: 72, y: 700, width: 200, height: 24 },
  color: '#f2c14e',
  opacity: 1,
  text: '',
  author: 'Bench',
  quads: [{ x1: 72, y1: 700, x2: 272, y2: 724 }],
};

const LAYER: BurnLayer = {
  id: 'burn-1',
  kind: 'text',
  pageId: 'page-0',
  rect: { x: 72, y: 700, width: 200, height: 40 },
  text: 'Approved',
  color: '#1b1f27',
  fontSize: 12,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: 'Bench',
};

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function markupsOf(state: SessionState): Markup[] {
  return (state.docs['doc-1']?.order ?? []).flatMap((entry) => entry.markups);
}

/** The document as it is written to a file. */
async function exportOf(state: SessionState): Promise<PDFDocument> {
  const doc = state.docs['doc-1'];
  if (!doc) throw new Error('The document is not open.');
  const source = await loadPdf(await threePages());
  const { bytes } = await exportPages({ ...doc, pdf: source });
  return loadPdf(bytes);
}

/** Every text the export carries. */
function textOf(doc: PDFDocument): string {
  return doc.getPages().map((_page, index) => pageText(doc, index)).join('\n');
}

/** The document with a markup, without it and with it back. */
function markupStates() {
  const marked = reducer(opened(), { type: 'doc/markup/add', pageId: 'page-0', markup: MARKUP });
  const removed = reducer(marked, { type: 'doc/markup/remove', id: MARKUP.id });
  const undone = reducer(removed, { type: 'doc/undo' });
  return { marked, removed, undone };
}

/** The document with a burned layer, without it and with it back. */
function layerStates() {
  const burned = reducer(opened(), { type: 'doc/burn/add', layer: LAYER });
  const removed = reducer(burned, { type: 'doc/burn/remove', id: LAYER.id });
  const undone = reducer(removed, { type: 'doc/undo' });
  return { burned, removed, undone };
}

describe('the undo model', () => {
  it('AT-M08 takes a markup off the page and brings it back with one undo', async () => {
    const states = markupStates();
    const markedFile = await exportOf(states.marked);
    const removedFile = await exportOf(states.removed);
    const undoneFile = await exportOf(states.undone);

    expect(markupsOf(states.marked)).toHaveLength(1);
    expect(markupsOf(states.removed)).toHaveLength(0);
    expect(markupsOf(states.undone)).toHaveLength(1);
    expect(markupsOf(states.undone)[0]?.id).toBe(MARKUP.id);

    // The file the user writes carries the same markup as the page.
    expect(annotationCount(markedFile, 0)).toBe(1);
    expect(annotationCount(removedFile, 0)).toBe(0);
    expect(annotationCount(undoneFile, 0)).toBe(1);
  });

  it('AT-B07 takes a burned layer off the export and brings it back with one undo', async () => {
    const states = layerStates();
    const burnedFile = await exportOf(states.burned);
    const removedFile = await exportOf(states.removed);
    const undoneFile = await exportOf(states.undone);

    expect(textOf(burnedFile)).toContain('Approved');
    expect(textOf(removedFile)).not.toContain('Approved');
    expect(textOf(undoneFile)).toContain('Approved');
  });
});
