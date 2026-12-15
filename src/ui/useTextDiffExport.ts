/**
 * The three ways the report of the word compare leaves the machine (§11):
 * Markdown for reading, JSON for the machine, PDF for paper.
 *
 * The words of a report come from the words table of the report, so it reads
 * the language of the session. A PDF that could not be written says so: a
 * button that does nothing reads as a report that was written.
 */
import { useState } from 'react';

import type { WordDiffReport } from '../core/wordDiff';
import { diffReportJson, diffReportMarkdown, diffReportPdf } from '../pdf/diffReport';
import { downloadPdf, downloadText, exportName } from '../state/delivery';
import type { DocumentState } from '../state/types';
import { useLocale } from './locale';
import { diffWordsFor } from './words';

const MARKDOWN = 'text/markdown;charset=utf-8';
const JSON_TYPE = 'application/json;charset=utf-8';

/** The name of an export of the compare: `<document>-word-diff.<extension>`. */
const reportName = (left: DocumentState, extension: string): string =>
  exportName(left.name, 'word-diff').replace(/\.pdf$/, extension);

export function useTextDiffExport(
  report: WordDiffReport | null,
  left: DocumentState | null,
  right: DocumentState | null,
): {
  /** Both documents are open and were compared. */
  ready: boolean;
  /** The last PDF report could not be written. */
  pdfFailed: boolean;
  markdown: () => void;
  json: () => void;
  pdf: () => void;
} {
  const words = diffWordsFor(useLocale());
  const [pdfFailed, setPdfFailed] = useState(false);
  const ready = report !== null && left !== null && right !== null;

  return {
    ready,
    pdfFailed,
    markdown: () => {
      if (report && left && right) {
        downloadText(diffReportMarkdown(report, left.name, right.name, words), MARKDOWN, reportName(left, '.md'));
      }
    },
    json: () => {
      if (report && left && right) {
        downloadText(diffReportJson(report, left.name, right.name), JSON_TYPE, reportName(left, '.json'));
      }
    },
    pdf: () => {
      if (!report || !left || !right) return;
      setPdfFailed(false);
      void diffReportPdf(report, left.name, right.name, words)
        .then((bytes) => downloadPdf(bytes, exportName(left.name, 'word-diff')))
        .catch(() => setPdfFailed(true));
    },
  };
}
