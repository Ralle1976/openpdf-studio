interface ErrorBannerProps {
  /** The message of the workbench. */
  message: string;
  /** Takes the message away. */
  onDismiss: () => void;
}

/**
 * The banner that carries a message of the workbench.
 */
import { useWords } from './locale';

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  const t = useWords();
  return (
    <div className="banner" role="alert">
      <span>{t(message)}</span>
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
