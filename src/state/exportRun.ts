/**
 * The handle of the run that writes a file right now.
 *
 * The session keeps one handle: the export that runs holds it, and pulling
 * it ends the export — the proof of the pixels, the verify of the bake and
 * the writing of the bytes with it.
 */
import { useCallback } from 'react';

import { useSession } from './context';

export function useExportRun() {
  const { dispatch, exportRun } = useSession();

  /** Runs one job under the handle of the session: the run can be pulled. */
  const guard = useCallback(
    (job: (signal: AbortSignal) => Promise<void>): (() => Promise<void>) =>
      async () => {
        const controller = new AbortController();
        exportRun.current = controller;
        dispatch({ type: 'exportRunning/set', running: true });
        try {
          await job(controller.signal);
        } finally {
          // A run that ends while a younger one holds the handle leaves the
          // handle alone: the younger run can still be pulled.
          if (exportRun.current === controller) {
            exportRun.current = null;
            dispatch({ type: 'exportRunning/set', running: false });
          }
        }
      },
    [dispatch, exportRun],
  );

  /** Pulls the handle of the run that is being written right now. */
  const cancelExport = useCallback(async () => {
    exportRun.current?.abort();
  }, [exportRun]);

  return { guard, cancelExport };
}
