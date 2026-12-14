// @vitest-environment jsdom
/**
 * The message of an export in the workbench.
 *
 * An export leaves things behind — the bookmarks of a document, a signature
 * that does not hold for a file that was written again — and the workbench
 * said nothing. It says it now, after the download, in one message that a
 * screen reader announces and that takes no focus.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import { ExportWarning } from '../../src/ui/ExportWarning';
import { openFive, slotWithFive } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

/** What the export of the workbench hands back in this file. */
const report = vi.hoisted(() => ({ losses: [] as string[] }));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  // The pages are not written here; a few bytes stand in for the file.
  exportPages: () => Promise.resolve({ bytes: new Uint8Array([1]), losses: [...report.losses] }),
}));

beforeEach(() => {
  stubSheetEnvironment();
  report.losses = [];
  URL.createObjectURL = () => 'blob:local/proof';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the message of an export', () => {
  it('AT-U139 is a status region that names what was left behind, announces itself and takes no focus', () => {
    const onDismiss = vi.fn();
    render(<ExportWarning losses={['signatures', 'bookmarks']} onDismiss={onDismiss} />);

    const message = screen.getByRole('status');
    expect(message.textContent).toContain(
      'The export does not carry the bookmarks. A signature of the document does not hold for a file that was written again.',
    );
    expect(message.getAttribute('tabindex')).toBeNull();
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('AT-U139 says nothing when nothing was left behind', () => {
    const { container } = render(<ExportWarning losses={[]} onDismiss={() => undefined} />);

    expect(container.textContent).toBe('');
  });

  it('AT-U139 says it in the workbench after the download, and the next export replaces it', async () => {
    render(<App slot={slotWithFive()} open={openFive} />);
    await screen.findByTestId('kept-notice');
    expect(screen.queryByTestId('export-warning')).toBeNull();

    report.losses = ['tags'];
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect((await screen.findByTestId('export-warning')).textContent).toContain('the tags for screen readers');

    report.losses = [];
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(screen.queryByTestId('export-warning')).toBeNull());
  });

  it('AT-U139 goes away when it is dismissed', async () => {
    render(<App slot={slotWithFive()} open={openFive} />);
    await screen.findByTestId('kept-notice');

    report.losses = ['tags'];
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    const message = await screen.findByTestId('export-warning');
    fireEvent.click(message.querySelector('button')!);

    await waitFor(() => expect(screen.queryByTestId('export-warning')).toBeNull());
  });
});
