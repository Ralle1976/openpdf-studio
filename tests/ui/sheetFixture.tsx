import { fireEvent, render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { expect, vi } from 'vitest';

import type { BurnLayer, Point, Rect, TextSpan, Tool } from '../../src/core/types';
import { railPages } from '../../src/state/selectors';
import type { SignatureDraft } from '../../src/state/types';
import { PageSheet } from '../../src/ui/PageSheet';
import { makeDocState, makeOrder } from '../state/fixture';

/** An A4 page, in points. */
export const A4 = { x: 0, y: 0, width: 595, height: 842 };
/** What the inspector hands to a new layer of ink. */
export const INK = { text: 'Internal copy', fontSize: 12, color: '#c62828' };
/** The id of the pointer the tests drag with. */
export const POINTER = 7;
/** A drag from the top-left to the bottom-right, in pixels. */
export const FROM = { x: 100, y: 200 };
export const TO = { x: 200, y: 260 };
/** The same drag in the user space of the page. */
export const DRAGGED = { x: 100, y: 582, width: 100, height: 60 };
export const DRAGGED_QUAD = { x1: 100, y1: 582, x2: 200, y2: 642 };

/** jsdom paints no canvas and captures no pointer; the sheet must work without either. */
export function stubSheetEnvironment() {
  HTMLCanvasElement.prototype.getContext = () => null;
  Element.prototype.setPointerCapture = () => undefined;
}

/**
 * A viewer with a single A4 page that shows the given lines of text at the
 * given scale. Its viewport maps like the one of pdf.js: the origin moves to
 * the top-left corner and a pixel is a point times the scale.
 */
function sheetViewer(lines: readonly TextSpan[], scale: number): PDFDocumentProxy {
  return {
    getPage: () =>
      Promise.resolve({
        view: [0, 0, 595, 842],
        getViewport: () => ({
          width: 595 * scale,
          height: 842 * scale,
          convertToPdfPoint: (x: number, y: number) => [x / scale, 842 - y / scale],
          convertToViewportPoint: (x: number, y: number) => [x * scale, (842 - y) * scale],
        }),
        render: () => ({ promise: Promise.resolve() }),
        getTextContent: () =>
          Promise.resolve({
            items: lines.map((line) => ({ ...line, transform: [1, 0, 0, 1, line.x, line.y] })),
          }),
      }),
  } as unknown as PDFDocumentProxy;
}

/** A viewer whose page cannot be shown, as a damaged file does. */
function brokenViewer(): PDFDocumentProxy {
  return {
    getPage: () => Promise.reject(new Error('Invalid PDF structure.')),
  } as unknown as PDFDocumentProxy;
}

/** The layer of ink the sheet hands over when only the placement differs. */
export function layer(kind: BurnLayer['kind'], rest: Partial<BurnLayer>): BurnLayer {
  return {
    id: expect.any(String),
    kind,
    pageId: 'page-0',
    rect: { x: 0, y: 0, width: 0, height: 0 },
    text: INK.text,
    color: INK.color,
    fontSize: INK.fontSize,
    opacity: 1,
    angle: 0,
    strokes: [],
    author: 'Studio',
    ...rest,
  };
}

/**
 * Mounts the sheet of an A4 page and waits until the page is painted, because
 * a pointer needs the viewport to tell pixels from points.
 */
export async function mountSheet(setup: {
  tool?: Tool | null;
  lines?: TextSpan[];
  scale?: number;
  signature?: SignatureDraft;
  /** The position of the page in the document. */
  page?: number;
  /** The part of the page the written file keeps. */
  crop?: Rect;
  /** The viewer cannot show the page, as a damaged file does. */
  broken?: boolean;
} = {}) {
  const scale = setup.scale ?? 1;
  const doc = makeDocState({
    viewer: setup.broken ? brokenViewer() : sheetViewer(setup.lines ?? [], scale),
    ...(setup.crop
      ? {
          order: makeOrder(3).map((entry, index) =>
            index === (setup.page ?? 0) ? { ...entry, crop: setup.crop } : entry,
          ),
        }
      : {}),
  });
  const callbacks = {
    onAddMarkup: vi.fn(),
    onAddBurn: vi.fn(),
    onAddField: vi.fn(),
    onCrop: vi.fn(),
    onActivate: vi.fn(),
    onGoToPage: vi.fn(),
  };
  const view = render(
    <PageSheet
      doc={doc}
      page={railPages(doc)[setup.page ?? 0]!}
      box={A4}
      scale={scale}
      tool={setup.tool ?? null}
      burnText={INK.text}
      fontSize={INK.fontSize}
      color={INK.color}
      signature={setup.signature ?? null}
      hits={[]}
      selectedBurnId={null}
      {...callbacks}
    />,
  );
  const canvas = view.container.querySelector('canvas')!;
  const overlay = view.container.querySelector('.sheet__overlay:not(.sheet__overlay--pending)');
  if (setup.broken) {
    await waitFor(() => expect(view.container.querySelector('.sheet__unavailable')).toBeTruthy());
  } else {
    await waitFor(() => expect(overlay?.getAttribute('width')).toBe(String(595 * scale)));
  }
  return { canvas, container: view.container, capture: vi.spyOn(canvas, 'setPointerCapture'), ...callbacks };
}

/** The rubber band that follows the pointer, in sheet pixels. */
export function rubberBand(container: HTMLElement): Rect | null {
  const rect = container.querySelector('.sheet__overlay--pending rect');
  if (!rect) return null;
  return {
    x: Number(rect.getAttribute('x')),
    y: Number(rect.getAttribute('y')),
    width: Number(rect.getAttribute('width')),
    height: Number(rect.getAttribute('height')),
  };
}

export function pointerDown(canvas: HTMLCanvasElement, at: Point) {
  fireEvent.pointerDown(canvas, { pointerId: POINTER, clientX: at.x, clientY: at.y });
}

export function pointerMove(canvas: HTMLCanvasElement, to: Point) {
  fireEvent.pointerMove(canvas, { pointerId: POINTER, clientX: to.x, clientY: to.y });
}

export function pointerUp(canvas: HTMLCanvasElement, at: Point) {
  fireEvent.pointerUp(canvas, { pointerId: POINTER, clientX: at.x, clientY: at.y });
}

/** A pointer that goes down at `from`, moves to `to` and is released there. */
export function drag(canvas: HTMLCanvasElement, from: Point, to: Point) {
  pointerDown(canvas, from);
  pointerMove(canvas, to);
  pointerUp(canvas, to);
}
