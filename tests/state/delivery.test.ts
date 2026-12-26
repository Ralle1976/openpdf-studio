// @vitest-environment jsdom
/**
 * The hand-over of a file to the browser.
 *
 * An engine reads the blob of a download after the click that started it has
 * returned. An object URL that is revoked in the same tick can be gone by then,
 * and the user gets no file — so every URL outlives its click.
 */
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocument } from '@cantoo/pdf-lib';

import { downloadJson, downloadPdf, nextEditedName } from '../../src/state/delivery';
import { useExportActions } from '../../src/state/exportActions';
import { initialState } from '../../src/state/reducer';
import type { DocumentState, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: sessionWith(makeDocState()), dispatch: () => undefined, exportRun: { current: null } }),
}));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  // The pages are not written here; a few bytes stand in for the file.
  exportPages: () => Promise.resolve({ bytes: new Uint8Array([1]), losses: [] }),
}));

/** A document in a session, with the pages it carries. */
function sessionWith(doc: DocumentState): SessionState {
  const pages = { getPages: () => [] } as unknown as PDFDocument;
  return {
    ...initialState,
    docs: { 'doc-1': { ...doc, pdf: pages } },
    order: ['doc-1'],
    activeDocId: 'doc-1',
  };
}

let clicked: { href: string; download: string }[];
let revoked: string[];
let next: number;

beforeEach(() => {
  clicked = [];
  revoked = [];
  next = 0;
  window.localStorage.clear();
  vi.useFakeTimers();
  URL.createObjectURL = () => `blob:local/proof-${(next += 1)}`;
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    const anchor = this as HTMLAnchorElement;
    clicked.push({ href: anchor.href, download: anchor.download });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('writing a file', () => {
  it('hands the file to the browser under its name', () => {
    downloadPdf(new Uint8Array([1, 2, 3]), 'report-edited.pdf');

    expect(clicked).toEqual([{ href: 'blob:local/proof-1', download: 'report-edited.pdf' }]);
  });

  it('keeps the URL alive past the click and releases it afterwards', () => {
    downloadPdf(new Uint8Array([1, 2, 3]), 'report-edited.pdf');
    expect(revoked).toEqual([]);

    vi.runAllTimers();
    expect(revoked).toEqual(['blob:local/proof-1']);
  });

  it('gives every part of a split an URL of its own', () => {
    downloadPdf(new Uint8Array([1]), 'report-part-1.pdf');
    downloadPdf(new Uint8Array([2]), 'report-part-2.pdf');
    expect(clicked.map((entry) => entry.href)).toEqual([
      'blob:local/proof-1',
      'blob:local/proof-2',
    ]);
    expect(revoked).toEqual([]);

    vi.runAllTimers();
    expect(revoked).toEqual(['blob:local/proof-1', 'blob:local/proof-2']);
  });

  it('writes the sidecar as JSON under its name', () => {
    downloadJson({ pages: [] }, 'report-markups.json');
    expect(clicked).toEqual([{ href: 'blob:local/proof-1', download: 'report-markups.json' }]);

    vi.runAllTimers();
    expect(revoked).toEqual(['blob:local/proof-1']);
  });
});

describe('the name of a written working document', () => {
  it('AT-U134 counts the exports of one document, and counts another document on its own', () => {
    expect(nextEditedName('report.pdf')).toBe('report-edited.pdf');
    expect(nextEditedName('report.pdf')).toBe('report-edited-2.pdf');
    expect(nextEditedName('report.pdf')).toBe('report-edited-3.pdf');

    // A document of another name is counted on its own.
    expect(nextEditedName('notes.pdf')).toBe('notes-edited.pdf');
  });

  it('AT-U143 keeps the counter in the profile of the browser when keeping is on, so a reload does not lose it', () => {
    // The page that asks for the name is gone after a reload; when keeping is on, the count is not.
    window.localStorage.setItem('openpdf-studio-keeping', 'on');
    window.localStorage.setItem('openpdf-studio-export-count', JSON.stringify({ reload: 2 }));
    expect(nextEditedName('reload.pdf')).toBe('reload-edited-3.pdf');

    // And the count that was asked for is written back into the profile.
    const stored = JSON.parse(window.localStorage.getItem('openpdf-studio-export-count') ?? '{}');
    expect(stored.reload).toBe(3);
  });

  it('AT-U143 counts on even where the profile cannot be written', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('the profile is full');
    });
    try {
      expect(nextEditedName('blocked.pdf')).toBe('blocked-edited.pdf');
      expect(nextEditedName('blocked.pdf')).toBe('blocked-edited-2.pdf');
      expect(nextEditedName('blocked.pdf')).toBe('blocked-edited-3.pdf');
    } finally {
      setItem.mockRestore();
    }
  });

  it('AT-U143 counts two names that differ in nothing but their case on their own file', () => {
    expect(nextEditedName('Case.pdf')).toBe('Case-edited.pdf');
    expect(nextEditedName('case.pdf')).toBe('case-edited-2.pdf');
  });

  it('AT-U134 hands the second and the third export of the workbench to the browser under the counted name', async () => {
    let files!: ReturnType<typeof useExportActions>;
    function Host() {
      files = useExportActions();
      return null;
    }
    render(createElement(Host));

    await files.exportWorking();
    await files.exportWorking();
    await files.exportWorking();

    expect(clicked.map((entry) => entry.download)).toEqual([
      'sample-edited.pdf',
      'sample-edited-2.pdf',
      'sample-edited-3.pdf',
    ]);
  });
});
