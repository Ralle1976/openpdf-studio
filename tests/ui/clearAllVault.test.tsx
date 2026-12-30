// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '../../src/state/context';
import { clearExportCounts } from '../../src/state/exportCounter';
import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import { signatureVaultStore } from '../../src/state/signatureVaultStore';
import { Workbench } from '../../src/ui/Workbench';
import { makeSlot } from '../state/keepHarness';
import { installFakeIndexedDb } from '../state/signatureVaultHarness';
import { stubSheetEnvironment } from './sheetFixture';
import { openForWorkbench } from './studioFixture';

const CLEAR = 'Close everything and clear this browser';

beforeEach(() => {
  stubSheetEnvironment();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  signatureVaultStore.clear();
  clearExportCounts();
  localStorage.clear();
});

/** The workbench over a slot, with the keeping on. */
function mountWorkbench() {
  return render(
    <SessionProvider slot={makeSlot().slot} open={openForWorkbench}>
      <Workbench />
    </SessionProvider>,
  );
}

describe('the button that empties the browser', () => {
  it('#103: it stays where the user can reach it after a sweep that failed', async () => {
    const idb = installFakeIndexedDb();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    signatureVaultStore.save({ name: 'Alice', kind: 'signature', mode: 'type', text: 'Alice' });
    // The storage of the browser refuses to let go of the copy.
    idb.state.failDeletes = true;

    mountWorkbench();
    fireEvent.click(screen.getByRole('button', { name: CLEAR }));

    // The word of the failure stands: the copy is still there.
    await waitFor(() =>
      expect(document.body.textContent).toContain('could not be discarded right now'),
    );
    // The button is still there: the user can try again.
    expect(screen.getByRole('button', { name: CLEAR })).toBeTruthy();
    // One click, one delete request: a second one would wait in the queue of
    // the browser behind the first one and never be told that it is blocked.
    expect(idb.deletedNames.filter((name) => name === 'openpdf-studio-vault')).toHaveLength(1);
  });

  it('#103: it goes away again once the browser holds nothing', async () => {
    installFakeIndexedDb();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    signatureVaultStore.save({ name: 'Alice', kind: 'signature', mode: 'type', text: 'Alice' });

    mountWorkbench();
    fireEvent.click(screen.getByRole('button', { name: CLEAR }));

    await waitFor(() =>
      expect(document.body.textContent).toContain('Nothing is kept in this browser'),
    );
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
  });
});
