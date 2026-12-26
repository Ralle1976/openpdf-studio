// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import pkg from '../../package.json';
import { EmptyState } from '../../src/ui/EmptyState';
import { StatusBar } from '../../src/ui/StatusBar';
import { makeDocState } from '../state/fixture';

const noop = () => undefined;

afterEach(cleanup);

describe('Visible version and build badge (vX.Y.Z #<short-sha>)', () => {
  it('renders the visible version badge on the start screen and status bar HUD', () => {
    const pattern = new RegExp(`^v${pkg.version.replace(/\./g, '\\.')} #[0-9a-z]+$`);

    const { unmount } = render(
      <EmptyState
        onOpen={noop}
        onDocument={noop}
        onError={noop}
        off
        onKeeping={noop}
      />,
    );
    expect(screen.getByTestId('app-version').textContent).toMatch(pattern);
    unmount();

    render(
      <StatusBar
        doc={makeDocState()}
        activePosition={0}
        totalPages={1}
        dirty={false}
      />,
    );
    expect(screen.getByTestId('status-version').textContent).toMatch(pattern);
  });
});
