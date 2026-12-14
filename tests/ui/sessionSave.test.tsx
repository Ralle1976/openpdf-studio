// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { initialState, reducer } from '../../src/state/reducer';
import { Inspector } from '../../src/ui/Inspector';
import { makeDocState } from '../state/fixture';

afterEach(() => {
  cleanup();
});

const noop = (): void => undefined;

/** The inspector of one document, as the workbench renders it. */
function anInspector(state: ReturnType<typeof reducer>, onSaveSession: () => void) {
  const docId = state.order[0]!;
  return render(
    <Inspector
      state={state}
      doc={state.docs[docId]!}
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
      panels={null}
      onKeeping={noop}
      onSaveSession={onSaveSession}
    />,
  );
}

describe('the button of the session file (§2.17)', () => {
  it('AT-T49 stands switched off while no document carries a change', () => {
    const state = reducer(initialState, { type: 'doc/open', doc: makeDocState() });
    const onSave = vi.fn();
    anInspector(state, onSave);
    const button = screen.getByRole('button', { name: 'Save the session' });
    expect(button.hasAttribute('disabled')).toBe(true);
    button.click();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('AT-T49 writes the session when a document carries a change and the button is pressed', () => {
    let state = reducer(initialState, { type: 'doc/open', doc: makeDocState() });
    state = reducer(state, { type: 'doc/rotate', delta: 90 });
    const onSave = vi.fn();
    anInspector(state, onSave);
    const button = screen.getByRole('button', { name: 'Save the session' });
    expect(button.hasAttribute('disabled')).toBe(false);
    button.click();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
