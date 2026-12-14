// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Markup } from '../../src/core/types';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { InspectorDocuments } from '../../src/ui/InspectorDocuments';
import { InspectorMarkupTools, InspectorSelectedMarkup } from '../../src/ui/InspectorMarkup';
import { InspectorPage } from '../../src/ui/InspectorPage';
import { makeDocState } from '../state/fixture';

afterEach(() => {
  cleanup();
});

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function markup(overrides: Partial<Markup> = {}): Markup {
  return {
    id: 'markup-1',
    kind: 'note',
    rect: { x: 0, y: 0, width: 10, height: 10 },
    color: '#f2c14e',
    opacity: 1,
    text: 'a note',
    author: 'Studio',
    quads: [],
    ...overrides,
  };
}

/** The page group of a page without a crop; a test overrides what it proves. */
const PAGE_PROPS: ComponentProps<typeof InspectorPage> = {
  size: { width: 595, height: 842 },
  format: 'A4',
  crop: null,
  tool: null,
  onTool: () => undefined,
  onRotate: () => undefined,
  onDuplicate: () => undefined,
  onRemovePages: () => undefined,
  onRestorePages: () => undefined,
  onResetCrop: () => undefined,
  deletedCount: 0,
  onExportRange: () => undefined,
};

describe('the documents list of the inspector', () => {
  it('lists the open documents and marks the active one', () => {
    const state = opened();
    render(
      <InspectorDocuments state={state} onActivateDocument={() => undefined} onCloseDocument={() => undefined} />,
    );

    const list = screen.getByRole('listbox', { name: 'Open documents' });
    expect(list.textContent).toContain('sample.pdf');
    expect(screen.getByRole('option').getAttribute('aria-selected')).toBe('true');
  });

  it('brings a document to the front and closes another one', () => {
    const onActivateDocument = vi.fn();
    const onCloseDocument = vi.fn();
    render(
      <InspectorDocuments
        state={opened()}
        onActivateDocument={onActivateDocument}
        onCloseDocument={onCloseDocument}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show sample.pdf' }));
    expect(onActivateDocument).toHaveBeenCalledWith('doc-1');

    fireEvent.click(screen.getByRole('button', { name: 'Close sample.pdf' }));
    expect(onCloseDocument).toHaveBeenCalledWith('doc-1');
  });
});

describe('the markup tools of the inspector', () => {
  it('arms a tool and disarms it a second time', () => {
    const onTool = vi.fn();
    const { rerender } = render(
      <InspectorMarkupTools tool={null} color="#f2c14e" onTool={onTool} onColor={() => undefined} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Highlight (H)' }));
    expect(onTool).toHaveBeenCalledWith('highlight');

    rerender(<InspectorMarkupTools tool="highlight" color="#f2c14e" onTool={onTool} onColor={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Highlight (H)' }));
    expect(onTool).toHaveBeenCalledWith(null);
  });

  it('picks the colour a markup is drawn with', () => {
    const onColor = vi.fn();
    render(
      <InspectorMarkupTools tool={null} color="#f2c14e" onTool={() => undefined} onColor={onColor} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cyan ink' }));
    expect(onColor).toHaveBeenCalledWith('#4cc2e0');
  });
});

describe('the selected markup of the inspector', () => {
  it('shows the body of a note and writes it back', () => {
    const onUpdateMarkup = vi.fn();
    render(
      <InspectorSelectedMarkup
        selected={{ position: 0, sourceIndex: 0, markup: markup() }}
        onUpdateMarkup={onUpdateMarkup}
        onRemoveMarkup={() => undefined}
        onSelectMarkup={() => undefined}
      />,
    );

    const body = screen.getByLabelText('Note body') as HTMLTextAreaElement;
    expect(body.value).toBe('a note');

    fireEvent.change(body, { target: { value: 'a longer note' } });
    expect(onUpdateMarkup).toHaveBeenCalledWith('markup-1', { text: 'a longer note' });
  });

  it('names the page of a markup that is not a note', () => {
    render(
      <InspectorSelectedMarkup
        selected={{ position: 1, sourceIndex: 2, markup: markup({ kind: 'highlight', text: '' }) }}
        onUpdateMarkup={() => undefined}
        onRemoveMarkup={() => undefined}
        onSelectMarkup={() => undefined}
      />,
    );

    expect(screen.getByText('highlight on page 3')).toBeTruthy();
  });

  it('removes the markup and clears the selection', () => {
    const onRemoveMarkup = vi.fn();
    const onSelectMarkup = vi.fn();
    render(
      <InspectorSelectedMarkup
        selected={{ position: 0, sourceIndex: 0, markup: markup() }}
        onUpdateMarkup={() => undefined}
        onRemoveMarkup={onRemoveMarkup}
        onSelectMarkup={onSelectMarkup}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete markup' }));
    expect(onRemoveMarkup).toHaveBeenCalledWith('markup-1');
    expect(onSelectMarkup).toHaveBeenCalledWith(null);
  });
});

describe('the page section of the inspector', () => {
  it('names the size and the format of the page', () => {
    render(<InspectorPage {...PAGE_PROPS} />);

    expect(screen.getByText('595 × 842 pt · A4')).toBeTruthy();
  });

  it('AT-U110 keeps Restore off until a page is deleted', () => {
    const onRestorePages = vi.fn();
    const props = { ...PAGE_PROPS, onRestorePages };
    const { rerender } = render(<InspectorPage {...props} deletedCount={0} />);
    const restore = screen.getByRole('button', { name: 'Restore deleted pages' }) as HTMLButtonElement;
    // Nothing is deleted, so there is nothing to put back: a button that is on
    // beside "Delete pages" reads as its equal.
    expect(restore.disabled).toBe(true);

    rerender(<InspectorPage {...props} deletedCount={2} />);
    expect(restore.disabled).toBe(false);
    fireEvent.click(restore);
    expect(onRestorePages).toHaveBeenCalledTimes(1);
  });

  it('rotates the page in both directions', () => {
    const onRotate = vi.fn();
    render(<InspectorPage {...PAGE_PROPS} onRotate={onRotate} />);

    fireEvent.click(screen.getByRole('button', { name: 'Rotate counter-clockwise' }));
    expect(onRotate).toHaveBeenCalledWith(-90);

    fireEvent.click(screen.getByRole('button', { name: 'Rotate clockwise' }));
    expect(onRotate).toHaveBeenCalledWith(90);
  });

  it('AT-U159 arms the crop tool, shows the box and resets it', () => {
    const onTool = vi.fn();
    const onResetCrop = vi.fn();
    const { rerender } = render(
      <InspectorPage {...PAGE_PROPS} onTool={onTool} onResetCrop={onResetCrop} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crop page' }));
    expect(onTool).toHaveBeenCalledWith('crop');
    const reset = screen.getByRole('button', { name: 'Reset crop' }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);

    rerender(
      <InspectorPage
        {...PAGE_PROPS}
        crop={{ x: 72, y: 120, width: 300, height: 400 }}
        onResetCrop={onResetCrop}
      />,
    );
    expect(screen.getByText('Cropped to 300 × 400 pt')).toBeTruthy();
    // A crop is a view, not a cut — the panel says it where the box stands.
    expect(
      screen.getByText('What lies outside the crop stays in the file — redact it to take it out.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset crop' }));
    expect(onResetCrop).toHaveBeenCalledTimes(1);
  });

  it('AT-U159 marks the crop tool while it is armed', () => {
    render(<InspectorPage {...PAGE_PROPS} tool="crop" />);

    expect(screen.getByRole('button', { name: 'Crop page' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('exports the pages of the range and clears the field', () => {
    const onExportRange = vi.fn();
    render(<InspectorPage {...PAGE_PROPS} onExportRange={onExportRange} />);

    const field = screen.getByLabelText('Pages to export') as HTMLInputElement;
    const exportButton = screen.getByRole('button', { name: 'Export the listed pages' }) as HTMLButtonElement;
    expect(exportButton.disabled).toBe(true);

    fireEvent.change(field, { target: { value: '1-3, 5' } });
    fireEvent.click(exportButton);

    expect(onExportRange).toHaveBeenCalledWith('1-3, 5');
    expect(field.value).toBe('');
  });
});
