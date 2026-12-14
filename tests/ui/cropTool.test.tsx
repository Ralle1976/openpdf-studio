// @vitest-environment jsdom
/**
 * The crop tool on the sheet (§4.24).
 *
 * The drag of the hand is narrowed to the sheet of the source, and the veil
 * over the written-away part of the page shows what the file will keep.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { DRAGGED, FROM, TO, drag, mountSheet, stubSheetEnvironment } from './sheetFixture';

describe('the crop tool', () => {
  beforeAll(stubSheetEnvironment);
  afterEach(cleanup);

  it('AT-U158 hands the rectangle of the drag over as the crop of the page', async () => {
    const { canvas, capture, onCrop, onAddMarkup, onAddBurn } = await mountSheet({ tool: 'crop' });

    drag(canvas, FROM, TO);

    expect(capture).toHaveBeenCalledOnce();
    expect(onCrop).toHaveBeenCalledExactlyOnceWith('page-0', DRAGGED);
    // A crop is neither ink nor a markup: nothing else is written.
    expect(onAddMarkup).not.toHaveBeenCalled();
    expect(onAddBurn).not.toHaveBeenCalled();
  });

  it('AT-U158 leaves the crop alone when the pointer only clicks', async () => {
    const { canvas, onCrop } = await mountSheet({ tool: 'crop' });

    drag(canvas, FROM, { x: FROM.x + 2, y: FROM.y + 2 });

    expect(onCrop).not.toHaveBeenCalled();
  });

  it('AT-U159 veils the part of the sheet the written file does not keep', async () => {
    const crop = { x: 72, y: 120, width: 300, height: 400 };
    const { container } = await mountSheet({ crop });

    // The four sides outside the box and the frame the file keeps.
    expect(container.querySelectorAll('.crop-veil')).toHaveLength(4);
    expect(container.querySelector('.crop-frame')).toBeTruthy();
  });

  it('AT-U159 veils nothing on a page that keeps its whole sheet', async () => {
    const { container } = await mountSheet();

    expect(container.querySelector('.crop-veil')).toBeNull();
    expect(container.querySelector('.crop-frame')).toBeNull();
  });
});
