import { exportLossMessage } from '../core/exportLoss';
import type { ExportLoss } from '../core/exportLoss';
import { pdfaLevelLabel } from '../core/pdfa';
import type { ExportMetrics } from '../state/types';
import { useLossWords, useWords } from './locale';
import { fillWords } from './words';

interface ExportWarningProps {
  /** The kinds of loss the last export named. */
  losses: readonly ExportLoss[];
  /** What the export measured: the pages it proved, the ink it left behind. */
  metrics?: ExportMetrics;
  /** Takes the message away; the file that was written stays as it is. */
  onDismiss: () => void;
}

/**
 * What the last export left behind.
 *
 * The message is a status region: a screen reader announces it and it takes
 * no focus, so the work the user is in the middle of is not taken away from
 * them by a file that was written.
 */
export function ExportWarning({ losses, metrics, onDismiss }: ExportWarningProps) {
  const words = useLossWords();
  const t = useWords();
  const message = exportLossMessage(losses, words);
  const measurements = metrics ? measurementsOf(metrics, t) : '';
  if (message === '' && measurements === '') return null;

  return (
    <div className="banner banner--export" role="status" data-testid="export-warning">
      <span>{[message, measurements].filter(Boolean).join(' ')}</span>
      <button
        type="button"
        className="btn btn--ghost btn--icon"
        aria-label={t('Dismiss message')}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}

/** The measurements of the export as one line the status region carries. */
function measurementsOf(metrics: ExportMetrics, t: (word: string) => string): string {
  const parts: string[] = [];
  if (metrics.proofs.length > 0) {
    parts.push(
      `${t('The picture was proven by reading it back')}: ` +
        metrics.proofs
          .map((proof) => `${proof.file ? `${proof.file}: ` : ''}${t('page')} ${proof.page + 1} ${t('at')} ${proof.scale}`)
          .join(', '),
    );
  }
  if (metrics.hiddenAnnotations > 0) {
    parts.push(
      fillWords(t, metrics.hiddenAnnotations === 1 ? '{n} hidden annotation' : '{n} hidden annotations', {
        n: metrics.hiddenAnnotations,
      }),
    );
  }
  if (metrics.translucentInk > 0) parts.push(`${metrics.translucentInk} ${t('translucent ink')}`);
  if (metrics.sealed) {
    const perms = metrics.permissions;
    const allGranted = !perms || (perms.printing && perms.copying && perms.modifying);
    if (allGranted) {
      parts.push(
        t(
          'Sealed with AES-256 (revision 6). One password opens the file; it takes no right away. The seal blocks this tab while it writes.',
        ),
      );
    } else {
      const denied: string[] = [];
      if (!perms.printing) denied.push(t('printing'));
      if (!perms.copying) denied.push(t('copying'));
      if (!perms.modifying) denied.push(t('editing'));
      parts.push(
        fillWords(
          t,
          'Sealed with AES-256 (revision 6); restricted rights: no {list}. The seal blocks this tab while it writes.',
          { list: denied.join(', ') },
        ),
      );
    }
  }
  if (metrics.sanitize) {
    const {
      metadataCleared,
      hiddenAnnotationsRemoved,
      hiddenLayersRemoved,
      attachmentsRemoved,
      scriptsAndActionsRemoved,
      privatePageKeysRemoved,
      searchIndexesRemoved,
    } = metrics.sanitize;
    const total =
      metadataCleared +
      hiddenAnnotationsRemoved +
      hiddenLayersRemoved +
      attachmentsRemoved +
      scriptsAndActionsRemoved +
      privatePageKeysRemoved +
      searchIndexesRemoved;
    parts.push(
      fillWords(t, 'Sanitized document: {n} hidden items removed', { n: total }),
    );
  }
  if (metrics.compressionKeptOriginal) {
    parts.push(t('Kept original size because image re-encoding offered no reduction.'));
  }
  if (metrics.pdfa) {
    parts.push(fillWords(t, 'Exported as {level} (embedded fonts + XMP metadata)', {
      level: pdfaLevelLabel(metrics.pdfa),
    }));
  }
  if (metrics.redaction) {
    const { droppedPageKeys, orphanAnnotations, clearedOptions, contentGroups, hiddenGroups } = metrics.redaction;
    if (droppedPageKeys > 0) {
      parts.push(fillWords(t, '{n} page keys the redaction dropped', { n: droppedPageKeys }));
    }
    if (orphanAnnotations > 0) {
      parts.push(fillWords(t, '{n} popups and replies that went with their note', { n: orphanAnnotations }));
    }
    if (clearedOptions > 0) {
      parts.push(fillWords(t, '{n} lists of offered values that went with their field', { n: clearedOptions }));
    }
    if (contentGroups > 0) {
      parts.push(
        fillWords(t, '{n} optional-content groups in the file, {m} of them hidden', {
          n: contentGroups,
          m: hiddenGroups,
        }),
      );
    }
  }
  return parts.join('. ');
}
