/**
 * The seal, read from the bytes it writes.
 *
 * The pin of the blueprint (AT-P2-C01) reads the `/Encrypt` dictionary of the
 * written file, not the API call: a dependency upgrade that changes the
 * algorithm fails by name. The rights pin (AT-P2-C06) reads `/P` out of the
 * same dictionary: the engine's default withholds every permission, so the
 * export grants them explicitly.
 */
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { exportPage } from './support';
import { threePages } from '../fixtures';

/**
 * The `/Encrypt` object of a written file, read out of its bytes.
 *
 * The trailer names the dictionary by reference, and the dictionary nests
 * the crypt-filter dict of its own: the test takes the whole object that
 * carries `/V`, so the read stays a read of the file and not of an API
 * answer, and a nested `<< >>` cannot cut the slice short.
 */
function encryptDictOf(bytes: Uint8Array): string {
  const text = Buffer.from(bytes).toString('latin1');
  const at = text.indexOf('/V 5');
  if (at < 0) throw new Error('the written file carries no /Encrypt dictionary');
  const start = text.lastIndexOf(' obj', at);
  const end = text.indexOf('endobj', at);
  if (start < 0 || end < 0) throw new Error('the seal object is malformed');
  return text.slice(start, end);
}

/** A hex or string entry of the dictionary, stripped of its name. */
function entryOf(dict: string, key: string): string {
  const match = dict.match(new RegExp(`${key}\\s+([^\\s>]+)`));
  if (!match) throw new Error(`the dictionary carries no ${key}`);
  return match[1]!;
}

/** The length of a hex string entry, in bytes. */
function byteLength(hex: string): number {
  return hex.replace(/[<>]/g, '').length / 2;
}

/** An export of the three pages of the fixture, sealed. */
async function sealedExport(password: string): Promise<Uint8Array> {
  const source = await loadPdf(await threePages());
  const { bytes } = await exportPdf(
    [{ docId: 'a', document: source }],
    [exportPage('a', 0), exportPage('a', 1), exportPage('a', 2)],
    { password },
  );
  return bytes;
}

describe('the seal a sealed export writes', () => {
  it('AT-P2-C01 carries AES-256 revision 6 with 48-byte /O and /U', async () => {
    const bytes = await sealedExport('open-sesame');
    const dict = encryptDictOf(bytes);
    expect(dict).toContain('/V 5');
    expect(dict).toContain('/R 6');
    expect(dict).toContain('/AESV3');
    expect(byteLength(entryOf(dict, '/O'))).toBe(48);
    expect(byteLength(entryOf(dict, '/U'))).toBe(48);
  });

  it('AT-P2-C06 grants every permission bit with /P -4', async () => {
    const bytes = await sealedExport('open-sesame');
    const dict = encryptDictOf(bytes);
    expect(entryOf(dict, '/P')).toBe('-4');
  });

  it('AT-P2-C06 the reader honours the granted rights', async () => {
    const bytes = await sealedExport('open-sesame');
    // The legacy build is the build the reader of the workbench answers with
    // in Node; the modern build needs a newer engine than the test runner.
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const opened = await getDocument({ data: bytes.slice(), password: 'open-sesame' }).promise;
    const granted = await opened.getPermissions();
    // The reader answers with the permission bits the file grants: bit 3 is
    // printing, bit 4 changing, bit 5 copying. The engine's default took all
    // three away; the export grants them back.
    expect(granted).toContain(4);
    expect(granted).toContain(8);
    expect(granted).toContain(16);
  });

  it('AT-P2-C03 refuses the sealed file without its password', async () => {
    const bytes = await sealedExport('open-sesame');
    await expect(loadPdf(bytes)).rejects.toMatchObject({ code: 'password-required' });
  });

  it('AT-P2-C03 an engine without a security handler cannot open it at all', async () => {
    const bytes = await sealedExport('open-sesame');
    // Upstream pdf-lib reads the flag and stops: its load throws
    // EncryptedPDFError. The workbench's own fork decrypts; the upstream
    // package is the independent witness that a real seal was written.
    const upstream = await import('pdf-lib');
    await expect(upstream.PDFDocument.load(bytes)).rejects.toThrow();
  });

  it('restricts printing, copying, or editing permissions when configured while staying readable via user password', async () => {
    const source = await loadPdf(await threePages());
    const { bytes, permissions } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0), exportPage('a', 1)],
      {
        password: 'user-pass',
        permissions: { printing: true, copying: false, modifying: false },
      },
    );
    expect(permissions).toEqual({ printing: true, copying: false, modifying: false });
    const dict = encryptDictOf(bytes);
    expect(entryOf(dict, '/P')).not.toBe('-4');

    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const opened = await getDocument({ data: bytes.slice(), password: 'user-pass' }).promise;
    const granted = await opened.getPermissions();
    expect(granted).toContain(4);
    expect(granted).not.toContain(8);
    expect(granted).not.toContain(16);
  });

  it('AT-P2-C08 a sealed export above the door is refused by name, with the wait the seal takes, and nothing is written', async () => {
    // The door stands at 40 MB; the fixture is a document whose estimate is
    // pushed past it with one stream, so the test holds without a 40 MB file.
    // The refusal names the size and the wait the seal is measured to take,
    // so the user sees both before they choose the unsealed write.
    const { estimateOf, SEALED_EXPORT_DOOR_BYTES, SEAL_MILLIS_PER_MIB } = await import(
      '../../src/pdf/budget',
    );
    const { PDFRawStream } = await import('@cantoo/pdf-lib');
    const source = await loadPdf(await threePages());
    const big = new Uint8Array(SEALED_EXPORT_DOOR_BYTES + 1024 * 1024);
    source.context.register(PDFRawStream.of(source.context.obj({}), big));
    const estimate = estimateOf([{ docId: 'a', document: source }]);
    const seconds = Math.round((estimate / (1024 * 1024)) * (SEAL_MILLIS_PER_MIB / 1000));
    await expect(
      exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { password: 'open-sesame' }),
    ).rejects.toMatchObject({
      code: 'unsupported',
      // the size and the wait, in the order the refusal names them
      message: expect.stringMatching(
        new RegExp(`${Math.round(estimate / (1024 * 1024))} MB[\\s\\S]*about ${seconds} seconds`),
      ),
    });
  });
});
