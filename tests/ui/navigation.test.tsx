// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider, useSession } from '../../src/state/context';
import { activeDocument } from '../../src/state/selectors';
import { usePageNavigation } from '../../src/ui/usePageNavigation';
import { makeDocState, makeOrder } from '../state/fixture';

afterEach(cleanup);

/** A session with a document of three pages, the first one shown. */
function openDocument(doc = makeDocState()) {
  const view = renderHook(
    () => {
      const { state, dispatch } = useSession();
      return { state, dispatch, navigation: usePageNavigation(activeDocument(state), state.search) };
    },
    { wrapper: SessionProvider },
  );
  act(() => view.result.current.dispatch({ type: 'doc/open', doc }));
  return view;
}

/** A document whose pages lie in `order`; a slot marked deleted has no sheet on the canvas. */
function documentLaid(sourceIndexes: readonly number[], ...deleted: number[]) {
  const order = makeOrder(3, sourceIndexes).map((entry, position) =>
    deleted.includes(position) ? { ...entry, deleted: true } : entry,
  );
  return makeDocState({ order, initial: { ...makeDocState().initial, order } });
}

describe('the navigation of the pages', () => {
  it('AT-U79 shows the page whose thumbnail is clicked', () => {
    const { result } = openDocument();

    act(() => result.current.navigation.select(2, 'replace'));

    // A thumbnail that only selects leaves the clicked page out of view.
    expect(result.current.state.docs['doc-1']?.active).toBe(2);
    expect(result.current.state.docs['doc-1']?.selection).toEqual([2]);
  });

  it('AT-U79 leaves the page where it is while a selection is built up', () => {
    const { result } = openDocument();

    act(() => result.current.navigation.select(2, 'toggle'));
    act(() => result.current.navigation.select(2, 'range'));

    // A toggled or ranged click works on a group of pages; pulling the canvas
    // away would hide the page the user is still looking at.
    expect(result.current.state.docs['doc-1']?.active).toBe(0);
  });

  it('AT-F08 lets the user leave the page of a hit of the find', () => {
    const { result } = openDocument();

    act(() =>
      result.current.dispatch({
        type: 'search/set',
        query: 'Scope',
        matches: [{ pageIndex: 2, rect: { x: 0, y: 0, width: 10, height: 10 }, text: 'Scope' }],
      }),
    );

    // The hit brings its page into view.
    expect(result.current.state.docs['doc-1']?.active).toBe(2);

    // The user clicks another thumbnail: the page of the hit does not come
    // back, or the workbench would hold the user on the page of the find.
    act(() => result.current.navigation.select(0, 'replace'));
    expect(result.current.state.docs['doc-1']?.active).toBe(0);
  });

  it('shows the copy of a page a bookmark names when the page itself was deleted', () => {
    // The second page was deleted; a copy of it stands at the end.
    const { result } = openDocument(documentLaid([0, 1, 1], 1));

    act(() => result.current.navigation.openOutline({ pageIndex: 1 }));

    expect(result.current.state.docs['doc-1']?.active).toBe(2);
  });

  it('goes nowhere for a bookmark whose page was deleted', () => {
    const { result } = openDocument(documentLaid([0, 1, 2], 1));

    act(() => result.current.navigation.openOutline({ pageIndex: 1 }));

    // A deleted slot has no sheet: the page the user reads stays where it is.
    expect(result.current.state.docs['doc-1']?.active).toBe(0);
  });
});
