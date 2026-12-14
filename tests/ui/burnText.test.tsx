// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { PageViewport } from 'pdfjs-dist';

import type { BurnLayer } from '../../src/core/types';
import { BurnText } from '../../src/ui/BurnText';
import { familyStack } from '../../src/ui/measure';

afterEach(cleanup);

/**
 * A watermark of the page: the kind whose words stand on the whole sheet, the
 * way a proof draws a watermark and a reader finds one.
 */
const WATERMARK: BurnLayer = {
  id: 'wm-1',
  kind: 'watermark',
  pageId: 'page-0',
  rect: { x: 100, y: 400, width: 200, height: 30 },
  text: 'CONFIDENTIAL',
  color: '#1b1f27',
  fontSize: 48,
  opacity: 0.4,
  angle: 45,
  strokes: [],
  author: 'the proof of the wrap',
};

/** The viewport pdf.js hands over for an unturned sheet, the place of a reader. */
const VIEWPORT = {
  scale: 1,
  width: 595,
  height: 842,
  convertToViewportPoint: (x: number, y: number): number[] => [x, 842 - y],
} as unknown as PageViewport;

describe('the words of a burned layer', () => {
  it('draws the family the measure asked of, not the face of the interface', () => {
    // The ink is measured with the sans of the standard fonts — the family the
    // export writes — so the drawing stands in it too: a family of the
    // interface shares no widths with it, and a watermark centred on a width
    // it does not stand at would lean to one side of the page.
    const { container } = render(
      <BurnText layer={WATERMARK} box={{ x: 0, y: 0, width: 595, height: 842 }} rotation={0} scale={1} viewport={VIEWPORT} />,
    );
    const word = container.querySelector('.burn__text') as SVGTextElement | null;
    expect(word).not.toBeNull();
    expect(word?.getAttribute('style')).toContain(familyStack('sans'));
  });
});
