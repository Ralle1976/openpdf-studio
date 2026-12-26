// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as recognizeMod from '../../src/pdf/ocr/recognizePage';
import * as delivery from '../../src/state/delivery';
import * as ocrMod from '../../src/state/ocr';
import type { PageScan } from '../../src/state/ocr';
import type { ExportSettings } from '../../src/state/types';
import { OcrDialog } from '../../src/ui/OcrDialog';
import { makeDocState } from '../state/fixture';

const noop = () => undefined;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A scan that read one word off the written file. */
function scanOfFile(): PageScan {
  return {
    bytes: new Uint8Array([9, 9]),
    pages: [
      {
        pageIndex: 0,
        width: 595,
        height: 842,
        text: 'Invoice',
        words: [{ text: 'Invoice', confidence: 97, left: 72, top: 64, width: 120, height: 16 }],
        averageConfidence: 97,
      },
    ],
  };
}

/** The dialog of a document whose scan is done. */
async function scannedDialog(settings: ExportSettings, onOpen = vi.fn(() => Promise.resolve())) {
  const scan = scanOfFile();
  vi.spyOn(ocrMod, 'scanPages').mockResolvedValue(scan);
  const onClose = vi.fn();
  render(<OcrDialog doc={makeDocState()} settings={settings} onOpenSearchable={onOpen} onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'Run local OCR' }));
  await screen.findByRole('button', { name: 'Download searchable PDF' });
  return { scan, onOpen, onClose };
}

describe('the OCR dialog', () => {
  it('hands the settings of the export and the break-off to the scan', async () => {
    const scan = vi.spyOn(ocrMod, 'scanPages').mockResolvedValue(scanOfFile());
    const settings = { password: 'seal' } as ExportSettings;
    render(<OcrDialog doc={makeDocState()} settings={settings} onOpenSearchable={vi.fn()} onClose={noop} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run local OCR' }));

    await waitFor(() => expect(scan).toHaveBeenCalledTimes(1));
    const [doc, scope, options] = scan.mock.calls[0]!;
    expect(doc.name).toBe('sample.pdf');
    expect(scope).toBe('all');
    expect(options?.settings?.password).toBe('seal');
    expect(options?.settings?.signal).toBeInstanceOf(AbortSignal);
  });

  it('builds the searchable file on the pages the scan wrote, and hands it over under its name', async () => {
    const { scan } = await scannedDialog({} as ExportSettings);
    const searchable = new Uint8Array([1, 2, 3]);
    const build = vi.spyOn(recognizeMod, 'createSearchablePdfFromOcr').mockResolvedValue(searchable);
    const download = vi.spyOn(delivery, 'downloadPdf').mockImplementation(noop);

    fireEvent.click(screen.getByRole('button', { name: 'Download searchable PDF' }));

    // The file is not built on the bytes the document was opened with: the
    // words the user took out of the pages are not in it.
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(build).toHaveBeenCalledWith(scan.bytes, scan.pages);
    expect(download).toHaveBeenCalledWith(searchable, 'sample-ocr.pdf');
  });

  it('opens the searchable file in the workbench and closes', async () => {
    const { scan, onOpen, onClose } = await scannedDialog({} as ExportSettings);
    const searchable = new Uint8Array([1, 2, 3]);
    const build = vi.spyOn(recognizeMod, 'createSearchablePdfFromOcr').mockResolvedValue(searchable);

    fireEvent.click(screen.getByRole('button', { name: 'Open searchable PDF' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(build).toHaveBeenCalledWith(scan.bytes, scan.pages);
    expect(onOpen).toHaveBeenCalledWith('sample-ocr.pdf', searchable);
  });
});
