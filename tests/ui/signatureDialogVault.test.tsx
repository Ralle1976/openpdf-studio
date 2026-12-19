// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SignaturePayload } from '../../src/core/signatureVault';
import { createSignatureVaultStore } from '../../src/state/signatureVaultStore';
import type { VaultStorage } from '../../src/state/signatureVaultStore';
import { SignatureDialog } from '../../src/ui/SignatureDialog';

function memoryStorage(): VaultStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function stubCanvasForDrawing() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 520,
    height: 180,
    right: 520,
    bottom: 180,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);

  const mockData = new Uint8ClampedArray(1040 * 360 * 4);
  // Paint a small dark ink block so rasterizer finds ink bounds
  for (let y = 80; y < 100; y += 1) {
    for (let x = 100; x < 300; x += 1) {
      const idx = (y * 1040 + x) * 4;
      mockData[idx] = 20;
      mockData[idx + 1] = 23;
      mockData[idx + 2] = 29;
      mockData[idx + 3] = 255;
    }
  }

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    stroke: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    measureText: () => ({ width: 180 }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).map((_, idx) => (idx % 4 === 3 ? 255 : idx % 40 < 4 ? 20 : 255)),
      width: w,
      height: h,
    }),
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: vi.fn(),
  } as unknown as CanvasRenderingContext2D);

  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,MOCKPNG');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SignatureDialog 3-mode creator & vault', () => {
  it('keeps Draw focus-first, .sigpad__canvas selector, and saves drawn Bézier signature to vault', () => {
    stubCanvasForDrawing();
    const store = createSignatureVaultStore(memoryStorage());
    const onPlace = vi.fn();

    render(<SignatureDialog onClose={vi.fn()} onPlace={onPlace} vaultStore={store} />);

    // AT-U52: Draw remains first focused control
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Draw' }));

    const canvas = screen.getByRole('img', { name: 'Signature pad' });
    expect(canvas.classList.contains('sigpad__canvas')).toBe(true);

    // Draw a 3-point curve, test thickness + undo
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 50, clientY: 90 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 160, clientY: 40 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 280, clientY: 110 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    // Second stroke, then Undo last stroke
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 80, clientY: 120 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo last stroke' }));

    // Switch kind to Initials and pick Deep teal ink
    fireEvent.click(screen.getByRole('button', { name: 'Initials' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deep teal' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Signature label' }), {
      target: { value: 'T.S. Initials' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Place the signature' }));

    expect(onPlace).toHaveBeenCalledTimes(1);
    const payload = onPlace.mock.calls[0]![0] as SignaturePayload;
    expect(payload.mode).toBe('draw');
    expect(payload.kind).toBe('initials');
    expect(payload.inkColor).toBe('#0b5d55');
    expect(payload.strokeWidth).toBe(3.8);
    expect(payload.strokes).toHaveLength(1);
    expect(payload.svgPath).toContain('Q ');
    expect(payload.imageDataUrl).toBe('data:image/png;base64,MOCKPNG');
    expect(store.getState().items).toHaveLength(1);
    expect(store.getState().items[0]!.name).toBe('T.S. Initials');
  });

  it('renders calligraphic typed presets and places selected style', () => {
    stubCanvasForDrawing();
    const store = createSignatureVaultStore(memoryStorage());
    const onPlace = vi.fn();

    render(<SignatureDialog onClose={vi.fn()} onPlace={onPlace} vaultStore={store} />);

    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Typed signature' }), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Fine nib/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Fountain blue' }));

    fireEvent.click(screen.getByRole('button', { name: 'Place the signature' }));

    expect(onPlace).toHaveBeenCalledTimes(1);
    const payload = onPlace.mock.calls[0]![0] as SignaturePayload;
    expect(payload.mode).toBe('type');
    expect(payload.text).toBe('Ada Lovelace');
    expect(payload.fontPreset).toBe('fine-nib');
    expect(payload.inkColor).toBe('#1a3e7a');
    expect(store.getState().items[0]!.fontPreset).toBe('fine-nib');
  });

  it('rejects unsupported uploads and cleans white paper background from PNG uploads', async () => {
    stubCanvasForDrawing();
    const store = createSignatureVaultStore(memoryStorage());
    const onPlace = vi.fn();

    // Stub global Image + URL objectURL so jsdom decodes the PNG upload deterministically
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:sig-test');
    URL.revokeObjectURL = vi.fn();

    class FakeImage {
      naturalWidth = 40;
      naturalHeight = 20;
      width = 40;
      height = 20;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);

    try {
      render(<SignatureDialog onClose={vi.fn()} onPlace={onPlace} vaultStore={store} />);
      fireEvent.click(screen.getByRole('button', { name: 'Image' }));

      const fileInput = screen.getByLabelText('Upload signature image') as HTMLInputElement;

      // Unsupported file type shows clear alert
      const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
      fireEvent.change(fileInput, { target: { files: [badFile] } });
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe(
          'Only PNG, JPG, WebP or SVG images are supported.',
        );
      });

      // Valid PNG upload cleans paper background and enables Place signature
      const goodFile = new File([new Uint8Array([137, 80, 78, 71])], 'scan.png', {
        type: 'image/png',
      });
      fireEvent.change(fileInput, { target: { files: [goodFile] } });

      await waitFor(() => {
        expect(screen.getByAltText('Original signature preview')).toBeTruthy();
        expect(screen.getByAltText('Cleaned signature preview')).toBeTruthy();
      });

      const slider = screen.getByRole('slider', { name: 'Paper sensitivity' }) as HTMLInputElement;
      fireEvent.change(slider, { target: { value: '60' } });
      await waitFor(() => {
        expect(screen.getByAltText('Cleaned signature preview')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Place the signature' }));
      expect(onPlace).toHaveBeenCalledTimes(1);
      const payload = onPlace.mock.calls[0]![0] as SignaturePayload;
      expect(payload.mode).toBe('image');
      expect(payload.imageDataUrl).toBe('data:image/png;base64,MOCKPNG');
      expect(store.getState().items[0]!.name).toBe('scan');
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      vi.unstubAllGlobals();
    }
  });

  it('lists saved vault items and supports use, default toggle, rename, and delete', () => {
    const store = createSignatureVaultStore(memoryStorage());
    store.save({
      id: 'sig-a',
      name: 'First Sig',
      kind: 'signature',
      mode: 'type',
      text: 'First Sig',
      isDefault: true,
    });
    store.save({
      id: 'sig-b',
      name: 'Second Sig',
      kind: 'signature',
      mode: 'type',
      text: 'Second Sig',
      isDefault: false,
    });
    const onPlace = vi.fn();

    render(<SignatureDialog onClose={vi.fn()} onPlace={onPlace} vaultStore={store} />);

    // Set Second Sig as default
    fireEvent.click(screen.getByRole('button', { name: 'Set Second Sig as default' }));
    expect(store.getState().items.find((x) => x.id === 'sig-b')?.isDefault).toBe(true);

    // Rename First Sig
    fireEvent.click(screen.getByRole('button', { name: 'Rename First Sig' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'New name for First Sig' }), {
      target: { value: 'Board Signature' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(store.getState().items.find((x) => x.id === 'sig-a')?.name).toBe('Board Signature');

    // Use Board Signature directly from vault
    fireEvent.click(screen.getByRole('button', { name: 'Use Board Signature' }));
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect((onPlace.mock.calls[0]![0] as SignaturePayload).vaultId).toBe('sig-a');

    // Delete Second Sig
    fireEvent.click(screen.getByRole('button', { name: 'Delete Second Sig' }));
    expect(store.getState().items).toHaveLength(1);
  });
});
