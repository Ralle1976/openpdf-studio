// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { initialState, reducer } from '../../src/state/reducer';
import { DocumentPanels } from '../../src/ui/DocumentPanels';
import { ExtractDialog } from '../../src/ui/ExtractDialog';
import { FindPanel } from '../../src/ui/FindPanel';
import { Inspector } from '../../src/ui/Inspector';
import { makeDocState } from '../state/fixture';

afterEach(() => {
  cleanup();
});

const noop = (): void => undefined;

/** The inspector with the panels of the document, as the workbench renders it. */
function inspectorWithPanels() {
  const doc = makeDocState();
  const state = reducer(initialState, { type: 'doc/open', doc });
  return render(
    <Inspector
      state={state}
      doc={doc}
      selectedMarkupId={null}
      selectedBurnId={null}
      onSelectMarkup={noop}
      onSelectBurn={noop}
      onTool={noop}
      onColor={noop}
      onFontSize={noop}
      onBurnText={noop}
      onBurnColor={noop}
      onUpdateMarkup={noop}
      onRemoveMarkup={noop}
      onUpdateBurn={noop}
      onRemoveBurn={noop}
      onActivateDocument={noop}
      onCloseDocument={noop}
      onRotate={noop}
      onDuplicate={noop}
      onRemovePages={noop}
      onRestorePages={noop}
      onResetCrop={noop}
      onSearch={noop}
      onMoveSearch={noop}
      onSignature={noop}
      onExportRange={noop}
      onCompression={noop}
      onExportPassword={noop}
      onBlackInkOnly={noop}
      onExportImages={noop}
      panels={
        <DocumentPanels
          state={state}
          doc={doc}
          onFieldChange={noop}
          onFieldReset={noop}
          onRenameField={noop}
          onFieldOptions={noop}
          onRemoveField={noop}
          onFlattenForms={noop}
          onBatesConfig={noop}
          onBatesEnabled={noop}
          onBatesScope={noop}
          onWatermarkConfig={noop}
          onWatermarkEnabled={noop}
          onMetadataChange={noop}
          onStripMetadata={noop}
          onRestoreMetadata={noop}
          onOpenOutline={noop}
        />
      }
      onKeeping={noop}
      onSaveSession={noop}
    />,
  );
}

describe('the words of the workbench', () => {
  it('AT-U117 speaks one word for the ink that becomes part of the file', () => {
    const { container } = inspectorWithPanels();
    const headings = [...container.querySelectorAll('.inspector h2')].map((heading) => heading.textContent);

    // *Burn-in* against *Flatten* was one thing under two names.
    expect(headings).toContain('Flatten');
    expect(headings).toContain('Flattened layers');
    for (const heading of headings) {
      expect(heading, heading ?? '').not.toMatch(/burn/i);
    }
    // The tools of the section are named for what they flatten.
    expect(screen.getByRole('group', { name: 'Flatten tools' })).toBeTruthy();
  });

  it('AT-U117 leaves one feature called Watermark', () => {
    const { container } = inspectorWithPanels();
    const headings = [...container.querySelectorAll('.inspector h2')].map((heading) => heading.textContent);

    // The mark of the export and the slanted word a tool writes across one page
    // were both called *Watermark*.
    expect(headings.filter((heading) => heading?.includes('Watermark'))).toEqual(['Watermark on export']);
    expect(screen.getByRole('button', { name: 'Slanted text (Click on the page)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Watermark/ })).toBeNull();
  });

  it('AT-U117 writes every export the same way', () => {
    render(<ExtractDialog pageCount={10} onClose={noop} onExtract={noop} onSplit={noop} />);
    // *Extract & download* stood beside *Split & export* and *Merge & export*.
    expect(screen.getByRole('button', { name: 'Extract & export' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
  });
});

describe('the find panel', () => {
  it('AT-U116 says nothing about hits before anything was searched', () => {
    const { rerender } = render(
      <FindPanel query="" matches={[]} cursor={-1} onSearch={noop} onMove={noop} />,
    );
    // *no hits* under an empty field reads as the answer to a question nobody asked.
    expect(screen.getByTestId('find-count').textContent).toBe('');

    rerender(<FindPanel query="the" matches={[]} cursor={-1} onSearch={noop} onMove={noop} />);
    expect(screen.getByTestId('find-count').textContent).toBe('no hits');

    rerender(
      <FindPanel
        query="the"
        matches={[{ pageIndex: 0, rect: { x: 0, y: 0, width: 1, height: 1 }, text: 'the' }]}
        cursor={0}
        onSearch={noop}
        onMove={noop}
      />,
    );
    expect(screen.getByTestId('find-count').textContent).toBe('1 of 1');
  });
});
