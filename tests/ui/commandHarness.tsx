/**
 * The workbench over the real reducer.
 *
 * The proofs of the commands press a key on the window and read what the
 * session became, so the reducer behind the workbench is the reducer of the
 * application. Only the wiring of the provider is doubled: the keeper is not
 * part of what a command does, and the storage of a browser is not here.
 */
import { createContext, useContext, useLayoutEffect, useMemo, useReducer } from 'react';
import type { Dispatch, ReactNode } from 'react';
import { fireEvent, render } from '@testing-library/react';
import type { PDFDocument } from '@cantoo/pdf-lib';
import { vi } from 'vitest';

import { activeDocument } from '../../src/state/selectors';
import { initialState, reducer } from '../../src/state/reducer';
import type { Action, DocumentState, SessionState } from '../../src/state/types';
import type { Keeper } from '../../src/state/keeper';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';

/** What the mocked `useSession` of `src/state/context` hands to the workbench. */
interface SessionValue {
  state: SessionState;
  dispatch: Dispatch<Action>;
  keeper: Keeper;
  /** The handle of the run that is being written; no run when the file is done. */
  exportRun: { current: AbortController | null };
}

export const CommandContext = createContext<SessionValue | null>(null);

/** The session of the mounted workbench; the mocked provider answers with it. */
export function useCommandSession(): SessionValue {
  const value = useContext(CommandContext);
  if (!value) throw new Error('The workbench has to be mounted by mountWorkbench.');
  return value;
}

/**
 * The keeper is not part of a command. The three calls that reach it are
 * answered with nothing, so a command that touches it does not throw.
 */
const KEEPER = {
  discardUnreadable: () => undefined,
  turnOff: () => undefined,
  turnOn: () => undefined,
} as unknown as Keeper;

/** A source document whose pages carry the crop box of an A4 page. */
function pagesOf(pageCount: number): PDFDocument {
  return {
    getPages: () =>
      Array.from({ length: pageCount }, () => ({
        getCropBox: () => ({ x: 0, y: 0, width: 595, height: 842 }),
      })),
  } as unknown as PDFDocument;
}

function Harness({
  initial,
  report,
  children,
}: {
  initial: SessionState;
  report: (state: SessionState) => void;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(reducer, initial);
  // Told in the commit, not after it. A drawn markup joins the page after an
  // await, outside the act of its event: told in a passive effect, a test
  // that waits for the page and then reads the session reads the one before.
  useLayoutEffect(() => {
    report(state);
  }, [state, report]);
  const value = useMemo<SessionValue>(() => ({ state, dispatch, keeper: KEEPER, exportRun: { current: null } }), [state]);
  return <CommandContext.Provider value={value}>{children}</CommandContext.Provider>;
}

/** A file the workbench handed to the browser. */
export interface Download {
  name: string;
  blob: Blob;
}

/** Every file the workbench handed to the browser since the last mount. */
export const downloads: Download[] = [];

/** Every element the workbench sent into view since the last mount. */
export const scrolled: Element[] = [];

const blobs = new Map<string, Blob>();

/**
 * Stands in for what jsdom has no answer for: a canvas to paint on, an object
 * URL, and the click that carries a file to the browser.
 */
export function stubBrowser(): void {
  downloads.length = 0;
  scrolled.length = 0;
  blobs.clear();
  // jsdom paints no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
  // jsdom scrolls nothing; the canvas sends a page into view and the proof
  // reads which page it was sent to.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:workbench/${blobs.size + 1}`;
    blobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: blobs.get(this.href) ?? new Blob() });
  });
}

export interface Mounted {
  /** The element the workbench renders into. */
  container: HTMLElement;
  /** The session as it stands now. */
  state: () => SessionState;
  /** The active document as it stands now. */
  doc: () => DocumentState;
  /** Takes the workbench off the page, so a proof can mount a second case. */
  unmount: () => void;
}

/**
 * Mounts the workbench with a document of three A4 pages open.
 *
 * `session` lays over the session of the start, `doc` over the document, so a
 * proof can begin from the state its command works on.
 */
export function mountWorkbench(
  session: Partial<SessionState> = {},
  doc: Partial<DocumentState> = {},
): Mounted {
  const document = makeDocState({ pdf: pagesOf(3), ...doc });
  const initial: SessionState = {
    ...initialState,
    // The keeping is on, so the status bar reads the kept state and no warning
    // of a browser without a storage stands in the way of a proof.
    keep: { status: 'on', unkept: [] },
    docs: { [document.id]: document },
    order: [document.id],
    activeDocId: document.id,
    ...session,
  };

  const latest = { state: initial };
  const view = render(
    <Harness initial={initial} report={(state) => Object.assign(latest, { state })}>
      <Workbench />
    </Harness>,
  );

  return {
    container: view.container,
    state: () => latest.state,
    doc: () => activeDocument(latest.state)!,
    unmount: () => view.unmount(),
  };
}

/** The keys of the registry that a keyboard event carries under another name. */
const EVENT_KEYS: Record<string, string> = {
  '↑': 'ArrowUp',
  '↓': 'ArrowDown',
  Esc: 'Escape',
  Space: ' ',
};

const MODIFIERS = ['Ctrl', 'Alt', 'Shift'] as const;

/**
 * The event that carries a key combination of the registry.
 *
 * The registry writes the combination as it stands on the key cap; the
 * keyboard reports the key under the name of the layout. `comboFrom` of
 * `useShortcuts` reads the event back into the words of the registry, and
 * `AT-U142` proves that this is the inverse of it for every command.
 */
export function eventOfKeys(keys: string): KeyboardEventInit {
  const init: KeyboardEventInit = {};
  const rest: string[] = [];
  for (const part of keys.split('+')) {
    if (MODIFIERS.includes(part as (typeof MODIFIERS)[number])) {
      if (part === 'Ctrl') init.ctrlKey = true;
      else if (part === 'Alt') init.altKey = true;
      else init.shiftKey = true;
    } else {
      rest.push(part);
    }
  }
  // A combination that ends in "+" leaves an empty part on both sides of it.
  const key = rest.join('+');
  init.key = EVENT_KEYS[key] ?? key;
  return init;
}

/**
 * Presses a key combination on the window, or on the element that has the
 * focus. False when the workbench took the key — which is what keeps the
 * browser from doing its own thing with it.
 */
export function press(keys: string, target: Element | Window = window): boolean {
  return fireEvent.keyDown(target, { ...eventOfKeys(keys), cancelable: true });
}
