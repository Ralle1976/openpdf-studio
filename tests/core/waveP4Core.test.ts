import { describe, expect, it } from 'vitest';

import { arrowHeadVertices, drawingBounds, segmentLengthPoints } from '../../src/core/drawing';
import {
  DEFAULT_HEADER_FOOTER,
  headerFooterTargetPages,
  normalizeHeaderFooter,
  resolveHeaderFooterTokens,
} from '../../src/core/headerFooter';
import { formatMeasuredDistance } from '../../src/core/measure';
import {
  addOutlineEntry,
  deleteOutlineEntry,
  indentOutlineEntry,
  moveOutlineEntry,
  outdentOutlineEntry,
  renameOutlineEntry,
} from '../../src/core/outlineEdit';
import {
  equalChunkParts,
  fitImageToPage,
  resolveInsertPageSize,
  reversePageOrder,
} from '../../src/core/pageOps';
import { buildZipArchive } from '../../src/core/zipStore';
import { spansToLines } from '../../src/pdf/extractText';
import { makeOrder } from '../state/fixture';

describe('Wave P4 pure core modules', () => {
  it('AT-Q01 plans page insert dimensions, fits images, reverses order, splits equal chunks and builds ZIP archives', () => {
    expect(resolveInsertPageSize('match', { width: 500, height: 700 })).toEqual({ width: 500, height: 700 });
    expect(resolveInsertPageSize('letter')).toEqual({ width: 612, height: 792 });

    const fit = fitImageToPage(800, 400, 595.28, 841.89, 24);
    expect(fit.width / fit.height).toBeCloseTo(2, 2);
    expect(fit.x).toBeGreaterThanOrEqual(23.9);

    const order = makeOrder(4);
    order[2]!.deleted = true;
    const rev = reversePageOrder(order, 0);
    expect(rev.order.map((e) => e.sourceIndex)).toEqual([3, 1, 2, 0]);
    expect(rev.active).toBe(3);

    expect(equalChunkParts(7, 3)).toEqual({
      parts: [
        { from: 1, to: 3 },
        { from: 4, to: 6 },
        { from: 7, to: 7 },
      ],
      error: null,
    });
    expect(equalChunkParts(5, 0).error).toBe('invalid-chunk');

    const zip = buildZipArchive([
      { name: 'a.txt', bytes: new TextEncoder().encode('alpha') },
      { name: 'b.txt', bytes: new TextEncoder().encode('beta') },
    ]);
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip.byteLength).toBeGreaterThan(80);
  });

  it('AT-Q02 substitutes 6-slot Header & Footer tokens and clamps ranges safely', () => {
    const resolved = resolveHeaderFooterTokens('<<Filename>> · Page <<Page>>/<<Total>> · <<Date>>', {
      page: 2,
      total: 5,
      date: '2026-12-14',
      filename: 'contract.pdf',
    });
    expect(resolved).toBe('contract.pdf · Page 2/5 · 2026-12-14');

    const norm = normalizeHeaderFooter({ ...DEFAULT_HEADER_FOOTER, fontSize: 200, marginX: -4 });
    expect(norm.fontSize).toBe(36);
    expect(norm.marginX).toBe(8);

    expect(headerFooterTargetPages('', 3).pages).toEqual([1, 2, 3]);
    expect(headerFooterTargetPages('2-3', 4).pages).toEqual([2, 3]);
  });

  it('AT-Q03 adds, renames, indents, outdents, moves and deletes bookmark nodes', () => {
    const first = addOutlineEntry([], 'Chapter 1', 0).entries;
    const second = addOutlineEntry(first, 'Chapter 2', 1).entries;
    expect(second).toHaveLength(2);

    const nested = indentOutlineEntry(second, second[1]!.id);
    expect(nested).toHaveLength(1);
    expect(nested[0]!.children).toHaveLength(1);
    expect(nested[0]!.children[0]!.title).toBe('Chapter 2');

    const promoted = outdentOutlineEntry(nested, nested[0]!.children[0]!.id);
    expect(promoted).toHaveLength(2);

    const moved = moveOutlineEntry(promoted, promoted[1]!.id, 'up');
    expect(moved[0]!.title).toBe('Chapter 2');

    const renamed = renameOutlineEntry(moved, moved[0]!.id, 'Executive Summary');
    expect(renamed[0]!.title).toBe('Executive Summary');

    const removed = deleteOutlineEntry(renamed, renamed[0]!.id);
    expect(removed).toHaveLength(1);
  });

  it('AT-Q04 calculates drawing geometry and calibrated distance scales accurately', () => {
    const pts = arrowHeadVertices({ x: 0, y: 0 }, { x: 100, y: 0 }, 2);
    expect(pts).not.toBeNull();
    expect(pts![1]).toEqual({ x: 100, y: 0 });
    expect(drawingBounds({ x: 40, y: 80 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 60,
    });
    expect(segmentLengthPoints({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);

    const oneInch = formatMeasuredDistance({ x: 0, y: 0 }, { x: 72, y: 0 }, 'mm', 1);
    expect(oneInch.value).toBeCloseTo(25.4, 2);
    expect(oneInch.text).toBe('25.4 mm');

    const arch = formatMeasuredDistance({ x: 0, y: 0 }, { x: 28.3464567, y: 0 }, 'm', 100);
    expect(arch.value).toBeCloseTo(1, 2);
    expect(arch.text).toBe('1.00 m');
  });

  it('AT-Q05 reconstructs ordered lines from PDF text spans', () => {
    const lines = spansToLines([
      { str: 'World', x: 90, y: 700, width: 30, height: 12 },
      { str: 'Hello', x: 50, y: 700, width: 30, height: 12 },
      { str: 'Second line', x: 50, y: 680, width: 60, height: 12 },
    ]);
    expect(lines).toEqual(['Hello World', 'Second line']);
  });
});
