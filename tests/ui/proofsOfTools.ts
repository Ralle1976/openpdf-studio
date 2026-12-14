/**
 * The proofs of the commands that arm a tool, walk the hits of the find and
 * write a file.
 */
import { screen, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { exportPages } from '../../src/state/delivery';
import { printDocument } from '../../src/pdf/print';
import { downloads, press } from './commandHarness';
import type { CommandProof } from './commandProof';
import { hits } from './commandProof';

/** The five markup tools: the wall gives them one row and one key each. */
const MARKUP_KEYS = [
  ['highlight', 'H'],
  ['underline', 'U'],
  ['strikeout', 'S'],
  ['box', 'B'],
  ['note', 'N'],
] as const;

/** The four tools of the flatten: the wall names the tool each one arms. */
const FLATTEN_KEYS = [
  ['burn.text', 'T', 'text', 'arm the text tool'],
  ['burn.stamp', 'A', 'stamp', 'arm the stamp tool'],
  ['burn.watermark', 'W', 'watermark', 'arm the slanted text tool'],
  ['burn.redaction', 'X', 'redaction', 'arm the redaction tool'],
] as const;

export const PROOFS_OF_TOOLS: readonly CommandProof[] = [
  // ----------------------------------------------------------------- pages
  {
    id: 'page.crop',
    effect: ['arm the crop tool'],
    run: (workbench) => {
      press('C');
      expect(workbench.state().tool).toBe('crop');
      // The hint of the status bar names the crop, not the ink of a markup.
      expect(screen.getByTestId('status-hint').textContent).toBe(
        'Drag on the page to keep the part the file carries',
      );
    },
  },

  // ---------------------------------------------------------------- markup
  ...MARKUP_KEYS.map(
    ([kind, keys]): CommandProof => ({
      id: `markup.${kind}`,
      effect: ['arm the tool'],
      run: (workbench) => {
        press(keys);
        expect(workbench.state().tool).toBe(kind);
        expect(screen.getByTestId('status-hint').textContent).toBe('Drag on the page to mark');
      },
    }),
  ),
  {
    id: 'markup.cancel',
    effect: ['disarm', 'close a dialog that is open'],
    session: { tool: 'highlight' },
    run: (workbench) => {
      press('Esc');
      expect(workbench.state().tool).toBeNull();

      // A dialog that stands open closes, and the workbench behind it holds still.
      press('H');
      press('Ctrl+E');
      expect(screen.getByRole('dialog', { name: 'Split document' })).toBeTruthy();
      press('Esc');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(workbench.state().tool).toBe('highlight');
    },
  },

  // --------------------------------------------------------------- flatten
  ...FLATTEN_KEYS.map(
    ([id, keys, tool, effect]): CommandProof => ({
      id,
      effect: [effect],
      run: (workbench) => {
        press(keys);
        expect(workbench.state().tool).toBe(tool);
        expect(screen.getByTestId('status-hint').textContent).toBe('Drag on the page to mark');
      },
    }),
  ),
  {
    id: 'burn.signature',
    effect: ['open the signature dialog'],
    run: () => {
      press('P');
      expect(screen.getByRole('dialog', { name: 'Signature' })).toBeTruthy();
    },
  },

  // ------------------------------------------------------------------ find
  {
    id: 'find.next',
    effect: ['jump between the hits of the search'],
    session: { search: hits() },
    run: (workbench) => {
      press('F3');
      expect(workbench.state().search.cursor).toBe(1);
      expect(workbench.doc().active).toBe(1);
      expect(screen.getByTestId('find-count').textContent).toBe('2 of 3');
    },
  },
  {
    id: 'find.previous',
    effect: ['jump between the hits of the search'],
    session: { search: hits() },
    run: (workbench) => {
      // The keys of the find belong to the field they are typed in as much as
      // to the page, so this one is pressed with the caret in the field.
      press('Shift+F3', screen.getByLabelText('Find in document'));
      expect(workbench.state().search.cursor).toBe(2);
      expect(workbench.doc().active).toBe(2);
      expect(screen.getByTestId('find-count').textContent).toBe('3 of 3');
    },
  },

  // ---------------------------------------------------------------- export
  {
    id: 'export.split',
    effect: ['open the split dialog'],
    run: () => {
      press('Ctrl+E');
      expect(screen.getByRole('dialog', { name: 'Split document' })).toBeTruthy();
    },
  },
  {
    id: 'export.extract',
    effect: ['open the extract dialog'],
    run: () => {
      press('Ctrl+Shift+E');
      expect(screen.getByRole('dialog', { name: 'Extract pages' })).toBeTruthy();
    },
  },
  {
    id: 'export.merge',
    effect: ['open the merge dialog'],
    run: () => {
      press('Ctrl+M');
      expect(screen.getByRole('dialog', { name: 'Merge documents' })).toBeTruthy();
    },
  },
  {
    id: 'export.document',
    effect: ['the document counts as saved'],
    run: async () => {
      press('R');
      expect(screen.getByTestId('dirty-indicator')).toBeTruthy();

      press('Ctrl+S');
      await waitFor(() => expect(downloads.map((file) => file.name)).toEqual(['sample-edited.pdf']));
      // The file was written, so the document carries no unsaved change any more.
      await waitFor(() => expect(screen.queryByTestId('dirty-indicator')).toBeNull());
    },
  },
  {
    id: 'export.selection',
    effect: ['write only selected pages'],
    doc: { selection: [1, 2] },
    run: async () => {
      press('Ctrl+Shift+S');
      await waitFor(() => expect(downloads.map((file) => file.name)).toEqual(['sample-selection.pdf']));
      // The file is written from the selected pages and from no other.
      expect(vi.mocked(exportPages).mock.calls.at(-1)?.[1]).toEqual([1, 2]);
    },
  },
  {
    id: 'export.sidecar',
    effect: ['annotation sidecar'],
    run: async () => {
      press('Ctrl+Alt+S');
      await waitFor(() => expect(downloads.map((file) => file.name)).toEqual(['sample-markups.json']));

      const sidecar = JSON.parse(await downloads[0]!.blob.text()) as {
        document: string;
        pages: { page: number }[];
      };
      expect(sidecar.document).toBe('sample.pdf');
      expect(sidecar.pages.map((page) => page.page)).toEqual([1, 2, 3]);
    },
  },
  {
    id: 'export.print',
    effect: ['print the working document', 'rendered out of the written file'],
    run: async () => {
      press('Ctrl+P');
      // The file is written first, so the print carries the ink of the workbench;
      // the bytes handed to the printer are the bytes of that file.
      await waitFor(() => expect(vi.mocked(printDocument)).toHaveBeenCalledTimes(1));
      expect(vi.mocked(printDocument).mock.calls[0]?.[0]).toEqual(new Uint8Array([1, 2, 3]));
    },
  },
];
