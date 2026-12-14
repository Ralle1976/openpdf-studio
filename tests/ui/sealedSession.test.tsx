// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { readSessionFile, writeSessionFile } from '../../src/core/sessionFile';
import { kept, makeSlot, session } from '../state/keepHarness';
import { mount, openDocument, question, SEAL, sealTheFiles, state, turnDown } from './sealedFixture';

vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File, password?: string) => openDocument(id, file, password),
}));

sealTheFiles();

/**
 * The session file and the work kept on a sealed file: the file carries the
 * waiting work to another machine, and it is written for that work alone.
 */
describe('the work kept on a sealed file, in the session file', () => {
  it('AT-E22 asks for the password of the work a session file carries on a sealed file', async () => {
    const one = kept(SEAL);
    const bytes = writeSessionFile(session([one.document]), [
      { key: one.document.file, bytes: new Uint8Array(await one.blob.arrayBuffer()) },
    ]);
    const file = new File([bytes as unknown as BlobPart], 'sealed-session.opsession');
    const { container } = mount(makeSlot());

    fireEvent.drop(container.querySelector('.workbench')!, {
      dataTransfer: { types: ['Files'], files: [file], cancelable: true },
    });

    expect((await question()).textContent).toContain(`The file ${SEAL} is sealed. The work kept on it comes back with the password.`);
    expect(state().waiting[0]?.inSlot).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect((await screen.findByTestId('kept-notice')).textContent).toContain(
      `The work on ${SEAL} is still in the session file: open the file again and enter the password.`,
    );
  });

  it('AT-E27 lets the notice of a session file be waved away: the work leaves the session and lands nowhere else', async () => {
    const one = kept(SEAL);
    const bytes = writeSessionFile(session([one.document]), [
      { key: one.document.file, bytes: new Uint8Array(await one.blob.arrayBuffer()) },
    ]);
    const file = new File([bytes as unknown as BlobPart], 'sealed-session.opsession');
    const { container, storage } = mount(makeSlot());

    fireEvent.drop(container.querySelector('.workbench')!, {
      dataTransfer: { types: ['Files'], files: [file], cancelable: true },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Close dialog' }));
    await screen.findByTestId('kept-notice');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    await waitFor(() => expect(state().waiting).toEqual([]));
    expect(screen.queryByTestId('kept-notice')).toBeNull();
    // The work left the session and did not move into the browser instead.
    expect(storage.record()).toBeNull();
    expect(storage.files.size).toBe(0);
  });

  it('AT-E25 offers the session file on the first screen while the work waits, and writes the work into it', async () => {
    const written = handedFiles();
    mount();
    await turnDown();

    const save = screen.getByRole('button', { name: 'Save the session' });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(written).toHaveLength(1));

    expect(written[0]!.name).toBe('sealed-session.opsession');
    const { record } = readSessionFile(new Uint8Array(await written[0]!.blob.arrayBuffer()));
    expect(record.documents.map((document) => document.name)).toEqual([SEAL]);
  });

  it('AT-E25 switches the button of the inspector on while a document is open and the work waits', async () => {
    const written = handedFiles();
    const { container } = mount();
    await turnDown();

    // A file that opens without a password: it is clean, and the session is
    // written for the work that waits.
    fireEvent.drop(container.querySelector('.workbench')!, {
      dataTransfer: {
        types: ['Files'],
        files: [new File(['%PDF-1.7'], 'open.pdf', { type: 'application/pdf' })],
        cancelable: true,
      },
    });
    await waitFor(() => expect(state().order).toHaveLength(1));

    const save = screen.getByRole('button', { name: 'Save the session' });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]!.name).toBe('sealed-session.opsession');
  });
});

/** The files the browser was asked to write, as the hand of a button hands them over. */
function handedFiles() {
  const written: { name: string; blob: Blob }[] = [];
  URL.createObjectURL = (blob: Blob) => {
    written.push({ name: '', blob });
    return `blob:local/session-${written.length}`;
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    written[written.length - 1]!.name = (this as HTMLAnchorElement).download;
  });
  return written;
}
