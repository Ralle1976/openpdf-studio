// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_WARNING } from '../../src/core/keep';
import { SessionProvider } from '../../src/state/context';
import { clearExportCounts } from '../../src/state/exportCounter';
import { initialState, reducer } from '../../src/state/reducer';
import { signatureVaultStore } from '../../src/state/signatureVaultStore';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';
import { makeSetting, makeSlot } from '../state/keepHarness';
import type { Storage } from '../state/keepHarness';
import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import type { KeepSetting } from '../../src/state/keepSetting';
import { openForWorkbench, slotWithKept } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

const NAME = 'Keep unsaved work in this browser';
const OFF = 'Nothing is kept in this browser, and a reload or a closed tab loses the unsaved work.';

beforeEach(() => {
  stubSheetEnvironment();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  signatureVaultStore.clear();
  clearExportCounts();
  // A test that threw the switch through the real entry left it off for the
  // workbench of the next one.
  localStorage.clear();
});

function mountWorkbench(storage: Storage, setting?: KeepSetting) {
  return render(
    <SessionProvider slot={storage.slot} open={openForWorkbench} setting={setting}>
      <Workbench />
    </SessionProvider>,
  );
}

/** The word that stands next to the switch. */
function wordOf(control: HTMLElement) {
  return document.getElementById(control.getAttribute('aria-describedby') ?? '')?.textContent;
}

/** Whether the switch stands as on. */
function isOn(control: HTMLElement) {
  return (control as HTMLInputElement).checked;
}

describe('the switch of the keeping', () => {
  it('AT-T43 stands on the first screen, once, with what it does and what it costs', () => {
    mountWorkbench(makeSlot());

    const control = screen.getByRole('switch', { name: NAME });
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    // The keeping stands nowhere until it is turned on: a first visitor keeps
    // nothing, and the entry of the browser says nothing about them.
    expect(isOn(control)).toBe(false);
    expect(wordOf(control)).toContain('Nothing is stored in this browser unless you turn this switch on');
    expect(wordOf(control)).toContain('saved signatures');
    expect(wordOf(control)).toContain('kept in the browser profile');
    expect(wordOf(control)).toContain('not encrypted');
    expect(wordOf(control)).toContain('a reload or a closed tab loses the unsaved work');
  });

  it('AT-T43 stands at the end of the inspector of an open document, once', async () => {
    // The record is only read where the keeping was turned on: the switch
    // stands as on, so the work of the last visit is brought back.
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    mountWorkbench(slotWithKept());
    await screen.findByTestId('kept-notice');

    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    const control = within(inspector).getByRole('switch', { name: NAME });
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    const sections = [...inspector.querySelectorAll('.inspector__section')];
    expect(sections.at(-1)).toBe(control.closest('.inspector__section'));
    expect(sections.at(-1)?.querySelector('h2')?.textContent).toBe('Keeping');
    expect(wordOf(control)).toContain('not encrypted');
  });

  it('AT-T37 stands as off on the first screen of a workbench that starts with the switch off', () => {
    mountWorkbench(makeSlot(), makeSetting(true).setting);

    expect(isOn(screen.getByRole('switch', { name: NAME }))).toBe(false);
  });

  it('AT-T35 asks before a kept copy is discarded, and no leaves everything as it was', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    // The copy is only read where the keeping was turned on.
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const storage = slotWithKept();
    mountWorkbench(storage);
    await screen.findByTestId('kept-notice');
    const control = within(screen.getByRole('complementary', { name: 'Inspector' })).getByRole(
      'switch',
      { name: NAME },
    );
    await waitFor(() => expect(screen.getByTestId('kept-indicator')).toBeTruthy());

    fireEvent.click(control);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Turn the keeping off?'));
    expect(isOn(control)).toBe(true);
    expect(storage.record()).not.toBeNull();
    expect(screen.queryByTestId('keep-warning')).toBeNull();

    confirm.mockReturnValue(true);
    fireEvent.click(control);
    await waitFor(() => expect(storage.record()).toBeNull());
    expect(isOn(control)).toBe(false);
    // AT-T33: the status bar names the switch.
    const warning = screen.getByTestId('keep-warning');
    expect(warning.textContent).toBe(`${KEEP_WARNING}: ${OFF}`);
    expect(screen.queryByTestId('kept-indicator')).toBeNull();
    // The document stays open.
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeTruthy();
  });

  it('AT-T35 throws the switch on without a question while nothing of this tab is kept', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    mountWorkbench(makeSlot());

    const control = screen.getByRole('switch', { name: NAME });
    // The switch stands as off for a first visitor: throwing it on keeps what
    // is unsaved from now on, and nothing was kept that a question would
    // speak about.
    expect(isOn(control)).toBe(false);
    fireEvent.click(control);

    expect(confirm).not.toHaveBeenCalled();
    expect(isOn(control)).toBe(true);
    // The entry says so for the next start of the origin.
    expect(localStorage.getItem(KEEP_SETTING_KEY)).toBe('on');
  });

  it('AT-T36 is turned on again from the first screen, and the keeping is written for the origin', () => {
    const setting = makeSetting(true);
    mountWorkbench(makeSlot(), setting.setting);

    const control = screen.getByRole('switch', { name: NAME });
    fireEvent.click(control);

    expect(setting.writes).toEqual([false]);
    expect(isOn(control)).toBe(true);
  });

  it('Issue #53: turning keeping ON keeps and persists a signature saved while keeping was OFF', () => {
    mountWorkbench(makeSlot());
    const control = screen.getByRole('switch', { name: NAME });
    expect(isOn(control)).toBe(false);

    const saved = signatureVaultStore.save({
      name: 'Session RAM Sig',
      kind: 'signature',
      mode: 'type',
      text: 'Session RAM Sig',
      inkColor: '#14171d',
    });
    expect(signatureVaultStore.getState().items.map((x) => x.id)).toEqual([saved.id]);
    expect(localStorage.getItem('openpdf-studio-signature-vault')).toBeNull();

    fireEvent.click(control);
    expect(isOn(control)).toBe(true);
    expect(signatureVaultStore.getState().items.map((x) => x.id)).toEqual([saved.id]);
    expect(localStorage.getItem('openpdf-studio-signature-vault')).toContain('Session RAM Sig');
  });
});

describe('the way out of everything', () => {
  it('closes every document and leaves nothing in the browser at one click', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    // The copy is only read where the keeping was turned on.
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const storage = slotWithKept();
    mountWorkbench(storage);
    await screen.findByTestId('kept-notice');
    await waitFor(() => expect(screen.getByTestId('kept-indicator')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Close everything and clear this browser' }));

    await waitFor(() => expect(storage.record()).toBeNull());
    await waitFor(() => expect(screen.getByTestId('empty-state')).toBeTruthy());
    // The word of the clearing stands under the box of the first screen.
    expect(screen.getByText('All documents were closed. Nothing is kept in this browser.')).toBeTruthy();
    // The entry of the switch went with everything else: nothing of this
    // origin stays in the browser.
    expect(localStorage.getItem(KEEP_SETTING_KEY)).toBeNull();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('throw away what is kept in this browser'));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('saved signatures'));
  });

  it('Issue #54: offers Clear all on the start screen while only the vault persists and empties the vault', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    signatureVaultStore.save({
      name: 'Alice',
      kind: 'signature',
      mode: 'type',
      text: 'Alice',
      inkColor: '#14171d',
    });
    expect(signatureVaultStore.getState().items).toHaveLength(1);

    mountWorkbench(makeSlot());
    const clearButton = screen.getByRole('button', { name: 'Close everything and clear this browser' });
    expect(clearButton).toBeTruthy();

    fireEvent.click(clearButton);
    await waitFor(() =>
      expect(screen.getByText('All documents were closed. Nothing is kept in this browser.')).toBeTruthy(),
    );
    expect(signatureVaultStore.getState().items).toHaveLength(0);
    expect(localStorage.getItem(KEEP_SETTING_KEY)).toBeNull();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('Issue #54: doc/close resets exportPassword only when closing the active document', () => {
    let state = reducer(initialState, { type: 'doc/open', doc: makeDocState({ id: 'doc-1' }) });
    state = reducer(state, { type: 'doc/open', doc: makeDocState({ id: 'doc-2' }) });
    state = reducer(state, { type: 'exportPassword/set', password: 'secret-pass' });
    expect(state.activeDocId).toBe('doc-2');
    expect(state.exportPassword).toBe('secret-pass');

    // Closing a background document preserves the active document's exportPassword.
    const afterBgClose = reducer(state, { type: 'doc/close', id: 'doc-1' });
    expect(afterBgClose.activeDocId).toBe('doc-2');
    expect(afterBgClose.exportPassword).toBe('secret-pass');

    // Closing the active document clears exportPassword.
    const afterActiveClose = reducer(afterBgClose, { type: 'doc/close', id: 'doc-2' });
    expect(afterActiveClose.activeDocId).toBeNull();
    expect(afterActiveClose.exportPassword).toBe('');
  });

  it('Issue #54: Clear all does not claim nothing is kept when another tab holds the slot, commit fails, or locks are unsupported', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    // 1) Another tab holds the slot
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const takenSlot = makeSlot();
    takenSlot.slot.claim = async () => 'taken';
    const first = mountWorkbench(takenSlot);
    fireEvent.click(screen.getByRole('button', { name: 'Close everything and clear this browser' }));
    await waitFor(() =>
      expect(within(screen.getByTestId('empty-state')).getByRole('status').textContent).toContain(
        'another tab holds',
      ),
    );
    expect(screen.queryByText('All documents were closed. Nothing is kept in this browser.')).toBeNull();
    first.unmount();

    // 2) Commit fails
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const failingSlot = makeSlot();
    failingSlot.slot.commit = async () => {
      throw new Error('disk full');
    };
    const second = mountWorkbench(failingSlot);
    fireEvent.click(screen.getByRole('button', { name: 'Close everything and clear this browser' }));
    await waitFor(() =>
      expect(within(screen.getByTestId('empty-state')).getByRole('status').textContent).toContain(
        'could not be discarded right now',
      ),
    );
    expect(screen.queryByText('All documents were closed. Nothing is kept in this browser.')).toBeNull();
    second.unmount();

    // 3) Unsupported lock
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const unsupportedSlot = makeSlot();
    unsupportedSlot.slot.claim = async () => 'unsupported';
    const third = mountWorkbench(unsupportedSlot);
    fireEvent.click(screen.getByRole('button', { name: 'Close everything and clear this browser' }));
    await waitFor(() =>
      expect(within(screen.getByTestId('empty-state')).getByRole('status').textContent).toContain(
        'cannot lock the storage slot',
      ),
    );
    expect(screen.queryByText('All documents were closed. Nothing is kept in this browser.')).toBeNull();
    third.unmount();
  });

  it('Issue #54: switch question names saved signatures', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    signatureVaultStore.save({
      name: 'Bob',
      kind: 'signature',
      mode: 'type',
      text: 'Bob',
      inkColor: '#14171d',
    });
    mountWorkbench(makeSlot());

    fireEvent.click(screen.getByRole('switch', { name: NAME }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('saved signatures'));
  });

  it('takes nothing away while the question is denied', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    const storage = slotWithKept();
    mountWorkbench(storage);
    await screen.findByTestId('kept-notice');

    fireEvent.click(screen.getByRole('button', { name: 'Close everything and clear this browser' }));

    expect(confirm).toHaveBeenCalledTimes(1);
    // The work stays as it was: the document, the notice and the copy of it.
    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.getByTestId('kept-notice')).toBeTruthy();
    expect(storage.record()).not.toBeNull();
    expect(localStorage.getItem(KEEP_SETTING_KEY)).toBe('on');
  });
});
