/**
 * The packed bytes of the bundle.
 *
 * The faces of the export are the better part of what the workbench ships, and
 * a font gzips to a little over half of itself. So they travel gzipped inside
 * the bundle: `vite.config.ts` packs a face imported with `?gzip`, and this
 * module unpacks it. The browser does the work, and no request leaves the tab
 * (`AT-U06`).
 *
 * A browser that cannot unpack, or a face that arrived damaged, refuses the
 * export with a word about it: a file written without its face would draw a
 * hole where a word stood.
 */
import { PdfError } from './document';

/**
 * The bytes of a face, read from its packed place inside the bundle.
 */
export async function unpack(url: string): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new PdfError(
      'unsupported',
      'This browser is too old to unpack the fonts of the workbench. A newer browser draws every alphabet again.',
    );
  }

  try {
    const packed = await fetch(url);
    if (!packed.body) throw new Error('The packed face has no bytes.');
    // The stream refuses a blob that is no gzip while it is read.
    const bytes = await new Response(
      packed.body.pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    return new Uint8Array(bytes);
  } catch {
    throw new PdfError(
      'unsupported',
      'A font of the workbench arrived damaged. Loading the page anew mends it.',
    );
  }
}
