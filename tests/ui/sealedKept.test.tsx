// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PdfError } from '../../src/pdf/document';
import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import { isDirty } from '../../src/state/selectors';
import { kept, makeSlot, session } from '../state/keepHarness';
import { mount, openDocument, question, SEAL, sealTheFiles, sealedNames, state, turnDown } from './sealedFixture';

vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File, password?: string) => openDocument(id, file, password),
}));

sealTheFiles();

describe('the work kept on a sealed file', () => {
  it('AT-E17 asks for its password when the work is brought back, and says that the work comes with it', async () => {
    mount();

    const dialog = await question();
    expect(dialog.textContent).toContain(`The file ${SEAL} is sealed. The work kept on it comes back with the password.`);
    expect(state().waiting).toHaveLength(1);
    expect(state().waiting[0]?.inSlot).toBe(true);
    expect(state().notice?.lost).toEqual([]);
    expect(state().order).toEqual([]);
    // The question stands once, with the file of the slot: nothing is read again for it.
    expect(openDocument).toHaveBeenCalledTimes(1);
  });

  it('AT-E18 keeps the work when the question is turned down, and says where it waits', async () => {
    mount();
    await turnDown();

    expect(screen.getByTestId('kept-notice').textContent).toContain(
      `The work on ${SEAL} is still kept in this browser: it comes back with the password.`,
    );
    expect(screen.queryByRole('button', { name: 'Dismiss message' })).toBeNull();
    expect(state().waiting).toHaveLength(1);
    expect(state().passwordRequest).toBeNull();
  });

  it('AT-E19 lays the kept work over the file the password opens, unsaved as it was kept', async () => {
    mount();
    await question();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'open-sesame' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the file' }));

    await waitFor(() => expect(state().order).toHaveLength(1));
    const doc = state().docs[state().order[0]!]!;
    expect(doc.name).toBe(SEAL);
    expect(doc.order.map((page) => page.rotation)).toEqual([90, 0]);
    expect(isDirty(doc)).toBe(true);
    expect(doc.past).toEqual([]);
    expect(state().activeDocId).toBe(doc.id);
    expect(state().waiting).toEqual([]);
    expect(state().passwordRequest).toBeNull();
    await waitFor(() => expect(screen.queryByTestId('kept-notice')).toBeNull());
    // The password opened the file and went: nothing of the session carries it.
    expect(doc).not.toHaveProperty('password');
    expect(state().passwordRequest?.kept).toBeUndefined();
  });

  it('AT-E20 holds the question while the password does not open the file, and the work waits on', async () => {
    mount();
    await question();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'not-the-word' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the file' }));

    expect((await screen.findByRole('alert')).textContent).toBe('This password does not open the file.');
    expect(state().waiting).toHaveLength(1);
    expect(state().passwordRequest).toMatchObject({ wrong: true, kept: state().waiting[0] });
    expect(state().order).toEqual([]);
  });

  it('closes the question when the file fails for a reason that is not the password', async () => {
    const { container } = mount(makeSlot());
    const file = new File([new Uint8Array([1, 2, 3])], SEAL);
    fireEvent.drop(container.querySelector('.workbench')!, {
      dataTransfer: { types: ['Files'], files: [file], cancelable: true },
    });
    await question();

    // The word is the right one, but the file is damaged: the question has
    // nothing left to ask, and the banner names what is wrong with the file.
    openDocument.mockImplementation(() => Promise.reject(new PdfError('corrupt', 'The file looks damaged.')));
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'open-sesame' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the file' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'That PDF could not be read — the file looks damaged.',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(state().passwordRequest).toBeNull();
    expect(state().order).toEqual([]);
  });

  it('AT-E21 asks again from the notice, on the word of the user', async () => {
    mount();
    await turnDown();

    fireEvent.click(screen.getByRole('button', { name: 'Enter password' }));
    expect((await question()).textContent).toContain(`The file ${SEAL} is sealed.`);
  });

  it('AT-E21 throws the waiting work away on request, after a question, and the slot with it', async () => {
    const confirm = vi.mocked(window.confirm);
    const { storage } = mount();
    await turnDown();

    // A refusal of the question leaves everything as it stands.
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(confirm).toHaveBeenLastCalledWith(`Throw away the work kept on ${SEAL}? It is lost.`);
    expect(state().waiting).toHaveLength(1);
    expect(screen.getByTestId('kept-notice')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(state().waiting).toEqual([]));
    await waitFor(() => expect(storage.record()).toBeNull());
    expect(screen.queryByTestId('kept-notice')).toBeNull();
  });

  it('AT-E24 throws the waiting work away with everything else, after a question that names it', async () => {
    const confirm = vi.mocked(window.confirm);
    const { storage } = mount();
    await turnDown();
    const clear = () => screen.getByRole('button', { name: 'Close everything and clear this browser' });

    // Nothing is open and nothing else is kept: the waiting work is what the question is about.
    confirm.mockReturnValueOnce(false);
    fireEvent.click(clear());
    expect(confirm).toHaveBeenLastCalledWith(
      `Close every document and throw away what is kept in this browser, including saved signatures? The unsaved changes are lost. The work kept on ${SEAL} goes with it.`,
    );
    expect(state().waiting).toHaveLength(1);

    fireEvent.click(clear());
    await waitFor(() => expect(state().waiting).toEqual([]));
    await waitFor(() => expect(storage.record()).toBeNull());
    expect(storage.files.size).toBe(0);
    expect(screen.queryByTestId('kept-notice')).toBeNull();
  });

  it('AT-E26 names the waiting work in the question of the switch, and no leaves it waiting', async () => {
    const confirm = vi.mocked(window.confirm);
    mount();
    await turnDown();
    const control = screen.getByRole('switch', { name: 'Keep unsaved work in this browser' });

    confirm.mockReturnValueOnce(false);
    fireEvent.click(control);
    expect(confirm).toHaveBeenLastCalledWith(
      `Turn the keeping off? The copy and saved signatures kept in this browser are discarded, and a reload or a closed tab loses the unsaved work from now on. The work kept on ${SEAL} goes with it.`,
    );
    expect(state().waiting).toHaveLength(1);

    fireEvent.click(control);
    await waitFor(() => expect(state().waiting).toEqual([]));
    expect(screen.queryByTestId('kept-notice')).toBeNull();
  });

  it('AT-E23 asks for one file after the other, as a drop does', async () => {
    const one = kept(SEAL);
    const other = kept('second.pdf');
    sealedNames.add('second.pdf');
    const storage = makeSlot(session([one.document, other.document]));
    for (const { document, blob } of [one, other]) storage.files.set(document.file, blob);
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    mount(storage);

    const dialog = await question();
    expect(dialog.textContent).toContain(SEAL);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('second.pdf'));
    expect(state().waiting.map((entry) => entry.kept.name)).toEqual([SEAL, 'second.pdf']);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

    const notice = await screen.findByTestId('kept-notice');
    expect(notice.textContent).toContain(`The work on ${SEAL}, second.pdf is still kept in this browser`);
    expect(state().passwordRequest).toBeNull();
  });

  it('AT-T62 stands the notice of the first screen in the row of its ways, where it covers nothing', async () => {
    const { container } = mount();
    await turnDown();

    // The first screen has no page a notice could stand over: the notice is
    // part of its row, under the switch of the keeping.
    expect(document.querySelector('.stage__stack > [data-testid="kept-notice"]')).not.toBeNull();

    // With a document open there is a page again, and the notice stands over it.
    fireEvent.drop(container.querySelector('.workbench')!, {
      dataTransfer: {
        types: ['Files'],
        files: [new File(['%PDF-1.7'], 'open.pdf', { type: 'application/pdf' })],
        cancelable: true,
      },
    });
    await waitFor(() => expect(state().order).toHaveLength(1));
    expect(container.querySelector('.workbench > [data-testid="kept-notice"]')).not.toBeNull();
  });
});
