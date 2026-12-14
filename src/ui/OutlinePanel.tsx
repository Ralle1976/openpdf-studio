import { useState } from 'react';
import type { JSX } from 'react';

import type { OutlineEntry } from '../core/outline';
import { findOutline } from '../core/outline';
import { useWords } from './locale';
import { fillWords } from './words';
import type { Words } from './words';

export interface OutlinePanelProps {
  entries: readonly OutlineEntry[];
  onOpen: (entry: OutlineEntry) => void;
  activePageNumber?: number;
  onAddBookmark?: (title?: string, afterId?: string | null) => void;
  onRenameBookmark?: (id: string, title: string) => void;
  onDeleteBookmark?: (id: string) => void;
  onMoveBookmark?: (id: string, direction: 'up' | 'down') => void;
  onIndentBookmark?: (id: string) => void;
  onOutdentBookmark?: (id: string) => void;
}

function renderTree(
  entries: readonly OutlineEntry[],
  selectedId: string | null,
  onSelect: (entry: OutlineEntry) => void,
  t: Words,
): JSX.Element {
  return (
    <ul className="outline__list">
      {entries.map((entry) => {
        const page = entry.pageIndex;
        const resolved = page !== null;
        const selected = entry.id === selectedId;

        return (
          <li className="outline__item" key={entry.id}>
            <button
              type="button"
              className={`outline__link${resolved ? '' : ' outline__link--muted'}${selected ? ' outline__link--selected' : ''}`}
              aria-current={selected ? 'true' : undefined}
              aria-label={
                resolved
                  ? fillWords(t, '{title}, page {page}', { title: entry.title, page: page + 1 })
                  : fillWords(t, '{title}, destination unknown', { title: entry.title })
              }
              aria-disabled={resolved ? undefined : true}
              onClick={() => onSelect(entry)}
            >
              <span className="outline__title">{entry.title}</span>
              {page !== null && (
                <span className="outline__page num">{fillWords(t, 'p. {n}', { n: page + 1 })}</span>
              )}
            </button>
            {entry.children.length > 0 && renderTree(entry.children, selectedId, onSelect, t)}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The outline of the document, with interactive Acrobat-style authoring controls
 * for adding, renaming, nesting, reordering, and deleting bookmarks.
 */
export function OutlinePanel({
  entries,
  onOpen,
  activePageNumber = 1,
  onAddBookmark,
  onRenameBookmark,
  onDeleteBookmark,
  onMoveBookmark,
  onIndentBookmark,
  onOutdentBookmark,
}: OutlinePanelProps): JSX.Element {
  const t = useWords();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [editing, setEditing] = useState(false);

  const selectedEntry = selectedId ? findOutline(entries, selectedId) : null;

  const handleSelect = (entry: OutlineEntry) => {
    setSelectedId(entry.id);
    setEditing(false);
    if (entry.pageIndex !== null) onOpen(entry);
  };

  return (
    <section className="outline" aria-label={t('Bookmarks')}>
      {onAddBookmark && (
        <div className="outline__controls" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="input"
              aria-label={t('Bookmark title')}
              placeholder={fillWords(t, 'Page {n}', { n: activePageNumber })}
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
            />
            <button
              type="button"
              className="btn"
              aria-label={t('Add bookmark')}
              onClick={() => {
                onAddBookmark(titleDraft || undefined, selectedEntry?.id ?? null);
                setTitleDraft('');
              }}
            >
              {t('Add bookmark')}
            </button>
          </div>
          {selectedEntry && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {onRenameBookmark && !editing && (
                <button
                  type="button"
                  className="btn"
                  aria-label={t('Rename bookmark')}
                  onClick={() => {
                    setTitleDraft(selectedEntry.title);
                    setEditing(true);
                  }}
                >
                  {t('Rename')}
                </button>
              )}
              {editing && onRenameBookmark && (
                <button
                  type="button"
                  className="btn btn--primary"
                  aria-label={t('Save bookmark title')}
                  onClick={() => {
                    if (titleDraft.trim()) onRenameBookmark(selectedEntry.id, titleDraft);
                    setEditing(false);
                    setTitleDraft('');
                  }}
                >
                  {t('Save title')}
                </button>
              )}
              {onMoveBookmark && (
                <>
                  <button
                    type="button"
                    className="btn"
                    aria-label={t('Move bookmark up')}
                    onClick={() => onMoveBookmark(selectedEntry.id, 'up')}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn"
                    aria-label={t('Move bookmark down')}
                    onClick={() => onMoveBookmark(selectedEntry.id, 'down')}
                  >
                    ↓
                  </button>
                </>
              )}
              {onOutdentBookmark && (
                <button
                  type="button"
                  className="btn"
                  aria-label={t('Outdent bookmark')}
                  onClick={() => onOutdentBookmark(selectedEntry.id)}
                >
                  ←
                </button>
              )}
              {onIndentBookmark && (
                <button
                  type="button"
                  className="btn"
                  aria-label={t('Indent bookmark')}
                  onClick={() => onIndentBookmark(selectedEntry.id)}
                >
                  →
                </button>
              )}
              {onDeleteBookmark && (
                <button
                  type="button"
                  className="btn btn--danger"
                  aria-label={t('Delete bookmark')}
                  onClick={() => {
                    onDeleteBookmark(selectedEntry.id);
                    setSelectedId(null);
                    setEditing(false);
                  }}
                >
                  {t('Delete')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {entries.length === 0 ? (
        <p className="outline__note">{t('This document has no bookmarks.')}</p>
      ) : (
        renderTree(entries, selectedEntry?.id ?? null, handleSelect, t)
      )}
    </section>
  );
}
