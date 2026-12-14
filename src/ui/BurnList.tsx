import type { BurnLayer } from '../core/types';
import type { BurnEntry } from '../state/selectors';
import { useWords } from './locale';
import { fillWords } from './words';

interface BurnListProps {
  entries: readonly BurnEntry[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<BurnLayer>) => void;
  onRemove: (id: string) => void;
}

const LABELS: Record<BurnLayer['kind'], string> = {
  text: 'Text',
  stamp: 'Stamp',
  // The mark of the export is the only *Watermark*; this layer is one slanted
  // word across a single page.
  watermark: 'Slanted text',
  signature: 'Signature',
  redaction: 'Redaction',
};

/**
 * The layers of flattened ink on the pages of the document.
 */
export function BurnList({ entries, selectedId, onSelect, onUpdate, onRemove }: BurnListProps) {
  const t = useWords();
  const selected = entries.find((entry) => entry.layer.id === selectedId) ?? null;

  return (
    <>
      {entries.length === 0 ? (
        <p className="inspector__note">{t('No flattened ink yet.')}</p>
      ) : (
        <ul className="markuplist">
          {entries.map((entry) => (
            <li key={entry.layer.id}>
              <button
                type="button"
                className={`markuplist__item ${entry.layer.id === selectedId ? 'markuplist__item--active' : ''}`}
                aria-label={fillWords(t, '{kind} on page {n}', { kind: t(LABELS[entry.layer.kind]), n: entry.sourceIndex + 1 })}
                aria-pressed={entry.layer.id === selectedId}
                onClick={() => onSelect(entry.layer.id)}
              >
                <span className="markuplist__kind">{LABELS[entry.layer.kind]}</span>
                <span className="markuplist__page num">{fillWords(t, 'p. {n}', { n: entry.sourceIndex + 1 })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="inspector__stack">
          <textarea
            className="input input--area"
            aria-label={t('Text of the layer')}
            value={selected.layer.text}
            onChange={(event) => onUpdate(selected.layer.id, { text: event.target.value })}
          />
          {selected.layer.kind === 'stamp' && (
            <label className="inspector__field">
              <span className="label">{t('Stamp subline')}</span>
              <input
                className="input"
                aria-label={t('Subline of the stamp')}
                placeholder="YYYY-MM-DD"
                value={selected.layer.subline ?? ''}
                onChange={(event) => onUpdate(selected.layer.id, { subline: event.target.value })}
              />
            </label>
          )}
          <div className="inspector__row">
            <label className="inspector__field">
              <span className="label">{t('Size')}</span>
              <input
                type="number"
                className="input"
                aria-label={t('Font size in points')}
                min={6}
                max={144}
                value={selected.layer.fontSize}
                onChange={(event) =>
                  onUpdate(selected.layer.id, { fontSize: Number(event.target.value) || 12 })
                }
              />
            </label>
            <label className="inspector__field">
              <span className="label">{t('Angle')}</span>
              <input
                type="number"
                className="input"
                aria-label={t('Angle in degrees')}
                min={-180}
                max={180}
                value={selected.layer.angle}
                onChange={(event) =>
                  onUpdate(selected.layer.id, { angle: Number(event.target.value) || 0 })
                }
              />
            </label>
          </div>
          <button
            type="button"
            className="btn"
            aria-label={t('Delete burned layer')}
            onClick={() => {
              onRemove(selected.layer.id);
              onSelect(null);
            }}
          >
            {t('Delete layer')}
          </button>
        </div>
      )}
    </>
  );
}
