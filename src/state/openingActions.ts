import { useCallback, useRef } from 'react';

import { SESSION_MAGIC, speaksSession } from '../core/sessionFile';
import { PdfError } from '../pdf/document';
import { useSession } from './context';
import { describeError } from './describeError';
import { keptOnOpened } from './keepRecord';
import { assertFileSizeLimit, nextDocumentId, openDocument } from './opening';
import { openSessionFile } from './sessionFile';
import type { SealedWork } from './types';
import { questionFor } from './waiting';

/**
 * Whether a password was given and did not open the file; undefined when the
 * error is no question for a password. A file that asks is no refusal, but a
 * question to the user.
 */
function refusedPassword(error: unknown): boolean | undefined {
  if (!(error instanceof PdfError)) return undefined;
  if (error.code === 'password-required') return false;
  return error.code === 'password-wrong' ? true : undefined;
}

/**
 * The actions that open files: a drop, the answer to the question a sealed
 * file asks, and the work kept on a sealed file that waits for its password
 * (§4.22).
 */
export function useOpeningActions() {
  const { state, dispatch, keeper } = useSession();
  // The question that stands now; an opening answered after its question closed
  // lays nothing down.
  const standing = useRef(state.passwordRequest);
  standing.current = state.passwordRequest;

  const openFiles = useCallback(
    async (opened: File[]): Promise<string[]> => {
      // The report of a file that did not open is given after the loop: the
      // opening of a PDF clears the message, whichever of the two comes first.
      let failure: string | null = null;
      const openedIds: string[] = [];
      for (const [index, file] of opened.entries()) {
        try {
          // The word of the file decides what it is, not its name: a session
          // file among the files of a drop brings the session back (§2.17),
          // and the files around it open as documents.
          if (
            speaksSession(
              new Uint8Array(await file.slice(0, SESSION_MAGIC.length).arrayBuffer()),
            )
          ) {
            assertFileSizeLimit(file);
            const brought = await openSessionFile(
              new Uint8Array(await file.arrayBuffer()),
              (id, docFile) => openDocument(id, docFile),
            );
            // Null when the run of the bring-back was dropped meanwhile:
            // nothing of that run is laid down.
            if (brought) {
              dispatch({
                type: 'session/restore',
                docs: brought.docs,
                activeId: brought.activeId,
                settings: brought.settings,
                lost: brought.lost,
                sealed: brought.sealed,
                dropped: brought.dropped,
              });
            }
            continue;
          }
          const document = await openDocument(nextDocumentId(file.name), file);
          dispatch({ type: 'doc/open', doc: document.doc });
          dispatch({ type: 'doc/outline/set', id: document.doc.id, outline: document.outline });
          openedIds.push(document.doc.id);
        } catch (error) {
          // A file that asks for its password is not a refusal: the question
          // goes to the user, and the files behind it wait until the question
          // is settled — they are opened then, or skipped with it.
          const wrong = refusedPassword(error);
          if (wrong !== undefined) {
            dispatch({
              type: 'password/ask',
              request: { file, wrong, rest: opened.slice(index + 1) },
            });
            return openedIds;
          }
          failure ??= describeError(error);
        }
      }
      if (failure) dispatch({ type: 'error/set', message: failure });
      return openedIds;
    },
    [dispatch],
  );

  /**
   * The answer to the question a sealed file asked: the file is opened with
   * the password given, and the files that waited behind it follow. A password
   * that does not open the file turns the question around with the reason in
   * it, and the file asks again.
   *
   * When the question stands for work kept on the file (§4.22), the work is
   * laid over the file the password opens, unsaved as it was kept. The
   * password opened the file and is not kept anywhere.
   */
  const submitPassword = useCallback(
    async (password: string) => {
      const request = state.passwordRequest;
      if (!request) return;
      try {
        const document = await openDocument(nextDocumentId(request.file.name), request.file, password);
        // The question was turned down, or another file took it, while the
        // file opened: nothing of this run is laid down (§4.22).
        if (standing.current !== request) return;
        // This question is answered: a second run of the same click lays
        // nothing down twice.
        standing.current = null;
        if (request.kept) {
          // Null when the work does not fit the file the password opened: it is
          // lost then, and named.
          const doc = keptOnOpened(document, request.kept.kept);
          // The slot already holds these bytes under the key the record names:
          // the document takes that key over instead of storing the file again,
          // so a full browser cannot sweep the only copy of the work (§2.13).
          if (doc && request.kept.inSlot) keeper.adoptFile(doc.id, request.kept.kept.file);
          dispatch({ type: 'sealed/settle', waiting: request.kept, doc });
          return;
        }
        dispatch({ type: 'doc/open', doc: document.doc });
        dispatch({ type: 'doc/outline/set', id: document.doc.id, outline: document.outline });
        dispatch({ type: 'password/ask', request: null });
        await openFiles(request.rest);
      } catch (error) {
        if (standing.current !== request) return;
        // The password did not open the file: the question stays open and
        // carries the reason now.
        if (refusedPassword(error) !== undefined) {
          const renewed = { ...request, wrong: true };
          standing.current = renewed;
          dispatch({ type: 'password/ask', request: renewed });
          return;
        }
        // A file that does not open for another reason: the work kept on it is
        // lost, and named; the banner says what is wrong with the file. The
        // question has nothing left to ask — for work that waits, the settle
        // closes it and lets the file behind it ask.
        standing.current = null;
        if (request.kept) dispatch({ type: 'sealed/settle', waiting: request.kept, doc: null });
        else dispatch({ type: 'password/ask', request: null });
        dispatch({ type: 'error/set', message: describeError(error) });
      }
    },
    [dispatch, keeper, openFiles, state.passwordRequest],
  );

  /**
   * The question is turned down: the file stays closed, and the files that
   * waited behind it are opened anyway. Work that was kept on the file keeps
   * waiting: the notice says so, and asks again on request.
   */
  const cancelPassword = useCallback(() => {
    const request = state.passwordRequest;
    if (!request) return;
    // A file that is still opening is not laid down after its question closed.
    standing.current = null;
    dispatch({ type: 'password/ask', request: null });
    if (!request.kept) void openFiles(request.rest);
  }, [dispatch, openFiles, state.passwordRequest]);

  /** Asks again for the password of work that waits, on the word of the user. */
  const askSealed = useCallback(
    (entry: SealedWork) => {
      const request = questionFor(entry);
      standing.current = request;
      dispatch({ type: 'password/ask', request });
    },
    [dispatch],
  );

  return { openFiles, submitPassword, cancelPassword, askSealed };
}
