// @vitest-environment jsdom
/**
 * The net under the workbench.
 *
 * A part of the workbench that throws while it is drawn took the whole page
 * down, and with it the open documents, their ink and their history. The net
 * stands inside the session, so what the session holds stays where it is.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import { ErrorBoundary } from '../../src/ui/ErrorBoundary';
import { openForWorkbench, slotWithKept } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

// The status bar is the part that fails; a test says when.
const fault = vi.hoisted(() => ({ now: false }));

vi.mock('../../src/ui/StatusBar', async () => {
  const { StatusBar } = await vi.importActual<typeof import('../../src/ui/StatusBar')>(
    '../../src/ui/StatusBar',
  );
  return {
    StatusBar: (props: Parameters<typeof StatusBar>[0]) => {
      if (fault.now) throw new Error('The status bar broke');
      return StatusBar(props);
    },
  };
});

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  // The pages are not written here; a few bytes stand in for the file.
  exportPages: () => Promise.resolve({ bytes: new Uint8Array([1]), losses: [] }),
}));

/** A part that throws while the test says so. */
function Bomb() {
  if (fault.now) throw new Error('The page broke before the workbench');
  return <p>The page is back</p>;
}

/** Whether the named button is switched off. */
const off = (name: string): boolean =>
  screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

let clicked: { download: string }[];
let logged: string[];

beforeEach(() => {
  fault.now = false;
  clicked = [];
  logged = [];
  stubSheetEnvironment();
  URL.createObjectURL = () => 'blob:local/proof';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(' '));
  });
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    clicked.push({ download: (this as HTMLAnchorElement).download });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a part of the page that throws', () => {
  it('AT-U136 says what happened instead of leaving a blank page, and takes the workbench back', async () => {
    fault.now = true;
    render(<App />);

    expect(screen.getByRole('alert').textContent).toContain('The workbench could not be drawn');
    // Whoever looks for the cause finds the throw in the console.
    expect(logged.join('\n')).toContain('The status bar broke');

    fault.now = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Open document' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AT-U136 keeps the open document and its history while the workbench is gone', async () => {
    const { slot } = slotWithKept();
    render(<App slot={slot} open={openForWorkbench} />);
    await screen.findByTestId('kept-notice');

    fireEvent.keyDown(window, { key: 'r' });
    expect(off('Undo')).toBe(false);

    // The second turn of the page is drawn by a status bar that fails.
    fault.now = true;
    fireEvent.keyDown(window, { key: 'r' });
    expect(screen.getByRole('alert').textContent).toContain('The workbench could not be drawn');
    expect(screen.queryByRole('status', { name: 'Status bar' })).toBeNull();

    fault.now = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    const undo = await screen.findByRole<HTMLButtonElement>('button', { name: 'Undo' });
    expect(undo.disabled).toBe(false);
    expect(off('Redo')).toBe(true);
    expect(screen.getByRole('status', { name: 'Status bar' }).textContent).toContain('kept.pdf');

    // The history is not only there: it still takes the turns back — the one
    // before the failure and the one that met it.
    fireEvent.click(undo);
    expect(off('Redo')).toBe(false);
    expect(off('Undo')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(off('Undo')).toBe(true);
    expect(off('Redo')).toBe(false);
  });

  it('AT-U136 writes the open document from the screen of the failure, so the work leaves the page before a reload', async () => {
    const { slot } = slotWithKept();
    render(<App slot={slot} open={openForWorkbench} />);
    await screen.findByTestId('kept-notice');

    fault.now = true;
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.click(screen.getByRole('button', { name: 'Export document' }));

    await waitFor(() => expect(clicked).toEqual([{ download: 'kept-edited.pdf' }]));
  });

  it('AT-U136 keeps a net under the root, for a throw above the workbench', () => {
    const main = readFileSync(join(process.cwd(), 'src', 'main.tsx'), 'utf8');
    expect(main).toMatch(/<ErrorBoundary>\s*<App \/>\s*<\/ErrorBoundary>/);

    fault.now = true;
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('OpenPDF Studio could not be started');

    fault.now = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('The page is back')).toBeTruthy();
  });
});
