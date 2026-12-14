// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useShortcuts } from '../../src/ui/useShortcuts';

afterEach(cleanup);

/** A workbench that is one field of a kind, with the commands of the registry. */
function Field({ kind, handlers }: { kind: string; handlers: Record<string, () => void> }) {
  useShortcuts(handlers);
  return (
    <label>
      Field
      {kind === 'textarea' ? <textarea /> : <input type={kind} />}
    </label>
  );
}

/** A key pressed while the field has the focus; false when the workbench took it. */
function press(init: KeyboardEventInit): boolean {
  return fireEvent.keyDown(screen.getByLabelText('Field'), { ...init, cancelable: true });
}

describe('the keys of the find', () => {
  it('AT-F07 walks the hits from the field of the find with F3 and Shift+F3', () => {
    const next = vi.fn();
    const previous = vi.fn();
    const rotate = vi.fn();
    render(<Field kind="search" handlers={{ 'find.next': next, 'find.previous': previous, 'page.rotate': rotate }} />);

    expect(press({ key: 'F3' })).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
    expect(press({ key: 'F3', shiftKey: true })).toBe(false);
    expect(previous).toHaveBeenCalledTimes(1);

    // The letters stay with the field: a word is typed into it.
    expect(press({ key: 'r' })).toBe(true);
    expect(rotate).not.toHaveBeenCalled();
  });
});

describe('the keys behind a control that takes no text', () => {
  // A check box, a radio button and the colour well are settings, not fields:
  // after one of them is used, Ctrl+B and Ctrl+S have to run as from the page.
  for (const [kind, control] of [
    ['checkbox', 'a check box'],
    ['radio', 'a radio button'],
    ['color', 'the colour well'],
  ] as const) {
    it(`AT-U131 runs the keys of the workbench from ${control}`, () => {
      const rail = vi.fn();
      const save = vi.fn();
      render(<Field kind={kind} handlers={{ 'view.rail': rail, 'export.document': save }} />);

      expect(press({ key: 'b', ctrlKey: true })).toBe(false);
      expect(press({ key: 's', ctrlKey: true })).toBe(false);
      expect(rail).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledTimes(1);
    });
  }

  for (const [kind, field] of [
    ['text', 'a text field'],
    ['number', 'a number field'],
    ['search', 'the field of the find'],
    ['textarea', 'a text area'],
  ] as const) {
    it(`AT-U131 leaves the keys with ${field}`, () => {
      const rail = vi.fn();
      render(<Field kind={kind} handlers={{ 'view.rail': rail }} />);

      expect(press({ key: 'b', ctrlKey: true })).toBe(true);
      expect(rail).not.toHaveBeenCalled();
    });
  }

  it('keeps the escape key of the workbench from a field that takes text', () => {
    const cancel = vi.fn();
    render(<Field kind="text" handlers={{ 'markup.cancel': cancel }} />);

    expect(press({ key: 'Escape' })).toBe(false);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
