/**
 * The password of a file: sealing an export and opening a sealed file.
 *
 * The fork of the engine writes `/Encrypt` into the file it saves, and the
 * engine of the viewer asks for the password with the two reasons of its
 * library — one when none was given, one when the password does not open the
 * file. The workbench turns both into its own words.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it, vi } from 'vitest';

import { PdfError, loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { openViewer } from '../../src/pdf/render';
import { exportPage } from './support';
import { threePages } from '../fixtures';
import { openDocument as openWithEngine } from '../engine';

/**
 * The engine is stood-in for at the one seam it fills: `getDocument`. The
 * words of the workbench are pinned here even when the engine answers with
 * another exception of its own.
 */
const { engineAsk } = vi.hoisted(() => ({ engineAsk: vi.fn() }));
vi.mock('pdfjs-dist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pdfjs-dist')>();
  return { ...actual, getDocument: engineAsk };
});

/** A one page file the workbench itself sealed. */
async function sealedOnePage(password: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  await doc.encrypt({ userPassword: password, ownerPassword: password });
  return doc.save();
}

/** An export of the three pages of the fixture, sealed. */
async function sealedExport(password?: string): Promise<Uint8Array> {
  const source = await loadPdf(await threePages());
  const { bytes } = await exportPdf(
    [{ docId: 'a', document: source }],
    [exportPage('a', 0), exportPage('a', 1), exportPage('a', 2)],
    { password },
  );
  return bytes;
}

describe('exporting a file that is sealed', () => {
  it('AT-E08 writes the seal into the file and refuses to open it without the password', async () => {
    const bytes = await sealedExport('open-sesame');
    const text = Buffer.from(bytes).toString('latin1');
    expect(text.includes('/Encrypt')).toBe(true);

    await expect(loadPdf(bytes)).rejects.toBeInstanceOf(PdfError);
    await expect(loadPdf(bytes)).rejects.toMatchObject({ code: 'password-required' });
  });

  it('AT-E09 tells a password that does not open the file from the missing one', async () => {
    const bytes = await sealedExport('open-sesame');

    await expect(loadPdf(bytes, { password: 'WRONG' })).rejects.toMatchObject({ code: 'password-wrong' });

    const opened = await loadPdf(bytes, { password: 'open-sesame' });
    expect(opened.getPageCount()).toBe(3);
  });

  it('AT-E08 leaves an unsealed export untouched', async () => {
    const bytes = await sealedExport(undefined);
    const text = Buffer.from(bytes).toString('latin1');
    expect(text.includes('/Encrypt')).toBe(false);
  });
});

describe('the viewer and a sealed file', () => {
  it('AT-E10 the engine asks with the two reasons of its library', async () => {
    const bytes = await sealedOnePage('open-sesame');

    // No password: the engine asks for one.
    const asking = await openWithEngine(bytes).catch((error: unknown) => error);
    expect(asking).toMatchObject({ name: 'PasswordException', code: 1 });

    // A wrong one: the engine says the password is incorrect.
    const refusing = await openWithEngine(bytes, 'WRONG').catch((error: unknown) => error);
    expect(refusing).toMatchObject({ name: 'PasswordException', code: 2 });

    // The right one: the file opens.
    const opened = await openWithEngine(bytes, 'open-sesame');
    expect(opened.numPages).toBe(1);
  });

  it('AT-E10 hands the password to the viewer and turns its reasons into the words of the workbench', async () => {
    const bytes = new Uint8Array([0]);
    engineAsk.mockReturnValueOnce({ promise: Promise.resolve({ numPages: 1 }) });
    await expect(openViewer(bytes, 'p')).resolves.toMatchObject({ numPages: 1 });
    expect(engineAsk.mock.calls[0]![0]!.password).toBe('p');

    // The engine asks for a password and gets none: the workbench says so.
    engineAsk.mockReturnValueOnce({
      promise: Promise.reject(Object.assign(new Error('No password given'), { name: 'PasswordException', code: 1 })),
    });
    await expect(openViewer(bytes)).rejects.toMatchObject({ code: 'password-required' });

    // The engine refuses the password: the workbench says so.
    engineAsk.mockReturnValueOnce({
      promise: Promise.reject(Object.assign(new Error('Wrong type'), { name: 'PasswordException', code: 2 })),
    });
    await expect(openViewer(bytes)).rejects.toMatchObject({ code: 'password-wrong' });

    // Another refusal of the engine is not a password matter: it goes on as it came.
    engineAsk.mockReturnValueOnce({ promise: Promise.reject(new Error('damaged')) });
    await expect(openViewer(bytes)).rejects.toMatchObject({ message: 'damaged' });
  });
});
