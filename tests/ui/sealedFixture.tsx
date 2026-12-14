import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import type { PDFDocument } from '@cantoo/pdf-lib';

import { PdfError } from '../../src/pdf/document';
import { SessionProvider, useSession } from '../../src/state/context';
import type { SessionState } from '../../src/state/types';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';
import type { Storage } from '../state/keepHarness';
import { slotWithKept } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

/**
 * The workbench over the real keeper, reducer and actions, on the slot of a
 * browser that kept the work of a sealed file. The reading of the PDF is
 * replaced: a sealed file stays closed until its password opens it, as the
 * engine of the workbench keeps one closed.
 *
 * A file of tests mocks the opening path of the workbench with `openDocument`
 * and calls `sealTheFiles` once, for what every test needs around it.
 */

/** The word the sealed files of these tests open with; a fixture, and no secret of anyone. */
export const OPENING = 'open-sesame';
export const SEAL = 'sealed.pdf';

/** The names of the files that stay closed until their password comes. */
export const sealedNames = new Set<string>();

/** Stands in for the reading of a file. */
export const openDocument = vi.fn();

const pages = { getPages: () => [] } as unknown as PDFDocument;

let view = undefined as unknown as SessionState;
function Probe() {
  view = useSession().state;
  return null;
}

/** The session of the workbench that was mounted last, as the workbench sees it. */
export function state(): SessionState {
  return view;
}

export function mount(storage: Storage = slotWithKept(SEAL)) {
  return {
    ...render(
      <SessionProvider slot={storage.slot} open={openDocument}>
        <Probe />
        <Workbench />
      </SessionProvider>,
    ),
    storage,
  };
}

/** The question of a sealed file, as it stands on the screen. */
export const question = () => screen.findByRole('dialog', { name: 'The password of a file' });

/** Turns the question down, the way a user does who has no password at hand. */
export async function turnDown() {
  await question();
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  await screen.findByTestId('kept-notice');
}

/** What every test over a sealed file needs around it. */
export function sealTheFiles() {
  beforeEach(() => {
    stubSheetEnvironment();
    window.localStorage.clear();
    sealedNames.clear();
    sealedNames.add(SEAL);
    openDocument.mockReset();
    openDocument.mockImplementation((id: string, file: File, password?: string) => {
      if (sealedNames.has(file.name) && password !== OPENING) {
        const code = password === undefined ? 'password-required' : 'password-wrong';
        return Promise.reject(new PdfError(code, 'This PDF is sealed.'));
      }
      return Promise.resolve({
        doc: makeDocState({ id, name: file.name, sizeBytes: file.size, pdf: pages }),
        outline: [],
      });
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
}
