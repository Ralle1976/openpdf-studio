// @vitest-environment jsdom
/**
 * The effect column of §3 of the wall.
 *
 * The wall names what every command does. This gate reads that column and
 * proves it: the key of a command is pressed on the window of the workbench —
 * the gesture of a pointer is made on a thumbnail — and the session shows what
 * the wall says it shows. A command nobody proves, and a proof nobody asked
 * for, fail here.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { PDFDocument } from '@cantoo/pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { exportPages } from '../../src/state/delivery';
import { SHORTCUTS } from '../../src/ui/shortcuts';
import { comboFrom } from '../../src/ui/useShortcuts';
import { makeOrder } from '../state/fixture';
import { eventOfKeys, mountWorkbench, press, stubBrowser } from './commandHarness';
import type { CommandProof } from './commandProof';
import { PROOFS_OF_DOCUMENT } from './proofsOfDocument';
import { PROOFS_OF_RAIL } from './proofsOfRail';
import { PROOFS_OF_TOOLS } from './proofsOfTools';
import { rowOfCommand } from './wallCommands';

// The provider of the session is wired to the harness: the workbench runs on
// the reducer of the application, and only the keeper is left out.
vi.mock('../../src/state/context', async () => {
  const { useCommandSession } = await import('./commandHarness');
  return { useSession: useCommandSession };
});

// The pages are not written here; the proof reads which pages were asked for.
vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  exportPages: vi.fn(),
}));

// The printer of the browser is not in jsdom, and a page rendered for it would
// need a canvas: the proof reads that the written file was handed over.
vi.mock('../../src/pdf/print', () => ({ printDocument: vi.fn() }));

const PROOFS: readonly CommandProof[] = [...PROOFS_OF_DOCUMENT, ...PROOFS_OF_RAIL, ...PROOFS_OF_TOOLS];

beforeEach(() => {
  stubBrowser();
  // A few bytes stand in for the file; the answer is set again because
  // restoring the mocks of a test takes the implementation of a plain double away.
  vi.mocked(exportPages)
    .mockReset()
    .mockImplementation(() => Promise.resolve({ bytes: new Uint8Array([1, 2, 3]), losses: [] }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the effect column of the wall', () => {
  it.each(PROOFS.map((proof) => [proof.id, proof] as const))(
    'AT-U140 %s does what the wall names for it',
    async (_id, proof) => {
      const workbench = mountWorkbench(proof.session, proof.doc);
      await proof.run(workbench);
    },
  );

  it('AT-U140 reads the words of the wall that every proof shows', () => {
    // A proof that shows something the wall does not say would be a claim of
    // the suite alone; a wall that says something no proof shows is still the
    // wall's word alone. The first is refused here, the second is named in
    // docs/QA_GATE.md.
    for (const proof of PROOFS) {
      const row = rowOfCommand(proof.id);
      for (const words of proof.effect) {
        expect(row.effect, `${proof.id}: "${words}"`).toContain(words);
      }
    }
  });

  it('AT-U141 proves every command of the registry exactly once', () => {
    const proven = PROOFS.map((proof) => proof.id);
    const twice = proven.filter((id, index) => proven.indexOf(id) !== index);
    expect(twice, 'a command is proved twice').toEqual([]);

    // A command nobody proves, and a proof nobody asked for, both fail here.
    for (const shortcut of SHORTCUTS) {
      expect(proven, shortcut.id).toContain(shortcut.id);
    }
    for (const id of proven) {
      expect(
        SHORTCUTS.some((shortcut) => shortcut.id === id),
        id,
      ).toBe(true);
    }
  });

  it('AT-U142 presses the key the registry writes', () => {
    // The proofs press an event; the workbench reads it back into the words of
    // the registry. A key that reads back as another one would prove another
    // command than the one it stands for.
    for (const shortcut of SHORTCUTS) {
      if (shortcut.kind !== 'key') continue;
      const event = new KeyboardEvent('keydown', eventOfKeys(shortcut.keys));
      expect(comboFrom(event), shortcut.id).toBe(shortcut.keys);
    }
  });

  it('AT-Y15 keeps status bar, ribbon stepper, rail and Ctrl+G aligned when deleting pages', () => {
    const order = makeOrder(6);
    const pdf = {
      getPages: () =>
        Array.from({ length: 6 }, () => ({
          getCropBox: () => ({ x: 0, y: 0, width: 595, height: 842 }),
        })),
    } as unknown as PDFDocument;
    const workbench = mountWorkbench(
      { twoPages: true, coverPage: false },
      {
        pageCount: 6,
        pageSizes: Array.from({ length: 6 }, () => ({ width: 595, height: 842 })),
        order,
        pdf,
        active: 1,
        selection: [1],
      },
    );

    // #3 / #32: Deleting active page 2 in two-page view advances active to slot 3 and keeps slot numbering aligned.
    press('Delete');
    expect(workbench.doc().active).toBe(2);
    expect(screen.getByTestId('active-page').textContent).toBe('Pages 1, 3 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 3');

    // #1: Switching to single-page view aligns status bar, ribbon field and rail on slot 3 / 6.
    press('Ctrl+2');
    expect(screen.getByTestId('active-page').textContent).toBe('Page 3 / 6');
    const pageInput = screen.getByLabelText('Page jump') as HTMLInputElement;
    expect(pageInput.value).toBe('3');
    expect(screen.getByText('/ 6')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Page 3' }).getAttribute('aria-current')).toBe('true');

    // Ctrl+G on a deleted slot does not activate the deleted page.
    vi.spyOn(window, 'prompt').mockReturnValue('2');
    press('Ctrl+G');
    expect(workbench.doc().active).toBe(2);
    expect(screen.getByTestId('active-page').textContent).toBe('Page 3 / 6');

    // #2: Choosing page 5 keeps Next page enabled and stepping reaches page 6 / 6.
    fireEvent.click(screen.getByRole('option', { name: 'Page 5' }));
    expect(pageInput.value).toBe('5');
    const nextBtn = screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(false);
    fireEvent.click(nextBtn);
    expect(workbench.doc().active).toBe(5);
    expect(pageInput.value).toBe('6');
    expect(nextBtn.disabled).toBe(true);
  });
});
