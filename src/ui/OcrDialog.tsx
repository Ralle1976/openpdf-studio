import { useEffect, useRef, useState } from 'react';

import { createSearchablePdfFromOcr } from '../pdf/ocr/recognizePage';
import { downloadPdf } from '../state/delivery';
import { scanPages } from '../state/ocr';
import type { PageScan } from '../state/ocr';
import type { DocumentState, ExportSettings } from '../state/types';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';
import { fillWords } from './words';

export interface OcrDialogProps {
  doc: DocumentState;
  /** The export settings: the pages are read the way an export writes them. */
  settings: ExportSettings;
  onOpenSearchable: (name: string, bytes: Uint8Array) => Promise<void>;
  onClose: () => void;
}

export function OcrDialog({ doc, settings, onOpenSearchable, onClose }: OcrDialogProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [scan, setScan] = useState<PageScan | null>(null);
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

    try {
      const next = await scanPages(doc, scope, {
        settings: { ...settings, signal: controller.signal },
        onProgress: (done, total) => setProgress({ done, total }),
      });
      if (!next.bytes.length) {
        setScan(null);
        setError(t('There is no page to write.'));
        return;
      }
      setScan(next);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : t('OCR could not read the document.'));
    } finally {
      setRunning(false);
    }
  };

  const results = scan?.pages ?? null;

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
    if (!scan) return;
    setRunning(true);
    try {
      const searchableBytes = await createSearchablePdfFromOcr(scan.bytes, scan.pages);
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
