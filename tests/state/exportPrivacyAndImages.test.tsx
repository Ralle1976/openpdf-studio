// @vitest-environment jsdom
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initialState } from '../../src/state/reducer';
import { useExportActions } from '../../src/state/exportActions';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';
import * as delivery from '../../src/state/delivery';
import * as exportImagesMod from '../../src/pdf/exportImages';
import * as renderMod from '../../src/pdf/render';

let mockState: SessionState = initialState;
const mockDispatch = vi.fn();

vi.mock('../../src/state/context', () => ({
  useSession: () => ({
    state: mockState,
    dispatch: mockDispatch,
    exportRun: { current: null },
  }),
}));

describe('Issue #26: exportTextDocument guarded export & exportPageImages password/settings', () => {
  beforeEach(() => {
    mockDispatch.mockReset();
    mockState = initialState;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('routes exportTextDocument through exportText with password=null and active export settings', async () => {
    const doc = makeDocState();
    mockState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
      exportPassword: 'seal-123',
      headerFooter: { ...initialState.headerFooter, enabled: true },
    };

    const exportTextSpy = vi.spyOn(delivery, 'exportText').mockResolvedValue('--- Page 1 ---\nClean\n');
    const downloadTextSpy = vi.spyOn(delivery, 'downloadText').mockImplementation(() => undefined);

    let files!: ReturnType<typeof useExportActions>;
    function Host() {
      files = useExportActions();
      return null;
    }
    render(createElement(Host));

    await files.exportTextDocument('txt');
    await files.exportTextDocument('md');

    expect(exportTextSpy).toHaveBeenCalledTimes(2);
    expect(exportTextSpy.mock.calls[0]?.[2]?.password).toBeNull();
    expect(exportTextSpy.mock.calls[0]?.[2]?.headerFooter?.enabled).toBe(true);
    expect(downloadTextSpy).toHaveBeenCalledTimes(2);
    expect(downloadTextSpy.mock.calls[0]?.[2]).toBe('sample.txt');
    expect(downloadTextSpy.mock.calls[1]?.[2]).toBe('sample.md');
  });

  it('forwards export settings at 150 DPI and strips export password when exporting PNG/JPG', async () => {
    const doc = makeDocState();
    mockState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
      exportPassword: 'seal-123',
      watermarkEnabled: true,
      watermark: { ...initialState.watermark, text: 'CONFIDENTIAL' },
      headerFooter: { ...initialState.headerFooter, enabled: true },
    };

    const exportPagesSpy = vi
      .spyOn(delivery, 'exportPages')
      .mockResolvedValue({ bytes: new Uint8Array([37, 80, 68, 70]), losses: [] });
    const destroySpy = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(renderMod, 'openViewer').mockResolvedValue({
      numPages: 1,
      destroy: destroySpy,
    } as never);
    vi.spyOn(exportImagesMod, 'exportDocumentImagesBatch').mockResolvedValue([
      { name: 'sample-page-1.png', bytes: new Uint8Array([1, 2]), type: 'image/png' },
    ]);
    vi.spyOn(delivery, 'downloadImage').mockImplementation(() => undefined);

    let files!: ReturnType<typeof useExportActions>;
    function Host() {
      files = useExportActions();
      return null;
    }
    render(createElement(Host));

    // Standard 150 DPI path (e.g. Protect ribbon button)
    await files.exportPageImages('png');
    // 300 DPI path
    await files.exportPageImages('png', { dpi: 300 });

    expect(exportPagesSpy).toHaveBeenCalledTimes(2);
    expect(destroySpy).toHaveBeenCalledTimes(2);
    for (const call of exportPagesSpy.mock.calls) {
      const settings = call[2];
      expect(settings).toBeDefined();
      expect(settings?.password).toBeNull();
      expect(settings?.watermark?.text).toBe('CONFIDENTIAL');
      expect(settings?.headerFooter?.enabled).toBe(true);
    }
  });
});
