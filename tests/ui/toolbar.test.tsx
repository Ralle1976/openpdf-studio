// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ZOOM_MAX, ZOOM_MIN } from '../../src/core/zoom';
import { Toolbar } from '../../src/ui/Toolbar';

afterEach(cleanup);

const noop = (): void => undefined;

const button = (name: string): HTMLButtonElement =>
  screen.getByRole('button', { name }) as HTMLButtonElement;

const props = {
  dirty: false,
  zoom: 153,
  zoomMode: 'fit-width' as const,
  canUndo: false,
  canRedo: false,
  onOpen: noop,
  onUndo: noop,
  onRedo: noop,
  onZoomIn: vi.fn(),
  onZoomOut: vi.fn(),
  onFitWidth: noop,
  onFitPage: noop,
  onToggleTwoPages: noop,
  onToggleCoverPage: noop,
  onSplit: noop,
  onExtract: noop,
  onMerge: noop,
  onExport: noop,
  onPrint: noop,
  onShortcuts: noop,
  clearAll: false,
  onClearAll: vi.fn(),
};

const NEEDS_DOCUMENT = [
  'Zoom out',
  'Zoom in',
  'Fit width',
  'Fit page',
  'Split document',
  'Extract pages',
  'Merge documents',
  'Print document',
  'Export document',
];

describe('the toolbar', () => {
  it('AT-U55 switches the operations off while no document is open', () => {
    render(<Toolbar {...props} documentName={null} />);

    for (const name of NEEDS_DOCUMENT) {
      expect(button(name).disabled, name).toBe(true);
    }
    expect(button('Open document').disabled).toBe(false);
    expect(button('Help').disabled).toBe(false);
  });

  it('keeps the Help button named "Help" even where .toolbar__btnlabel is hidden', () => {
    render(<Toolbar {...props} documentName={null} />);

    const help = screen.getByRole('button', { name: 'Help' });
    expect(help.getAttribute('aria-label')).toBe('Help');
    expect(help.getAttribute('title')).toBe('Help & Keyboard Shortcuts');
  });

  it('AT-U55 reads no zoom while no document is open', () => {
    render(<Toolbar {...props} documentName={null} />);

    // A stand-in for the number — a dash — stands next to the zoom-out button
    // and reads as a second one.
    expect(screen.queryByTestId('zoom-level')).toBeNull();
  });

  it('AT-U67 marks no zoom mode as on while no document is open', () => {
    render(<Toolbar {...props} documentName={null} />);

    // The mode is remembered for the next document, but nothing is fitted yet.
    expect(button('Fit width').getAttribute('aria-pressed')).toBe('false');
    expect(button('Fit page').getAttribute('aria-pressed')).toBe('false');
  });

  it('AT-U55 offers every operation once a document is open', () => {
    render(<Toolbar {...props} documentName="report.pdf" />);

    for (const name of NEEDS_DOCUMENT) {
      expect(button(name).disabled, name).toBe(false);
    }
    expect(screen.getByTestId('zoom-level').textContent).toBe('153%');
  });

  it('AT-U58 leaves the hidden file input out of the tab order', () => {
    render(<Toolbar {...props} documentName={null} />);

    const input = screen.getByLabelText('Open a PDF');
    expect(input.tabIndex).toBe(-1);

    // The Open button still reaches the input for anyone who needs the picker.
    const click = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'Open document' }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('AT-U88 switches the step off where the zoom ends', () => {
    // A step beyond the limit changes nothing; the button says so.
    const first = render(<Toolbar {...props} documentName="report.pdf" zoom={ZOOM_MAX} />);
    expect(button('Zoom in').disabled).toBe(true);
    expect(button('Zoom out').disabled).toBe(false);
    first.unmount();

    render(<Toolbar {...props} documentName="report.pdf" zoom={ZOOM_MIN} />);
    expect(button('Zoom out').disabled).toBe(true);
    expect(button('Zoom in').disabled).toBe(false);
  });

  it('AT-U93 keeps the two ways of reading the page next to each other', () => {
    render(<Toolbar {...props} documentName="report.pdf" />);

    // The narrow window wraps the operations into rows. The pair has to be one
    // item of that row, or the two would end up on rows of their own.
    const width = button('Fit width');
    const page = button('Fit page');
    expect(width.parentElement).toBe(page.parentElement);
    expect(width.parentElement?.className).toBe('toolbar__fit');
  });

  it('AT-U102 keeps document assembly operations in one ribbon group and shortcuts in quick access', () => {
    render(<Toolbar {...props} documentName="report.pdf" />);

    const box = button('Merge documents').parentElement;
    expect(box && [...box.children]).toEqual([
      button('Split document'),
      button('Extract pages'),
      button('Merge documents'),
    ]);
    expect(button('Help').closest('.toolbar__qa')).not.toBeNull();
  });

  it('stands the way out of everything out of the bar while there is nothing to throw away', () => {
    const first = render(<Toolbar {...props} documentName={null} />);
    expect(screen.queryByRole('button', { name: 'Close everything and clear this browser' })).toBeNull();
    first.unmount();

    // An open document alone does not call for it either: the workbench says
    // when a document is open or the browser holds a kept copy.
    render(<Toolbar {...props} documentName="report.pdf" />);
    expect(screen.queryByRole('button', { name: 'Close everything and clear this browser' })).toBeNull();
  });

  it('names the way out of everything and hands the click on, once it stands', () => {
    const onClearAll = vi.fn();
    render(<Toolbar {...props} documentName="report.pdf" clearAll onClearAll={onClearAll} />);

    const clear = button('Close everything and clear this browser');
    // The word of what the click costs is spoken, not only read; the text on
    // the button stays the short word of it.
    expect(clear.textContent).toBe('Clear all');
    fireEvent.click(clear);
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('AT-Y15 keeps the ribbon page stepper consistent when pages are deleted', () => {
    const onGoToPage = vi.fn();
    // 6-page document with page 2 deleted; active on page 5 (index 4).
    const { rerender } = render(
      <Toolbar
        {...props}
        documentName="report.pdf"
        activePage={4}
        totalPages={6}
        deletedPages={[2]}
        onGoToPage={onGoToPage}
      />,
    );

    const input = screen.getByLabelText('Page jump') as HTMLInputElement;
    expect(input.value).toBe('5');
    expect(screen.getByText('/ 6')).toBeTruthy();
    expect(button('Next page').disabled).toBe(false);
    fireEvent.click(button('Next page'));
    expect(onGoToPage).toHaveBeenCalledWith(5);

    // Stepping backward from page 3 (index 2) skips deleted page 2 and lands on page 1 (index 0).
    onGoToPage.mockClear();
    rerender(
      <Toolbar
        {...props}
        documentName="report.pdf"
        activePage={2}
        totalPages={6}
        deletedPages={[2]}
        onGoToPage={onGoToPage}
      />,
    );
    fireEvent.click(button('Previous page'));
    expect(onGoToPage).toHaveBeenCalledWith(0);

    // Typing a deleted page number resets to the current active page without jumping.
    onGoToPage.mockClear();
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoToPage).not.toHaveBeenCalled();
    expect(input.value).toBe('3');

    // Typing 6 reaches page 6; on page 6 Next is disabled.
    fireEvent.change(input, { target: { value: '6' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoToPage).toHaveBeenCalledWith(5);

    rerender(
      <Toolbar
        {...props}
        documentName="report.pdf"
        activePage={5}
        totalPages={6}
        deletedPages={[2]}
        onGoToPage={onGoToPage}
      />,
    );
    expect(input.value).toBe('6');
    expect(button('Next page').disabled).toBe(true);

    // Deleting the first or last slot disables Previous / Next at the remaining edge.
    rerender(
      <Toolbar
        {...props}
        documentName="report.pdf"
        activePage={1}
        totalPages={6}
        deletedPages={[1]}
        onGoToPage={onGoToPage}
      />,
    );
    expect(button('Previous page').disabled).toBe(true);

    rerender(
      <Toolbar
        {...props}
        documentName="report.pdf"
        activePage={4}
        totalPages={6}
        deletedPages={[6]}
        onGoToPage={onGoToPage}
      />,
    );
    expect(button('Next page').disabled).toBe(true);
  });
});
