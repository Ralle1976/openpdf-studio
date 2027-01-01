// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KEEP_WARNING } from '../../src/core/keep';
import type { KeptNotice as Notice } from '../../src/core/keep';
import { useActions } from '../../src/state/actions';
import { snapshot } from '../../src/state/document';
import { SessionProvider, useSession } from '../../src/state/context';
import { isDirty } from '../../src/state/selectors';
import { KeptNotice } from '../../src/ui/KeptNotice';
import { StatusBar } from '../../src/ui/StatusBar';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';
import { kept, makeSlot, opening } from '../state/keepHarness';
import type { Storage } from '../state/keepHarness';
import { openForWorkbench, slotWithKept } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const brought = { id: 'doc-7-quarterly-report.pdf', name: 'quarterly-report.pdf' };
const restored: Notice = { restored: [brought], lost: [], unreadable: false };

describe('the notice of the kept work', () => {
  it('AT-T09 names the document that was brought back', () => {
    render(
      <KeptNotice
        notice={restored}
        waiting={[]}
        onDiscard={() => undefined}
        onDismiss={() => undefined}
        onUnlock={() => undefined}
      />,
    );

    expect(screen.getByText('Brought back the unsaved work on quarterly-report.pdf.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
  });

  it('AT-T25 throws the brought-back work away on request', () => {
    const onDiscard = vi.fn();
    render(
      <KeptNotice
        notice={restored}
        waiting={[]}
        onDiscard={onDiscard}
        onDismiss={() => undefined}
        onUnlock={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('AT-T20 says that a record could not be read, and cannot be waved away', () => {
    render(
      <KeptNotice
        notice={{ restored: [], lost: [], unreadable: true }}
        onDiscard={() => undefined}
        onDismiss={() => undefined}
        waiting={[]}
        onUnlock={() => undefined}
      />,
    );

    expect(screen.getByText(/could not be read/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dismiss message' })).toBeNull();
  });

  it('AT-T10 names the work that was lost, with nothing left to throw away', () => {
    const onDismiss = vi.fn();
    render(
      <KeptNotice
        notice={{ restored: [], lost: ['notes.pdf'], unreadable: false }}
        onDiscard={() => undefined}
        onDismiss={onDismiss}
        waiting={[]}
        onUnlock={() => undefined}
      />,
    );

    expect(screen.getByText('The work on notes.pdf could not be brought back.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('AT-T65 names the ink that was not kept', () => {
    render(
      <KeptNotice
        notice={{ restored: [], lost: [], unreadable: false, dropped: ['ink'] }}
        onDiscard={() => undefined}
        onDismiss={() => undefined}
        waiting={[]}
        onUnlock={() => undefined}
      />,
    );

    expect(
      screen.getByText(/The ink of a layer past its cap was not kept/),
    ).toBeTruthy();
  });

  it('AT-T10 names the three documents that came back and the one that was lost', () => {
    const restored = ['a.pdf', 'b.pdf', 'c.pdf'].map((name, index) => ({ id: `doc-${index}`, name }));
    render(
      <KeptNotice
        notice={{ restored, lost: ['notes.pdf'], unreadable: false }}
        onDiscard={() => undefined}
        onDismiss={() => undefined}
        waiting={[]}
        onUnlock={() => undefined}
      />,
    );

    expect(
      screen.getByText(
        'Brought back the unsaved work on 3 documents. The work on notes.pdf could not be brought back.',
      ),
    ).toBeTruthy();
  });
});

describe('the notice of work that waits for its password', () => {
  const SEAL = 'sealed.pdf';
  const one = kept(SEAL);
  const here = { kept: one.document, file: new File(['%PDF-1.7'], SEAL), inSlot: true };

  it('AT-T60 names it beside the work that was brought back, and cannot be waved away', () => {
    const onUnlock = vi.fn();
    render(
      <KeptNotice
        notice={restored}
        waiting={[here]}
        onDiscard={() => undefined}
        onUnlock={onUnlock}
        onDismiss={() => undefined}
      />,
    );

    // The banner carries its buttons beside the sentence: the sentence is its own.
    expect(screen.getByTestId('kept-notice').querySelector('span')?.textContent).toBe(
      `Brought back the unsaved work on quarterly-report.pdf. The work on ${SEAL} is still kept in this browser: it comes back with the password.`,
    );
    expect(screen.queryByRole('button', { name: 'Dismiss message' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enter password' }));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it('AT-T60 says of a session file that the work stands there, and is waved away', () => {
    const onDismiss = vi.fn();
    render(
      <KeptNotice
        notice={{ restored: [], lost: [], unreadable: false }}
        waiting={[{ ...here, inSlot: false }]}
        onDiscard={() => undefined}
        onUnlock={() => undefined}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByTestId('kept-notice').querySelector('span')?.textContent).toBe(
      `The work on ${SEAL} is still in the session file: open the file again and enter the password.`,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('the status bar', () => {
  it('AT-T30 reads that the work is kept while it is kept', () => {
    const view = render(
      <StatusBar doc={makeDocState()} activePosition={0} totalPages={3} dirty kept />,
    );

    expect(screen.getByTestId('kept-indicator').textContent).toBe('Kept in this browser');
    expect(screen.queryByTestId('keep-warning')).toBeNull();

    view.rerender(<StatusBar doc={makeDocState()} activePosition={0} totalPages={3} dirty />);
    expect(screen.queryByTestId('kept-indicator')).toBeNull();
  });

  it('AT-T12 warns while the keeping does not stand, with the reason', () => {
    const reason = 'Another tab of this site holds the kept work.';
    render(
      <StatusBar
        doc={makeDocState()}
        activePosition={0}
        totalPages={3}
        dirty
        warning={{ text: KEEP_WARNING, reason }}
      />,
    );

    const warning = screen.getByTestId('keep-warning');
    expect(warning.textContent).toBe(`Not kept — export to save: ${reason}`);
    // The reason is there for a pointer, and in the reading of a screen reader.
    expect(warning.getAttribute('title')).toBe(reason);
    expect(warning.querySelector('.visually-hidden')?.textContent).toBe(`: ${reason}`);
  });
});

/** The session and its actions, the way the workbench uses them. */
function useStudio() {
  return { ...useSession(), ...useActions() };
}

function mountStudio(storage: Storage) {
  return renderHook(() => useStudio(), {
    wrapper: ({ children }) => (
      <SessionProvider slot={storage.slot} open={opening()}>
        {children}
      </SessionProvider>
    ),
  });
}

describe('discarding the brought-back work', () => {
  it('AT-T25 closes the brought-back documents, after a question while one is unsaved', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = mountStudio(slotWithKept());
    await waitFor(() => expect(result.current.state.notice?.restored).toHaveLength(1));

    const [id] = result.current.state.order;
    expect(isDirty(result.current.state.docs[id ?? ''] ?? null)).toBe(true);

    act(() => result.current.discardKept());
    expect(result.current.state.order).toHaveLength(1);
    expect(result.current.state.notice).not.toBeNull();
    expect(confirm).toHaveBeenCalledTimes(1);

    confirm.mockReturnValue(true);
    act(() => result.current.discardKept());
    expect(result.current.state.order).toEqual([]);
    // AT-T11: the notice goes with the last brought-back document.
    expect(result.current.state.notice).toBeNull();
  });

  it('AT-T25 closes them without a question once nothing of them is unsaved', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { result } = mountStudio(slotWithKept());
    await waitFor(() => expect(result.current.state.notice?.restored).toHaveLength(1));

    const [id] = result.current.state.order;
    const doc = result.current.state.docs[id ?? '']!;
    // An export of the working document saves it, as it is now.
    act(() => result.current.dispatch({ type: 'doc/saved', id: doc.id, saved: snapshot(doc) }));

    act(() => result.current.discardKept());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.state.order).toEqual([]);
  });

  it('AT-T25 discards a record that could not be read, after a question', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const storage = makeSlot({ version: 99 });
    const { result } = mountStudio(storage);
    await waitFor(() => expect(result.current.state.notice?.unreadable).toBe(true));

    act(() => result.current.discardKept());
    expect(storage.record()).toEqual({ version: 99 });
    expect(confirm).toHaveBeenCalledTimes(1);

    confirm.mockReturnValue(true);
    act(() => result.current.discardKept());
    await waitFor(() => expect(storage.record()).toBeNull());
    expect(result.current.state.notice).toBeNull();
  });
});

describe('closing a changed document', () => {
  it('asks whichever way the document is closed, and says that the kept copy goes with it', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = mountStudio(makeSlot());
    await waitFor(() => expect(result.current.state.keep.status).toBe('on'));

    act(() => result.current.dispatch({ type: 'doc/open', doc: makeDocState() }));
    act(() => result.current.dispatch({ type: 'doc/rotate', delta: 90 }));
    expect(confirm).not.toHaveBeenCalled();

    // The document switcher and the shortcut both end here.
    act(() => result.current.closeDocument('doc-1'));
    expect(result.current.state.order).toEqual(['doc-1']);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('kept in this browser'));

    confirm.mockReturnValue(true);
    act(() => result.current.closeDocument('doc-1'));
    expect(result.current.state.order).toEqual([]);
  });
});

describe('the workbench over a kept session', () => {
  it('AT-T11 drops the notice with the last brought-back document', async () => {
    stubSheetEnvironment();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <SessionProvider slot={slotWithKept().slot} open={openForWorkbench}>
        <Workbench />
      </SessionProvider>,
    );

    const notice = await screen.findByTestId('kept-notice');
    expect(notice.textContent).toContain('Brought back the unsaved work on kept.pdf.');

    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    await waitFor(() => expect(screen.queryByTestId('kept-notice')).toBeNull());
  });
});
