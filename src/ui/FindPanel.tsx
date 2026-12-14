import { useEffect, useRef, useState } from 'react';

import type { SearchMatch } from '../core/search';
import { useWords } from './locale';
import { fillWords } from './words';

interface FindPanelProps {
  query: string;
  matches: readonly SearchMatch[];
  /** The hit that is shown, -1 when there is none. */
  cursor: number;
  onSearch: (query: string) => void;
  onMove: (delta: 1 | -1) => void;
  onRedactAll?: () => void;
}

/**
 * The find panel.
 *
 * The search runs while the user types, but only after a short pause, so a
 * long document is not searched for every key stroke.
 */
export function FindPanel({ query, matches, cursor, onSearch, onMove, onRedactAll }: FindPanelProps) {
  const t = useWords();
  const [value, setValue] = useState(query);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setValue(query);
  }, [query]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const schedule = (next: string) => {
    setValue(next);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onSearch(next), 220);
  };

  const total = matches.length;
  const shown = total === 0 ? 0 : cursor + 1;
  // Nothing was searched yet: a count of zero under an empty field reads as the
  // answer to a question nobody asked.
  const searched = query.trim().length > 0;

  return (
    <div className="find">
      <input
        type="search"
        className="input"
        aria-label={t('Find in document')}
        placeholder={t('Find in document')}
        value={value}
        onChange={(event) => schedule(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (timer.current !== null) window.clearTimeout(timer.current);
            onSearch(value);
          }
        }}
      />

      <div className="find__row">
        <span className="find__count num" data-testid="find-count">
          {!searched ? '' : total === 0 ? t('no hits') : fillWords(t, '{n} of {m}', { n: shown, m: total })}
        </span>
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Previous hit')}
          title={t('Previous hit')}
          disabled={total === 0}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Next hit')}
          title={t('Next hit')}
          disabled={total === 0}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
      </div>
      {total > 0 && onRedactAll && (
        <div className="find__redact">
          <button
            type="button"
            className="btn"
            aria-label={t('Redact all search hits')}
            onClick={onRedactAll}
          >
            {fillWords(t, 'Redact all ({n})', { n: total })}
          </button>
          <p className="inspector__note">
            {t('Marks every visible text-layer hit for redaction; reviewed and cut cleanly on export.')}
          </p>
        </div>
      )}
    </div>
  );
}
