// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import type { PageBox } from '../../src/core/frame';
import { railPages } from '../../src/state/selectors';
import type { DocumentState } from '../../src/state/types';
import manifest from '../../docs/help-manifest.json';
import { EmptyState } from '../../src/ui/EmptyState';
import { LocaleProvider } from '../../src/ui/locale';
import { PageRail } from '../../src/ui/PageRail';
import { ShortcutsSheet } from '../../src/ui/ShortcutsSheet';
import { StatusBar } from '../../src/ui/StatusBar';
import { SHORTCUTS } from '../../src/ui/shortcuts';
import { makeDocState, makeOrder } from '../state/fixture';

// jsdom serves the module over http, so the source tree is read from the
// working directory of the test run instead.
const root = join(process.cwd(), 'src');

beforeAll(() => {
  // jsdom has no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Every page of the sample document: A4 portrait. */
const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function rail(doc: DocumentState, boxes: PageBox[] = doc.order.map(() => A4)) {
  return (
    <PageRail
      doc={doc}
      pages={railPages(doc)}
      boxes={boxes}
      onSelect={() => undefined}
      onRotate={() => undefined}
      onDuplicate={() => undefined}
      onRemove={() => undefined}
      onMove={() => undefined}
      onReorder={() => undefined}
    />
  );
}

describe('the thumbnail rail', () => {
  it('AT-U02 is a listbox whose pages are options', () => {
    const doc = makeDocState();
    render(rail(doc));

    const list = screen.getByRole('listbox', { name: 'Pages' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(3);
  });

  it('AT-U02 marks the selected page with aria-selected', () => {
    const doc = makeDocState({ selection: [1] });
    render(rail(doc));

    const options = screen.getAllByRole('option');
    expect(options[1]?.getAttribute('aria-selected')).toBe('true');
    expect(options[0]?.getAttribute('aria-selected')).toBe('false');
  });

  it('numbers the pages of the current order', () => {
    const doc = makeDocState({ order: makeOrder(3, [2, 0, 1]) });
    render(rail(doc));

    const options = screen.getAllByRole('option');
    expect(options[0]?.getAttribute('aria-label')).toBe('Page 1');
    expect(options[2]?.getAttribute('aria-label')).toBe('Page 3');
  });

  it('AT-U85 keeps the active page in view', () => {
    const scrollIntoViewSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    const scrolled: Array<{ top?: number; left?: number; behavior?: ScrollBehavior }> = [];
    const scrollToSpy = vi.fn((arg?: ScrollToOptions | number) => {
      if (typeof arg === 'object' && arg) scrolled.push(arg);
    });
    const rect = (top: number, height: number): DOMRect =>
      ({
        top,
        bottom: top + height,
        left: 0,
        right: 120,
        width: 120,
        height,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('rail__list')) return rect(0, 120);
      if (this.getAttribute('aria-label') === 'Page 3') return rect(260, 80);
      if (this.getAttribute('aria-label') === 'Page 1') return rect(-90, 80);
      return rect(0, 80);
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollToSpy,
    });

    const doc = makeDocState();
    const view = render(rail(makeDocState({ active: 2 })));

    // A document can open on a page far down the list; the rail scrolls its own
    // container without invoking scrollIntoView on the outer workbench viewport.
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(scrolled.at(-1)).toEqual({ top: 220, left: 0, behavior: 'smooth' });

    view.rerender(rail(doc));
    expect(scrolled.at(-1)).toEqual({ top: -90, left: 0, behavior: 'smooth' });
  });

  it('AT-U86 keeps the shape of a page before the page is painted', () => {
    // A page turned on its side, a landscape page and a portrait one.
    const turned = { ...makeOrder(3)[0]!, rotation: 90 };
    const doc = makeDocState({ order: [turned, ...makeOrder(3).slice(1)] });
    render(rail(doc, [A4, { x: 0, y: 0, width: 842, height: 595 }, A4]));

    const frames = screen
      .getAllByRole('option')
      .map((option) => option.querySelector<HTMLElement>('.rail__frame')!.style.aspectRatio);
    expect(frames).toEqual(['842 / 595', '842 / 595', '595 / 842']);
  });
});

describe('the status bar', () => {
  it('AT-U03 reports the active page and the total page count', () => {
    const doc = makeDocState();
    render(<StatusBar doc={doc} activePosition={2} totalPages={3} dirty={false} />);

    expect(screen.getByTestId('active-page').textContent).toContain('Page 3 / 3');
  });

  it('AT-U60 names no page while no document is open', () => {
    render(<StatusBar doc={null} activePosition={0} totalPages={0} dirty={false} />);

    // "Page 1 / 0" would tell of a page that is not there.
    expect(screen.queryByTestId('measure-strip')).toBeNull();
    expect(screen.getByText('No document open')).toBeTruthy();
  });

  it('AT-U162 names the source of the workbench in a link outside the live region', () => {
    const doc = makeDocState();
    render(<StatusBar doc={doc} activePosition={0} totalPages={3} dirty={false} />);

    const link = screen.getByRole('link', { name: 'GitHub' });
    expect(link.getAttribute('href')).toBe(manifest.repoUrl);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    // The region reads the page and its geometry aloud; the link is no news and
    // must not be read again at every change.
    expect(link.closest('[role="status"]')).toBeNull();
    expect(link.closest('footer')).toBe(screen.getByRole('status').closest('footer'));
  });

  it('shows the real page geometry in the measure strip', () => {
    const doc = makeDocState();
    render(<StatusBar doc={doc} activePosition={0} totalPages={3} dirty={false} />);

    expect(screen.getByTestId('page-size').textContent).toContain('595 × 842 pt');
    expect(screen.getByTestId('paper-format').textContent).toContain('A4');
    expect(screen.getByTestId('file-size').textContent).toContain('2.0 KB');
  });

  it('AT-U04 shows the dirty indicator only when the document has changes', () => {
    const doc = makeDocState();
    const { rerender } = render(
      <StatusBar doc={doc} activePosition={0} totalPages={3} dirty={false} />,
    );
    expect(screen.queryByTestId('dirty-indicator')).toBeNull();

    rerender(<StatusBar doc={doc} activePosition={0} totalPages={3} dirty />);
    expect(screen.getByTestId('dirty-indicator')).toBeTruthy();
  });

  it('AT-Y12 shows the spread page range and spread count in EN and DE when two-page view is active', () => {
    const order = makeOrder(6);
    const doc = {
      ...makeDocState(),
      pageCount: 6,
      pageSizes: Array.from({ length: 6 }, () => ({ width: 595, height: 842 })),
      order,
      initial: { ...makeDocState().initial, order },
    };

    const { rerender } = render(
      <StatusBar doc={doc} activePosition={0} totalPages={6} dirty={false} twoPages={false} />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 6');
    expect(screen.queryByTestId('spread-indicator')).toBeNull();

    // Two-page view without cover: pages 1 and 2 share spread 1 / 3.
    rerender(
      <StatusBar doc={doc} activePosition={1} totalPages={6} dirty={false} twoPages coverPage={false} />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Pages 1–2 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 3');

    // With cover on: page 1 stands alone on spread 1 / 4, pages 2–3 on spread 2 / 4, page 6 alone on 4 / 4.
    rerender(
      <StatusBar doc={doc} activePosition={0} totalPages={6} dirty={false} twoPages coverPage />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 4');

    rerender(
      <StatusBar doc={doc} activePosition={5} totalPages={6} dirty={false} twoPages coverPage />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Page 6 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 4 / 4');

    // Deleted page 2 leaves live slots 1 and 3 on Spread 1 / 3 -> Pages 1, 3 / 6 (consistent with ribbon/rail).
    const withDeleted = {
      ...doc,
      order: doc.order.map((entry, i) => (i === 1 ? { ...entry, deleted: true } : entry)),
    };
    rerender(
      <StatusBar doc={withDeleted} activePosition={2} totalPages={5} dirty={false} twoPages coverPage={false} />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Pages 1, 3 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 3');

    // AT-Y15: In single-page view, status bar stays on slot-position basis matching rail, ribbon and Ctrl+G.
    rerender(
      <StatusBar doc={withDeleted} activePosition={2} totalPages={5} dirty={false} twoPages={false} />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Page 3 / 6');
    expect(screen.queryByTestId('spread-indicator')).toBeNull();

    // AT-Y15: Even if a deleted activePosition is passed, two-page view falls back to the nearest live spread.
    rerender(
      <StatusBar doc={withDeleted} activePosition={1} totalPages={5} dirty={false} twoPages coverPage={false} />,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Pages 1, 3 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 3');

    // German localization (single-page slot basis and two-page spread basis),
    // a language the profile remembers: read only while the keeping is on (#149).
    const deProvider = { getItem: () => 'de', setItem: () => undefined };
    rerender(
      <LocaleProvider storage={deProvider} languages={[]} keeping={() => true}>
        <StatusBar doc={withDeleted} activePosition={2} totalPages={5} dirty={false} twoPages={false} />
      </LocaleProvider>,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Seite 3 von 6');

    rerender(
      <LocaleProvider storage={deProvider} languages={[]} keeping={() => true}>
        <StatusBar doc={doc} activePosition={2} totalPages={6} dirty={false} twoPages coverPage={false} />
      </LocaleProvider>,
    );
    expect(screen.getByTestId('active-page').textContent).toBe('Seiten 3–4 von 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Doppelseite 2 von 3');
  });
});

describe('the empty state', () => {
  it('AT-U05 shows the drop target and the keyboard hint', () => {
    render(<EmptyState onOpen={() => undefined} onDocument={() => undefined} onError={() => undefined} off={false} onKeeping={() => undefined} />);

    expect(screen.getByTestId('empty-state')).toBeTruthy();
    expect(screen.getByText(/Drop a PDF here/)).toBeTruthy();
    expect(screen.getByText(/Ctrl/)).toBeTruthy();
  });

  it('AT-U77 writes the keys of the hint in one cap, as the sheet of the shortcuts does', () => {
    const { container } = render(
      <EmptyState onOpen={() => undefined} onDocument={() => undefined} onError={() => undefined} off={false} onKeeping={() => undefined} />,
    );
    // The hint reads its keys from the list of the shortcuts: two places that
    // spell one chord in two ways are read as two different commands.
    const caps = [...container.querySelectorAll('kbd')];
    expect(caps.map((cap) => cap.textContent)).toEqual(['Ctrl+O']);
  });

  it('AT-U106 opens the picker from the drop area, the way in without a drag or a keyboard', () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    render(<EmptyState onOpen={() => undefined} onDocument={() => undefined} onError={() => undefined} off={false} onKeeping={() => undefined} />);

    const drop = screen.getByRole('button', { name: /Drop a PDF here/ });
    // A name of its own leaves the rest of the button out of what a screen
    // reader reads; the sentence that the file stays on the machine is handed
    // on as the description.
    const description = document.getElementById(drop.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe(
      'The file never leaves this machine — every page is read, edited and written in the browser. Nothing is stored in this browser unless you turn the keeping on below.',
    );

    fireEvent.click(drop);

    // jsdom opens no chooser; the picker behind the drop area is asked to.
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.instances[0]).toBe(screen.getByLabelText('Choose a file'));
  });

  it('AT-U106 hands on the chosen files, every one, as the toolbar does', () => {
    const onOpen = vi.fn();
    const pdf = new File(['%PDF-1.7'], 'report.pdf', { type: 'application/pdf' });
    const notes = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    render(<EmptyState onOpen={onOpen} onDocument={() => undefined} onError={() => undefined} off={false} onKeeping={() => undefined} />);
    const picker = screen.getByLabelText('Choose a file');

    fireEvent.change(picker, { target: { files: [notes, pdf] } });

    // A file that is not a PDF is not dropped on the floor: the workbench
    // names it, the way it does for the Open document button.
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]?.[0]).toEqual([notes, pdf]);
    // The picker takes the same file again.
    expect((picker as HTMLInputElement).value).toBe('');
  });
});

describe('the shortcuts sheet', () => {
  it('AT-U01 documents every binding of the registry', () => {
    render(<ShortcutsSheet onClose={() => undefined} />);

    for (const shortcut of SHORTCUTS) {
      expect(screen.getByText(shortcut.label)).toBeTruthy();
    }
  });
});

describe('the workbench', () => {
  it('AT-U06 makes no request when the workbench starts: no fetch, no beacon, no XMLHttpRequest', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const openSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    // jsdom has no beacon of its own; the app must not use one either.
    const beacon = vi.fn();
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });

    render(<App />);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('AT-U06 names no absolute address in its sources', () => {
    const sources: { path: string; content: string }[] = [];
    const walk = (folder: string) => {
      for (const entry of readdirSync(folder)) {
        const path = join(folder, entry);
        if (statSync(path).isDirectory()) {
          walk(path);
          continue;
        }
        if (/\.(ts|tsx|css|html)$/.test(entry)) {
          sources.push({ path, content: readFileSync(path, 'utf8') });
        }
      }
    };
    walk(root);

    // Every file is read on its own, so a path is never paired with the
    // content of another file.
    const allowedNamespaces = [
      'www.w3.org',
      'www.aiim.org/pdfa/ns/id/',
      'purl.org/dc/elements/1.1/',
      'ns.adobe.com/xap/1.0/',
      'ns.adobe.com/pdf/1.3/',
    ];
    const remote = sources
      .flatMap(({ path, content }) => {
        const matches = content.match(/https?:\/\/[^\s'"`)]+/g) ?? [];
        return matches.map((match) => `${path}: ${match}`);
      })
      .filter((entry) => !allowedNamespaces.some((ns) => entry.includes(ns)));

    expect(remote).toEqual([]);
  });
});
