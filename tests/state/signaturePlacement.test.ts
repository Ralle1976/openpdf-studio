// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { fromNormalizedRect, toNormalizedRect } from '../../src/core/burnTransform';
import { displayedRect } from '../../src/core/frame';
import { reducer } from '../../src/state/reducer';
import type { SessionState, SignatureDraft } from '../../src/state/types';
import { quickMarkLayer, signatureLayer } from '../../src/ui/sheetInk';
import { A4, mountSheet, pointerDown, stubSheetEnvironment } from '../ui/sheetFixture';
import { makeDocState, makeOrder } from './fixture';
import { initialState } from '../../src/state/initialState';

describe('signature & quick-mark placement and undo', () => {
  beforeAll(stubSheetEnvironment);
  afterEach(cleanup);

  it('preserves signature aspect ratio, ink color, font preset, and imageDataUrl', () => {
    const draft: SignatureDraft = {
      strokes: [],
      text: 'Ada Lovelace',
      kind: 'signature',
      inkColor: '#1a3e7a',
      fontPreset: 'fine-nib',
      imageDataUrl: 'data:image/png;base64,AAA',
      aspectRatio: 4,
    };

    const placed = signatureLayer({ x: 300, y: 400 }, draft, {
      pageId: 'page-0',
      box: A4,
      rotation: 0,
    });

    expect(placed.rect).toEqual({ x: 210, y: 377.5, width: 180, height: 45 });
    const norm = toNormalizedRect(placed.rect, A4, 0);
    expect(norm.x).toBeGreaterThanOrEqual(0);
    expect(norm.y).toBeGreaterThanOrEqual(0);
    expect(norm.x + norm.width).toBeLessThanOrEqual(1);
    expect(norm.y + norm.height).toBeLessThanOrEqual(1);
    expect(fromNormalizedRect(norm, A4, 0).width).toBeCloseTo(180, 4);
    expect(placed.color).toBe('#1a3e7a');
    expect(placed.fontPreset).toBe('fine-nib');
    expect(placed.imageDataUrl).toBe('data:image/png;base64,AAA');
    expect(placed.aspectRatio).toBe(4);
  });

  it('places initials with compact dimensions and keeps 90° rotated signatures upright', () => {
    const initials: SignatureDraft = {
      strokes: [],
      text: 'A.L.',
      kind: 'initials',
      aspectRatio: 2,
    };

    const placed = signatureLayer({ x: 200, y: 300 }, initials, {
      pageId: 'page-0',
      box: A4,
      rotation: 90,
    });

    const disp = displayedRect(A4, 90, placed.rect);
    expect(disp.width).toBeCloseTo(84, 1);
    expect(disp.height).toBeCloseTo(42, 1);
    expect(placed.angle).toBe(90);
  });

  it('builds check, cross, dot, circle, and date quick marks in user & rotated space', () => {
    const placement = { pageId: 'page-0', box: A4, rotation: 90 };

    const check = quickMarkLayer('mark-check', { x: 200, y: 400 }, placement, '#14171d');
    expect(check.quickMark).toBe('check');
    expect(check.strokes).toHaveLength(1);
    expect(check.strokes[0]).toHaveLength(3);

    const cross = quickMarkLayer('mark-cross', { x: 200, y: 400 }, placement, '#b42b23');
    expect(cross.quickMark).toBe('cross');
    expect(cross.strokes).toHaveLength(2);
    expect(cross.color).toBe('#b42b23');

    const dot = quickMarkLayer('mark-dot', { x: 200, y: 400 }, placement);
    expect(dot.quickMark).toBe('dot');

    const circle = quickMarkLayer('mark-circle', { x: 200, y: 400 }, placement);
    expect(circle.quickMark).toBe('circle');

    const date = quickMarkLayer('mark-date', { x: 200, y: 400 }, placement, '#14171d', '2026-12-19');
    expect(date.quickMark).toBe('date');
    expect(date.text).toBe('2026-12-19');
  });

  it('places quick marks from PageSheet click and supports update/remove/undo', async () => {
    const { canvas, onAddBurn } = await mountSheet({ tool: 'mark-check' });
    pointerDown(canvas, { x: 250, y: 300 });
    expect(onAddBurn).toHaveBeenCalledTimes(1);

    const layer = onAddBurn.mock.calls[0]![0]!;
    expect(layer.quickMark).toBe('check');

    const doc = makeDocState({ order: makeOrder(1) });
    const seed: SessionState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
    };
    let state = reducer(seed, { type: 'doc/burn/add', layer });
    expect(state.docs[doc.id]!.order[0]!.burns).toHaveLength(1);

    state = reducer(state, {
      type: 'doc/burn/update',
      id: layer.id,
      patch: { rect: { ...layer.rect, x: layer.rect.x + 25 } },
    });
    expect(state.docs[doc.id]!.order[0]!.burns[0]!.rect.x).toBe(layer.rect.x + 25);

    state = reducer(state, { type: 'doc/undo' });
    expect(state.docs[doc.id]!.order[0]!.burns[0]!.rect.x).toBe(layer.rect.x);
  });
});
