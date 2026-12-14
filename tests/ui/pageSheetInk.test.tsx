// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { SignatureDraft } from '../../src/state/types';
import { A4, DRAGGED, FROM, TO, drag, layer, mountSheet, pointerDown, pointerMove, pointerUp, stubSheetEnvironment } from './sheetFixture';

describe('the ink of the page sheet', () => {
  beforeAll(stubSheetEnvironment);
  afterEach(cleanup);

  it('burns the text of the inspector where the drag ends', async () => {
    const { canvas, onAddBurn } = await mountSheet({ tool: 'text' });

    drag(canvas, FROM, TO);

    expect(onAddBurn).toHaveBeenCalledExactlyOnceWith(layer('text', { rect: DRAGGED }));
  });

  it('AT-B03 burns a redaction in black, whatever the colour of the inspector', async () => {
    const { canvas, onAddBurn } = await mountSheet({ tool: 'redaction' });

    drag(canvas, FROM, TO);

    expect(onAddBurn).toHaveBeenCalledExactlyOnceWith(
      layer('redaction', { rect: DRAGGED, color: '#000000' }),
    );
  });

  it('AT-B08 lets one click with the watermark tool cover the whole sheet', async () => {
    const { canvas, capture, onAddBurn } = await mountSheet({ tool: 'watermark' });

    pointerDown(canvas, FROM);

    expect(onAddBurn).toHaveBeenCalledExactlyOnceWith(
      layer('watermark', { rect: A4, fontSize: 36, opacity: 0.35, angle: 45 }),
    );
    expect(capture).not.toHaveBeenCalled();

    // The watermark is placed at once: moving or releasing the pointer adds nothing.
    pointerMove(canvas, TO);
    pointerUp(canvas, TO);
    expect(onAddBurn).toHaveBeenCalledTimes(1);
  });

  it('AT-B04 places the signature centred on the click, its strokes stretched to the sheet', async () => {
    const signature: SignatureDraft = { strokes: [[{ x: 0, y: 0 }, { x: 1, y: 1 }]], text: 'Signed' };
    const { canvas, capture, onAddBurn } = await mountSheet({ tool: 'signature', signature });

    pointerDown(canvas, { x: 300, y: 400 });

    expect(onAddBurn).toHaveBeenCalledExactlyOnceWith(
      layer('signature', {
        rect: { x: 210, y: 412, width: 180, height: 60 },
        text: 'Signed',
        color: '#14171d',
        fontSize: 24,
        strokes: [[{ x: 210, y: 412 }, { x: 390, y: 472 }]],
      }),
    );
    expect(capture).not.toHaveBeenCalled();
  });

  it('places nothing when the signature tool has no signature to place', async () => {
    const { canvas, capture, onAddBurn } = await mountSheet({ tool: 'signature' });

    drag(canvas, FROM, TO);

    expect(onAddBurn).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });
});
