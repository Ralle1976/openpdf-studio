/**
 * The links of a page.
 *
 * A link is an annotation of the page: a box the reader can press. It opens an
 * address, or it jumps to another page of the same document. Both are read
 * from the file and placed over the picture of the page.
 */
import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from 'pdfjs-dist';

import { toViewportPoint } from './render';

/** One link of a page. */
export interface PageLink {
  /** The address the link opens; null when the link stays in the document. */
  url: string | null;
  /** The page of the document the link jumps to; null for an address. */
  page: number | null;
  /** The box of the link, in the pixels of the page. */
  box: { x: number; y: number; width: number; height: number };
}

const ALLOWED_LINK_SCHEMES: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:']);

/**
 * Validates a PDF link URL against the app-level scheme allowlist
 * (`http:`, `https:`, `mailto:`), rejecting control characters,
 * percent-encoded schemes, and unsafe protocols such as `javascript:` or `data:`.
 */
export function sanitizeLinkUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  const compact = trimmed.replace(/\s+/g, '');
  const colon = compact.indexOf(':');
  if (colon <= 0) return null;

  const rawScheme = compact.slice(0, colon);
  if (rawScheme.includes('%')) return null;
  const scheme = `${rawScheme.toLowerCase()}:`;
  if (!ALLOWED_LINK_SCHEMES.has(scheme)) return null;

  try {
    const parsed = new URL(trimmed);
    return ALLOWED_LINK_SCHEMES.has(parsed.protocol.toLowerCase()) ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * The links of a page, in the pixels of the page as it is shown.
 *
 * A link whose destination cannot be read is left out: a link that opens
 * nothing is worse than no link at all.
 */
export async function pageLinks(
  page: PDFPageProxy,
  viewport: PageViewport,
  viewer: PDFDocumentProxy,
): Promise<PageLink[]> {
  let annotations: unknown[] = [];
  try {
    annotations = await page.getAnnotations({ intent: 'display' });
  } catch {
    return [];
  }

  const links: PageLink[] = [];
  for (const annotation of annotations) {
    if (!isLink(annotation)) continue;
    const rect = annotation.rect;
    if (!Array.isArray(rect) || rect.length < 4) continue;
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = rect as number[];
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue;

    const rawUrl = typeof annotation.url === 'string' && annotation.url ? annotation.url : null;
    const url = rawUrl ? sanitizeLinkUrl(rawUrl) : null;
    if (rawUrl && !url) continue;
    const target = url ? null : await destinationPage(annotation.dest, viewer);
    if (!url && target === null) continue;

    const first = toViewportPoint(viewport, x1, y1);
    const second = toViewportPoint(viewport, x2, y2);
    links.push({
      url,
      page: target,
      box: {
        x: Math.min(first.x, second.x),
        y: Math.min(first.y, second.y),
        width: Math.abs(second.x - first.x),
        height: Math.abs(second.y - first.y),
      },
    });
  }

  return links;
}

/** Whether an annotation of a page is a link. */
function isLink(annotation: unknown): annotation is { subtype: string; rect?: number[]; url?: string; dest?: unknown } {
  return (
    typeof annotation === 'object' &&
    annotation !== null &&
    (annotation as { subtype?: unknown }).subtype === 'Link'
  );
}

/**
 * The page a destination of a link points at, counted from zero.
 *
 * A destination is either the page itself or the name of one. Both are read
 * from the document; a destination that cannot be read points nowhere.
 */
async function destinationPage(dest: unknown, viewer: PDFDocumentProxy): Promise<number | null> {
  try {
    let target = dest;
    if (typeof target === 'string') {
      const named = await viewer.getDestination(target);
      if (!named) return null;
      target = named;
    }
    if (!Array.isArray(target) || target.length === 0) return null;
    const reference = target[0];
    if (!reference) return null;
    const index = await viewer.getPageIndex(reference);
    return typeof index === 'number' && index >= 0 ? index : null;
  } catch {
    return null;
  }
}
