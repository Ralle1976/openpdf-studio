// @vitest-environment jsdom
/**
 * The ink of a signature layer on the sheet (#154): a stroke counts only when
 * it carries a point, so the sheet shows what the export writes.
 */
import { cleanup, render } from '@testing-library/react';
import type { PageViewport } from 'pdfjs-dist';
import { afterEach, describe, expect, it } from 'vitest';

import type { PageBox } from '../../src/core/frame';
import type { BurnLayer } from '../../src/core/types';
import { BurnShape } from '../../src/ui/BurnShape';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };
const viewport = {
  scale: 1,
  width: A4.width,
  height: A4.height,
  convertToViewportPoint: (x: number, y: number): number[] => [x, A4.height - y],
} as unknown as PageViewport;

const layer = (patch: Partial<BurnLayer>): BurnLayer => ({
  id: 'sig-1',
  kind: 'signature',
  pageId: 'p0',
  rect: { x: 80, y: 600, width: 160, height: 50 },
  text: '',
  color: '#14171d',
  fontSize: 16,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: 'Studio',
  ...patch,
});

function shapeOf(burn: BurnLayer): SVGSVGElement {
  const { container } = render(
    <svg>
      <BurnShape layer={burn} box={A4} rotation={0} scale={1} selected={false} viewport={viewport} />
    </svg>,
  );
  return container.querySelector('svg')!;
}

describe('AT-T69: the sheet draws a signature layer whose strokes are empty lines like one without strokes', () => {
  afterEach(cleanup);

  it('shows the text of the layer, and no path', () => {
    const shape = shapeOf(layer({ strokes: [[]], text: 'Dr. Ada Lovelace' }));

    expect(shape.textContent).toContain('Dr. Ada Lovelace');
    expect(shape.querySelector('path')).toBeNull();
  });

  it('still draws the path of a stroke that carries a point', () => {
    const shape = shapeOf(layer({ strokes: [[{ x: 100, y: 620 }]] }));

    expect(shape.querySelector('path')).not.toBeNull();
  });
});
