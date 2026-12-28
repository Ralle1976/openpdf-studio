// @vitest-environment jsdom
/**
 * The dialog of the text compare (§11, Wave P6).
 *
 * The engine is mocked: the dialog is proven by what it shows and what it
 * hands on — the pages with their similarity, the passages of every kind
 * behind their filter, the mark of the passage chosen on the page, the three
 * downloads, the way out when only one document is open, and the way in from
 * the toolbar of the workbench — the view stands inside the compare of the
 * pages and is reached over the third way of its view mode.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import { AA_BODY, contrastRatio } from '../../src/core/contrast';
import { PdfDiffBudgetError } from '../../src/core/pdfDiff';
import { diffReportPdf } from '../../src/pdf/diffReport';
import { offerRevisionDiffPair } from '../../src/pdf/templates';
import { downloadPdf, downloadText } from '../../src/state/delivery';
import { LocaleProvider } from '../../src/ui/locale';
import { CompareDialog } from '../../src/ui/CompareDialog';
import { makeDocState } from '../state/fixture';

const wordReport = vi.hoisted(() => ({
  pages: [
    {
      pageIndex: 0,
      leftWords: 10,
      rightWords: 12,
      matched: 9,
      similarity: 0.5,
      passages: [
        {
          kind: 'added',
          leftText: '',
          rightText: 'neue Zeile',
          leftRects: [],
          rightRects: [{ x: 40, y: 700, width: 90, height: 12 }],
        },
        {
          kind: 'removed',
          leftText: 'alte Zeile',
          rightText: '',
          leftRects: [{ x: 40, y: 660, width: 90, height: 12 }],
          rightRects: [],
        },
        {
          kind: 'changed',
          leftText: 'links geändert',
          rightText: 'rechts gefärbt',
          leftRects: [{ x: 40, y: 620, width: 90, height: 12 }],
          rightRects: [{ x: 40, y: 620, width: 90, height: 12 }],
        },
      ],
    },
    {
      pageIndex: 1,
      leftWords: 0,
      rightWords: 2,
      matched: 0,
      similarity: 0,
      passages: [
        {
          kind: 'added',
          leftText: '',
          rightText: 'zweite Seite',
          leftRects: [],
          rightRects: [{ x: 40, y: 700, width: 90, height: 12 }],
        },
      ],
    },
  ],
  similarity: 0.5,
  added: 2,
  removed: 1,
  changed: 1,
}));

const drawn = vi.hoisted(() =>
  vi.fn(
    (
      _viewer: unknown,
      _pageIndex: number,
      _passages: unknown[],
      _side: string,
      _scale?: number,
      _selected?: unknown,
    ) => Promise.resolve({ width: 100, height: 100, dataUrl: 'data:image/png;base64,x' }),
  ),
);

const demoPair = vi.hoisted(() => ({
  v1Bytes: new Uint8Array([1]),
  v2Bytes: new Uint8Array([2]),
}));

const compareWordsMock = vi.hoisted(() => vi.fn(() => Promise.resolve(wordReport)));

vi.mock('../../src/pdf/compareWords', () => ({
  comparePdfWords: compareWordsMock,
  renderPageWordDiff: drawn,
}));

vi.mock('../../src/pdf/pdfDiff', () => ({
  comparePdfDocuments: () => new Promise(() => undefined),
  renderPageVisualDiff: vi.fn(),
}));

vi.mock('../../src/pdf/templates', () => ({
  offerRevisionDiffPair: vi.fn(() =>
    Promise.resolve({
      v1Name: 'offer-v1.pdf',
      v1Bytes: demoPair.v1Bytes,
      v2Name: 'offer-v2.pdf',
      v2Bytes: demoPair.v2Bytes,
    }),
  ),
}));

// The Markdown and the JSON are written for real; only the PDF is stood in for.
vi.mock('../../src/pdf/diffReport', async (loadOriginal) => ({
  ...(await loadOriginal<typeof import('../../src/pdf/diffReport')>()),
  diffReportPdf: vi.fn(() => Promise.resolve(new Uint8Array([1, 2, 3]))),
}));

vi.mock('../../src/state/delivery', () => ({
  downloadText: vi.fn(),
  downloadPdf: vi.fn(),
  exportName: (name: string, suffix: string) => `${name}-${suffix}.pdf`,
}));

beforeAll(() => {
  // jsdom has no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
});

function twoDocs() {
  return [
    makeDocState({ id: 'doc-1', name: 'one.pdf' }),
    makeDocState({ id: 'doc-2', name: 'two.pdf' }),
  ];
}

const dialog = (docs = twoDocs(), onLoadDemoPair = vi.fn()) => (
  <CompareDialog docs={docs} onAddFiles={() => Promise.resolve()} onLoadDemoPair={onLoadDemoPair} onClose={() => undefined} />
);

/** The compare of the pages, switched to its words: the way a user reaches the view. */
function openWords(docs = twoDocs(), onLoadDemoPair = vi.fn()) {
  const view = render(dialog(docs, onLoadDemoPair));
  fireEvent.click(view.getByRole('button', { name: 'Word by word' }));
  return view;
}

afterEach(() => {
  cleanup();
  drawn.mockClear();
  vi.clearAllMocks();
});

describe('the dialog of the text compare', () => {
  it('AT-Z04 lists the pages with their similarity and the passages of every kind behind their filter', async () => {
    openWords();

    expect(await screen.findByText('Page 1 — 50 %')).toBeTruthy();
    expect(screen.getByText('Page 2 — 0 %')).toBeTruthy();
    expect(screen.getByText('Similarity 50 % · 2 added · 1 removed · 1 changed')).toBeTruthy();

    for (const text of ['neue Zeile', 'alte Zeile', 'links geändert', 'rechts gefärbt', 'zweite Seite']) {
      expect(screen.getByText(text)).toBeTruthy();
    }

    // A filter hides the other kinds; every kind stays reachable.
    fireEvent.click(screen.getByRole('button', { name: 'Removed' }));
    expect(screen.getByText('alte Zeile')).toBeTruthy();
    expect(screen.queryByText('neue Zeile')).toBeNull();
    expect(screen.queryByText('zweite Seite')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Added' }));
    expect(screen.getByText('neue Zeile')).toBeTruthy();
    expect(screen.getByText('zweite Seite')).toBeTruthy();
    expect(screen.queryByText('alte Zeile')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Changed' }));
    expect(screen.getByText('links geändert')).toBeTruthy();
    expect(screen.queryByText('neue Zeile')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('alte Zeile')).toBeTruthy();
    expect(screen.getByText('neue Zeile')).toBeTruthy();
  });

  it('AT-Z04 marks the passage chosen on the sheet of its page and brings it into view', async () => {
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => undefined);
    openWords();

    fireEvent.click(await screen.findByRole('button', { name: /alte Zeile/ }));
    await waitFor(() => {
      const left = drawn.mock.calls.filter((call) => call[3] === 'left').at(-1)!;
      expect(left[1]).toBe(0);
      expect(left[5]).toMatchObject({ kind: 'removed', leftText: 'alte Zeile' });
    });
    expect(scrollIntoView).toHaveBeenCalled();

    // A passage of another page takes the dialog to that page.
    fireEvent.click(screen.getByRole('button', { name: /zweite Seite/ }));
    await waitFor(() => {
      const right = drawn.mock.calls.filter((call) => call[3] === 'right').at(-1)!;
      expect(right[1]).toBe(1);
      expect(right[5]).toMatchObject({ kind: 'added', rightText: 'zweite Seite' });
    });
  });

  it('AT-Z04 hands the report to the three downloads', async () => {
    openWords();
    await screen.findByText('Page 1 — 50 %');

    fireEvent.click(screen.getByRole('button', { name: 'Export Markdown' }));
    expect(vi.mocked(downloadText)).toHaveBeenLastCalledWith(
      expect.stringContaining('# Word compare'),
      'text/markdown;charset=utf-8',
      'one.pdf-word-diff.md',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(vi.mocked(downloadText)).toHaveBeenLastCalledWith(
      expect.stringContaining('"schema": "openpdf-studio.word-diff"'),
      'application/json;charset=utf-8',
      'one.pdf-word-diff.json',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    await waitFor(() => expect(vi.mocked(downloadPdf)).toHaveBeenCalled());
    const bytes = vi.mocked(downloadPdf).mock.calls[0]![0];
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(vi.mocked(downloadPdf)).toHaveBeenCalledWith(bytes, 'one.pdf-word-diff.pdf');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AT-Z04 says so where the PDF report could not be written', async () => {
    vi.mocked(diffReportPdf).mockRejectedValueOnce(new Error('no font'));
    openWords();
    await screen.findByText('Page 1 — 50 %');

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The report could not be written.');
    expect(vi.mocked(downloadPdf)).not.toHaveBeenCalled();

    // The next attempt starts without the word of the last one.
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    await waitFor(() => expect(vi.mocked(downloadPdf)).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AT-Z04 offers to add a document or to load the demo pair when one is missing', async () => {
    const onLoadDemoPair = vi.fn();
    render(dialog([makeDocState({ id: 'doc-1', name: 'one.pdf' })], onLoadDemoPair));

    expect(screen.getByText('The compare needs two documents.')).toBeTruthy();

    const input = screen.getByLabelText('Add PDFs to compare') as HTMLInputElement;
    expect(input.getAttribute('accept')).toContain('application/pdf');
    expect(input.multiple).toBe(true);

    // The button of the hidden input reaches it; the demo pair reaches the
    // caller for the compare, whichever of its views is on.
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Add PDF file...' }));
    expect(click).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Load demo pair' }));
    await waitFor(() =>
      expect(onLoadDemoPair).toHaveBeenCalledWith(
        'offer-v1.pdf',
        demoPair.v1Bytes,
        'offer-v2.pdf',
        demoPair.v2Bytes,
      ),
    );
  });

  it('AT-Z04 names the second document as soon as it is open, in both views', async () => {
    const view = render(dialog([makeDocState({ id: 'doc-1', name: 'one.pdf' })]));

    // One document is not compared with itself: the second place stays empty.
    const right = view.getByRole('combobox', { name: 'Revised document (v2)' }) as HTMLSelectElement;
    expect(right.value).toBe('');

    view.rerender(dialog(twoDocs()));
    await waitFor(() => expect(right.value).toBe('doc-2'));
    fireEvent.click(view.getByRole('button', { name: 'Word by word' }));
    expect(await screen.findByText('Page 1 — 50 %')).toBeTruthy();
    expect(right.value).toBe('doc-2');
  });

  it('AT-Z04 says so where the demo pair could not be built, and leaves the way in open', async () => {
    vi.mocked(offerRevisionDiffPair).mockRejectedValueOnce(new Error('no font'));
    const onLoadDemoPair = vi.fn();
    render(
      dialog(
        [makeDocState({ id: 'doc-1', name: 'one.pdf' })],
        onLoadDemoPair,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load demo pair' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The document could not be built.');
    expect(onLoadDemoPair).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Load demo pair' }) as HTMLButtonElement).disabled).toBe(false);

    // The next attempt starts without the word of the last one.
    fireEvent.click(screen.getByRole('button', { name: 'Load demo pair' }));
    await waitFor(() => expect(onLoadDemoPair).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AT-Z04 opens from the toolbar of the workbench, with no document open', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare PDFs' }));

    // The ribbon carries the one compare; the words are a view inside it.
    expect(screen.queryByRole('button', { name: 'Compare text' })).toBeNull();
    const opened = await screen.findByRole('dialog', { name: 'Compare PDFs' });
    expect(within(opened).getByText('The compare needs two documents.')).toBeTruthy();

    fireEvent.click(within(opened).getByRole('button', { name: 'Word by word' }));
    expect(within(opened).getByRole('heading', { name: 'Compare text' })).toBeTruthy();
    expect(within(opened).getByText('The compare needs two documents.')).toBeTruthy();
  });

  it('AT-Z04 keeps the documents the user named when the view of the compare changes', async () => {
    openWords();
    await screen.findByText('Page 1 — 50 %');
    const revised = screen.getByRole('combobox', { name: 'Revised document (v2)' });
    fireEvent.change(revised, { target: { value: 'doc-1' } });

    // The way back to the pages: the same two documents, and nothing of the words.
    fireEvent.click(screen.getByRole('button', { name: 'Side by side' }));
    expect(screen.getByRole('heading', { name: 'Compare PDFs' })).toBeTruthy();
    expect(screen.getByText('Comparing pages...')).toBeTruthy();
    expect(screen.queryByText('Similarity 50 % · 2 added · 1 removed · 1 changed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Word by word' }).getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByRole('combobox', { name: 'Base document (v1)' }) as HTMLSelectElement).value).toBe('doc-1');
    expect((screen.getByRole('combobox', { name: 'Revised document (v2)' }) as HTMLSelectElement).value).toBe('doc-1');

    // And the way to the words again.
    fireEvent.click(screen.getByRole('button', { name: 'Word by word' }));
    expect(await screen.findByText('Similarity 50 % · 2 added · 1 removed · 1 changed')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Revised document (v2)' }) as HTMLSelectElement).value).toBe('doc-1');
  });

  it('AT-Z04 speaks German', async () => {
    const view = render(
      <LocaleProvider storage={null} languages={['de']}>
        {dialog()}
      </LocaleProvider>,
    );
    fireEvent.click(view.getByRole('button', { name: 'Wort für Wort' }));

    expect(await screen.findByText('Text vergleichen')).toBeTruthy();
    expect(screen.getByText('Seite 1 — 50 %')).toBeTruthy();
    expect(screen.getByText('Seite 2 — 0 %')).toBeTruthy();
    expect(screen.getByText('Ähnlichkeit 50 % · 2 hinzugefügt · 1 entfernt · 1 geändert')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Entfernt' }));
    expect(screen.getByText('alte Zeile')).toBeTruthy();
    expect(screen.queryByText('neue Zeile')).toBeNull();
  });

  it('AT-Z04 writes its words in colours that stand AA on their surface', () => {
    const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    const theme = read('../../src/styles/theme.css');
    const css = read('../../src/styles/workbench/textdiff.css');
    const dialogs = read('../../src/styles/workbench/dialog.css');
    const token = (name: string): string => {
      const found = theme.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
      if (!found) throw new Error(`The theme has no --${name} token.`);
      return found[1]!;
    };
    const names = (sheet: string, rule: string, property: 'color' | 'background'): string => {
      const found = sheet.match(new RegExp(`\\${rule}\\s*\\{[^}]*${property}:\\s*var\\(--([a-z0-9-]+)\\)`));
      if (!found) throw new Error(`${rule} names no ${property}.`);
      return token(found[1]!);
    };

    // The word of the failed report stands on the bar of the actions, the sentence of an empty sheet on its card.
    expect(contrastRatio(names(css, '.textdiff__failed', 'color'), names(dialogs, '.dialog__panel--sheet .dialog__actions', 'background'))).toBeGreaterThanOrEqual(AA_BODY);
    expect(contrastRatio(names(css, '.textdiff__empty', 'color'), names(css, '.textdiff__sheet', 'background'))).toBeGreaterThanOrEqual(AA_BODY);
    expect(contrastRatio(names(css, '.textdiff__summary', 'color'), token('surface'))).toBeGreaterThanOrEqual(AA_BODY);
  });

  it('Issue #61: catches PdfDiffBudgetError in TextDiffView and surfaces the line-budget alert', async () => {
    compareWordsMock.mockRejectedValueOnce(new PdfDiffBudgetError(0, 6000, 6000, 5000));
    openWords();
    expect(
      await screen.findByText('The pages could not be compared because one page exceeds the line budget.'),
    ).toBeTruthy();
  });
});
