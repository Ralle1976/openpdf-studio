import { useEffect, useRef, useState } from 'react';
import type { PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';

import { paintPage } from '../pdf/render';
import type { RailPage } from '../state/selectors';
import type { DocumentState } from '../state/types';

/** A paint that was made: for which page, at which zoom and turn, and how big. */
interface Paint {
  page: number;
  scale: number;
  rotation: number;
  width: number;
  height: number;
}

const NOTHING = { width: 0, height: 0 };

/**
 * The size of a paint that shows the page as it is asked for now. A paint of
 * another zoom, turn or page is over: it has no size, and the sheet takes the
 * size the page will have from the moment on and not the one of the old paint.
 */
function showing(paint: Paint, page: number, scale: number, rotation: number) {
  return paint.page === page && paint.scale === scale && paint.rotation === rotation ? paint : NOTHING;
}

/** The paint of a page: where it is painted and what it exposes once it is loaded. */
export interface PagePaint {
  /** The canvas the page is painted on. */
  canvas: React.RefObject<HTMLCanvasElement | null>;
  /** The page as pdf.js loaded it, null until then. */
  proxy: React.RefObject<PDFPageProxy | null>;
  /** The viewport of the paint, which turns pixels into points. */
  viewport: React.RefObject<PageViewport | null>;
  /** The size of the painted page, in pixels; none while a paint of this page, zoom and turn is not made. */
  size: { width: number; height: number };
  /** Whether the initial bitmap render for this page/scale has completed. */
  painted: boolean;
  /** Whether the page could not be painted at all. */
  failed: boolean;
}

/**
 * Paints a page onto its canvas whenever the page, the zoom or the rotation
 * changes.
 *
 * A paint that is still running is cancelled when the next one starts and
 * when the sheet goes away.
 */
export function usePagePaint(
  doc: DocumentState,
  page: RailPage,
  scale: number,
  enabled = true,
): PagePaint {
  const canvas = useRef<HTMLCanvasElement>(null);
  const proxy = useRef<PDFPageProxy | null>(null);
  const viewport = useRef<PageViewport | null>(null);
  const render = useRef<RenderTask | null>(null);
  const [paint, setPaint] = useState<Paint>({ page: -1, scale: 0, rotation: 0, width: 0, height: 0 });
  const [painted, setPainted] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setPainted(false);
    setFailed(false);

    void (async () => {
      try {
        const loaded = await doc.viewer.getPage(page.sourceIndex + 1);
        if (cancelled || !canvas.current) return;
        proxy.current = loaded;
        const view = loaded.getViewport({ scale, rotation: page.rotation });
        viewport.current = view;
        setPaint({
          page: page.sourceIndex,
          scale,
          rotation: page.rotation,
          width: view.width,
          height: view.height,
        });

        const task = paintPage(loaded, canvas.current, view, render.current);
        render.current = task;
        await task?.promise;
        if (!cancelled) setPainted(true);
      } catch {
        // A page the viewer cannot show is a damaged page. The sheet says so
        // instead of standing there empty.
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      render.current?.cancel();
    };
  }, [enabled, doc.viewer, page.sourceIndex, scale, page.rotation]);

  return {
    canvas,
    proxy,
    viewport,
    size: showing(paint, page.sourceIndex, scale, page.rotation),
    painted,
    failed,
  };
}
