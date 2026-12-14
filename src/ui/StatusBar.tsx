import { formatBytes } from '../core/format';
import { KEPT_TEXT } from '../core/keep';
import { paperName } from '../core/paper';
import type { KeepWarning } from '../state/keepRecord';
import { ShieldLocalIcon } from './icons';
import { useWords } from './locale';
import { fillWords } from './words';
import type { DocumentState } from '../state/types';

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
  exportRunning?: boolean;
  exportProgress?: { current: number; total: number; label: string } | null;
  onCancelExport?: () => void;
}

/**
 * The status bar of the workbench.
 *
 * Its right hand side is the *measure strip*: the real geometry of the active
 * page next to the size of the file.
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
  exportRunning = false,
  exportProgress = null,
  onCancelExport,
}: StatusBarProps) {
  const t = useWords();
  const sourceIndex = doc ? doc.order[activePosition]?.sourceIndex : undefined;
  const size = sourceIndex === undefined ? undefined : doc?.pageSizes[sourceIndex];
  const format = size ? paperName(size.width, size.height) : null;

  return (
    <footer className="status" role="status" aria-label={t('Status bar')}>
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
              className="btn btn--danger"
              style={{ padding: '2px 8px', fontSize: 11, minHeight: 24 }}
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
          <span data-testid="active-page">
            {fillWords(t, 'Page {n} / {m}', { n: activePosition + 1, m: totalPages })}
          </span>
          {size && (
            <>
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
            </>
          )}
          <span aria-hidden="true"> · </span>
          <span data-testid="file-size">{formatBytes(doc.sizeBytes)}</span>
          {zoom !== undefined && (
            <>
              <span aria-hidden="true"> · </span>
              <span data-testid="status-zoom">{`${Math.round(zoom)}%`}</span>
            </>
          )}
        </span>
      )}
    </footer>
  );
}
