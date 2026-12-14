// @vitest-environment jsdom
import { useState } from 'react';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ExtractDialog } from '../../src/ui/ExtractDialog';
import { MergeDialog } from '../../src/ui/MergeDialog';
import { SignatureDialog } from '../../src/ui/SignatureDialog';
import { ShortcutsSheet } from '../../src/ui/ShortcutsSheet';
import { SplitDialog } from '../../src/ui/SplitDialog';
import { useShortcuts } from '../../src/ui/useShortcuts';

beforeAll(() => {
  // jsdom has no canvas; the pad of the signature dialog must survive that.
  HTMLCanvasElement.prototype.getContext = () => null;
});

afterEach(cleanup);

const noop = (): void => undefined;

describe('the modals', () => {
  it('AT-U47 closes the split dialog with the escape key', () => {
    const onClose = vi.fn();
    render(<SplitDialog pageCount={10} onClose={onClose} onSplit={noop} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('AT-U47 closes the merge dialog with the escape key', () => {
    const onClose = vi.fn();
    render(
      <MergeDialog
        docs={[{ id: 'a', name: 'a.pdf', pageCount: 3 }]}
        onClose={onClose}
        onMerge={noop}
        onAddFiles={noop}
      />,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('AT-U47 closes the shortcuts sheet with the escape key', () => {
    const onClose = vi.fn();
    render(<ShortcutsSheet onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  /**
   * The workbench re-renders while the key is on its way — the escape key of a
   * shortcut does that on every press. A listener that is unbound and bound
   * again in the middle of the dispatch is not called any more, so the modal
   * would stay open and the key would be swallowed.
   */
  it('AT-U48 keeps the escape key bound while the modal is on the screen', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');

    const { rerender } = render(
      <ExtractDialog pageCount={10} onClose={noop} onExtract={noop} onSplit={noop} />,
    );
    rerender(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={noop} onSplit={noop} />,
    );

    const boundBefore = add.mock.calls.filter((call) => call[0] === 'keydown').length;

    rerender(
      <ExtractDialog pageCount={10} onClose={noop} onExtract={noop} onSplit={noop} />,
    );

    const boundAfter = add.mock.calls.filter((call) => call[0] === 'keydown').length;
    const unbound = remove.mock.calls.filter((call) => call[0] === 'keydown').length;

    add.mockRestore();
    remove.mockRestore();

    expect(boundAfter).toBe(boundBefore);
    expect(unbound).toBe(0);
  });

  it('AT-U49 holds the keyboard of the workbench while a modal stands open', () => {
    const rotate = vi.fn();

    function Host({ held }: { held: boolean }) {
      useShortcuts({ 'page.rotate': rotate }, held);
      return null;
    }

    const { rerender } = render(<Host held={false} />);
    fireEvent.keyDown(window, { key: 'r' });
    expect(rotate).toHaveBeenCalledTimes(1);

    rerender(<Host held />);
    fireEvent.keyDown(window, { key: 'r' });
    expect(rotate).toHaveBeenCalledTimes(1);
  });

  it('AT-U52 moves the focus into the split dialog and back to the opener', () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Split
          </button>
          {open && <SplitDialog pageCount={10} onClose={() => setOpen(false)} onSplit={noop} />}
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByRole('button', { name: 'Split' });
    opener.focus();
    fireEvent.click(opener);

    expect(document.activeElement).toBe(screen.getByLabelText('Separator'));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(opener);
  });

  it('AT-U53 keeps the Tab key inside the dialog', () => {
    render(<SplitDialog pageCount={10} onClose={noop} onSplit={noop} />);
    const field = screen.getByLabelText('Separator');
    // An empty expression is one part of every page, so the split button is on and last.
    const last = screen.getByRole('button', { name: 'Split and export' });

    // A Tab in the middle of the dialog is none of the dialog's business.
    expect(fireEvent.keyDown(window, { key: 'Tab' })).toBe(true);

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(field);
  });

  it('AT-U59 keeps the focus in the dialog when the backdrop is clicked', () => {
    const { container } = render(<SplitDialog pageCount={10} onClose={noop} onSplit={noop} />);
    const field = screen.getByLabelText('Separator');

    // A mousedown on the backdrop is not allowed to move the focus; jsdom moves
    // none on its own, so the prevented default is what the test reads.
    const onBackdrop = fireEvent.mouseDown(container.querySelector('.dialog')!);
    expect(onBackdrop).toBe(false);
    expect(document.activeElement).toBe(field);

    // Inside the panel a mousedown is the browser's business, as everywhere.
    expect(fireEvent.mouseDown(field)).toBe(true);
  });

  it('AT-U61 keeps the line of the message while there is none', () => {
    render(<SplitDialog pageCount={10} onClose={noop} onSplit={noop} />);
    const field = screen.getByLabelText('Separator');

    // The line is in the tree before any message comes, so nothing moves when it does.
    expect(field.getAttribute('aria-describedby')).toBe('split-message split-example');
    const line = document.getElementById('split-message')!;
    expect(line.textContent).toBe('');
    expect(line.getAttribute('role')).toBe('alert');
    expect(field.getAttribute('aria-invalid')).toBe('false');

    fireEvent.change(field, { target: { value: '7-3' } });
    expect(line.textContent).toBe('The separator must ascend');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('AT-U122 shows no example inside the field and names the separator above the preview', () => {
    const { container } = render(<SplitDialog pageCount={6} onClose={noop} onSplit={noop} />);
    const field = screen.getByLabelText('Separator') as HTMLInputElement;

    // A dimmed `1,4` in the field was read as the value by three readers, next
    // to a preview that spoke of two files.
    expect(field.placeholder).toBe('');
    expect(field.value).toBe('');
    const example = document.getElementById('split-example')!;
    expect(example.textContent).toContain('Example:');
    expect(example.textContent).toContain('1,4');

    // The preview says which expression it was made from: an empty separator is
    // one part of every page, and the label does not pretend otherwise.
    expect(container.querySelector('.dialog__preview .label')!.textContent).toBe('Parts');
    expect(screen.getByTestId('split-preview').textContent).toContain('Part 1 · pages 1-6');

    fireEvent.change(field, { target: { value: '1,4' } });
    expect(container.querySelector('.dialog__preview .label')!.textContent).toBe('Parts of 1,4');
    expect(screen.getByTestId('split-preview').textContent).toContain('Part 2 · pages 4-6');
  });

  it('AT-U121 keeps Clear off while the pad of the signature is empty', () => {
    render(<SignatureDialog onClose={noop} onPlace={noop} />);
    const clear = screen.getByRole('button', { name: 'Clear signature' }) as HTMLButtonElement;
    // Nothing is drawn, so there is nothing to clear: a button that is on
    // beside an empty pad reads as the equal of the pad.
    expect(clear.disabled).toBe(true);
  });

  it('AT-U68 keeps the title and the actions of the shortcuts sheet outside the scrolling list', () => {
    const { container } = render(<ShortcutsSheet onClose={noop} />);
    const scroll = container.querySelector('.dialog__scroll')!;

    expect(scroll.querySelectorAll('.sheetgroup').length).toBeGreaterThan(0);
    expect(scroll.querySelector('.dialog__title')).toBeNull();
    expect(scroll.querySelector('.dialog__actions')).toBeNull();

    const panel = container.querySelector('.dialog__panel')!;
    expect(panel.querySelector('.dialog__title')).not.toBeNull();
    expect(panel.querySelector('.dialog__actions')).not.toBeNull();
  });

  it('AT-U52 moves the focus to the only stop of the shortcuts sheet', () => {
    render(<ShortcutsSheet onClose={noop} />);
    const close = screen.getByRole('button', { name: 'Close shortcuts' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });

  it('AT-U52 moves the focus to the first control of the signature dialog', () => {
    render(<SignatureDialog onClose={noop} onPlace={noop} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Draw' }));
  });
});
