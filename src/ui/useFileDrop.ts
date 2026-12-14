import { useCallback } from 'react';
import type { DragEvent } from 'react';

/** Whether a drag carries files — and not a page of the rail or a piece of text. */
export function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/**
 * The window as the drop area: a PDF dropped anywhere on the workbench is
 * opened the way *Open document* opens it.
 *
 * A browser shows a dropped file in the tab unless the page takes the drop, so
 * every drag that carries files is taken — also while a dialog holds the
 * workbench: a dialog takes no file, and the tab does not leave for it.
 */
export function useFileDrop(open: (files: File[]) => void, held = false) {
  const onDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (carriesFiles(event)) event.preventDefault();
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (!held) open([...(event.dataTransfer.files ?? [])]);
    },
    [open, held],
  );

  return { onDragOver, onDrop };
}
