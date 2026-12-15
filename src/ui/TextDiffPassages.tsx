/**
 * The list of the passages of the word compare (§11, Wave P6).
 *
 * The list is filtered by the kind of a passage; a kind that is filtered out
 * is hidden, never merged into another, so each kind stays reachable. A
 * passage names its page, so the one chosen tells the dialog which page to
 * mark it on.
 */
import { useMemo } from 'react';
import type { ReactElement } from 'react';

import type { PageWordDiff, WordPassage } from '../core/wordDiff';
import { useWords } from './locale';
import { fillWords } from './words';

/** The kinds the list of passages is filtered by. */
export type PassageFilter = 'all' | 'added' | 'removed' | 'changed';

/** Where a passage stands: its page and its place in the page's list. */
export interface PassageRef {
  pageIndex: number;
  index: number;
  passage: WordPassage;
}

const FILTERS: readonly PassageFilter[] = ['all', 'added', 'removed', 'changed'];

const passageKey = (ref: { pageIndex: number; index: number }): string =>
  `${ref.pageIndex}:${ref.index}`;

export function TextDiffPassages({
  pages,
  filter,
  onFilter,
  selectedKey,
  onSelect,
}: {
  pages: readonly PageWordDiff[];
  filter: PassageFilter;
  onFilter: (filter: PassageFilter) => void;
  selectedKey: string | null;
  onSelect: (ref: PassageRef) => void;
}): ReactElement {
  const t = useWords();

  const refs = useMemo(
    () =>
      pages.flatMap((page) =>
        page.passages.map((passage, index) => ({ pageIndex: page.pageIndex, index, passage })),
      ),
    [pages],
  );
  const shown = refs.filter((ref) => filter === 'all' || ref.passage.kind === filter);

  const kindWord = (kind: PassageFilter): string =>
    kind === 'all'
      ? t('All')
      : kind === 'added'
        ? t('Added')
        : kind === 'removed'
          ? t('Removed')
          : t('Changed');

  return (
    <section className="textdiff__passages" aria-label={t('Passages')}>
      <div className="compare__modegroup" role="group" aria-label={t('Filter by kind')}>
        {FILTERS.map((kind) => (
          <button
            key={kind}
            type="button"
            className={`btn${filter === kind ? ' btn--primary' : ''}`}
            aria-pressed={filter === kind}
            onClick={() => onFilter(kind)}
          >
            {kindWord(kind)}
          </button>
        ))}
      </div>
      {refs.length === 0 ? (
        <p className="dialog__lead">{t('No text differences found on these documents.')}</p>
      ) : shown.length === 0 ? (
        <p className="dialog__lead">{t('No passages of this kind.')}</p>
      ) : (
        <ul className="compare__hitlist">
          {shown.map((ref) => (
            <li key={passageKey(ref)}>
              <button
                type="button"
                className={`compare__hitbtn${selectedKey === passageKey(ref) ? ' compare__hitbtn--active' : ''}`}
                onClick={() => onSelect(ref)}
              >
                <span className={`compare__tag compare__tag--${ref.passage.kind}`}>
                  {ref.passage.kind === 'added'
                    ? t('Added')
                    : ref.passage.kind === 'removed'
                      ? t('Removed')
                      : t('Changed')}
                </span>
                <span className="compare__hitpage num">
                  {fillWords(t, 'p. {n}', { n: ref.pageIndex + 1 })}
                </span>
                <span className="compare__hittext">
                  {ref.passage.leftText.length > 0 && <del>{ref.passage.leftText}</del>}
                  {ref.passage.rightText.length > 0 && <ins>{ref.passage.rightText}</ins>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
