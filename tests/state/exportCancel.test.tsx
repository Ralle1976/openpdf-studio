// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useExportActions } from '../../src/state/exportActions';
import { initialState } from '../../src/state/reducer';
import { makeDocState } from './fixture';
import type { SessionState } from '../../src/state/types';

const run = vi.hoisted(() => {
  let live: SessionState | null = null;
  return {
    dispatch: vi.fn(),
    exportRun: { current: null as AbortController | null },
    downloadPdf: vi.fn(),
    signal: undefined as AbortSignal | undefined,
    get state(): SessionState {
      live ??= buildState();
      return live;
    },
  };
});

function buildState(): SessionState {
  const doc = makeDocState();
  return { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
}

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: run.state, dispatch: run.dispatch, exportRun: run.exportRun }),
}));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  downloadPdf: run.downloadPdf,
  exportPages: (_doc: unknown, _positions: unknown, settings: { signal?: AbortSignal }) => {
    run.signal = settings.signal;
    return new Promise((_resolve, reject) => {
      settings.signal?.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), {
        once: true,
      });
    });
  },
}));

let files!: ReturnType<typeof useExportActions>;
function Host() {
  files = useExportActions();
  return null;
}

describe('cancelling an export', () => {
  beforeEach(() => {
    run.dispatch.mockReset();
    run.downloadPdf.mockReset();
    run.exportRun.current = null;
    run.signal = undefined;
    render(createElement(Host));
  });

  afterEach(cleanup);

  it('AT-V09 terminates the run without a download, success report or saved state', async () => {
    const pending = files.exportWorking();
    await waitFor(() => expect(run.signal).toBeDefined());

    await files.cancelExport();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(run.downloadPdf).not.toHaveBeenCalled();
    expect(run.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'doc/saved' }));
    expect(run.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'exportWarning/set' }));
    expect(run.dispatch).toHaveBeenCalledWith({ type: 'exportRunning/set', running: true });
    expect(run.dispatch).toHaveBeenCalledWith({ type: 'exportRunning/set', running: false });
  });

  it('AT-V09 leaves the handle of the session with the run that is still writing', async () => {
    const older = files.exportWorking();
    const olderHandle = run.exportRun.current!;
    const younger = files.exportWorking();

    // The older run ends, pulled or written, while the younger one still writes.
    olderHandle.abort();
    await expect(older).rejects.toMatchObject({ name: 'AbortError' });
    expect(run.exportRun.current).not.toBeNull();
    expect(run.dispatch).not.toHaveBeenCalledWith({ type: 'exportRunning/set', running: false });

    await files.cancelExport();
    await expect(younger).rejects.toMatchObject({ name: 'AbortError' });
    expect(run.exportRun.current).toBeNull();
    expect(run.dispatch).toHaveBeenCalledWith({ type: 'exportRunning/set', running: false });
  });
});
