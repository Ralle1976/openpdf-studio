import type { JSX } from 'react';

import type { OutlineEntry } from '../core/outline';
import { useWords } from './locale';
import { fillWords } from './words';
import type { Words } from './words';

export interface OutlinePanelProps {
  entries: readonly OutlineEntry[];
  onOpen: (entry: OutlineEntry) => void;
}

/**
 * The bookmarks of the document, as the tree they are stored in.
 */
function renderTree(
  entries: readonly OutlineEntry[],
  onOpen: (entry: OutlineEntry) => void,
  t: Words,
): JSX.Element {
  return (
    <ul className="outline__list">
      {entries.map((entry) => {
        const page = entry.pageIndex;
        const resolved = page !== null;

        return (
          <li className="outline__item" key={entry.id}>
            <button
              type="button"
              className={`outline__link${resolved ? '' : ' outline__link--muted'}`}
              aria-label={
                resolved
                  ? fillWords(t, '{title}, page {page}', { title: entry.title, page: page + 1 })
                  : fillWords(t, '{title}, destination unknown', { title: entry.title })
              }
              aria-disabled={resolved ? undefined : true}
              onClick={() => {
                if (resolved) onOpen(entry);
              }}
            >
              <span className="outline__title">{entry.title}</span>
              {page !== null && (
                <span className="outline__page num">{fillWords(t, 'p. {n}', { n: page + 1 })}</span>
              )}
            </button>
            {entry.children.length > 0 && renderTree(entry.children, onOpen, t)}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The outline of the document.
 *
 * A bookmark whose destination cannot be resolved stays visible, but it does
 * not open anything.
 */
export function OutlinePanel({ entries, onOpen }: OutlinePanelProps): JSX.Element {
  const t = useWords();
  return (
    <section className="outline" aria-label={t('Bookmarks')}>
      {entries.length === 0 ? (
        <p className="outline__note">{t('This document has no bookmarks.')}</p>
      ) : (
        renderTree(entries, onOpen, t)
      )}
    </section>
  );
}
