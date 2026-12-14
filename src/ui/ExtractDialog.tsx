import { useRef, useState } from 'react';

import { extractPlan, intervalLabel, intervalLiveCount, livePages, splitByRanges } from '../core/extract';
import { missingStretches } from '../core/range';
import type { RangeInterval } from '../core/range';
import { useWords } from './locale';
import { fillWords } from './words';
import type { Words } from './words';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

export interface ExtractDialogProps {
  pageCount: number;
  /** The numbers of the pages the user deleted; they are written to no file. */
  deleted?: readonly number[];
  /** Optional initial page expression (e.g. derived from selected thumbnails). */
  initialExpression?: string;
  onClose: () => void;
  onExtract: (expression: string) => void;
  onSplit: (expression: string) => void;
}

/**
 * The sentence about the pages the expression named and the document does not
 * have, in the short form `8-10`; stretches that touch or overlap are one.
 */
function missingNote(stretches: readonly RangeInterval[], t: Words): string | null {
  const merged: RangeInterval[] = [];
  for (const { from, to } of stretches) {
    const last = merged.at(-1);
    if (last && from <= last.to + 1 && to >= last.from - 1) {
      last.from = Math.min(last.from, from);
      last.to = Math.max(last.to, to);
    } else {
      merged.push({ from, to });
    }
  }
  if (merged.length === 0) return null;

  const pages = merged.map(({ from, to }) => (from === to ? `${from}` : `${from}-${to}`)).join(', ');
  // One page is one page, and a stretch is pages, however many it counts.
  const one = merged.length === 1 && merged[0]!.from === merged[0]!.to;
  return one
    ? fillWords(t, 'Page {n} is not in this document.', { n: pages })
    : fillWords(t, 'Pages {n} are not in this document.', { n: pages });
}

/**
 * The extract dialog: a page expression and the files it produces.
 *
 * The same expression serves both modes: one file that holds the named pages,
 * or one file per range of the expression. A page the user deleted is left
 * out of every file, so the dialog says so before anything is written.
 */
export function ExtractDialog({
  pageCount,
  deleted = [],
  initialExpression = '',
  onClose,
  onExtract,
  onSplit,
}: ExtractDialogProps) {
  const t = useWords();
  const [expression, setExpression] = useState(initialExpression);
  const [mode, setMode] = useState<'one' | 'each'>('one');
  const panel = useRef<HTMLDivElement>(null);

  // A modal that cannot be left with the keyboard keeps the user in it.
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const plan = extractPlan(expression, pageCount);
  const split = splitByRanges(expression, pageCount);
  const error = mode === 'one' ? plan.error : split.error;

  const rows =
    mode === 'one'
      ? plan.pages.map((page) => ({
          key: String(page),
          text: fillWords(t, 'Page {n}', { n: page }),
          gone: deleted.includes(page),
        }))
      : split.parts.map((part, index) => ({
          key: `${part.from}-${part.to}-${index}`,
          text: intervalLabel(part),
          gone: intervalLiveCount(part, deleted) === 0,
        }));

  // The files that are written are the ones that still hold a page.
  const written =
    mode === 'one'
      ? livePages(plan.pages, deleted).length
      : split.parts.filter((part) => intervalLiveCount(part, deleted) > 0).length;

  // The preview tells what the button will do, never what has happened.
  const summary =
    mode === 'one'
      ? fillWords(t, written === 1 ? 'One file with one page.' : 'One file with {n} pages.', {
          n: written,
        })
      : fillWords(t, written === 1 ? '{n} file in total.' : '{n} files in total.', { n: written });

  // The pages the user named and the document does not have. The grammar drops
  // them, but the person who named them has to be told: the count of the
  // result alone would leave them guessing.
  const note = missingNote(missingStretches(expression, pageCount), t);

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Extract pages')}>
      <div className="dialog__panel" ref={panel}>
        <h2 className="dialog__title">{t('Extract pages')}</h2>
        <p className="dialog__lead">
          {t('Name the pages to take out —')} <code>1-3, 5, 8-10</code>{' '}
          {t(
            'takes the first three pages, the fifth and the eighth to the tenth. Pages that are not listed stay out of the result.',
          )}
        </p>

        <label className="dialog__label" htmlFor="extract-expression">
          {t('Pages')}
        </label>
        <input
          id="extract-expression"
          className="input"
          placeholder="1-3, 5, 8-10"
          value={expression}
          aria-invalid={error !== null}
          aria-describedby="extract-message"
          onChange={(event) => setExpression(event.target.value)}
        />

        {/* The line is always there, so the field keeps its place when a message comes. */}
        <p id="extract-message" className="dialog__message" role="alert">
          {error === 'range-reversed' ? t('The page list must ascend') : error ? t('Not a page number') : null}
        </p>

        <span className="dialog__label" id="extract-mode-label">
          {t('Output')}
        </span>
        <div className="dialog__modes" role="group" aria-labelledby="extract-mode-label">
          <label className="dialog__radio">
            <input
              type="radio"
              name="extract-mode"
              aria-label={t('Write the pages into one file')}
              checked={mode === 'one'}
              onChange={() => setMode('one')}
            />
            <span>{t('One file')}</span>
          </label>
          <label className="dialog__radio">
            <input
              type="radio"
              name="extract-mode"
              aria-label={t('Write one file per range')}
              checked={mode === 'each'}
              onChange={() => setMode('each')}
            />
            <span>{t('One file per range')}</span>
          </label>
        </div>

        <div className="dialog__preview">
          <span className="label">{mode === 'one' ? t('Pages in the output') : t('Files to write')}</span>
          {rows.length === 0 ? (
            // An invalid list is explained by the message; it is not a file.
            <p className="dialog__meta">{error ? t('Nothing to write.') : t('No pages named yet.')}</p>
          ) : (
            <p className="dialog__meta num">{summary}</p>
          )}

          {/* A page that is not there is named also when it is the only one
              named: "No pages named yet" would say the person typed nothing. */}
          {note && <p className="dialog__note">{note}</p>}

          {rows.length > 0 && (
            // The pages of the output carry their own numbers. A number of the
            // list in front of them would contradict them.
            <ol
              className={`dialog__parts${mode === 'one' ? ' dialog__parts--pages' : ''}`}
              data-testid="extract-preview"
            >
              {rows.map((row) => (
                <li key={row.key} className="num">
                  {row.text}
                  {row.gone ? t(' · deleted') : ''}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={error !== null || written === 0}
            onClick={() => (mode === 'one' ? onExtract(expression) : onSplit(expression))}
          >
            {mode === 'one' ? t('Extract & export') : t('Extract each range & export')}
          </button>
        </div>
      </div>
    </div>
  );
}
