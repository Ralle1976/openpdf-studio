/**
 * tests/state/exportFailure.test.ts — the failure of an export.
 *
 * A file that is not written and no message is a workbench that looks broken:
 * the buyer clicks *Export* and nothing happens, and nothing tells them why.
 */
import { describe, expect, it, vi } from 'vitest';

import { reportFailures } from '../../src/state/actions';
import type { ExportActions } from '../../src/state/actions';
import { PdfError } from '../../src/pdf/document';

/** The actions of the export, every one of them failing with the given cause. */
function failing(cause: unknown): ExportActions {
  const fail = () => Promise.reject(cause);
  return {
    exportWorking: fail,
    exportSelection: fail,
    exportRange: fail,
    exportSidecar: () => undefined,
    splitDocument: fail,
    extractPages: fail,
    splitRanges: fail,
    mergeDocuments: fail,
  } as unknown as ExportActions;
}

describe('a failing export', () => {
  it('AT-E06 reports the failure in the banner', async () => {
    const dispatch = vi.fn();
    const guarded = reportFailures(dispatch, failing(new Error('the engine gave up')));

    await guarded.exportWorking();

    expect(dispatch).toHaveBeenCalledWith({
      type: 'error/set',
      message: 'The file could not be written.',
    });
  });

  it('AT-V09 treats cancellation as a choice, not as a write failure', async () => {
    const dispatch = vi.fn();
    const guarded = reportFailures(dispatch, failing(new DOMException('cancelled', 'AbortError')));

    await guarded.exportWorking();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('AT-E06 keeps the words of the workbench when it knows the failure', async () => {
    const dispatch = vi.fn();
    const message = 'Page 3 does not exist in document "report.pdf".';
    const guarded = reportFailures(dispatch, failing(new PdfError('unsupported', message)));

    await guarded.exportRange('1-3');

    expect(dispatch).toHaveBeenCalledWith({
      type: 'error/set',
      message,
    });
  });
});
