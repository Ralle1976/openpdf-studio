import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { EMPTY_METADATA } from '../../src/core/metadata';
import { exportPdf } from '../../src/pdf/export';
import { clearMetadata, readMetadata, writeMetadata } from '../../src/pdf/metadata';
import { twoBlankPages } from '../fixtures';
import { exportPage } from './support';

async function exported(metadata: Parameters<typeof writeMetadata>[1], strip = false): Promise<PDFDocument> {
  const source = await PDFDocument.load(await twoBlankPages());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    [exportPage('doc', 0)],
    { metadata, stripMetadata: strip },
  );
  // The engine writes its own producer into a document it loads, so the file
  // is read the way the workbench reads it.
  return PDFDocument.load(bytes, { updateMetadata: false });
}

describe('the properties of a document', () => {
  it('AT-D08 reads the properties of a file', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    source.setTitle('Annual report');
    source.setAuthor('Ralle');
    source.setSubject('Numbers');
    source.setKeywords(['audit', '2026']);

    const metadata = readMetadata(source);
    expect(metadata.title).toBe('Annual report');
    expect(metadata.author).toBe('Ralle');
    expect(metadata.subject).toBe('Numbers');
    expect(metadata.keywords).toBe('audit 2026');
  });

  it('AT-D09 reads an empty value for a property the file does not have', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    expect(readMetadata(source).title).toBe('');
  });

  it('AT-D10 writes the properties into the export', async () => {
    const written = await exported({
      ...EMPTY_METADATA,
      title: 'Annual report',
      author: 'Ralle',
      subject: 'Numbers',
      keywords: 'audit',
    });

    expect(readMetadata(written).title).toBe('Annual report');
    expect(readMetadata(written).author).toBe('Ralle');
    expect(readMetadata(written).subject).toBe('Numbers');
    expect(readMetadata(written).keywords).toBe('audit');
  });

  it('AT-D11 leaves a property out that has no value', async () => {
    const written = await exported({ ...EMPTY_METADATA, title: 'Annual report' });
    expect(readMetadata(written).author).toBe('');
  });

  it('AT-D12 removes every property from the export', async () => {
    const written = await exported(
      { ...EMPTY_METADATA, title: 'Annual report', author: 'Ralle' },
      true,
    );

    expect(readMetadata(written).title).toBe('');
    expect(readMetadata(written).author).toBe('');
  });

  it('AT-D13 carries no property of the engine into the export', async () => {
    const written = await exported(EMPTY_METADATA);
    expect(readMetadata(written).producer).toBe('');
  });

  it('AT-D14 empties the info dictionary of a document', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    source.setTitle('Annual report');
    clearMetadata(source);
    expect(readMetadata(source).title).toBe('');
  });
});
