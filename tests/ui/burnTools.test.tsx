// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BurnTools } from '../../src/ui/BurnTools';

afterEach(cleanup);

const noop = (): void => undefined;

describe('the burn-in tools', () => {
  it('AT-U107 names the field that carries the words, and not the colour', () => {
    render(
      <BurnTools
        tool={null}
        text="CONFIDENTIAL"
        fontSize={12}
        color="#1b1f27"
        onTool={noop}
        onText={noop}
        onFontSize={noop}
        onColor={noop}
        onSignature={noop}
      />,
    );

    const words = screen.getByLabelText('Text of the burned layer');
    // "Ink" stood over the words while the colours stood beside them without
    // a name of their own, so the label read as the name of the colours.
    expect(words.closest('label')?.textContent).toBe('Text');
    expect(screen.queryByText('Ink')).toBeNull();
  });
});
