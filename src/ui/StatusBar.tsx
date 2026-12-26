import { BUILD_LABEL } from '../core/buildInfo';
import { formatBytes } from '../core/format';
import { KEPT_TEXT } from '../core/keep';
import { paperName } from '../core/paper';
import { spreadStatus } from '../core/spread';
import type { KeepWarning } from '../state/keepRecord';
import manifest from '../../docs/help-manifest.json';
import { useRef } from 'react';
import { ShieldLocalIcon } from './icons';
import { useWords } from './locale';
import { fillWords } from './words';
import { nearestLivePosition } from '../state/selectors';
import type { DocumentState } from '../state/types';
import { useStatusBarYield } from './useStatusBarYield';

interface StatusBarProps {
  doc: DocumentState | null;
  /** Position of the active page inside the current page order. */
  activePosition: number;
  /** Number of pages the document shows, deleted ones excluded. */
  totalPages: number;
  /** The document carries changes that were not written to disk. */
  dirty: boolean;
  /** The changes of the document are kept in the browser profile (§4.19). */
  kept?: boolean;
  /** The changes of the document are not kept, and why. */
  warning?: KeepWarning | null;
  /** Hint line, e.g. while a markup tool is armed. */
  hint?: string | null;
  /** Current zoom percentage. */
  zoom?: number;
  /** Two-page book view is active (§12). */
  twoPages?: boolean;
  /** First page stands alone in two-page book view (§12). */
  coverPage?: boolean;
  exportRunning?: boolean;
  exportProgress?: { current: number; total: number; label: string } | null;
  onCancelExport?: () => void;
}

/** 1-based slot numbers for every live (non-deleted) page in rail order. */
function liveSlotNumbers(doc: DocumentState | null): number[] {
  if (!doc) return [];
  const slots: number[] = [];
  for (let i = 0; i < doc.order.length; i += 1) {
    if (!doc.order[i]!.deleted) slots.push(i + 1);
  }
  return slots;
}

/** 0-based index of `activePosition` among non-deleted pages, or -1 if deleted/missing. */
function visiblePageIndex(doc: DocumentState | null, activePosition: number): number {
  if (!doc) return -1;
  let seen = 0;
  for (let i = 0; i < doc.order.length; i += 1) {
    if (doc.order[i]!.deleted) continue;
    if (i === activePosition) return seen;
    seen += 1;
  }
  return -1;
}

/**
 * The status bar of the workbench.
 *
 * Its right hand side is the *measure strip*: the real geometry of the active
 * page next to the size of the file. The link to the source stands outside the
 * live region at the very end of the bar (AT-U162). A bar too narrow for
 * everything yields its readings in a fixed order (`useStatusBarYield`).
 */
export function StatusBar({
  doc,
  activePosition,
  totalPages,
  dirty,
  kept = false,
  warning = null,
  hint,
  zoom,
  twoPages = false,
  coverPage = false,
  exportRunning = false,
  exportProgress = null,
  onCancelExport,
}: StatusBarProps) {
  const t = useWords();
  const live = useRef<HTMLDivElement>(null);
  useStatusBarYield(live);
  const hasLive = Boolean(doc && totalPages > 0 && doc.order.some((entry) => !entry.deleted));
  const livePosition = doc && hasLive ? nearestLivePosition(doc.order, activePosition) : activePosition;
  const sourceIndex = doc && hasLive ? doc.order[livePosition]?.sourceIndex : undefined;
  const size = sourceIndex === undefined ? undefined : doc?.pageSizes[sourceIndex];
  const format = size ? paperName(size.width, size.height) : null;
  const visibleIndex = hasLive ? visiblePageIndex(doc, livePosition) : -1;
  const liveSlots = hasLive ? liveSlotNumbers(doc) : [];
  const spread = twoPages && doc && visibleIndex >= 0 ? spreadStatus(visibleIndex, totalPages, coverPage) : null;
  const singlePageText = doc && hasLive ? fillWords(t, 'Page {n} / {m}', { n: livePosition + 1, m: doc.order.length }) : null;
  const spreadPageText = (() => {
    if (!spread || !doc) return null;
    const totalSlots = doc.order.length;
    if (spread.pages.length === 2) {
      const a = liveSlots[spread.pages[0] - 1] ?? spread.pages[0];
      const b = liveSlots[spread.pages[1] - 1] ?? spread.pages[1];
      const template = b === a + 1 ? 'Pages {a}–{b} / {m}' : 'Pages {a}, {b} / {m}';
      return fillWords(t, template, { a, b, m: totalSlots });
    }
    const n = liveSlots[spread.pages[0] - 1] ?? spread.pages[0];
    return fillWords(t, 'Page {n} / {m}', { n, m: totalSlots });
  })();

  return (
    <footer className="status">
      {/* The live region stops before the link: a reading would otherwise name
       * "GitHub" again at every change of the page. */}
      <div className="status__live" role="status" aria-label={t('Status bar')} ref={live}>
        <span className="status__document">
          <span className="status__docname">{doc ? doc.name : t('No document open')}</span>
          {dirty && (
            <span className="status__dirty" data-testid="dirty-indicator">
              {t('Unsaved changes')}
            </span>
          )}
        </span>

        <span className="status__privacy">
          <ShieldLocalIcon />
          <span>{t('Local · Zero uploads')}</span>
        </span>

        {/* The warning wins over the kept reading. Both stand outside the document
         * name, which a narrow screen does not show. */}
        {warning ? (
          <span className="status__warning" data-testid="keep-warning" title={warning.reason}>
            {warning.text}
            <span className="visually-hidden">: {warning.reason}</span>
          </span>
        ) : (
          kept && (
            <span className="status__kept" data-testid="kept-indicator">
              {t(KEPT_TEXT)}
            </span>
          )
        )}

        {hint && (
          <span className="status__hint" data-testid="status-hint">
            {hint}
          </span>
        )}

        {exportRunning && (
          <span className="status__export" data-testid="status-export-progress">
            <span className="num">
              {exportProgress
                ? fillWords(t, 'Exporting {label} ({current} / {total})', {
                    label: exportProgress.label,
                    current: exportProgress.current,
                    total: exportProgress.total,
                  })
                : t('Exporting document...')}
            </span>
            {onCancelExport && (
              <button
                type="button"
                className="btn btn--danger status__cancel"
                aria-label={t('Cancel export')}
                onClick={onCancelExport}
              >
                {t('Cancel')}
              </button>
            )}
          </span>
        )}

        {doc && (
          <span className="status__measure num" data-testid="measure-strip">
            {hasLive && (
              <span data-testid="active-page">
                {spreadPageText ?? singlePageText}
              </span>
            )}
            {spread && (
              <>
                <span className="status__spread-sep" aria-hidden="true"> · </span>
                <span className="status__spread" data-testid="spread-indicator">
                  {fillWords(t, 'Spread {n} / {m}', { n: spread.index, m: spread.total })}
                </span>
              </>
            )}
            {/* What follows the page comes in parts that give way one after
             * the other when the bar is too narrow; a phone leaves the
             * geometry and the weight out from the start, and the page rail
             * names them as well. */}
            {size && (
              <span className="status__geometry">
                <span aria-hidden="true"> · </span>
                <span data-testid="page-size">
                  {Math.round(size.width)} × {Math.round(size.height)} pt
                </span>
                {format && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span data-testid="paper-format">{format}</span>
                  </>
                )}
              </span>
            )}
            <span className="status__weight">
              <span aria-hidden="true"> · </span>
              <span data-testid="file-size">{formatBytes(doc.sizeBytes)}</span>
            </span>
            {zoom !== undefined && (
              <span className="status__zoom">
                <span aria-hidden="true"> · </span>
                <span data-testid="status-zoom">{`${Math.round(zoom)}%`}</span>
              </span>
            )}
          </span>
        )}
      </div>

      <span className="status__version num" data-testid="status-version">
        {BUILD_LABEL}
      </span>

      <a className="status__link" href={manifest.repoUrl} target="_blank" rel="noopener noreferrer">
        GitHub
      </a>
    </footer>
  );
}
