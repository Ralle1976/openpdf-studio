// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PageViewport } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PageBox } from '../../src/core/frame';
import type { BurnLayer } from '../../src/core/types';
import { PageBurnEditLayer } from '../../src/ui/PageBurnEditLayer';

afterEach(cleanup);

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function viewportAt(scale = 1): PageViewport {
  return {
    scale,
    width: A4.width * scale,
    height: A4.height * scale,
    convertToViewportPoint: (x: number, y: number): number[] => [x * scale, (A4.height - y) * scale],
  } as unknown as PageViewport;
}

const SIG: BurnLayer = {
  id: 'burn-sig-1',
  kind: 'signature',
  pageId: 'page-0',
  rect: { x: 100, y: 500, width: 180, height: 60 },
  text: 'Ada Lovelace',
  color: '#14171d',
  fontSize: 24,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: 'Studio',
  aspectRatio: 3,
};

describe('PageBurnEditLayer', () => {
  it('selects, moves, resizes, nudges, and deletes placed marks', () => {
    const onSelectBurn = vi.fn();
    const onUpdateBurn = vi.fn();
    const onRemoveBurn = vi.fn();

    const { rerender } = render(
      <PageBurnEditLayer
        burns={[SIG]}
        box={A4}
        rotation={0}
        viewport={viewportAt(1)}
        scale={1}
        selectedBurnId={null}
        onSelectBurn={onSelectBurn}
        onUpdateBurn={onUpdateBurn}
        onRemoveBurn={onRemoveBurn}
      />,
    );

    const box = screen.getByRole('button', { name: 'Signature Ada Lovelace' });
    fireEvent.pointerDown(box, { pointerId: 1, clientX: 150, clientY: 300 });
    expect(onSelectBurn).toHaveBeenCalledWith('burn-sig-1');

    // Drag move by +40x, +20y (screen Y down = user Y down)
    fireEvent.pointerMove(box, { pointerId: 1, clientX: 190, clientY: 320 });
    fireEvent.pointerUp(box, { pointerId: 1, clientX: 190, clientY: 320 });
    expect(onUpdateBurn).toHaveBeenCalledWith(
      'burn-sig-1',
      expect.objectContaining({
        rect: { x: 140, y: 480, width: 180, height: 60 },
      }),
    );

    // Rerender as selected so resize handles and delete button appear
    rerender(
      <PageBurnEditLayer
        burns={[SIG]}
        box={A4}
        rotation={0}
        viewport={viewportAt(1)}
        scale={1}
        selectedBurnId="burn-sig-1"
        onSelectBurn={onSelectBurn}
        onUpdateBurn={onUpdateBurn}
        onRemoveBurn={onRemoveBurn}
      />,
    );

    const seHandle = screen.getByRole('button', { name: 'Resize bottom-right corner' });
    fireEvent.pointerDown(seHandle, { pointerId: 2, clientX: 280, clientY: 342 });
    fireEvent.pointerMove(seHandle, { pointerId: 2, clientX: 340, clientY: 342 });
    fireEvent.pointerUp(seHandle, { pointerId: 2, clientX: 340, clientY: 342 });
    expect(onUpdateBurn).toHaveBeenLastCalledWith(
      'burn-sig-1',
      expect.objectContaining({
        rect: expect.objectContaining({ width: 240, height: 80 }),
      }),
    );

    // Keyboard nudge & Escape
    fireEvent.keyDown(screen.getByRole('button', { name: 'Signature Ada Lovelace' }), {
      key: 'ArrowRight',
    });
    expect(onUpdateBurn).toHaveBeenLastCalledWith(
      'burn-sig-1',
      expect.objectContaining({
        rect: { x: 102, y: 500, width: 180, height: 60 },
      }),
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Signature Ada Lovelace' }), {
      key: 'Delete',
    });
    expect(onRemoveBurn).toHaveBeenCalledWith('burn-sig-1');
    expect(onSelectBurn).toHaveBeenCalledWith(null);

    // Delete button click
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected mark' }));
    expect(onRemoveBurn).toHaveBeenCalledTimes(2);
  });

  it('ignores interactions when disabled by an active drawing/markup tool', () => {
    const onSelectBurn = vi.fn();
    render(
      <PageBurnEditLayer
        burns={[SIG]}
        box={A4}
        rotation={0}
        viewport={viewportAt(1)}
        scale={1}
        disabled
        selectedBurnId={null}
        onSelectBurn={onSelectBurn}
        onUpdateBurn={vi.fn()}
        onRemoveBurn={vi.fn()}
      />,
    );

    const box = screen.getByRole('button', { name: 'Signature Ada Lovelace', hidden: true });
    fireEvent.pointerDown(box, { pointerId: 1, clientX: 150, clientY: 300 });
    expect(onSelectBurn).not.toHaveBeenCalled();
  });
});
