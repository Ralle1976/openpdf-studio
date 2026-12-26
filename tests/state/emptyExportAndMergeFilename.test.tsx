// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useExportActions } from '../../src/state/exportActions';
import { initialState } from '../../src/state/reducer';
import { exportSettings } from '../../src/state/selectors';
import type { DocumentState, SessionState } from '../../src/state/types';
import { LocaleProvider } from '../../src/ui/locale';
import { OcrDialog } from '../../src/ui/OcrDialog';
import { makeDocState } from './fixture';

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  exportPages: vi.fn(),
  mergePages: vi.fn(),
  downloadPdf: vi.fn(),
  scanPages: vi.fn(),
  doc: null as DocumentState | null,
}));

vi.mock('../../src/state/context', () => ({
  useSession: () => {
    const doc = mocks.doc ?? makeDocState();
    const state: SessionState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
    };
    return { state, dispatch: mocks.dispatch, exportRun: { current: null } };
  },
}));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  exportPages: (...args: unknown[]) => mocks.exportPages(...args),
  mergePages: (...args: unknown[]) => mocks.mergePages(...args),
  downloadPdf: (...args: unknown[]) => mocks.downloadPdf(...args),
}));

vi.mock('../../src/state/ocr', () => ({
  scanPages: (...args: unknown[]) => mocks.scanPages(...args),
}));

let files!: ReturnType<typeof useExportActions>;
function Host() {
  files = useExportActions();
  return null;
}

beforeEach(() => {
  mocks.dispatch.mockReset();
  mocks.exportPages.mockReset();
  mocks.mergePages.mockReset();
  mocks.downloadPdf.mockReset();
  mocks.scanPages.mockReset();
  mocks.doc = makeDocState({ name: 'second.pdf' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Issue #44 & #45: empty-document export/OCR guards and merged filename token', () => {
  it('#44: exportWorking shows an error and writes no file when exportPages returns 0 bytes', async () => {
    mocks.exportPages.mockResolvedValue({ bytes: new Uint8Array(), losses: [] });
    render(createElement(Host));

    await files.exportWorking();

    expect(mocks.downloadPdf).not.toHaveBeenCalled();
    expect(mocks.dispatch).toHaveBeenCalledWith({
      type: 'error/set',
      message: 'There is no page to write.',
    });
    expect(mocks.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'doc/saved' }));
  });

  it('#44: OcrDialog shows an alert instead of "0 words recognized" when no live page remains', async () => {
    const doc = makeDocState({ name: 'empty.pdf' });
    mocks.scanPages.mockResolvedValue({ bytes: new Uint8Array(), pages: [] });
    const settings = exportSettings({
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
    });

    render(
      createElement(LocaleProvider, {
        languages: ['en'],
        children: createElement(OcrDialog, {
          doc,
          settings,
          onOpenSearchable: vi.fn().mockResolvedValue(undefined),
          onClose: vi.fn(),
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run local OCR' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('There is no page to write.');
    });
    expect(screen.queryByText(/words recognized/i)).toBeNull();
  });

  it('#45: mergeDocuments passes openpdf-merged.pdf as filename so <<Filename>> matches the output file', async () => {
    mocks.mergePages.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), losses: [] });
    render(createElement(Host));

    await files.mergeDocuments({ [(mocks.doc as DocumentState).id]: 'all' });

    expect(mocks.mergePages).toHaveBeenCalledTimes(1);
    const settings = mocks.mergePages.mock.calls[0]?.[2] as { filename?: string };
    expect(settings.filename).toBe('openpdf-merged.pdf');
    expect(mocks.downloadPdf).toHaveBeenCalledWith(expect.any(Uint8Array), 'openpdf-merged.pdf');
  });
});
