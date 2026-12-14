import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

import { paintPage, thumbnailScale } from '../pdf/render';

interface ThumbnailProps {
  viewer: PDFDocumentProxy;
  /** 0-based index of the page inside the source document. */
  pageIndex: number;
  rotation: number;
  /** Width of the thumbnail in CSS pixels. */
  width?: number;
}

/**
 * A page thumbnail.
 *
 * The image is produced when the thumbnail scrolls into view and then kept —
 * the rail of a long document would otherwise cost a hundred renders.
 */
export function Thumbnail({ viewer, pageIndex, rotation, width = 132 }: ThumbnailProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const render = useRef<RenderTask | null>(null);
  const [visible, setVisible] = useState(() => pageIndex < 6);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    if (visible) return;
    const node = canvas.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setPainted(false);

    void (async () => {
      const page = await viewer.getPage(pageIndex + 1);
      if (cancelled || !canvas.current) return;
      const scale = thumbnailScale(page, width, rotation);
      const viewport = page.getViewport({ scale, rotation });
      const task = paintPage(page, canvas.current, viewport, render.current);
      render.current = task;
      await task?.promise.catch(() => undefined);
      if (!cancelled) setPainted(true);
    })();

    return () => {
      cancelled = true;
      render.current?.cancel();
    };
  }, [visible, viewer, pageIndex, rotation, width]);

  return (
    <canvas
      ref={canvas}
      className={`thumb${painted ? '' : ' thumb--pending'}`}
      aria-hidden="true"
    />
  );
}
