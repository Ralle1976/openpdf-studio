// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MergeDialog } from '../../src/ui/MergeDialog';

afterEach(cleanup);

const noop = (): void => undefined;

const DOCS = [
  { id: 'a', name: 'quarterly-report.pdf', pageCount: 3 },
  { id: 'b', name: 'notes.pdf', pageCount: 5 },
];

describe('the merge dialog', () => {
  it('AT-U70 lets a merge wait until every page range can be read', () => {
    render(<MergeDialog docs={DOCS} onClose={noop} onMerge={noop} onAddFiles={noop} />);
    const merge = screen.getByRole('button', { name: 'Merge and export' }) as HTMLButtonElement;
    expect(merge.disabled).toBe(false);

    const field = screen.getByLabelText('Page range of quarterly-report.pdf');
    const line = () => document.getElementById('merge-message-a')!.textContent;
    expect(line()).toBe('');

    fireEvent.change(field, { target: { value: '7-3' } });
    expect(line()).toBe('The page list must ascend');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(merge.disabled).toBe(true);

    fireEvent.change(field, { target: { value: 'x' } });
    expect(line()).toBe('Not a page number');
    expect(merge.disabled).toBe(true);

    // The parser drops the pages a document does not have: a range that names
    // no page at all would leave the document out without a word.
    fireEvent.change(field, { target: { value: '9' } });
    expect(line()).toBe('No page of this document is named');
    expect(merge.disabled).toBe(true);

    fireEvent.change(field, { target: { value: '1-2' } });
    expect(line()).toBe('');
    expect(field.getAttribute('aria-invalid')).toBe('false');
    expect(merge.disabled).toBe(false);

    // The range of the other document is not touched by the one that was wrong.
    expect(document.getElementById('merge-message-b')!.textContent).toBe('');
  });

  it('AT-U71 names a file of the merge queue as it is spelled', () => {
    const { container } = render(
      <MergeDialog
        docs={[{ id: 'a', name: 'Quarterly-Report_v2.PDF', pageCount: 3 }]}
        onClose={noop}
        onMerge={noop}
        onAddFiles={noop}
      />,
    );
    // The name is data: it keeps its case, and the caption style stays with labels.
    const name = container.querySelector('.dialog__name')!;
    expect(name.textContent).toBe('Quarterly-Report_v2.PDF');
    expect(name.className).toBe('dialog__name');
  });

  it('AT-U70 hands the ranges over in the order of the queue', () => {
    const onMerge = vi.fn();
    render(<MergeDialog docs={DOCS} onClose={noop} onMerge={onMerge} onAddFiles={noop} />);
    fireEvent.change(screen.getByLabelText('Page range of quarterly-report.pdf'), {
      target: { value: '2-3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Move notes.pdf up in the queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Merge and export' }));

    expect(onMerge).toHaveBeenCalledWith({ a: '2-3' }, ['b', 'a']);
  });

  it('AT-U119 adds a document from inside the dialog and puts it at the end of the queue', () => {
    const onAddFiles = vi.fn();
    const { rerender } = render(
      <MergeDialog docs={[DOCS[0]!]} onClose={noop} onMerge={noop} onAddFiles={onAddFiles} />,
    );

    // The chooser is the way in: a merge is the one operation that wants a
    // second file, and the dialog used to offer no way to bring one in.
    const chooser = screen.getByLabelText('Add a PDF to the merge') as HTMLInputElement;
    const file = new File(['%PDF-1.7'], 'second.pdf', { type: 'application/pdf' });
    fireEvent.change(chooser, { target: { files: [file] } });
    expect(onAddFiles).toHaveBeenCalledWith([file]);

    // The workbench opens the file and hands the longer queue back.
    rerender(<MergeDialog docs={DOCS} onClose={noop} onMerge={noop} onAddFiles={onAddFiles} />);
    expect(screen.getByLabelText('Page range of notes.pdf')).toBeTruthy();

    const onMerge = vi.fn();
    rerender(<MergeDialog docs={DOCS} onClose={noop} onMerge={onMerge} onAddFiles={onAddFiles} />);
    fireEvent.click(screen.getByRole('button', { name: 'Merge and export' }));
    expect(onMerge).toHaveBeenCalledWith({}, ['a', 'b']);
  });

  it('AT-U119 refuses a merge that would write no page, and says so', () => {
    const { rerender } = render(
      <MergeDialog docs={[]} onClose={noop} onMerge={noop} onAddFiles={noop} />,
    );
    const merge = screen.getByRole('button', { name: 'Merge and export' }) as HTMLButtonElement;
    expect(merge.disabled).toBe(true);
    expect(screen.getByTestId('merge-empty').textContent).toBe('No document is open — add one to merge.');

    // A queue whose every range names no page is refused with a word as well.
    rerender(<MergeDialog docs={DOCS} onClose={noop} onMerge={noop} onAddFiles={noop} />);
    fireEvent.change(screen.getByLabelText('Page range of quarterly-report.pdf'), {
      target: { value: '9' },
    });
    fireEvent.change(screen.getByLabelText('Page range of notes.pdf'), { target: { value: '9' } });
    expect(merge.disabled).toBe(true);
    expect(screen.getByTestId('merge-empty').textContent).toBe(
      'No page of any document is named — nothing would be written.',
    );
  });

  it('AT-X22 counts the pages a merge writes and marks the slots that are deleted', () => {
    // The rail of this document shows four slots, and the second one is deleted.
    render(
      <MergeDialog
        docs={[{ id: 'a', name: 'quarterly-report.pdf', pageCount: 4, deleted: [2] }]}
        onClose={noop}
        onMerge={noop}
        onAddFiles={noop}
      />,
    );

    expect(screen.getByTestId('merge-preview').textContent).toBe('3 pages');
    // The row counts the pages that will be written, not the slots of the rail.
    expect(document.querySelector('.dialog__meta')!.textContent).toBe('3 pages · 1 deleted');
    // The order line names the slots that are written.
    expect(document.querySelector('.dialog__order')!.textContent).toBe('quarterly-report.pdf: 1, 3-4');

    // A range that names only deleted slots writes nothing, and the dialog says so.
    const merge = screen.getByRole('button', { name: 'Merge and export' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Page range of quarterly-report.pdf'), {
      target: { value: '2' },
    });
    expect(screen.getByTestId('merge-preview').textContent).toBe('0 pages');
    expect(merge.disabled).toBe(true);
  });
});
