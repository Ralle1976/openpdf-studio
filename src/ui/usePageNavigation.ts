import { useCallback, useEffect, useRef } from 'react';

import { useActions } from '../state/actions';
import { useCommands } from '../state/commands';
import { positionOfSource } from '../state/selectors';
import type { DocumentState, SearchState } from '../state/types';
import type { SelectMode } from './PageRail';

export interface PageNavigation {
  /** Selects a page in the rail: alone, toggled or as a range. A plain click
   * also brings the page into view. */
  select: (position: number, mode: SelectMode) => void;
  /** Brings a position into view, clamped to the document. */
  goTo: (position: number) => void;
  /** Brings the page of a bookmark into view. */
  openOutline: (entry: { pageIndex: number | null }) => void;
}

/**
 * The navigation of the workbench: which page is selected, which one is shown
 * and where the user goes next.
 *
 * The search belongs here as well, because a hit of the search is a page the
 * user wants to see.
 */
export function usePageNavigation(
  doc: DocumentState | null,
  search: SearchState,
): PageNavigation {
  const actions = useActions();
  const { setActivePage } = useCommands();

  const goTo = useCallback(
    (position: number) => {
      if (!doc || doc.order.length === 0) return;
      const clamped = Math.min(Math.max(position, 0), doc.order.length - 1);
      // Never activate a deleted slot; it has no sheet on the canvas.
      if (doc.order[clamped]?.deleted) return;
      setActivePage(clamped);
    },
    [doc, setActivePage],
  );

  // A click on a thumbnail selects the page and shows it. The toggled and the
  // ranged click only change the selection: the user is still working on a
  // group of pages and must not be pulled away from it.
  const select = useCallback(
    (position: number, mode: SelectMode) => {
      if (mode === 'toggle') actions.toggleAt(position);
      else if (mode === 'range') actions.selectBetween(position);
      else {
        actions.selectOnly(position);
        goTo(position);
      }
    },
    [actions, goTo],
  );

  // A bookmark brings its page into view the way a click in the rail does: a
  // page that was deleted has nothing to show, and a live copy of it is gone to.
  const openOutline = useCallback(
    (entry: { pageIndex: number | null }) => {
      if (!doc || entry.pageIndex === null) return;
      const position = positionOfSource(doc, entry.pageIndex);
      if (position >= 0) goTo(position);
    },
    [doc, goTo],
  );

  // A hit of the search brings its page into view.
  //
  // The effect answers the search and not the document: a page that is turned,
  // selected or opened afterwards must not bring the hit back, or the workbench
  // would hold the user on the page of the find. The search that was answered
  // is remembered, so only a new search moves the canvas.
  const answered = useRef<SearchState | null>(null);
  useEffect(() => {
    if (answered.current === search) return;
    const match = search.matches[search.cursor];
    if (!match || !doc) return;
    answered.current = search;
    const position = positionOfSource(doc, match.pageIndex);
    if (position >= 0 && position !== doc.active) setActivePage(position);
  }, [search, doc, setActivePage]);

  return { select, goTo, openOutline };
}
