import { keptNoticeText } from '../core/keep';
import type { KeptNotice as Notice } from '../core/keep';
import { waitingText } from '../state/waiting';
import type { SealedWork } from '../state/types';
import { useNoticeWords, useWords } from './locale';

interface KeptNoticeProps {
  notice: Notice;
  /** The work kept on sealed files, waiting for the password of its file (§4.22). */
  waiting: SealedWork[];
  /** Throws the kept work away. */
  onDiscard: () => void;
  /** Asks for the password of the waiting work. */
  onUnlock: () => void;
  /**
   * Takes the notice away. Work kept in this browser stays as it is; work that
   * a session file carried leaves the session with the notice — the file holds
   * it still.
   */
  onDismiss: () => void;
}

/**
 * The notice of what the last start brought back, or could not, and of the
 * work that waits for the password of its file.
 *
 * A record that could not be read cannot be waved away, and work kept in this
 * browser on a sealed file cannot either: nothing else says that work is
 * standing in the browser, outside every open document.
 */
export function KeptNotice({ notice, waiting, onDiscard, onUnlock, onDismiss }: KeptNoticeProps) {
  const words = useNoticeWords();
  const t = useWords();
  const keptHere = waiting.some((entry) => entry.inSlot);
  const text = [keptNoticeText(notice, words), waitingText(waiting, words)]
    .filter((part) => part.length > 0)
    .join(' ');
  const discardable = notice.unreadable || notice.restored.length > 0 || keptHere;
  return (
    <div className="banner banner--kept" role="status" data-testid="kept-notice">
      <span>{text}</span>
      {waiting.length > 0 && (
        <button type="button" className="btn btn--ghost" onClick={onUnlock}>
          {t('Enter password')}
        </button>
      )}
      {discardable && (
        <button type="button" className="btn btn--ghost" onClick={onDiscard}>
          {t('Discard')}
        </button>
      )}
      {!notice.unreadable && !keptHere && (
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          aria-label={t('Dismiss message')}
          onClick={onDismiss}
        >
          ×
        </button>
      )}
    </div>
  );
}
