/**
 * The shape of a proof of a command, and the readers the proofs share.
 *
 * A proof triggers a command of §3 of the wall the way the workbench does —
 * a key on the window, a gesture on a thumbnail — and reads what the session
 * became. It quotes the words of the wall it shows, so the third column of the
 * wall is read by the suite and not by an eye alone.
 */
import { screen, within } from '@testing-library/react';

import type { DocumentState, SessionState } from '../../src/state/types';
import { makeOrder } from '../state/fixture';
import type { Mounted } from './commandHarness';

export interface CommandProof {
  /** The command of the registry. */
  id: string;
  /** The words of the wall this proof shows; the wall has to carry every one. */
  effect: readonly string[];
  /** The session the command starts from, over the session of the harness. */
  session?: Partial<SessionState>;
  /** The document the command starts from, over the document of the harness. */
  doc?: Partial<DocumentState>;
  /** Triggers the command and reads what it did. */
  run: (workbench: Mounted) => void | Promise<void>;
}

/** A document whose first page was turned: it carries a change the file has not. */
export const turned = () =>
  makeOrder(3).map((entry, index) => (index === 0 ? { ...entry, rotation: 90 } : entry));

/** The rotation of every page, in the order the document shows them. */
export const rotations = (workbench: Mounted) => workbench.doc().order.map((entry) => entry.rotation);

/** The page slots of the rail, in the order the rail shows them. */
export const rail = () => within(screen.getByRole('listbox', { name: 'Pages' })).getAllByRole('option');

/** The thumbnail of a position in the current order. */
export const thumb = (position: number) => rail()[position]!;

/** The slot of the canvas that carries a position. */
export const sheet = (workbench: Mounted, position: number) =>
  workbench.container.querySelector(`[data-position="${position}"]`);

/** Three hits of a search, one on every page of the document. */
export const hits = () => ({
  query: 'the',
  matches: [0, 1, 2].map((pageIndex) => ({
    pageIndex,
    rect: { x: 10, y: 700, width: 40, height: 12 },
    text: 'the',
  })),
  cursor: 0,
});
