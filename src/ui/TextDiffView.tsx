import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { PdfDiffBudgetError } from '../core/pdfDiff';
import type { WordDiffReport } from '../core/wordDiff';
import { comparePdfWords, renderPageWordDiff } from '../pdf/compareWords';
import type { DocumentState } from '../state/types';
import { useWords } from './locale';
import { useTextDiffExport } from './useTextDiffExport';
import { fillWords } from './words';
import { TextDiffPassages } from './TextDiffPassages';
import type { PassageFilter, PassageRef } from './TextDiffPassages';
import { TextDiffSheets } from './TextDiffSheets';
import type { PageSheets } from './TextDiffSheets';

interface TextDiffViewProps {
  leftDoc: DocumentState | null;
  rightDoc: DocumentState | null;
  onClose: () => void;
}

/**
 * The pages of the word compare (§11.4): the similarity of every pair of
 * pages, the two sheets with the passages marked on them, the list of the
 * passages by their kind, and the three ways the report leaves the machine.
 */
export function TextDiffView({ leftDoc, rightDoc, onClose }: TextDiffViewProps): ReactElement {
  const t = useWords();
  const sheetBox = useRef<HTMLDivElement>(null);
  // A document or a page switched while the engine was reading makes the
  // answer late; the count of the run tells a late answer from the current one.
  const compareSeq = useRef(0);
  const sheetSeq = useRef(0);

  const [pageIndex, setPageIndex] = useState(0);
  const [filter, setFilter] = useState<PassageFilter>('all');
  const [selected, setSelected] = useState<PassageRef | null>(null);
  const [report, setReport] = useState<WordDiffReport | null>(null);
  const [sheets, setSheets] = useState<PageSheets | null>(null);
  const [busy, setBusy] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [pageFailed, setPageFailed] = useState(false);

  const download = useTextDiffExport(report, leftDoc, rightDoc);

  useEffect(() => {
    if (!leftDoc || !rightDoc) {
      setReport(null);
      setSheets(null);
      setSelected(null);
      setCompareError(null);
      return;
    }
    const run = (compareSeq.current += 1);
    setBusy(true);
    setCompareError(null);
    void comparePdfWords(leftDoc.viewer, leftDoc.pageCount, rightDoc.viewer, rightDoc.pageCount)
      .then((next) => {
        if (compareSeq.current !== run) return;
        setReport(next);
        setSelected(null);
        // The first page that differs is the one the reader came for.
        const firstWith = next.pages.find((page) => page.passages.length > 0);
        setPageIndex(firstWith?.pageIndex ?? 0);
        setBusy(false);
      })
      .catch((error: unknown) => {
        if (compareSeq.current !== run) return;
        setReport(null);
        setSheets(null);
        setSelected(null);
        setBusy(false);
        setCompareError(
          error instanceof PdfDiffBudgetError
            ? 'The pages could not be compared because one page exceeds the line budget.'
            : 'The words could not be compared.',
        );
      });
  }, [leftDoc, rightDoc]);

  const chosen = selected !== null && selected.pageIndex === pageIndex ? selected.passage : null;

  useEffect(() => {
    if (!leftDoc || !rightDoc || !report) return;
    const run = (sheetSeq.current += 1);
    setPageFailed(false);
    const page = report.pages[pageIndex];
    const draw = (doc: DocumentState, side: 'left' | 'right') =>
      pageIndex < doc.pageCount
        ? renderPageWordDiff(doc.viewer, pageIndex, page?.passages ?? [], side, 1.05, chosen)
        : Promise.resolve(null);
    void Promise.all([draw(leftDoc, 'left'), draw(rightDoc, 'right')])
      .then(([left, right]) => {
        if (sheetSeq.current !== run) return;
        setSheets({ left, right });
      })
      .catch(() => {
        if (sheetSeq.current !== run) return;
        setPageFailed(true);
      });
  }, [leftDoc, rightDoc, report, pageIndex, chosen]);

  // A passage chosen in the list is brought into view beside its mark.
  useEffect(() => {
    if (selected !== null) sheetBox.current?.scrollIntoView({ block: 'nearest' });
  }, [selected, sheets]);

  const choosePassage = (ref: PassageRef): void => {
    setSelected(ref);
    if (ref.pageIndex !== pageIndex) setPageIndex(ref.pageIndex);
  };

  return (
    <>
      <div className="dialog__scroll">
        {busy && <p className="dialog__lead">{t('Comparing words...')}</p>}
        {compareError && (
          <p className="dialog__lead" role="alert">{t(compareError)}</p>
        )}
        {report && (
          <>
            <p className="textdiff__summary num">
              {fillWords(t, 'Similarity {p} % · {a} added · {r} removed · {c} changed', {
                p: Math.round(report.similarity * 100),
                a: report.added,
                r: report.removed,
                c: report.changed,
              })}
            </p>
            <div className="textdiff__pages" role="group" aria-label={t('Pages')}>
              {report.pages.map((page) => (
                <button
                  key={page.pageIndex}
                  type="button"
                  className={`btn${page.pageIndex === pageIndex ? ' btn--primary' : ''}`}
                  aria-pressed={page.pageIndex === pageIndex}
                  onClick={() => setPageIndex(page.pageIndex)}
                >
                  {fillWords(t, 'Page {n} — {p} %', {
                    n: page.pageIndex + 1,
                    p: Math.round(page.similarity * 100),
                  })}
                </button>
              ))}
            </div>
            <TextDiffSheets
              leftName={leftDoc?.name ?? t('Base document (v1)')}
              rightName={rightDoc?.name ?? t('Revised document (v2)')}
              sheets={sheets}
              failed={pageFailed}
              hasLeft={leftDoc !== null && pageIndex < leftDoc.pageCount}
              hasRight={rightDoc !== null && pageIndex < rightDoc.pageCount}
              box={sheetBox}
            />
            <TextDiffPassages
              pages={report.pages}
              filter={filter}
              onFilter={setFilter}
              selectedKey={selected !== null ? `${selected.pageIndex}:${selected.index}` : null}
              onSelect={choosePassage}
            />
          </>
        )}
      </div>

      <div className="dialog__actions">
        <div className="textdiff__exports">
          {download.pdfFailed && (
            <p className="textdiff__failed" role="alert">{t('The report could not be written.')}</p>
          )}
          <button type="button" className="btn" disabled={!download.ready} onClick={download.markdown}>
            {t('Export Markdown')}
          </button>
          <button type="button" className="btn" disabled={!download.ready} onClick={download.json}>
            {t('Export JSON')}
          </button>
          <button type="button" className="btn" disabled={!download.ready} onClick={download.pdf}>
            {t('Export PDF')}
          </button>
        </div>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t('Close')}
        </button>
      </div>
    </>
  );
}
