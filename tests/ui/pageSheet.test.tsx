// @vitest-environment jsdom
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { TextSpan } from '../../src/core/types';
import {
  DRAGGED,
  DRAGGED_QUAD,
  FROM,
  POINTER,
  TO,
  drag,
  mountSheet,
  pointerDown,
  pointerMove,
  pointerUp,
  rubberBand,
  stubSheetEnvironment,
} from './sheetFixture';

describe('the page sheet', () => {
  beforeAll(stubSheetEnvironment);
  afterEach(cleanup);

  it('activates its page as soon as the pointer goes down, with no tool armed', async () => {
    const { canvas, capture, onActivate, onAddMarkup, onAddBurn } = await mountSheet({ page: 1 });

    drag(canvas, FROM, TO);

    expect(onActivate).toHaveBeenCalledExactlyOnceWith(1);
    expect(capture).not.toHaveBeenCalled();
    expect(onAddMarkup).not.toHaveBeenCalled();
    expect(onAddBurn).not.toHaveBeenCalled();
  });

  it('AT-E05 shows a placeholder for a page the viewer cannot show', async () => {
    const { container } = await mountSheet({ broken: true });

    // The paper stands empty and says why: the file is damaged, not the bench.
    expect(container.querySelector('.sheet__unavailable')?.textContent).toBe('page unavailable');
  });

  it('AT-M01 leaves nothing behind when the pointer only clicks', async () => {
    const { canvas, onAddMarkup, onAddBurn } = await mountSheet({ tool: 'box' });

    drag(canvas, FROM, { x: 102, y: 201 });

    expect(onAddMarkup).not.toHaveBeenCalled();
    expect(onAddBurn).not.toHaveBeenCalled();
  });

  it('AT-M02 turns a drag with the box tool into a single markup', async () => {
    const { canvas, capture, onAddMarkup } = await mountSheet({ tool: 'box' });

    // Drawn from the bottom-right corner, so the rectangle has to be normalised.
    drag(canvas, TO, FROM);

    expect(capture).toHaveBeenCalledExactlyOnceWith(POINTER);
    await waitFor(() =>
      expect(onAddMarkup).toHaveBeenCalledExactlyOnceWith('page-0', 'box', DRAGGED, [DRAGGED_QUAD]),
    );
  });

  it('AT-M09 measures the threshold of a drag in pixels, not in the points of the page', async () => {
    const { canvas, onAddMarkup } = await mountSheet({ tool: 'box', scale: 2 });

    // A drag of five pixels at 200 % is two and a half points on the page:
    // measured in points it would fall under the threshold, but the drag the
    // user made is measured in the pixels of the sheet (§3.2.3).
    drag(canvas, FROM, { x: FROM.x + 5, y: FROM.y + 3 });
    await waitFor(() => expect(onAddMarkup).toHaveBeenCalledTimes(1));

    // And a drag of three pixels stays a click at this zoom as well.
    drag(canvas, FROM, { x: FROM.x + 3, y: FROM.y + 3 });
    await waitFor(() => expect(onAddMarkup).toHaveBeenCalledTimes(1));
  });

  it('AT-M06 keeps the drag in the user space of the page, whatever the zoom', async () => {
    const { canvas, container, onAddMarkup } = await mountSheet({ tool: 'box', scale: 2 });

    pointerDown(canvas, FROM);
    pointerMove(canvas, TO);
    // The rubber band follows the pointer in pixels; the markup is stored in points.
    expect(rubberBand(container)).toEqual({ x: 100, y: 200, width: 100, height: 60 });
    pointerUp(canvas, TO);

    await waitFor(() =>
      expect(onAddMarkup).toHaveBeenCalledExactlyOnceWith(
        'page-0',
        'box',
        { x: 50, y: 712, width: 50, height: 30 },
        [{ x1: 50, y1: 712, x2: 100, y2: 742 }],
      ),
    );
    expect(rubberBand(container)).toBeNull();
  });

  it('drops a drag that the pointer cancels', async () => {
    const { canvas, container, onAddBurn } = await mountSheet({ tool: 'text' });

    pointerDown(canvas, FROM);
    pointerMove(canvas, TO);
    expect(rubberBand(container)).toEqual({ x: 100, y: 200, width: 100, height: 60 });

    fireEvent.pointerCancel(canvas, { pointerId: POINTER });
    expect(rubberBand(container)).toBeNull();

    pointerUp(canvas, TO);
    expect(onAddBurn).not.toHaveBeenCalled();
  });

  it('AT-M03 underlines one quad per line the drag crosses', async () => {
    const lines: TextSpan[] = [
      { str: 'First line', x: 72, y: 760, width: 200, height: 12 },
      { str: 'Second line', x: 72, y: 740, width: 200, height: 12 },
    ];
    const { canvas, onAddMarkup } = await mountSheet({ tool: 'underline', lines });

    // From above the first line to below the second, over a slice of their width.
    drag(canvas, { x: 100, y: 62 }, { x: 150, y: 112 });

    await waitFor(() =>
      expect(onAddMarkup).toHaveBeenCalledExactlyOnceWith(
        'page-0',
        'underline',
        { x: 100, y: 730, width: 50, height: 50 },
        [
          { x1: 100, y1: 760, x2: 150, y2: 772 },
          { x1: 100, y1: 740, x2: 150, y2: 752 },
        ],
      ),
    );
  });

  it('AT-M05 stores an underline as a highlight on a page without a text layer', async () => {
    const { canvas, onAddMarkup } = await mountSheet({ tool: 'underline' });

    drag(canvas, FROM, TO);

    await waitFor(() =>
      expect(onAddMarkup).toHaveBeenCalledExactlyOnceWith('page-0', 'highlight', DRAGGED, [DRAGGED_QUAD]),
    );
  });
});
