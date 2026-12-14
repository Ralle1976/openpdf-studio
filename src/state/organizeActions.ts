/**
 * Structural page organization actions (insert blank/image page, replace page from PDF)
 * backed by fresh PDF bytes + PDF.js viewer updates so Undo/Redo stays lossless.
 */
import { useCallback } from 'react';

import { uid } from '../core/ids';
import type { PageSizePreset } from '../core/pageOps';
import type { PageEntry } from '../core/types';
import { appendBlankPage, appendImagePages, appendPageFromPdf } from '../pdf/insertPages';
import { openViewer } from '../pdf/render';
import { readImageFile } from '../pdf/startDocuments';
import { useSession } from './context';
import { activeDocument } from './selectors';

function makePageSlot(sourceIndex: number): PageEntry {
  return {
    id: uid('page'),
    sourceIndex,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
  };
}

export function useOrganizeActions() {
  const { state, dispatch } = useSession();

  const insertBlankPage = useCallback(
    async (where: 'before' | 'after', preset?: PageSizePreset) => {
      const doc = activeDocument(state);
      if (!doc) return;
      try {
        const activeEntry = doc.order[doc.active];
        const activeSize = activeEntry ? doc.pageSizes[activeEntry.sourceIndex] : undefined;
        const chosenPreset = preset ?? state.insertPagePreset;
        const { bytes, pdf, sourceIndices } = await appendBlankPage(doc.pdf, chosenPreset, activeSize);
        const viewer = await openViewer(bytes);
        const nextSource = new File([bytes as unknown as BlobPart], doc.name, {
          type: 'application/pdf',
        });
        const atPosition = where === 'before' ? doc.active : doc.active + 1;
        dispatch({
          type: 'doc/pages/insertAppended',
          atPosition,
          pdf,
          viewer,
          source: nextSource,
          sizeBytes: bytes.byteLength,
          pageCount: pdf.getPageCount(),
          pageSizes: pdf.getPages().map((page) => page.getSize()),
          inserted: sourceIndices.map(makePageSlot),
        });
      } catch (error) {
        dispatch({
          type: 'error/set',
          message: error instanceof Error ? error.message : 'The page could not be inserted.',
        });
      }
    },
    [dispatch, state],
  );

  const insertImages = useCallback(
    async (files: File[], where: 'before' | 'after', preset?: PageSizePreset) => {
      const doc = activeDocument(state);
      if (!doc || files.length === 0) return;
      try {
        const images = [];
        for (const file of files) {
          images.push(await readImageFile(file));
        }
        const activeEntry = doc.order[doc.active];
        const activeSize = activeEntry ? doc.pageSizes[activeEntry.sourceIndex] : undefined;
        const chosenPreset = preset ?? state.insertPagePreset;
        const { bytes, pdf, sourceIndices } = await appendImagePages(
          doc.pdf,
          images,
          chosenPreset,
          activeSize,
        );
        const viewer = await openViewer(bytes);
        const nextSource = new File([bytes as unknown as BlobPart], doc.name, {
          type: 'application/pdf',
        });
        const atPosition = where === 'before' ? doc.active : doc.active + 1;
        dispatch({
          type: 'doc/pages/insertAppended',
          atPosition,
          pdf,
          viewer,
          source: nextSource,
          sizeBytes: bytes.byteLength,
          pageCount: pdf.getPageCount(),
          pageSizes: pdf.getPages().map((page) => page.getSize()),
          inserted: sourceIndices.map(makePageSlot),
        });
      } catch (error) {
        dispatch({
          type: 'error/set',
          message: error instanceof Error ? error.message : 'The image could not be inserted.',
        });
      }
    },
    [dispatch, state],
  );

  const replaceActivePageFromPdf = useCallback(
    async (file: File, pageNumber1Based: number) => {
      const doc = activeDocument(state);
      if (!doc) return;
      try {
        const otherBytes = new Uint8Array(await file.arrayBuffer());
        const { bytes, pdf, sourceIndices } = await appendPageFromPdf(
          doc.pdf,
          otherBytes,
          Math.max(0, pageNumber1Based - 1),
        );
        const viewer = await openViewer(bytes);
        const nextSource = new File([bytes as unknown as BlobPart], doc.name, {
          type: 'application/pdf',
        });
        dispatch({
          type: 'doc/pages/replaceWithAppended',
          position: doc.active,
          pdf,
          viewer,
          source: nextSource,
          sizeBytes: bytes.byteLength,
          pageCount: pdf.getPageCount(),
          pageSizes: pdf.getPages().map((page) => page.getSize()),
          appendedSourceIndex: sourceIndices[0]!,
        });
      } catch (error) {
        dispatch({
          type: 'error/set',
          message: error instanceof Error ? error.message : 'The page could not be replaced.',
        });
      }
    },
    [dispatch, state],
  );

  return { insertBlankPage, insertImages, replaceActivePageFromPdf };
}
