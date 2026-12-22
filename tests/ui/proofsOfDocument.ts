/**
 * The proofs of the commands that work on the document itself: opening and
 * closing it, the view, the selection and the pages.
 */
import { fireEvent, screen } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { mountWorkbench, press, scrolled } from './commandHarness';
import type { CommandProof } from './commandProof';
import { rail, rotations, sheet, thumb, turned } from './commandProof';

export const PROOFS_OF_DOCUMENT: readonly CommandProof[] = [
  // ------------------------------------------------------------- documents
  {
    id: 'doc.open',
    effect: ['file dialog'],
    run: () => {
      const clicked = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
      press('Ctrl+O');
      expect(clicked.mock.instances[0]).toBe(screen.getByLabelText('Open a PDF'));
    },
  },
  {
    id: 'doc.close',
    effect: ['confirm if'],
    run: (workbench) => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
      // A document that carries no change is closed without a question.
      press('Ctrl+W');
      expect(ask).not.toHaveBeenCalled();
      expect(workbench.state().order).toEqual([]);

      // A document that carries one asks, and stays where the answer is no.
      workbench.unmount();
      const changed = mountWorkbench({}, { order: turned() });
      ask.mockReturnValue(false);
      press('Ctrl+W');
      expect(ask).toHaveBeenCalledTimes(1);
      expect(changed.state().order).toEqual(['doc-1']);
      ask.mockReturnValue(true);
      press('Ctrl+W');
      expect(changed.state().order).toEqual([]);
    },
  },
  {
    id: 'doc.goto',
    effect: ['numeric prompt'],
    run: (workbench) => {
      const asked = vi.spyOn(window, 'prompt').mockReturnValue('3');
      press('Ctrl+G');
      expect(asked).toHaveBeenCalledWith('Page number');
      expect(workbench.doc().active).toBe(2);
      // The canvas is sent to the page the number names.
      expect(scrolled).toContain(sheet(workbench, 2));
    },
  },
  {
    id: 'edit.undo',
    effect: ['full document-state undo stack'],
    run: (workbench) => {
      press('R');
      expect(rotations(workbench)).toEqual([90, 0, 0]);
      expect(screen.getByTestId('dirty-indicator')).toBeTruthy();

      press('Ctrl+Z');
      expect(rotations(workbench)).toEqual([0, 0, 0]);
      expect(screen.queryByTestId('dirty-indicator')).toBeNull();
    },
  },
  {
    id: 'edit.redo',
    effect: ['full document-state undo stack'],
    run: (workbench) => {
      press('R');
      press('Ctrl+Z');
      press('Ctrl+Shift+Z');
      expect(rotations(workbench)).toEqual([90, 0, 0]);
    },
  },

  // ------------------------------------------------------------------ view
  {
    id: 'view.nextPage',
    effect: ['scroll canvas to page'],
    run: (workbench) => {
      press('Ctrl+↓');
      expect(workbench.doc().active).toBe(1);
      expect(scrolled).toContain(sheet(workbench, 1));
      expect(screen.getByTestId('active-page').textContent).toBe('Page 2 / 3');
    },
  },
  {
    id: 'view.previousPage',
    effect: ['scroll canvas to page'],
    doc: { active: 1 },
    run: (workbench) => {
      press('Ctrl+↑');
      expect(workbench.doc().active).toBe(0);
      expect(scrolled).toContain(sheet(workbench, 0));
      expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 3');
    },
  },
  {
    id: 'view.zoomIn',
    effect: ['step 12.5 % between 25 % and 400 %'],
    session: { zoom: 375, zoomMode: 'fixed' },
    run: (workbench) => {
      press('Ctrl++');
      expect(workbench.state().zoom).toBe(387.5);
      press('Ctrl++');
      expect(workbench.state().zoom).toBe(400);
      // The range ends at 400 %: a step past it stays there.
      press('Ctrl++');
      expect(workbench.state().zoom).toBe(400);
    },
  },
  {
    id: 'view.zoomOut',
    effect: ['step 12.5 % between 25 % and 400 %'],
    session: { zoom: 37.5, zoomMode: 'fixed' },
    run: (workbench) => {
      press('Ctrl+-');
      expect(workbench.state().zoom).toBe(25);
      // The range begins at 25 %: a step under it stays there.
      press('Ctrl+-');
      expect(workbench.state().zoom).toBe(25);
    },
  },
  {
    id: 'view.fitWidth',
    effect: ['viewport fit modes'],
    session: { zoom: 150, zoomMode: 'fixed' },
    run: (workbench) => {
      press('Ctrl+0');
      expect(workbench.state().zoomMode).toBe('fit-width');
    },
  },
  {
    id: 'view.fitPage',
    effect: ['viewport fit modes'],
    session: { zoom: 150, zoomMode: 'fixed' },
    run: (workbench) => {
      press('Ctrl+1');
      expect(workbench.state().zoomMode).toBe('fit-page');
    },
  },
  {
    id: 'view.twoPages',
    effect: ['the pages lie one under the other or two beside each other'],
    run: (workbench) => {
      press('Ctrl+2');
      expect(workbench.state().twoPages).toBe(true);
      expect(screen.getByTestId('active-page').textContent).toBe('Pages 1–2 / 3');
      expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 2');
      press('Ctrl+2');
      expect(workbench.state().twoPages).toBe(false);
      expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 3');
      expect(screen.queryByTestId('spread-indicator')).toBeNull();
    },
  },
  {
    id: 'view.rail',
    effect: ['collapse/expand the rail'],
    run: (workbench) => {
      const root = () => workbench.container.querySelector('.workbench')!.className;
      expect(root()).not.toContain('workbench--no-rail');
      press('Ctrl+B');
      expect(root()).toContain('workbench--no-rail');
      press('Ctrl+B');
      expect(root()).not.toContain('workbench--no-rail');
    },
  },
  {
    id: 'view.inspector',
    effect: ['collapse/expand the inspector'],
    run: (workbench) => {
      const root = () => workbench.container.querySelector('.workbench')!.className;
      expect(root()).not.toContain('workbench--no-inspector');
      press('Ctrl+J');
      expect(root()).toContain('workbench--no-inspector');
      press('Ctrl+J');
      expect(root()).not.toContain('workbench--no-inspector');
    },
  },

  // ------------------------------------------------------------- selection
  {
    id: 'select.one',
    effect: ['replace selection'],
    doc: { selection: [0] },
    run: (workbench) => {
      fireEvent.click(thumb(2));
      expect(workbench.doc().selection).toEqual([2]);
    },
  },
  {
    id: 'select.add',
    effect: ['toggle one page'],
    doc: { selection: [0] },
    run: (workbench) => {
      fireEvent.click(thumb(2), { ctrlKey: true });
      expect(workbench.doc().selection).toEqual([0, 2]);
      fireEvent.click(thumb(0), { ctrlKey: true });
      expect(workbench.doc().selection).toEqual([2]);
    },
  },
  {
    id: 'select.range',
    effect: ['range from anchor to clicked page'],
    run: (workbench) => {
      fireEvent.click(thumb(0));
      fireEvent.click(thumb(2), { shiftKey: true });
      expect(workbench.doc().selection).toEqual([0, 1, 2]);
    },
  },
  {
    id: 'select.all',
    effect: ['all pages of the active document'],
    run: (workbench) => {
      press('Ctrl+A');
      expect(workbench.doc().selection).toEqual([0, 1, 2]);
      expect(rail().every((option) => option.getAttribute('aria-selected') === 'true')).toBe(true);
    },
  },
  {
    id: 'select.invert',
    effect: ['complement within the document'],
    doc: { selection: [0, 2] },
    run: (workbench) => {
      press('Ctrl+Shift+I');
      expect(workbench.doc().selection).toEqual([1]);
    },
  },

  // ----------------------------------------------------------------- pages
  {
    id: 'page.up',
    effect: ['reorder within the document'],
    doc: { selection: [1] },
    run: (workbench) => {
      press('Alt+↑');
      expect(workbench.doc().order.map((entry) => entry.sourceIndex)).toEqual([1, 0, 2]);
    },
  },
  {
    id: 'page.down',
    effect: ['reorder within the document'],
    doc: { selection: [0] },
    run: (workbench) => {
      press('Alt+↓');
      expect(workbench.doc().order.map((entry) => entry.sourceIndex)).toEqual([1, 0, 2]);
    },
  },
  {
    id: 'page.rotate',
    effect: ['target = selection, else active page'],
    run: (workbench) => {
      // Without a selection the active page turns, and only that one.
      press('R');
      expect(rotations(workbench)).toEqual([90, 0, 0]);

      // With a selection the selected pages turn, and the active page does not.
      workbench.unmount();
      const chosen = mountWorkbench({}, { selection: [1, 2], active: 0 });
      press('R');
      expect(rotations(chosen)).toEqual([0, 90, 90]);
    },
  },
  {
    id: 'page.rotateBack',
    effect: ['target = selection, else active page'],
    run: (workbench) => {
      press('Shift+R');
      expect(rotations(workbench)).toEqual([270, 0, 0]);

      workbench.unmount();
      const chosen = mountWorkbench({}, { selection: [1, 2], active: 0 });
      press('Shift+R');
      expect(rotations(chosen)).toEqual([0, 270, 270]);
    },
  },
  {
    id: 'page.delete',
    effect: ['mark selected pages deleted (undoable)'],
    doc: { selection: [1, 2] },
    run: (workbench) => {
      press('Delete');
      expect(workbench.doc().order.map((entry) => entry.deleted)).toEqual([false, true, true]);
      // Single-page status bar uses the slot-position basis (matching rail, ribbon, Ctrl+G and range dialogs).
      expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 3');

      press('Ctrl+Z');
      expect(workbench.doc().order.map((entry) => entry.deleted)).toEqual([false, false, false]);
      expect(screen.getByTestId('active-page').textContent).toBe('Page 1 / 3');
    },
  },
  {
    id: 'page.duplicate',
    effect: ['put a copy of the selected pages behind them (undoable)'],
    doc: { selection: [0] },
    run: (workbench) => {
      press('D');
      const order = workbench.doc().order;
      expect(order.map((entry) => entry.sourceIndex)).toEqual([0, 0, 1, 2]);
      // The copy is a slot of its own, right behind the page it came from.
      expect(order[1]!.id).not.toBe(order[0]!.id);

      press('Ctrl+Z');
      expect(workbench.doc().order.map((entry) => entry.sourceIndex)).toEqual([0, 1, 2]);
    },
  },
];
