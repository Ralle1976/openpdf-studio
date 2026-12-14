import { useRef, useState } from 'react';

import type { Point } from '../core/types';
import type { SignatureDraft } from '../state/types';
import { useWords } from './locale';
import { SignaturePad } from './SignaturePad';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

interface SignatureDialogProps {
  onClose: () => void;
  /** Hands the signature to the workbench, which places it on the page. */
  onPlace: (draft: SignatureDraft) => void;
}

/**
 * The signature dialog.
 *
 * A signature is either drawn with the pointer or typed; both become the same
 * layer of ink, so the file cannot tell them apart afterwards.
 */
export function SignatureDialog({ onClose, onPlace }: SignatureDialogProps) {
  const t = useWords();
  const [mode, setMode] = useState<'draw' | 'type'>('draw');
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [text, setText] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const ready = mode === 'draw' ? strokes.length > 0 : text.trim().length > 0;

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Signature')}>
      <div className="dialog__panel" ref={panel}>
        <h2 className="dialog__title">{t('Signature')}</h2>

        <div className="dialog__tabs" role="group" aria-label={t('Signature kind')}>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === 'draw'}
            onClick={() => setMode('draw')}
          >
            {t('Draw')}
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === 'type'}
            onClick={() => setMode('type')}
          >
            {t('Type')}
          </button>
        </div>

        {mode === 'draw' ? (
          <>
            <SignaturePad strokes={strokes} onChange={setStrokes} />
            <div className="dialog__actions dialog__actions--split">
              {/* Nothing is drawn, so there is nothing to clear: a button that is
               * on beside an empty pad reads as the equal of the pad. */}
              <button
                type="button"
                className="btn"
                aria-label={t('Clear signature')}
                disabled={strokes.length === 0}
                onClick={() => setStrokes([])}
              >
                {t('Clear')}
              </button>
            </div>
          </>
        ) : (
          <label className="inspector__field">
            <span className="label">{t('Name')}</span>
            <input
              className="input"
              aria-label={t('Typed signature')}
              value={text}
              placeholder="A. Signature"
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        )}

        <p className="inspector__note">
          {t('The signature is placed on the page with the next click, and it is burned into the file.')}
        </p>

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            aria-label={t('Place the signature')}
            disabled={!ready}
            onClick={() => onPlace({ strokes: mode === 'draw' ? strokes : [], text: mode === 'type' ? text.trim() : '' })}
          >
            {t('Place signature')}
          </button>
        </div>
      </div>
    </div>
  );
}
