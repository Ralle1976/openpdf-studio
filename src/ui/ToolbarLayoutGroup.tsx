/**
 * The group of the ribbon that says how the pages are shown: a page fitted to
 * the width of the canvas or as a whole page, and the pages one under the
 * other or two beside each other (§12).
 *
 * The way the pages lie is offered from the first document on: without pages
 * there is nothing to lay out, and the ribbon of the first screen keeps the
 * line it had. The cover is offered only while two pages are shown — one page
 * under the other, it would be a switch without a meaning.
 */
import type { JSX } from 'react';

import type { ZoomMode } from '../state/types';
import { CoverPageIcon, FitPageIcon, FitWidthIcon, TwoPagesIcon } from './icons';
import { useWords } from './locale';

interface ToolbarLayoutGroupProps {
  /** A document is open: without one there is nothing to fit or to lay out. */
  ready: boolean;
  zoomMode: ZoomMode;
  twoPages: boolean;
  coverPage: boolean;
  onFitWidth: () => void;
  onFitPage: () => void;
  onToggleTwoPages: () => void;
  onToggleCoverPage: () => void;
}

export function ToolbarLayoutGroup({
  ready,
  zoomMode,
  twoPages,
  coverPage,
  onFitWidth,
  onFitPage,
  onToggleTwoPages,
  onToggleCoverPage,
}: ToolbarLayoutGroupProps): JSX.Element {
  const t = useWords();

  return (
    <>
      <div className="toolbar__fit">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Fit width')}
          title={t('Fit width')}
          aria-pressed={ready && zoomMode === 'fit-width'}
          onClick={onFitWidth}
          disabled={!ready}
        >
          <FitWidthIcon />
          <span className="toolbar__btnlabel">{t('Fit width')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Fit page')}
          title={t('Fit page')}
          aria-pressed={ready && zoomMode === 'fit-page'}
          onClick={onFitPage}
          disabled={!ready}
        >
          <FitPageIcon />
          <span className="toolbar__btnlabel">{t('Fit page')}</span>
        </button>
      </div>
      {ready && (
        <div className="toolbar__pair toolbar__way">
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Two pages')}
            title={t('Two pages')}
            aria-pressed={twoPages}
            onClick={onToggleTwoPages}
          >
            <TwoPagesIcon />
            <span className="toolbar__btnlabel">{t('Two pages')}</span>
          </button>
          {twoPages && (
            <button
              type="button"
              className="btn toolbar__btn toolbar__btn--cover"
              title={t('Cover page')}
              aria-pressed={coverPage}
              onClick={onToggleCoverPage}
            >
              <CoverPageIcon />
              <span className="toolbar__btnlabel">{t('Cover page')}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}
