import { useEffect, useRef, useState } from 'react';

import { pageLinks } from '../pdf/links';
import type { PageLink } from '../pdf/links';
import { createTextLayer } from '../pdf/textLayer';
import type { RailPage } from '../state/selectors';
import type { DocumentState } from '../state/types';

/** The words and the links of a page. */
export interface PageText {
  /** The root the words of the page stand in. */
  container: React.RefObject<HTMLDivElement | null>;
  /** The links of the page. */
  links: PageLink[];
}

/**
 * Puts the words and the links of a page over its picture.
 *
 * Both follow the page: a page that is turned or zoomed is read again, and
 * the words of the old reading are taken off the page.
 */
export function usePageText(
  doc: DocumentState,
  page: RailPage,
  scale: number,
  enabled = true,
): PageText {
  const container = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<PageLink[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let layer: { cancel: () => void } | null = null;

    void (async () => {
      try {
        const loaded = await doc.viewer.getPage(page.sourceIndex + 1);
        if (cancelled || !container.current) return;
        const viewport = loaded.getViewport({ scale, rotation: page.rotation });
        const words = await createTextLayer(loaded, container.current, viewport);
        layer = words;
        if (cancelled) {
          words.cancel();
          return;
        }
        await words.render().catch(() => undefined);
        const found = await pageLinks(loaded, viewport, doc.viewer);
        if (!cancelled) setLinks(found);
      } catch {
        // A page without words is a picture: there is nothing to lay over it.
      }
    })();

    return () => {
      cancelled = true;
      layer?.cancel();
      setLinks([]);
    };
  }, [enabled, doc.viewer, page.sourceIndex, page.rotation, scale]);

  return { container, links };
}
