// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ExtractDialog } from '../../src/ui/ExtractDialog';

afterEach(() => {
  cleanup();
});

describe('the extract dialog', () => {
  it('AT-U29 lists the pages of the expression', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5' } });
    const preview = screen.getByTestId('extract-preview');
    expect(preview.textContent).toContain('Page 1');
    expect(preview.textContent).toContain('Page 5');
    expect(preview.textContent).not.toContain('Page 4');
  });

  it('AT-U94 names the pages that go into the output', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5' } });

    // The pages of the file that is written are not the pages of the document.
    expect(screen.getByText('Pages in the output')).toBeTruthy();

    // The pages carry their own numbers; a number of the list would contradict them.
    expect(screen.getByTestId('extract-preview').className).toContain('dialog__parts--pages');
  });

  it('AT-U97 names the pages the document does not have', () => {
    render(
      <ExtractDialog pageCount={6} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5, 8-10' } });

    // The count of the result alone would leave the pages the document does
    // not have to be guessed at.
    expect(screen.getByText('One file with 4 pages.')).toBeTruthy();
    expect(screen.getByText('Pages 8-10 are not in this document.')).toBeTruthy();

    // What the button writes stands above the list of the pages.
    const summary = screen.getByText('One file with 4 pages.');
    const list = screen.getByTestId('extract-preview');
    expect(summary.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('AT-U97 names a stretch of a hundred thousand pages without failing', () => {
    // 125000 pages were named for a document of four, and the dialog went down
    // with them: the pages it lacked were handed over in one call.
    render(
      <ExtractDialog pageCount={4} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '2-125000' } });
    expect(screen.getByText('One file with 3 pages.')).toBeTruthy();
    expect(screen.getByText('Pages 5-125000 are not in this document.')).toBeTruthy();
  });

  it('AT-U97 names one page that is not there, also when it is the only one named', () => {
    render(
      <ExtractDialog pageCount={4} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '99' } });
    expect(screen.getByText('Page 99 is not in this document.')).toBeTruthy();
  });

  it('AT-U30 lists one file per range of the expression', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5' } });
    fireEvent.click(screen.getByLabelText('Write one file per range'));

    const preview = screen.getByTestId('extract-preview');
    expect(preview.textContent).toContain('pages 1-3');
    expect(preview.textContent).toContain('page 5');
  });

  it('AT-U31 blocks the export of an expression that names no page', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    expect((screen.getByRole('button', { name: 'Extract & export' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('AT-U32 reports an invalid expression', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '7-3' } });
    expect(screen.getByRole('alert').textContent).toContain('must ascend');
  });

  it('AT-U33 hands the expression to the caller', () => {
    const onExtract = vi.fn();
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={onExtract} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Extract & export' }));
    expect(onExtract).toHaveBeenCalledWith('1-3');
  });

  it('AT-U38 hands the expression to the caller for a split', () => {
    const onSplit = vi.fn();
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={onSplit} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5' } });
    fireEvent.click(screen.getByLabelText('Write one file per range'));
    fireEvent.click(screen.getByRole('button', { name: 'Extract each range & export' }));
    expect(onSplit).toHaveBeenCalledWith('1-3, 5');
  });

  it('AT-U62 keeps an invalid page list out of the preview', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '7-3' } });

    // A list that names nothing is explained under the field; it is no file.
    expect(screen.getByRole('alert').textContent).toBe('The page list must ascend');
    expect(screen.queryByTestId('extract-preview')).toBeNull();
    expect(screen.getByText('Nothing to write.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Extract & export' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('AT-U63 tells the preview what the button will write', () => {
    render(
      <ExtractDialog pageCount={10} onClose={() => undefined} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    expect(screen.getByText('No pages named yet.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3, 5' } });
    fireEvent.click(screen.getByLabelText('Write one file per range'));

    expect(screen.getByText('Files to write')).toBeTruthy();
    expect(screen.getByText('2 files in total.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Extract each range & export' })).toBeTruthy();
  });

  it('AT-U39 names the pages the user deleted', () => {
    render(
      <ExtractDialog
        pageCount={10}
        deleted={[2]}
        onClose={() => undefined}
        onExtract={() => undefined}
        onSplit={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3' } });
    const preview = screen.getByTestId('extract-preview');
    expect(preview.textContent).toContain('Page 2 · deleted');
    expect(screen.getByText('One file with 2 pages.')).toBeTruthy();
  });

  it('AT-U40 writes no file when every named page is deleted', () => {
    render(
      <ExtractDialog
        pageCount={10}
        deleted={[1, 2, 3]}
        onClose={() => undefined}
        onExtract={() => undefined}
        onSplit={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Pages'), { target: { value: '1-3' } });
    expect((screen.getByRole('button', { name: 'Extract & export' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('AT-U41 closes the dialog with the escape key', () => {
    const onClose = vi.fn();
    render(
      <ExtractDialog pageCount={10} onClose={onClose} onExtract={() => undefined} onSplit={() => undefined} />,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
