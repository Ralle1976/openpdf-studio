/**
 * The proofs of the commands of the rail.
 *
 * The keys of the list of the pages are commands of §3 of the wall like any
 * other: the list walks the pages, extends the selection from the anchor and
 * toggles the page the keys stand on. They are pressed on the list itself —
 * they belong to the list and do nothing wherever the focus stands.
 */
import { screen } from '@testing-library/react';
import { expect } from 'vitest';

import { press } from './commandHarness';
import type { CommandProof } from './commandProof';

/** The list of the pages: the keys of the rail belong to it. */
const list = () => screen.getByRole('listbox', { name: 'Pages' });

/** The pages the session has marked, in the order of the document. */
const selection = (workbench: { doc: () => { selection: number[] } }) => workbench.doc().selection;

/** The page the canvas shows. */
const shown = (workbench: { doc: () => { active: number } }) => workbench.doc().active;

export const PROOFS_OF_RAIL: readonly CommandProof[] = [
  {
    id: 'rail.next',
    effect: ['walk to the page, select it and show it'],
    run: (workbench) => {
      press('↓', list());
      expect(selection(workbench)).toEqual([1]);
      expect(shown(workbench)).toBe(1);
    },
  },
  {
    id: 'rail.previous',
    effect: ['walk to the page, select it and show it'],
    doc: { active: 1 },
    run: (workbench) => {
      press('↑', list());
      expect(selection(workbench)).toEqual([0]);
      expect(shown(workbench)).toBe(0);
    },
  },
  {
    id: 'rail.extendDown',
    effect: ['range from the anchor to the page walked to', 'the canvas stays'],
    run: (workbench) => {
      // The anchor is the page a plain key put it on.
      press('↓', list());
      press('Shift+↓', list());
      expect(selection(workbench)).toEqual([1, 2]);
      // The canvas stays where it was: a range works on a group of pages.
      expect(shown(workbench)).toBe(1);
    },
  },
  {
    id: 'rail.extendUp',
    effect: ['range from the anchor to the page walked to', 'the canvas stays'],
    doc: { active: 2 },
    run: (workbench) => {
      press('↑', list());
      press('Shift+↑', list());
      expect(selection(workbench)).toEqual([0, 1]);
      expect(shown(workbench)).toBe(1);
    },
  },
  {
    id: 'rail.first',
    effect: ['walk to the first and the last page'],
    doc: { active: 2 },
    run: (workbench) => {
      press('Home', list());
      expect(selection(workbench)).toEqual([0]);
      expect(shown(workbench)).toBe(0);
    },
  },
  {
    id: 'rail.last',
    effect: ['walk to the first and the last page'],
    run: (workbench) => {
      press('End', list());
      expect(selection(workbench)).toEqual([2]);
      expect(shown(workbench)).toBe(2);
    },
  },
  {
    id: 'rail.replace',
    effect: ['select the page the keys stand on and show it'],
    run: (workbench) => {
      press('↓', list());
      press('Shift+↓', list());
      expect(selection(workbench)).toEqual([1, 2]);

      // The page the keys stand on takes the selection alone, the way a click
      // on it does. The keys stand on the page they walked to.
      press('Space', list());
      expect(selection(workbench)).toEqual([2]);
      expect(shown(workbench)).toBe(2);
    },
  },
  {
    id: 'rail.toggle',
    effect: ['toggle the page the keys stand on'],
    run: (workbench) => {
      press('↓', list());
      expect(selection(workbench)).toEqual([1]);

      // The page leaves the selection, and the canvas does not move.
      press('Ctrl+Space', list());
      expect(selection(workbench)).toEqual([]);
      expect(shown(workbench)).toBe(1);
    },
  },
];
