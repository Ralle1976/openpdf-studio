/**
 * The actions that write files.
 *
 * Everything here ends in a file on the disk of the user: the working
 * document, a selection, a range of pages, the sidecar, the parts of a split
 * and the merge of several documents.
 */
import { useCallback } from 'react';

import { parseRange } from '../core/range';
import type { ExportLoss } from '../core/exportLoss';
import { splitPlan } from '../core/split';
import { buildSidecar } from '../pdf/sidecar';
import { printDocument } from '../pdf/print';
import type { ExportResult } from '../pdf/export';
import { useSession } from './context';
import { snapshot } from './document';
import { lossesOf, measuredOf } from './exportReport';
import { useExportRun } from './exportRun';
import {
  downloadImage,
  downloadJson,
  downloadPdf,
  exportImages,
  exportName,
  exportPages,
  mergePages,
  mergePlan,
  nextEditedName,
} from './delivery';
import { extractRange, splitIntoParts, splitIntoRanges } from './parts';
import { activeDocument, exportPlan, exportSettings } from './selectors';
import type { DocumentState } from './types';

export function useExportActions() {
  const { state, dispatch } = useSession();
  const { guard, cancelExport } = useExportRun();

  /**
   * Says what the files that were written left behind, and what they measured.
   *
   * The proof runs for a split and an extract as well and can refuse them;
   * what it measured is told on every way a file is written, or the message
   * would be silent where it matters as much.
   */
  const report = useCallback((losses: readonly ExportLoss[], written: readonly ExportResult[] = []) => {
    dispatch({ type: 'exportWarning/set', losses: [...losses] });
    dispatch({ type: 'exportMetrics/set', metrics: measuredOf(written) });
  }, [dispatch]);

  const exportWorking = guard(async (signal) => {
    const doc = activeDocument(state);
    if (!doc) return;
    // The content the file is written from is saved, whatever is changed while it is written.
    const saved = snapshot(doc);
    const written = await exportPages(doc, undefined, { ...exportSettings(state), signal });
    downloadPdf(written.bytes, nextEditedName(doc.name));
    report(written.losses, [written]);
    dispatch({ type: 'doc/saved', id: doc.id, saved });
  });

  const exportSelection = guard(async (signal) => {
    const doc = activeDocument(state);
    if (!doc) return;
    if (doc.selection.length === 0) {
      dispatch({ type: 'error/set', message: 'Select at least one page to export.' });
      return;
    }
    // A selection can hold nothing but deleted pages: an empty file is not an
    // answer, so the workbench says what is gone.
    if (exportPlan(doc, doc.selection).length === 0) {
      dispatch({ type: 'error/set', message: 'Every selected page has been deleted.' });
      return;
    }
    const written = await exportPages(doc, doc.selection, { ...exportSettings(state), signal });
    downloadPdf(written.bytes, exportName(doc.name, 'selection'));
    report(written.losses, [written]);
  });

  const exportRange = useCallback(
    (expression: string) =>
      guard(async (signal) => {
      const doc = activeDocument(state);
      if (!doc) return;
      const parsed = parseRange(expression, doc.order.length);
      if (parsed.error || parsed.pages.length === 0) {
        dispatch({ type: 'error/set', message: 'The page list is not a valid range.' });
        return;
      }
      const positions = parsed.pages.map((page) => page - 1);
      if (exportPlan(doc, positions).length === 0) {
        dispatch({ type: 'error/set', message: 'Every page of the list has been deleted.' });
        return;
      }
      const written = await exportPages(doc, positions, { ...exportSettings(state), signal });
      downloadPdf(written.bytes, exportName(doc.name, 'pages'));
      report(written.losses, [written]);
      })(),
    [state, dispatch, report, guard],
  );

  const exportSidecar = useCallback(() => {
    const doc = activeDocument(state);
    if (!doc) return;
    const sidecar = buildSidecar(
      doc.name,
      doc.order.map((entry) => ({
        page: entry.sourceIndex + 1,
        markups: entry.markups,
      })),
    );
    downloadJson(sidecar, `${doc.name.replace(/\.pdf$/i, '')}-markups.json`);
  }, [state]);

  const splitDocument = useCallback(
    (separator: string) =>
      guard(async (signal) => {
      const doc = activeDocument(state);
      if (!doc) return;
      const parts = await splitIntoParts(doc, separator, { ...exportSettings(state), signal });
      if (parts.length === 0) {
        dispatch({
          type: 'error/set',
          message:
            splitPlan(separator, doc.order.length).error === null
              ? 'Every page of the list has been deleted.'
              : 'The separator is not a valid page list.',
        });
        return;
      }
      for (const part of parts) downloadPdf(part.bytes, part.name);
      report(lossesOf(parts), parts);
      })(),
    [state, dispatch, report, guard],
  );

  const extractPages = useCallback(
    (expression: string) =>
      guard(async (signal) => {
      const doc = activeDocument(state);
      if (!doc) return;
      const parsed = parseRange(expression, doc.order.length);
      if (parsed.error || parsed.pages.length === 0) {
        dispatch({ type: 'error/set', message: 'The page list is not a valid range.' });
        return;
      }
      const file = await extractRange(doc, expression, { ...exportSettings(state), signal });
      if (!file) {
        dispatch({ type: 'error/set', message: 'Every page of the list has been deleted.' });
        return;
      }
      downloadPdf(file.bytes, file.name);
      report(file.losses, [file]);
      })(),
    [state, dispatch, report, guard],
  );

  const splitRanges = useCallback(
    (expression: string) =>
      guard(async (signal) => {
      const doc = activeDocument(state);
      if (!doc) return;
      const parsed = parseRange(expression, doc.order.length);
      if (parsed.error || parsed.pages.length === 0) {
        dispatch({ type: 'error/set', message: 'The page list is not a valid range.' });
        return;
      }
      const files = await splitIntoRanges(doc, expression, { ...exportSettings(state), signal });
      if (files.length === 0) {
        dispatch({ type: 'error/set', message: 'Every page of the list has been deleted.' });
        return;
      }
      for (const file of files) downloadPdf(file.bytes, file.name);
      report(lossesOf(files), files);
      })(),
    [state, dispatch, report, guard],
  );

  const mergeDocuments = useCallback(
    (ranges: Record<string, string>, order?: string[]) =>
      guard(async (signal) => {
      const queue = order ?? state.order;
      const docs = queue
        .map((id) => state.docs[id])
        .filter((doc): doc is DocumentState => Boolean(doc));
      if (docs.length === 0) {
        dispatch({ type: 'error/set', message: 'The merge queue resolves to zero pages.' });
        return;
      }
      // The pages of the file are the pages of the rail: a deleted page is in
      // no file, and a range that cannot be read writes nothing at all.
      const pages = mergePlan(docs, ranges);
      if (!pages) {
        dispatch({ type: 'error/set', message: 'The page list is not a valid range.' });
        return;
      }
      if (pages.length === 0) {
        dispatch({ type: 'error/set', message: 'Every page of the queue has been deleted.' });
        return;
      }
      const written = await mergePages(docs, ranges, { ...exportSettings(state), signal });
      dispatch({
        type: 'merge/set',
        entries: docs.map((doc) => ({
          docId: doc.id,
          pageIndexes: pages
            .filter((page) => page.sourceDocId === doc.id)
            .map((page) => page.sourceIndex),
        })),
      });
      downloadPdf(written.bytes, 'openpdf-merged.pdf');
      report(written.losses, [written]);
      })(),
    [state, dispatch, report, guard],
  );

  /**
   * The pages of the working document as pictures, one file per page.
   *
   * The browser asks before it writes several files at once; the studio writes
   * them one after the other, with a moment between them, so the browser sees
   * one download and not a burst.
   */
  const exportPageImages = useCallback(
    async (format: 'png' | 'jpeg') => {
      const doc = activeDocument(state);
      if (!doc) return;
      const images = await exportImages(doc, format);
      if (images.length === 0) {
        dispatch({ type: 'error/set', message: 'There is no page to write.' });
        return;
      }
      for (const [index, image] of images.entries()) {
        downloadImage(image.bytes, image.type, image.name);
        if (index < images.length - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 120));
        }
      }
    },
    [state, dispatch],
  );

  /**
   * Prints the working document.
   *
   * The document is written first, so the print carries the ink and the
   * markups of the workbench.
   */
  const printWorking = guard(async (signal) => {
    const doc = activeDocument(state);
    if (!doc) return;
    // The browser reads the print file itself and cannot answer a password
    // question: the print stands unsealed, the seal belongs to the export.
    const written = await exportPages(doc, undefined, { ...exportSettings(state), password: null, signal });
    if (!written.bytes.length) {
      dispatch({ type: 'error/set', message: 'There is no page to print.' });
      return;
    }
    await printDocument(written.bytes);
  });

  return {
    exportWorking,
    exportSelection,
    exportRange,
    exportSidecar,
    exportPageImages,
    printWorking,
    splitDocument,
    extractPages,
    splitRanges,
    mergeDocuments,
    cancelExport,
  };
}
