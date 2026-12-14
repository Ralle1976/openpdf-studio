// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { initialState, reducer } from '../../src/state/reducer';
import { Inspector } from '../../src/ui/Inspector';
import { makeDocState } from '../state/fixture';

afterEach(() => {
  cleanup();
});

const noop = (): void => undefined;

describe('the order of the inspector', () => {
  it('AT-U114 puts the tools above the panels of the document', () => {
    const state = reducer(initialState, { type: 'doc/open', doc: makeDocState() });
    const { container } = render(
      <Inspector
        state={state}
        doc={makeDocState()}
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
        onSaveSession={noop}
      />,
    );

    // The tools stand first, and the page and the find field follow them: the
    // headings of the panels of the document used to push the tools out of
    // view, and they stand folded below the groups a user works on.
    const headings = [...container.querySelectorAll('.inspector h2')].map((heading) => heading.textContent);
    expect(headings.slice(0, 2)).toEqual(['Markup', 'Flatten']);
    expect(headings.indexOf('Documents')).toBeGreaterThan(headings.indexOf('Page'));
    expect(headings.indexOf('Find')).toBeGreaterThan(headings.indexOf('Page'));
  });
});
