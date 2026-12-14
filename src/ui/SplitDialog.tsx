import { useRef, useState } from 'react';

import { intervalLiveCount } from '../core/extract';
import { equalChunkParts } from '../core/pageOps';
import { splitPlan } from '../core/split';
import { useWords } from './locale';
import { fillWords } from './words';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

interface SplitDialogProps {
  pageCount: number;
  /** The numbers of the pages the user deleted; they are written to no file. */
  deleted?: readonly number[];
  onClose: () => void;
  onSplit: (separator: string) => void;
  onSplitEqualChunks?: (pagesPerChunk: number, asZip: boolean) => void;
}

/**
 * The split dialog: a separator expression and the parts it produces.
 *
 * A part whose pages are all deleted holds nothing to write: the dialog names
 * it, counts the files it will write, and waits when not one of them holds a
 * page.
 */
export function SplitDialog({
  pageCount,
  deleted = [],
  onClose,
  onSplit,
  onSplitEqualChunks,
}: SplitDialogProps) {
  const t = useWords();
  const [mode, setMode] = useState<'separator' | 'chunks'>('separator');
  const [separator, setSeparator] = useState('');
  const [chunkSize, setChunkSize] = useState(2);
  const [asZip, setAsZip] = useState(true);
  const plan =
    mode === 'chunks'
      ? equalChunkParts(pageCount, chunkSize)
      : splitPlan(separator, pageCount);
  const message =
    plan.error === 'range-reversed'
      ? t('The separator must ascend')
      : plan.error === 'invalid-chunk'
        ? t('Enter a positive page count')
        : plan.error
          ? t('Not a page number')
          : null;
  const panel = useRef<HTMLDivElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);
  const typed = separator.trim();

  const rows = plan.parts.map((part, index) => ({
    key: `${part.from}-${part.to}`,
    text: fillWords(t, 'Part {n} · pages {a}-{b}', { n: index + 1, a: part.from, b: part.to }),
    empty: intervalLiveCount(part, deleted) === 0,
  }));
  // The files that are written are the parts that still hold a page.
  const written = rows.filter((row) => !row.empty).length;
  const nothingLeft = rows.length > 0 && written === 0;

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Split document')}>
      <div className="dialog__panel" ref={panel}>
        <h2 className="dialog__title">{t('Split document')}</h2>
        {onSplitEqualChunks && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button
              type="button"
              className={`btn${mode === 'separator' ? ' btn--primary' : ''}`}
              onClick={() => setMode('separator')}
            >
              {t('Split points')}
            </button>
            <button
              type="button"
              className={`btn${mode === 'chunks' ? ' btn--primary' : ''}`}
              onClick={() => setMode('chunks')}
            >
              {t('Equal chunks')}
            </button>
          </div>
        )}
        {mode === 'chunks' ? (
          <>
            <p className="dialog__lead">{t('Split the document into fixed N-page files.')}</p>
            <label className="dialog__label" htmlFor="split-chunk-size">
              {t('Pages per file')}
            </label>
            <input
              id="split-chunk-size"
              type="number"
              min={1}
              max={Math.max(1, pageCount)}
              className="input num"
              value={chunkSize}
              onChange={(event) => setChunkSize(Math.max(1, Number(event.target.value) || 1))}
            />
            <label className="exportpanel__toggle" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={asZip}
                onChange={(event) => setAsZip(event.target.checked)}
              />
              <span>{t('Bundle split files as ZIP')}</span>
            </label>
          </>
        ) : (
          <>
            <p className="dialog__lead">{t('Name the first page of every part.')}</p>

            <label className="dialog__label" htmlFor="split-separator">
              {t('Separator')}
            </label>
            {/* No example stands in the field: a dimmed `1,4` was read as the value
             * by three readers, next to a preview that spoke of two files. */}
            <input
              id="split-separator"
              className="input"
              value={separator}
              aria-invalid={message !== null}
              aria-describedby="split-message split-example"
              onChange={(event) => setSeparator(event.target.value)}
            />

            <p id="split-example" className="dialog__hint">
              {t('Example:')} <code>1,4</code> {t('splits a six page document into pages 1-3 and 4-6.')}
            </p>
          </>
        )}

        {/* The line is always there, so the field keeps its place when a message comes. */}
        <p id="split-message" className="dialog__message" role="alert">
          {message}
        </p>

        <div className="dialog__preview">
          {/* The preview names the expression it was made from, so a reader never
           * has to guess which value the parts below belong to. */}
          <span className="label">{typed.length > 0 ? fillWords(t, 'Parts of {typed}', { typed }) : t('Parts')}</span>
          {rows.length === 0 ? (
            <p className="dialog__meta">
              {typed.length > 0 ? t('No part to preview.') : t('No part to preview — type the separator above.')}
            </p>
          ) : (
            <>
              <p className="dialog__meta num" data-testid="split-count">
                {fillWords(t, written === 1 ? '{n} file in total.' : '{n} files in total.', { n: written })}
              </p>
              {nothingLeft && (
                <p className="dialog__message" role="alert" data-testid="split-empty">
                  {t('Every page of these parts has been deleted — nothing would be written.')}
                </p>
              )}
              <ol className="dialog__parts" data-testid="split-preview">
                {rows.map((row) => (
                  <li key={row.key} className="num">
                    {row.text}
                    {row.empty ? t(' · no page left') : ''}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            aria-label={t('Split and export')}
            disabled={plan.error !== null || written === 0}
            onClick={() =>
              mode === 'chunks' && onSplitEqualChunks
                ? onSplitEqualChunks(chunkSize, asZip)
                : onSplit(separator)
            }
          >
            {t('Split & export')}
          </button>
        </div>
      </div>
    </div>
  );
}
