// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { compressionPreset } from '../../src/core/compression';
import { ExportPanel } from '../../src/ui/ExportPanel';
import { HeaderFooterDialog } from '../../src/ui/HeaderFooterDialog';
import { OrganizeBar } from '../../src/ui/OrganizeBar';
import { OutlinePanel } from '../../src/ui/OutlinePanel';
import { SplitDialog } from '../../src/ui/SplitDialog';

afterEach(cleanup);

describe('Wave P4 UI controls', () => {
  it('AT-Q11 HeaderFooterDialog inserts tokens, renders live preview, and submits enabled config', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    render(
      <HeaderFooterDialog
        config={{
          ...DEFAULT_HEADER_FOOTER,
          slots: { ...DEFAULT_HEADER_FOOTER.slots, topLeft: '', bottomRight: '' },
        }}
        filename="report.pdf"
        pageCount={4}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    const topLeft = screen.getByLabelText('Top left');
    fireEvent.focus(topLeft);
    fireEvent.click(screen.getByRole('button', { name: '<<Filename>>' }));
    fireEvent.click(screen.getByRole('button', { name: '<<Total>>' }));
    expect(screen.getByTestId('hf-live-preview').textContent).toContain('report.pdf 4');

    fireEvent.click(screen.getByRole('button', { name: 'Apply header and footer' }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        slots: expect.objectContaining({ topLeft: '<<Filename>> <<Total>>' }),
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('AT-Q12 OutlinePanel authors, renames, indents, outdents, moves, and deletes bookmarks', () => {
    const onAddBookmark = vi.fn();
    const onRenameBookmark = vi.fn();
    const onMoveBookmark = vi.fn();
    const onIndentBookmark = vi.fn();
    const onOutdentBookmark = vi.fn();
    const onDeleteBookmark = vi.fn();

    render(
      <OutlinePanel
        entries={[{ id: 'n1', title: 'Intro', pageIndex: 0, children: [] }]}
        onOpen={vi.fn()}
        activePageNumber={2}
        onAddBookmark={onAddBookmark}
        onRenameBookmark={onRenameBookmark}
        onMoveBookmark={onMoveBookmark}
        onIndentBookmark={onIndentBookmark}
        onOutdentBookmark={onOutdentBookmark}
        onDeleteBookmark={onDeleteBookmark}
      />,
    );

    fireEvent.change(screen.getByLabelText('Bookmark title'), { target: { value: 'Section B' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }));
    expect(onAddBookmark).toHaveBeenCalledWith('Section B', null);

    fireEvent.click(screen.getByText('Intro'));
    fireEvent.click(screen.getByRole('button', { name: 'Move bookmark up' }));
    expect(onMoveBookmark).toHaveBeenCalledWith('n1', 'up');

    fireEvent.click(screen.getByRole('button', { name: 'Indent bookmark' }));
    expect(onIndentBookmark).toHaveBeenCalledWith('n1');

    fireEvent.click(screen.getByRole('button', { name: 'Outdent bookmark' }));
    expect(onOutdentBookmark).toHaveBeenCalledWith('n1');

    fireEvent.click(screen.getByRole('button', { name: 'Rename bookmark' }));
    fireEvent.change(screen.getByLabelText('Bookmark title'), { target: { value: 'Preface' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save bookmark title' }));
    expect(onRenameBookmark).toHaveBeenCalledWith('n1', 'Preface');

    fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark' }));
    expect(onDeleteBookmark).toHaveBeenCalledWith('n1');
  });

  it('AT-Q13 ExportPanel displays progress, cancels exports, and triggers 300 DPI images & TXT/MD extraction', () => {
    const onCancel = vi.fn();
    const onImages = vi.fn();
    const onExportText = vi.fn();

    render(
      <ExportPanel
        compression={compressionPreset('off')}
        onCompression={vi.fn()}
        password=""
        onPassword={vi.fn()}
        blackInkOnly={false}
        onBlackInkOnly={vi.fn()}
        onImages={onImages}
        selectionCount={2}
        exportRunning
        exportProgress={{ current: 2, total: 5, label: 'PDF' }}
        onCancelExport={onCancel}
        onExportText={onExportText}
      />,
    );

    expect(screen.getByTestId('export-progress').textContent).toContain('2 / 5');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }));
    expect(onCancel).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Image resolution'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export the pages as PNG' }));
    expect(onImages).toHaveBeenCalledWith('png', { dpi: 300, scope: 'all', zip: false });

    fireEvent.click(screen.getByRole('button', { name: 'Extract text (.md)' }));
    expect(onExportText).toHaveBeenCalledWith('md');
  });

  it('AT-Q14 SplitDialog splits into equal N-page chunks and OrganizeBar wires insert, reverse, and header/footer actions', () => {
    const onSplitEqualChunks = vi.fn();
    render(
      <SplitDialog
        pageCount={6}
        onClose={vi.fn()}
        onSplit={vi.fn()}
        onSplitEqualChunks={onSplitEqualChunks}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Equal chunks' }));
    fireEvent.change(screen.getByLabelText('Pages per file'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Split and export' }));
    expect(onSplitEqualChunks).toHaveBeenCalledWith(2, true);

    const onInsertBlank = vi.fn();
    const onReverse = vi.fn();
    const onHeaderFooter = vi.fn();
    render(
      <OrganizeBar
        ready
        preset="a4"
        onPresetChange={vi.fn()}
        onInsertBlank={onInsertBlank}
        onInsertImages={vi.fn()}
        onReplacePageFromPdf={vi.fn()}
        onReverseOrder={onReverse}
        onOpenHeaderFooter={onHeaderFooter}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Insert blank after' }));
    expect(onInsertBlank).toHaveBeenCalledWith('after');
    fireEvent.click(screen.getByRole('button', { name: 'Reverse page order' }));
    expect(onReverse).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Header and footer' }));
    expect(onHeaderFooter).toHaveBeenCalled();
  });
});
