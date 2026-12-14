/**
 * The words of a page.
 *
 * The canvas of a page is a picture: what is written on it cannot be selected,
 * copied or read out loud. The text layer of pdf.js lays the words of the
 * page over the picture as invisible text, in the place they stand, so the
 * browser can take them out.
 *
 * The container has to lie exactly over the canvas. The words are placed in
 * the scale of the page, and the page is measured in the scale of the canvas:
 * both take the same number for the size of a letter.
 */
import { TextLayer } from 'pdfjs-dist';
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

/** The words of a page, laid over its picture. */
export interface PageTextLayer {
  /** Puts the words on the page. */
  render: () => Promise<void>;
  /** Takes the words off the page. */
  cancel: () => void;
}

/**
 * Reads the words of a page and prepares the container they go into.
 *
 * The container is emptied and measured here: the layer of pdf.js places the
 * words in the scale of the viewport, and the viewport is the only thing that
 * knows how large a letter is on this page.
 */
export async function createTextLayer(
  page: PDFPageProxy,
  container: HTMLElement,
  viewport: PageViewport,
): Promise<PageTextLayer> {
  container.replaceChildren();
  container.style.setProperty('--total-scale-factor', String(viewport.scale));
  container.style.setProperty('--scale-round-x', '1px');
  container.style.setProperty('--scale-round-y', '1px');

  const content = await page.getTextContent();
  const layer = new TextLayer({ textContentSource: content, container, viewport });

  return {
    // The layer is cancelled while it is still laying out; that is not a
    // failure of the page, and the caller does not have to know about it.
    render: () => layer.render().then(() => undefined),
    cancel: () => layer.cancel(),
  };
}
