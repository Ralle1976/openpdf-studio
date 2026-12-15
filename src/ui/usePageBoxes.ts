import { useMemo } from 'react';

import type { PageBox } from '../core/frame';
import type { DocumentState } from '../state/types';

/** The crop box of every page of the open document, in the order of its source. */
export function usePageBoxes(doc: DocumentState | null): PageBox[] {
  return useMemo(
    () =>
      doc
        ? doc.pdf.getPages().map((page) => {
            const box = page.getCropBox();
            return { x: box.x, y: box.y, width: box.width, height: box.height };
          })
        : [],
    [doc],
  );
}
