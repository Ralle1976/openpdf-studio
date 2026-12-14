import type { SessionState } from '../state/types';
import { InspectorGroup } from './InspectorGroup';
import { useWords } from './locale';
import { fillWords } from './words';

interface InspectorDocumentsProps {
  state: SessionState;
  /** Brings another document to the front. */
  onActivateDocument: (id: string) => void;
  /** Closes a document and forgets it. */
  onCloseDocument: (id: string) => void;
}

/**
 * The documents that are open, one row per file.
 *
 * The row shows the name of the file and how many pages it has; the second
 * button closes the file again.
 */
export function InspectorDocuments({ state, onActivateDocument, onCloseDocument }: InspectorDocumentsProps) {
  const t = useWords();

  return (
    <InspectorGroup label="Documents">
      <ul className="docs" role="listbox" aria-label={t('Open documents')}>
        {state.order.map((id) => {
          const entry = state.docs[id];
          if (!entry) return null;
          return (
            <li
              key={id}
              role="option"
              aria-selected={id === state.activeDocId}
              className={`docs__item ${id === state.activeDocId ? 'docs__item--active' : ''}`}
            >
              <button
                type="button"
                className="docs__name"
                onClick={() => onActivateDocument(id)}
                aria-label={fillWords(t, 'Show {name}', { name: entry.name })}
              >
                {entry.name}
                <span className="docs__pages num">{entry.pageCount}</span>
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label={fillWords(t, 'Close {name}', { name: entry.name })}
                onClick={() => onCloseDocument(entry.id)}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </InspectorGroup>
  );
}
