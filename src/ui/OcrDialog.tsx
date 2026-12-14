import { useEffect, useRef, useState } from 'react';

import { createSearchablePdfFromOcr, recognizeDocumentPages } from '../pdf/ocr/recognizePage';
import type { OcrPageResult } from '../pdf/ocr/recognizePage';
import { downloadPdf } from '../state/delivery';
import type { DocumentState } from '../state/types';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';
import { fillWords } from './words';

export interface OcrDialogProps {
  doc: DocumentState;
  onOpenSearchable: (name: string, bytes: Uint8Array) => Promise<void>;
  onClose: () => void;
}

export function OcrDialog({ doc, onOpenSearchable, onClose }: OcrDialogProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<OcrPageResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const runOcr = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    setCopied(false);

    const activeSourceIndex = doc.order[doc.active]?.sourceIndex ?? 0;
    const pageIndexes =
      scope === 'active'
        ? [activeSourceIndex]
        : Array.from({ length: doc.pageCount }, (_, idx) => idx);

    try {
      const next = await recognizeDocumentPages(doc.viewer, pageIndexes, {
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setResults(next);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : t('OCR could not read the document.'));
    } finally {
      setRunning(false);
    }
  };

  const fullText = results
    ? results
        .map((page) => `--- Page ${page.pageIndex + 1} ---\n${page.text}`)
        .join('\n\n')
    : '';

  const totalWords = results ? results.reduce((sum, p) => sum + p.words.length, 0) : 0;

  const copyText = async () => {
    if (!fullText) return;
    await navigator.clipboard?.writeText(fullText);
    setCopied(true);
  };

  const exportSearchable = async (openInWorkbench: boolean) => {
    if (!results) return;
    setRunning(true);
    try {
      const sourceBytes = new Uint8Array(await doc.source.arrayBuffer());
      const searchableBytes = await createSearchablePdfFromOcr(sourceBytes, results);
      const outName = doc.name.replace(/\.pdf$/i, '') + '-ocr.pdf';
      if (openInWorkbench) {
        await onOpenSearchable(outName, searchableBytes);
        onClose();
      } else {
        downloadPdf(searchableBytes, outName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('The searchable PDF could not be built.'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Recognize text (OCR)')}>
      <div className="dialog__panel dialog__panel--wide dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <h2 className="dialog__title">{t('Recognize text (OCR)')}</h2>
          <p className="dialog__lead">
            {t(
              'Runs 100% locally in your browser via bundled Tesseract worker data without uploading any page.',
            )}
          </p>
        </div>

        <div className="dialog__scroll">
          <div className="ocr__controls">
            <div className="inspector__field">
              <span className="label">{t('OCR language')}</span>
              <span className="compare__pill">{t('English + German (eng+deu)')}</span>
            </div>

            <label className="inspector__field">
              <span className="label">{t('Pages to scan')}</span>
              <select
                className="input"
                aria-label={t('Pages to scan')}
                disabled={running}
                value={scope}
                onChange={(event) => setScope(event.target.value as 'all' | 'active')}
              >
                <option value="all">{t('All document pages')}</option>
                <option value="active">{t('Active page only')}</option>
              </select>
            </label>
          </div>

          <div className="ocr__runrow">
            <button
              type="button"
              className="btn btn--primary"
              disabled={running}
              onClick={() => void runOcr()}
            >
              {running ? t('Recognizing text...') : t('Run local OCR')}
            </button>
            {running && (
              <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
                {t('Cancel')}
              </button>
            )}
            {progress && (
              <span className="ocr__status num">
                {fillWords(t, '{done} of {total} pages processed', {
                  done: progress.done,
                  total: progress.total,
                })}
              </span>
            )}
          </div>

          {error && (
            <p className="dialog__error" role="alert">
              {error}
            </p>
          )}

          {results && (
            <div className="ocr__results">
              <div className="ocr__stats">
                <span className="compare__pill compare__pill--added">
                  {fillWords(t, '{n} words recognized', { n: totalWords })}
                </span>
                <button type="button" className="btn" onClick={() => void copyText()}>
                  {copied ? t('Copied') : t('Copy recognized text')}
                </button>
              </div>
              <textarea
                className="input ocr__output"
                aria-label={t('Recognized text output')}
                readOnly
                value={fullText}
              />
            </div>
          )}
        </div>

        <div className="dialog__actions">
          {results && totalWords > 0 && (
            <>
              <button type="button" className="btn" disabled={running} onClick={() => void exportSearchable(false)}>
                {t('Download searchable PDF')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={running}
                onClick={() => void exportSearchable(true)}
              >
                {t('Open searchable PDF')}
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t('Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
