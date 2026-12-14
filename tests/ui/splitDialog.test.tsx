// @vitest-environment jsdom
/**
 * The split dialog and the pages the user deleted.
 *
 * A part whose pages are all deleted holds nothing to write: the dialog names
 * it, counts the files it will write, and waits when not one of them holds a
 * page.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SplitDialog } from '../../src/ui/SplitDialog';

afterEach(cleanup);

const noop = (): void => undefined;

describe('the split dialog', () => {
  it('AT-K17 names the part that holds no page and counts the files it writes', () => {
    render(<SplitDialog pageCount={4} deleted={[2]} onClose={noop} onSplit={noop} />);

    fireEvent.change(screen.getByLabelText('Separator'), { target: { value: '1,2,3' } });

    const parts = screen.getByTestId('split-preview').textContent ?? '';
    expect(parts).toContain('Part 1 · pages 1-1');
    expect(parts).toContain('Part 2 · pages 2-2');
    expect(parts).toContain('no page left');
    // Two of the three parts hold a page, so two files are written.
    expect(screen.getByTestId('split-count').textContent).toBe('2 files in total.');
    expect((screen.getByRole('button', { name: 'Split and export' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('AT-K17 waits when every part holds no page, and says why', () => {
    render(<SplitDialog pageCount={3} deleted={[1, 2, 3]} onClose={noop} onSplit={noop} />);

    fireEvent.change(screen.getByLabelText('Separator'), { target: { value: '1,2,3' } });

    expect(screen.getByTestId('split-count').textContent).toBe('0 files in total.');
    expect(screen.getByTestId('split-empty').textContent).toContain('deleted');
    expect((screen.getByRole('button', { name: 'Split and export' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('AT-K17 counts every part when no page was deleted', () => {
    const onSplit = vi.fn();
    render(<SplitDialog pageCount={6} onClose={noop} onSplit={onSplit} />);

    fireEvent.change(screen.getByLabelText('Separator'), { target: { value: '1,4' } });
    expect(screen.getByTestId('split-count').textContent).toBe('2 files in total.');
    expect(screen.getByTestId('split-preview').textContent).not.toContain('no page left');

    fireEvent.click(screen.getByRole('button', { name: 'Split and export' }));
    expect(onSplit).toHaveBeenCalledWith('1,4');
  });
});
