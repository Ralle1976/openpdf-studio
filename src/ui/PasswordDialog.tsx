import { useRef, useState } from 'react';

import { useWords } from './locale';
import { fillWords } from './words';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

export interface PasswordDialogProps {
  /** The name of the file that asks. */
  name: string;
  /** Whether a password was given and did not open the file. */
  wrong: boolean;
  /** The question stands for work that was kept on the file (§4.22): the work comes back with the password. */
  kept: boolean;
  onClose: () => void;
  onSubmit: (password: string) => void;
}

/**
 * The question a sealed file asks before it shows anything: the password that
 * opens it. A password that does not open the file says so here, and the
 * question stays open until it is answered or turned down.
 *
 * A question that stands for work kept on the file says so, and its way out
 * is not a refusal: the work keeps waiting, and the notice names it.
 */
export function PasswordDialog({ name, wrong, kept, onClose, onSubmit }: PasswordDialogProps) {
  const t = useWords();
  const [value, setValue] = useState('');
  const panel = useRef<HTMLFormElement>(null);

  // A modal that cannot be left with the keyboard keeps the user in it.
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('The password of a file')}>
      <form
        className="dialog__panel"
        ref={panel}
        onSubmit={(event) => {
          event.preventDefault();
          if (value.length > 0) onSubmit(value);
        }}
      >
        <h2 className="dialog__title">{t('Password for the file')}</h2>
        <p className="dialog__lead">
          {kept
            ? fillWords(t, 'The file {name} is sealed. The work kept on it comes back with the password.', { name })
            : fillWords(t, 'The file {name} is sealed.', { name })}
        </p>

        {wrong && (
          <p id="password-message" className="dialog__message" role="alert">
            {t('This password does not open the file.')}
          </p>
        )}

        <label className="dialog__label" htmlFor="password-value">
          {t('Password')}
        </label>
        <input
          id="password-value"
          className="input"
          type="password"
          autoComplete="off"
          value={value}
          aria-invalid={wrong}
          aria-describedby={wrong ? 'password-message' : undefined}
          onChange={(event) => setValue(event.target.value)}
        />

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {kept ? t('Not now') : t('Cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={value.length === 0}>
            {t('Open the file')}
          </button>
        </div>
      </form>
    </div>
  );
}
