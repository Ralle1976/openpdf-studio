import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';

import {
  ChevronDownIcon,
  ChevronUpIcon,
  ClearTrashIcon,
  ExportSaveIcon,
  PrintIcon,
  SearchIcon,
} from './icons';
import { fillWords } from './words';
import { LocaleSwitch, useWords } from './locale';
import type { ToolbarProps } from './ToolbarProps';

interface ToolbarActionsProps extends Pick<
  ToolbarProps,
  | 'onSearch'
  | 'onMoveSearch'
  | 'searchQuery'
  | 'searchMatchesCount'
  | 'clearAll'
  | 'onClearAll'
  | 'onPrint'
  | 'onExport'
> {
  findInputRef?: RefObject<HTMLInputElement | null>;
  ready: boolean;
  searched: boolean;
  shownHit: number;
}

export function ToolbarActions({
  findInputRef,
  onSearch,
  onMoveSearch,
  searchQuery,
  searchMatchesCount,
  clearAll,
  onClearAll,
  onPrint,
  onExport,
  ready,
  searched,
  shownHit,
}: ToolbarActionsProps): JSX.Element {
  const t = useWords();
  const localFindRef = useRef<HTMLInputElement>(null);
  const inputRef = findInputRef ?? localFindRef;
  const findTimer = useRef<number | null>(null);
  const [findValue, setFindValue] = useState(searchQuery ?? '');

  useEffect(() => {
    setFindValue(searchQuery ?? '');
  }, [searchQuery]);

  useEffect(() => {
    return () => {
      if (findTimer.current !== null) window.clearTimeout(findTimer.current);
    };
  }, []);

  const scheduleFind = (next: string): void => {
    setFindValue(next);
    if (!onSearch) return;
    if (findTimer.current !== null) window.clearTimeout(findTimer.current);
    findTimer.current = window.setTimeout(() => onSearch(next), 220);
  };

  return (
    <div className="toolbar__actions">
      {onSearch && (
        <div className="toolbar__find">
          <SearchIcon />
          <input
            ref={inputRef}
            type="search"
            className="input toolbar__find-input"
            aria-label={t('Quick find')}
            placeholder={t('Find (Ctrl+F)')}
            disabled={!ready}
            value={findValue}
            onChange={(event) => scheduleFind(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (findTimer.current !== null) window.clearTimeout(findTimer.current);
                onSearch(findValue);
              }
            }}
          />
          {ready && searched && (
            <span className="toolbar__findcount num" data-testid="toolbar-find-count">
              {(searchMatchesCount ?? 0) === 0
                ? t('no hits')
                : fillWords(t, '{n} of {m}', { n: shownHit, m: searchMatchesCount ?? 0 })}
            </span>
          )}
          {onMoveSearch && (
            <>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Find previous')}
                title={t('Find previous')}
                disabled={!ready || (searchMatchesCount ?? 0) === 0}
                onClick={() => onMoveSearch(-1)}
              >
                <ChevronUpIcon />
              </button>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Find next')}
                title={t('Find next')}
                disabled={!ready || (searchMatchesCount ?? 0) === 0}
                onClick={() => onMoveSearch(1)}
              >
                <ChevronDownIcon />
              </button>
            </>
          )}
        </div>
      )}

      {clearAll && (
        <button
          type="button"
          className="btn btn--danger toolbar__btn"
          aria-label={t('Close everything and clear this browser')}
          title={t('Close everything and clear this browser')}
          onClick={onClearAll}
        >
          <ClearTrashIcon />
          <span>{t('Clear all')}</span>
        </button>
      )}

      <LocaleSwitch />

      <div className="toolbar__export">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Print document')}
          title={t('Print document')}
          onClick={onPrint}
          disabled={!ready}
        >
          <PrintIcon />
          <span className="toolbar__btnlabel">{t('Print')}</span>
        </button>
        <button
          type="button"
          className="btn btn--primary toolbar__btn"
          aria-label={t('Export document')}
          title={t('Export document')}
          onClick={onExport}
          disabled={!ready}
        >
          <ExportSaveIcon />
          <span>{t('Export')}</span>
        </button>
      </div>
    </div>
  );
}
