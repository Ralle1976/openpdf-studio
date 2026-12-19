import { SIGNATURE_TYPE_PRESETS } from '../core/signatureVault';
import type { SignatureFontPreset } from '../core/signatureVault';
import { useWords } from './locale';

interface SignatureTypePreviewProps {
  text: string;
  preset: SignatureFontPreset;
  inkColor: string;
  onSelect: (preset: SignatureFontPreset) => void;
}

/**
 * Calligraphic typed signature preset selector and live paper preview.
 */
export function SignatureTypePreview({
  text,
  preset,
  inkColor,
  onSelect,
}: SignatureTypePreviewProps) {
  const t = useWords();
  const sample = text.trim() || 'A. Signature';

  return (
    <div className="sigtype">
      <span className="label">{t('Calligraphic style')}</span>
      <div className="sigtype__grid" role="group" aria-label={t('Calligraphic style')}>
        {SIGNATURE_TYPE_PRESETS.map((spec) => {
          const active = spec.id === preset;
          return (
            <button
              key={spec.id}
              type="button"
              className={`sigtype__card${active ? ' sigtype__card--active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelect(spec.id)}
            >
              <span
                className="sigtype__sample"
                style={{
                  color: inkColor,
                  fontFamily: spec.fontFamily,
                  fontStyle: spec.fontStyle,
                  fontWeight: spec.fontWeight,
                  letterSpacing: spec.letterSpacing,
                }}
              >
                {sample}
              </span>
              <span className="sigtype__name">{t(spec.label)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
