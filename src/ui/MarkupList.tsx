import type { MarkupEntry } from '../state/selectors';
import { useWords } from './locale';
import { fillWords } from './words';

interface MarkupListProps {
  entries: readonly MarkupEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

/**
 * The annotations of the document, grouped by the page they sit on.
 */
export function MarkupList({ entries, selectedId, onSelect, onRemove }: MarkupListProps) {
  const t = useWords();

  if (entries.length === 0) {
    return <p className="inspector__note">{t('No markup yet.')}</p>;
  }

  return (
    <ul className="markuplist">
      {entries.map((entry) => (
        <li key={entry.markup.id}>
          <button
            type="button"
            className={`markuplist__item ${entry.markup.id === selectedId ? 'markuplist__item--active' : ''}`}
            aria-label={fillWords(t, '{kind} on page {n}', { kind: t(entry.markup.kind), n: entry.sourceIndex + 1 })}
            aria-pressed={entry.markup.id === selectedId}
            onClick={() => onSelect(entry.markup.id)}
          >
            <span className="markuplist__kind">{entry.markup.kind}</span>
            <span className="markuplist__page num">{fillWords(t, 'p. {n}', { n: entry.sourceIndex + 1 })}</span>
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            aria-label={fillWords(t, 'Delete {kind} on page {n}', { kind: t(entry.markup.kind), n: entry.sourceIndex + 1 })}
            onClick={() => onRemove(entry.markup.id)}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
