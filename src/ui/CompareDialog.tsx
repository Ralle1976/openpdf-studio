import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import type { PdfDiffReport, PdfTextDiffItem } from '../core/pdfDiff';
import { offerRevisionDiffPair } from '../pdf/templates';
import { comparePdfDocuments, renderPageVisualDiff } from '../pdf/pdfDiff';
import type { RenderedPageDiff } from '../pdf/pdfDiff';
import type { DocumentState } from '../state/types';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';
import { fillWords } from './words';

export interface CompareDialogProps {
  docs: readonly DocumentState[];
  initialLeftId?: string | null;
  initialRightId?: string | null;
  onAddFiles: (files: File[]) => Promise<void>;
  onLoadDemoPair: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => Promise<void>;
  onClose: () => void;
}

type DiffViewMode = 'side-by-side' | 'overlay';

export function CompareDialog({
  docs,
  initialLeftId,
  initialRightId,
  onAddFiles,
  onLoadDemoPair,
  onClose,
}: CompareDialogProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const [leftId, setLeftId] = useState<string>(() => initialLeftId ?? docs[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(
    () => initialRightId ?? docs[1]?.id ?? docs[0]?.id ?? '',
  );
  const [mode, setMode] = useState<DiffViewMode>('side-by-side');
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedHitId, setSelectedHitId] = useState<string | null>(null);
  const [report, setReport] = useState<PdfDiffReport | null>(null);
  const [visual, setVisual] = useState<RenderedPageDiff | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialLeftId && docs.some((d) => d.id === initialLeftId)) setLeftId(initialLeftId);
    if (initialRightId && docs.some((d) => d.id === initialRightId)) setRightId(initialRightId);
  }, [initialLeftId, initialRightId, docs]);

  useEffect(() => {
    if (!leftId && docs[0]) setLeftId(docs[0].id);
    if (!rightId && docs.length > 1) setRightId(docs[1]!.id);
  }, [docs, leftId, rightId]);

  const leftDoc = useMemo(() => docs.find((d) => d.id === leftId) ?? null, [docs, leftId]);
  const rightDoc = useMemo(() => docs.find((d) => d.id === rightId) ?? null, [docs, rightId]);

  useEffect(() => {
    if (!leftDoc || !rightDoc) {
      setReport(null);
      setVisual(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    void comparePdfDocuments(
      leftDoc.viewer,
      leftDoc.pageCount,
      rightDoc.viewer,
      rightDoc.pageCount,
    ).then((nextReport) => {
      if (cancelled) return;
      setReport(nextReport);
      setPageIndex(nextReport.summary.changedPages[0] ?? 0);
      setBusy(false);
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

  const onPickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length === 0) return;
    await onAddFiles(files);
  };

  const loadSampleRevision = async () => {
    setBusy(true);
    try {
      const pair = await offerRevisionDiffPair();
      await onLoadDemoPair(pair.v1Name, pair.v1Bytes, pair.v2Name, pair.v2Bytes);
    } finally {
      setBusy(false);
    }
  };

  const totalPages = report?.summary.totalPages ?? 0;

  const jumpToHit = (item: PdfTextDiffItem) => {
    setSelectedHitId(item.id);
    setPageIndex(item.pageIndex);
  };

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Compare PDFs')}>
      <div className="dialog__panel dialog__panel--xl dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <div className="compare__headrow">
            <div>
              <h2 className="dialog__title">{t('Compare PDFs')}</h2>
              <p className="dialog__lead">
                {t('Inspect text and pixel differences side by side or in an overlay view.')}
              </p>
            </div>
            <div className="compare__headbtns">
              <input
                ref={uploadInput}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="visually-hidden"
                aria-label={t('Add PDFs to compare')}
                tabIndex={-1}
                onChange={(event) => void onPickFile(event)}
              />
              <button type="button" className="btn" onClick={() => uploadInput.current?.click()}>
                {t('Add PDF file...')}
              </button>
              <button type="button" className="btn" onClick={() => void loadSampleRevision()}>
                {t('Load demo pair')}
              </button>
            </div>
          </div>

          <div className="compare__controls">
            <label className="compare__select">
              <span className="label">{t('Base document (v1)')}</span>
              <select
                className="input"
                aria-label={t('Base document (v1)')}
                value={leftId}
                onChange={(event) => setLeftId(event.target.value)}
              >
                {docs.length === 0 && <option value="">{t('No document')}</option>}
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="compare__select">
              <span className="label">{t('Revised document (v2)')}</span>
              <select
                className="input"
                aria-label={t('Revised document (v2)')}
                value={rightId}
                onChange={(event) => setRightId(event.target.value)}
              >
                {docs.length === 0 && <option value="">{t('No document')}</option>}
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="compare__modegroup" role="group" aria-label={t('Diff view mode')}>
              <button
                type="button"
                className={`btn${mode === 'side-by-side' ? ' btn--primary' : ''}`}
                aria-pressed={mode === 'side-by-side'}
                onClick={() => setMode('side-by-side')}
              >
                {t('Side by side')}
              </button>
              <button
                type="button"
                className={`btn${mode === 'overlay' ? ' btn--primary' : ''}`}
                aria-pressed={mode === 'overlay'}
                onClick={() => setMode('overlay')}
              >
                {t('Pixel overlay')}
              </button>
            </div>
          </div>
        </div>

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
      </div>
    </div>
  );
}
