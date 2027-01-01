// @vitest-environment jsdom
/**
 * A session file whose record lost ink on its way in (#156): the loss is read
 * at the boundary, carried by the opening of the file, set in the notice of
 * the session and said to the user — and the layer stands without its ink in
 * the export. One walk, from the file to the word.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { keptNoticeText } from '../../src/core/keep';
import type { KeptDrop } from '../../src/core/keep';
import { MAX_STROKES } from '../../src/core/keptRecord';
import { writeSessionFile } from '../../src/core/sessionFile';
import type { BurnLayer } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { useActions } from '../../src/state/actions';
import { keptNotice } from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import type { Action, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';
import { kept, session } from './keepHarness';
import { exportPage } from '../pdf/support';

/** The session state the mocked context hands to the actions; its dispatch is the real reducer. */
const stateRef: { current: SessionState | null } = { current: null };

vi.mock('../../src/state/context', () => ({
  useSession: () => ({
    state: stateRef.current as SessionState,
    dispatch: (action: Action) => {
      stateRef.current = reducer(stateRef.current!, action);
    },
    keeper: undefined,
  }),
}));

// jsdom reads no PDF: the file comes back as the fixture document of its name and size.
vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File) =>
    Promise.resolve({ doc: makeDocState({ id, name: file.name, sizeBytes: file.size }), outline: [] }),
}));

let actions: ReturnType<typeof useActions>;

function Host() {
  actions = useActions();
  return null;
}

afterEach(() => {
  stateRef.current = null;
  cleanup();
});

/** A signature layer whose strokes are past the cap of the boundary: the record costs its ink. */
const pastTheCap: BurnLayer = {
  id: 'sig-1',
  kind: 'signature',
  pageId: 'page-0',
  rect: { x: 10, y: 10, width: 160, height: 50 },
  text: '',
  color: '#14171d',
  fontSize: 24,
  opacity: 1,
  angle: 0,
  strokes: Array.from({ length: MAX_STROKES + 1 }, () => [{ x: 20, y: 20 }]),
  author: 'Studio',
};

describe('a session file whose record dropped ink', () => {
  it('AT-T71 says the loss in the notice of the session, and the layer stands without its ink in the export', async () => {
    const one = kept('signed.pdf');
    const [first, second] = one.document.order;
    const record = session([{ ...one.document, order: [{ ...first!, burns: [pastTheCap] }, second!] }]);
    const file = new File(
      [
        writeSessionFile(record, [
          { key: one.document.file, bytes: new Uint8Array(await one.blob.arrayBuffer()) },
        ]) as unknown as BlobPart,
      ],
      'signed-session.opsession',
    );
    stateRef.current = initialState;
    render(createElement(Host));

    await actions.openFiles([file]);

    // The loss came through the opening of the file into the notice, and is said.
    const state = stateRef.current!;
    expect(state.notice?.dropped).toEqual(['ink']);
    const notice = keptNotice(state);
    expect(notice?.dropped).toContain('ink');
    expect(keptNoticeText(notice!)).toContain('The ink of a layer past its cap was not kept');

    // The layer stands without its ink, and the export names it.
    const doc = Object.values(state.docs).find((candidate) => candidate.name === 'signed.pdf')!;
    const layer = doc.order[0]!.burns[0]!;
    expect(layer.strokes).toEqual([]);
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    const result = await exportPdf(
      [{ docId: doc.id, document: source }],
      [exportPage(doc.id, 0, 0, [], [layer])],
    );
    expect(result.losses).toContain('signatures-without-ink');
  });

  it('keeps a notice that names nothing but a loss of the record', () => {
    const notice = { restored: [], lost: [], unreadable: false, dropped: ['ink' as KeptDrop] };

    expect(keptNotice({ ...initialState, notice })).toBe(notice);
  });
});
