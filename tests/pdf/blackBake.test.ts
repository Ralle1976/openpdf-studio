import { describe, expect, it } from 'vitest';

import { inkInBlack, regionsOfCopiedPage, regionsOfPicturePage } from '../../src/pdf/bakePlan';
import { makeBurn } from './support';

const CROP = { x: 0, y: 0, width: 300, height: 300 };
const BOX = { x: 0, y: 0, width: 300, height: 300 };

describe('the black-ink-only bake', () => {
  it('AT-L02 converts coloured ink to black without making translucent ink opaque', () => {
    const coloured = makeBurn({ color: '#d12f2f', opacity: 1 });
    const translucent = makeBurn({ id: 'water', kind: 'watermark', color: '#336699', opacity: 0.35 });

    const result = inkInBlack([coloured, translucent]);

    expect(result.burns.map((burn) => burn.color)).toEqual(['#000000', '#000000']);
    expect(result.burns[1]!.opacity).toBe(0.35);
    expect(result.translucent).toBe(1);
  });

  it('AT-L01 excludes translucent pen strokes from the all-black sample', () => {
    const signature = makeBurn({
      id: 'signature',
      kind: 'signature',
      opacity: 0.5,
      strokes: [
        [
          { x: 30, y: 30 },
          { x: 60, y: 60 },
        ],
      ],
    });

    expect(regionsOfCopiedPage([signature], CROP).strokes).toEqual([]);
  });

  it('AT-L05 hands the proof the picture of a signature the file carries, and nothing for one it lost', () => {
    const original = 'data:image/png;base64,AAA=';
    const written = new Map([[original, 'data:image/png;base64,BBB=']]);
    const carried = makeBurn({ id: 'carried', kind: 'signature', imageDataUrl: original });
    const samePictureAgain = makeBurn({ id: 'again', kind: 'signature', imageDataUrl: original });
    const lost = makeBurn({ id: 'lost', kind: 'signature', imageDataUrl: 'data:image/webp;base64,CCC=' });
    const ink = [carried, samePictureAgain, lost];

    // Each picture once, and only the one the file carries.
    expect(regionsOfCopiedPage(ink, CROP, written).pictures).toEqual(['data:image/png;base64,BBB=']);
    expect(regionsOfPicturePage(ink, BOX, 0, CROP, written).pictures).toEqual([
      'data:image/png;base64,BBB=',
    ]);
    expect(regionsOfCopiedPage([lost], CROP, written).pictures).toEqual([]);
  });
});
