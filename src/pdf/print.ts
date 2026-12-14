/**
 * Printing the working document.
 *
 * The browser prints the page it shows, not a file: the pages are put into a
 * root that stands outside the workbench, and the print stylesheet shows
 * nothing but that root. The pages are rendered out of the written file, so
 * the print carries the ink, the markups and the flattened redactions of the
 * workbench.
 */
import { documentImages } from './pageImages';
import { openViewer } from './render';

/** The class of the root the printed pages stand in. */
export const PRINT_ROOT = 'printroot';

/** How long the root of a print stands around when the browser says nothing. */
const PRINT_FALLBACK_MS = 120_000;

/**
 * Prints the pages of a written file.
 *
 * The browser asks the user where the pages go; the studio hands them over as
 * pictures, because a picture prints the same in every reader and a document
 * with a font the printer does not have prints as boxes.
 */
export async function printDocument(bytes: Uint8Array): Promise<void> {
  const viewer = await openViewer(bytes);
  const images = await documentImages(viewer, 'jpeg', 'page');

  const root = document.createElement('div');
  root.className = PRINT_ROOT;
  const urls: string[] = [];

  for (const image of images) {
    const url = URL.createObjectURL(new Blob([image.bytes as unknown as BlobPart], { type: image.type }));
    urls.push(url);
    const picture = document.createElement('img');
    picture.src = url;
    picture.alt = `Page ${image.name}`;
    root.append(picture);
    // The print dialog opens before the pictures are read; a page that is
    // still loading would print as an empty box.
    await new Promise<void>((resolve) => {
      picture.onload = () => resolve();
      picture.onerror = () => resolve();
    });
  }

  document.body.append(root);

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    root.remove();
    for (const url of urls) URL.revokeObjectURL(url);
  };

  window.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(cleanup, PRINT_FALLBACK_MS);
  window.print();
}
