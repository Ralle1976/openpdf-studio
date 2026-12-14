// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { NumberField } from '../../src/ui/NumberField';

afterEach(cleanup);

/**
 * A field that keeps the number it is given, the way the panels do.
 */
function Field({ min = 0, max = 100, initial = 48 }) {
  const [value, setValue] = useState(initial);
  return (
    <NumberField
      className="field"
      label="Size"
      value={value}
      min={min}
      max={max}
      onChange={setValue}
    />
  );
}

describe('the number field', () => {
  it('AT-U42 keeps the digits that were typed', () => {
    render(<Field min={8} max={200} initial={48} />);
    const input = screen.getByLabelText('Size') as HTMLInputElement;

    // The user selects the field and writes a number whose first digit is
    // below the lower bound.
    fireEvent.change(input, { target: { value: '4' } });
    expect(input.value).toBe('4');

    fireEvent.change(input, { target: { value: '45' } });
    expect(input.value).toBe('45');
  });

  it('AT-U43 writes a decimal as it was typed', () => {
    render(<Field min={0} max={1} initial={0.18} />);
    const input = screen.getByLabelText('Size') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '0.' } });
    expect(input.value).toBe('0.');

    fireEvent.change(input, { target: { value: '0.5' } });
    expect(input.value).toBe('0.5');
  });

  it('AT-U44 snaps into the bounds when the field loses the focus', () => {
    render(<Field min={8} max={200} initial={48} />);
    const input = screen.getByLabelText('Size') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '9999' } });
    expect(input.value).toBe('9999');

    fireEvent.blur(input);
    expect(input.value).toBe('200');
  });

  it('AT-U45 keeps the last good number when the field is cleared', () => {
    render(<Field min={8} max={200} initial={48} />);
    const input = screen.getByLabelText('Size') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');

    fireEvent.blur(input);
    expect(input.value).toBe('48');
  });

  it('AT-U46 leaves the number alone when the text cannot be read', () => {
    render(<Field min={-180} max={180} initial={-45} />);
    const input = screen.getByLabelText('Size') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '-' } });
    fireEvent.blur(input);
    expect(input.value).toBe('-45');
  });
});
