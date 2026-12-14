// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SignaturePad } from '../../src/ui/SignaturePad';

const noop = (): void => undefined;

const sheet = (): HTMLCanvasElement =>
  screen.getByRole('img', { name: 'Signature pad' }) as HTMLCanvasElement;

/**
 * A sheet that the layout narrowed to `rendered` pixels.
 *
 * jsdom lays nothing out, so the test tells the pad what the layout decided.
 * The context is a stub: an empty sheet is only cleared and scaled.
 */
function sheetOf(rendered: number): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: rendered } as DOMRect);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform: vi.fn(),
    clearRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the signature pad', () => {
  it('AT-U56 paints in the width the layout gave a narrow sheet', () => {
    sheetOf(282);
    render(<SignaturePad strokes={[]} onChange={noop} />);

    const canvas = sheet();
    expect(canvas.width).toBe(282);
    expect(canvas.height).toBe(180);
  });

  it('AT-U56 keeps its width where the layout does not narrow it', () => {
    sheetOf(520);
    render(<SignaturePad strokes={[]} onChange={noop} />);

    expect(sheet().width).toBe(520);
  });
});
