import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { spreadLines } from '../core/spread';
import { fitZoom, stepZoom, ZOOM_MIN } from '../core/zoom';
import { useCommands } from '../state/commands';
import type { DocumentState, PageLayout, ZoomMode } from '../state/types';

/**
 * The room the canvas offers the pages, padding already taken off, and the
 * gap the canvas puts between two pages beside each other.
 */
export interface CanvasSize {
  width: number;
  height: number;
  gutter: number;
}

export interface Viewport {
  /** Reports the space the canvas offers. */
  reportSize: (size: CanvasSize) => void;
  /** Fits the active page into the canvas, by width or as a whole page. */
  fit: (mode: 'fit-width' | 'fit-page') => void;
  /** Zooms one step in or out. */
  step: (direction: 1 | -1) => void;
  /** Changes between one page under the other and two beside each other (§12). */
  toggleTwoPages: () => void;
  /** Changes whether the first page stands alone while two pages are shown. */
  toggleCoverPage: () => void;
}

/**
 * The zoom that fits what lies around the active page of the document into
 * the canvas: the page alone, or — while two pages are shown — every spread
 * of the document, for the stack is as wide as its widest (§12).
 *
 * Returns null when the document carries no size for one of these pages.
 */
function fitZoomOf(
  doc: DocumentState,
  size: CanvasSize,
  mode: 'fit-width' | 'fit-page',
  layout: PageLayout,
): number | null {
  const shown = doc.order.flatMap((entry, position) => (entry.deleted ? [] : [position]));
  // A spread is counted over the pages that are shown; a deleted page is not part of it.
  const lines = layout.twoPages ? spreadLines(shown.length, layout.coverPage).map((line) => line.map((at) => shown[at]!)) : [[doc.active]];
  let width = 0;
  let height = 0;
  for (const line of lines) {
    let breadth = 0;
    for (const position of line) {
      const entry = doc.order[position];
      const page = doc.pageSizes[entry?.sourceIndex ?? 0];
      if (!page) return null;
      // A page turned onto its side is as wide as it is tall.
      const sideways = entry?.rotation === 90 || entry?.rotation === 270;
      breadth += sideways ? page.height : page.width;
      height = Math.max(height, sideways ? page.width : page.height);
    }
    // A page that stands alone in the book view — the cover, a page left over —
    // is measured as a spread of two of its own size: it keeps the zoom of the
    // spreads around it and fits no wider than they.
    width = Math.max(width, layout.twoPages && line.length === 1 ? breadth * 2 : breadth);
  }
  if (!layout.twoPages) return fitZoom(width, height, size.width, size.height, mode);
  // Two pages beside each other cost the gap between them.
  const room = size.width - size.gutter;
  let zoom = fitZoom(width, height, room, size.height, mode);
  // The zoom is named in tenths of a percent. Rounded up, a spread — twice the
  // width of a page in points — comes out half a pixel wider than the canvas,
  // which then scrolls sideways by a pixel.
  while (
    zoom > ZOOM_MIN &&
    (width * zoom > room * 100 || (mode === 'fit-page' && height * zoom > size.height * 100))
  ) {
    zoom = Math.round((zoom - 0.1) * 10) / 10;
  }
  return zoom;
}

/** Names the fit that was applied last, so one size is never fitted twice. */
function fitKey(doc: DocumentState, mode: ZoomMode, size: CanvasSize, layout: PageLayout): string {
  return `${doc.id}:${mode}:${size.width}x${size.height}:${layout.twoPages}:${layout.coverPage}`;
}

/**
 * The viewport of the workbench: the space the canvas offers and the zoom
 * that fills it.
 *
 * The size is reported by the canvas itself, because only the canvas knows how
 * much room the layout leaves it.
 */
export function useViewport(
  doc: DocumentState | null,
  zoom: number,
  zoomMode: ZoomMode,
  twoPages: boolean,
  coverPage: boolean,
): Viewport {
  const { setZoom, setLayout } = useCommands();
  // The way the pages lie, on its own: the rest of the session does not move
  // the viewport.
  const layout = useMemo<PageLayout>(() => ({ twoPages, coverPage }), [twoPages, coverPage]);
  const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0, gutter: 0 });
  const fitted = useRef('');

  const fit = useCallback(
    (mode: 'fit-width' | 'fit-page') => {
      if (!doc) return;
      const next = fitZoomOf(doc, size, mode, layout);
      if (next === null) return;
      fitted.current = fitKey(doc, mode, size, layout);
      setZoom(next, mode);
    },
    [doc, size, layout, setZoom],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      // A zoom without a document would be kept as a fixed level, and the
      // next document would open at it instead of fitted.
      if (!doc) return;
      setZoom(stepZoom(zoom, direction), 'fixed');
    },
    [doc, zoom, setZoom],
  );

  // The way the pages lie and the zoom that fits it are set together, so the
  // canvas never shows the new way with the zoom of the old one. A zoom chosen
  // by hand is left alone.
  const layOut = useCallback(
    (next: PageLayout) => {
      if (!doc) return;
      const nextZoom = zoomMode === 'fixed' ? null : fitZoomOf(doc, size, zoomMode, next);
      fitted.current = fitKey(doc, zoomMode, size, next);
      setLayout(next);
      if (nextZoom !== null) setZoom(nextZoom, zoomMode);
    },
    [doc, zoomMode, size, setLayout, setZoom],
  );

  const toggleTwoPages = useCallback(() => layOut({ ...layout, twoPages: !layout.twoPages }), [layOut, layout]);
  const toggleCoverPage = useCallback(() => layOut({ ...layout, coverPage: !layout.coverPage }), [layOut, layout]);

  // A document opens fitted to the width of the canvas, and stays fitted while
  // the canvas changes its size, the fit mode changes or the pages come to
  // lie another way. A zoom the user chose by hand is left alone.
  useEffect(() => {
    if (!doc || zoomMode === 'fixed' || size.width === 0 || size.height === 0) return;
    if (fitted.current === fitKey(doc, zoomMode, size, layout)) return;
    fitted.current = fitKey(doc, zoomMode, size, layout);

    const next = fitZoomOf(doc, size, zoomMode, layout);
    if (next === null) return;
    setZoom(next, zoomMode);
  }, [doc, zoomMode, size, layout, setZoom]);

  return { reportSize: setSize, fit, step, toggleTwoPages, toggleCoverPage };
}
