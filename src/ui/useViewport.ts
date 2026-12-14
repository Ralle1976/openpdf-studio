import { useCallback, useEffect, useRef, useState } from 'react';

import { fitZoom, stepZoom } from '../core/zoom';
import { useCommands } from '../state/commands';
import type { DocumentState, ZoomMode } from '../state/types';

/** The room the canvas offers a page, padding already taken off. */
export interface CanvasSize {
  width: number;
  height: number;
}

export interface Viewport {
  /** Reports the space the canvas offers. */
  reportSize: (size: CanvasSize) => void;
  /** Fits the active page into the canvas, by width or as a whole page. */
  fit: (mode: 'fit-width' | 'fit-page') => void;
  /** Zooms one step in or out. */
  step: (direction: 1 | -1) => void;
}

/**
 * The zoom that fits the active page of the document into the canvas.
 *
 * Returns null when the document carries no size for its active page.
 */
function fitZoomOf(
  doc: DocumentState,
  size: CanvasSize,
  mode: 'fit-width' | 'fit-page',
): number | null {
  const active = doc.order[doc.active];
  const page = doc.pageSizes[active?.sourceIndex ?? 0];
  if (!page) return null;
  // A page turned onto its side is as wide as it is tall.
  const sideways = active?.rotation === 90 || active?.rotation === 270;
  return fitZoom(
    sideways ? page.height : page.width,
    sideways ? page.width : page.height,
    size.width,
    size.height,
    mode,
  );
}

/** Names the fit that was applied last, so one size is never fitted twice. */
function fitKey(doc: DocumentState, mode: ZoomMode, size: CanvasSize): string {
  return `${doc.id}:${mode}:${size.width}x${size.height}`;
}

/**
 * The viewport of the workbench: the space the canvas offers and the zoom
 * that fills it.
 *
 * The size is reported by the canvas itself, because only the canvas knows how
 * much room the layout leaves it.
 */
export function useViewport(doc: DocumentState | null, zoom: number, zoomMode: ZoomMode): Viewport {
  const { setZoom } = useCommands();
  const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const fitted = useRef('');

  const fit = useCallback(
    (mode: 'fit-width' | 'fit-page') => {
      if (!doc) return;
      const next = fitZoomOf(doc, size, mode);
      if (next === null) return;
      fitted.current = fitKey(doc, mode, size);
      setZoom(next, mode);
    },
    [doc, size, setZoom],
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

  // A document opens fitted to the width of the canvas, and stays fitted while
  // the canvas changes its size or the fit mode changes. A zoom the user chose
  // by hand is left alone.
  useEffect(() => {
    if (!doc || zoomMode === 'fixed' || size.width === 0 || size.height === 0) return;
    if (fitted.current === fitKey(doc, zoomMode, size)) return;
    fitted.current = fitKey(doc, zoomMode, size);

    const next = fitZoomOf(doc, size, zoomMode);
    if (next === null) return;
    setZoom(next, zoomMode);
  }, [doc, zoomMode, size, setZoom]);

  return { reportSize: setSize, fit, step };
}
