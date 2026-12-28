import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { PdfDiffBudgetError } from '../core/pdfDiff';
import type { PdfDiffReport, PdfTextDiffItem } from '../core/pdfDiff';
import { comparePdfDocuments, renderPageVisualDiff } from '../pdf/pdfDiff';
import type { RenderedPageDiff } from '../pdf/pdfDiff';
import type { DocumentState } from '../state/types';
import { useWords } from './locale';
import { fillWords } from './words';

/** The two ways the pixel compare lays its pages out. */
export type PixelViewMode = 'side-by-side' | 'overlay';

interface ComparePixelViewProps {
  leftDoc: DocumentState | null;
  rightDoc: DocumentState | null;
  mode: PixelViewMode;
  onClose: () => void;
}

/**
 * The pages of the pixel compare: the two pages as the engine drew them, and
 * the list of the differences the text layer of the pages carries.
 */
export function ComparePixelView({
  leftDoc,
  rightDoc,
  mode,
  onClose,
}: ComparePixelViewProps): ReactElement {
  const t = useWords();
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedHitId, setSelectedHitId] = useState<string | null>(null);
  const [report, setReport] = useState<PdfDiffReport | null>(null);
  const [visual, setVisual] = useState<RenderedPageDiff | null>(null);
  const [busy, setBusy] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  useEffect(() => {
    if (!leftDoc || !rightDoc) {
      setReport(null);
      setVisual(null);
      setCompareError(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setCompareError(null);
    void comparePdfDocuments(
      leftDoc.viewer,
      leftDoc.pageCount,
      rightDoc.viewer,
      rightDoc.pageCount,
    )
      .then((nextReport) => {
        if (cancelled) return;
        setReport(nextReport);
        setPageIndex(nextReport.summary.changedPages[0] ?? 0);
        setBusy(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setReport(null);
        setVisual(null);
        setBusy(false);
        setCompareError(
          error instanceof PdfDiffBudgetError
            ? 'The pages could not be compared because one page exceeds the line budget.'
            : 'The pages could not be compared.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [leftDoc, rightDoc]);

  useEffect(() => {
    if (!leftDoc || !rightDoc || !report) return;
    let cancelled = false;
    void renderPageVisualDiff(
      leftDoc.viewer,
      leftDoc.pageCount,
      rightDoc.viewer,
      rightDoc.pageCount,
      pageIndex,
      report.items,
      1.05,
    ).then((nextVisual) => {
      if (!cancelled) setVisual(nextVisual);
    });
    return () => {
      cancelled = true;
    };
  }, [leftDoc, rightDoc, report, pageIndex]);

  const totalPages = report?.summary.totalPages ?? 0;

  const jumpToHit = (item: PdfTextDiffItem) => {
    setSelectedHitId(item.id);
    setPageIndex(item.pageIndex);
  };

  return (
    <>
      <div className="dialog__scroll">
        {report && (
          <div className="compare__summary">
            <span className="compare__pill compare__pill--changed">
              {fillWords(t, '{n} changed', { n: report.summary.changed })}
            </span>
            <span className="compare__pill compare__pill--added">
              {fillWords(t, '{n} added', { n: report.summary.added })}
            </span>
            <span className="compare__pill compare__pill--removed">
              {fillWords(t, '{n} removed', { n: report.summary.removed })}
            </span>
            {visual && (
              <span className="compare__pill">
                {fillWords(t, '{p}% pixel delta', { p: visual.changedPercent })}
              </span>
            )}
            {totalPages > 1 && (
              <div className="compare__pager">
                <button
                  type="button"
                  className="btn"
                  disabled={pageIndex <= 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                >
                  {t('Previous page')}
                </button>
                <span className="num">
                  {fillWords(t, 'Page {n} / {m}', { n: pageIndex + 1, m: totalPages })}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={pageIndex >= totalPages - 1}
                  onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                >
                  {t('Next page')}
                </button>
              </div>
            )}
          </div>
        )}

        {busy && <p className="dialog__lead">{t('Comparing pages...')}</p>}
        {compareError && (
          <p className="dialog__lead" role="alert">
            {t(compareError)}
          </p>
        )}

        {!busy && visual && (
          <div className="compare__body">
            {mode === 'side-by-side' ? (
              <div className="compare__sidegrid">
                <figure className="compare__pane">
                  <figcaption className="label">{leftDoc?.name ?? t('Base document (v1)')}</figcaption>
                  {visual.leftDataUrl && (
                    <img src={visual.leftDataUrl} alt={t('Base page comparison')} className="compare__img" />
                  )}
                </figure>
                <figure className="compare__pane">
                  <figcaption className="label">{rightDoc?.name ?? t('Revised document (v2)')}</figcaption>
                  {visual.rightDataUrl && (
                    <img src={visual.rightDataUrl} alt={t('Revised page comparison')} className="compare__img" />
                  )}
                </figure>
              </div>
            ) : (
              <figure className="compare__pane">
                <figcaption className="label">
                  {t('Overlay diff (red = removed, teal = added)')}
                </figcaption>
                {visual.overlayDataUrl && (
                  <img src={visual.overlayDataUrl} alt={t('Visual pixel overlay diff')} className="compare__img" />
                )}
              </figure>
            )}

            <div className="compare__hits">
              <h3 className="label">{t('Difference list')}</h3>
              {report && report.items.length === 0 ? (
                <p className="dialog__lead">{t('No text differences found on these documents.')}</p>
              ) : (
                <ul className="compare__hitlist">
                  {report?.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`compare__hitbtn${selectedHitId === item.id ? ' compare__hitbtn--active' : ''}`}
                        onClick={() => jumpToHit(item)}
                      >
                        <span className={`compare__tag compare__tag--${item.kind}`}>
                          {t(
                            item.kind === 'added'
                              ? 'Added'
                              : item.kind === 'removed'
                                ? 'Removed'
                                : 'Changed',
                          )}
                        </span>
                        <span className="compare__hitpage num">
                          {fillWords(t, 'p. {n}', { n: item.pageIndex + 1 })}
                        </span>
                        <span className="compare__hittext">
                          {item.leftText && <del>{item.leftText}</del>}
                          {item.rightText && <ins>{item.rightText}</ins>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="dialog__actions">
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t('Close')}
        </button>
      </div>
    </>
  );
}
