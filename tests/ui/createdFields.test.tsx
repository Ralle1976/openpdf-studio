// @vitest-environment jsdom
/**
 * The panel of the fields the workbench authored (§2.16).
 *
 * A field is named and valued in the panel of the form: the name is taken in
 * when the input leaves, so a half-written name never reaches the page, and
 * the value of a radio group is chosen like the value of a field of the
 * source.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PlacedField } from '../../src/core/types';
import { FormPanel } from '../../src/ui/FormPanel';

afterEach(() => {
  cleanup();
});

const RADIO: PlacedField = {
  id: 'field-1',
  kind: 'radio',
  name: 'Radio group',
  options: ['Yes', 'No'],
  rect: { x: 60, y: 400, width: 180, height: 80 },
};

const SIGNATURE: PlacedField = {
  id: 'field-2',
  kind: 'signature',
  name: 'Signature',
  options: [],
  rect: { x: 60, y: 300, width: 200, height: 60 },
};

function renderPanel(overrides: Partial<React.ComponentProps<typeof FormPanel>> = {}) {
  const props = {
    fields: [],
    values: {},
    changed: [],
    flatten: false,
    onChange: () => undefined,
    onReset: () => undefined,
    onFlatten: () => undefined,
    placed: [RADIO, SIGNATURE],
    ...overrides,
  };
  return { props, ...render(<FormPanel {...props} />) };
}

describe('the fields the workbench authored', () => {
  it('AT-X44 names the fields beside the fields of the source', () => {
    renderPanel();
    expect((screen.getByLabelText('Name of Radio group') as HTMLInputElement).value).toBe('Radio group');
    expect((screen.getByLabelText('Name of Signature') as HTMLInputElement).value).toBe('Signature');
  });

  it('AT-X49 takes the name of a field in when the input leaves', () => {
    const onRenameField = vi.fn();
    renderPanel({ onRenameField });
    const input = screen.getByLabelText('Name of Radio group');
    fireEvent.change(input, { target: { value: 'Approved by' } });
    // While the name is typed it is a draft: the field does not carry it yet.
    expect(onRenameField).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onRenameField).toHaveBeenCalledWith('field-1', 'Approved by');
  });

  it('AT-X44 lays the options of a radio group as a comma list', () => {
    const onFieldOptions = vi.fn();
    renderPanel({ onFieldOptions });
    const input = screen.getByLabelText('Options of Radio group');
    expect((input as HTMLInputElement).value).toBe('Yes, No');
    fireEvent.change(input, { target: { value: 'Yes, No, Later' } });
    fireEvent.blur(input);
    expect(onFieldOptions).toHaveBeenCalledWith('field-1', ['Yes', 'No', 'Later']);
  });

  it('AT-X44 chooses the value of a radio group like the value of a field of the source', () => {
    const onChange = vi.fn();
    renderPanel({ values: { 'Radio group': 'No' }, onChange });
    const select = screen.getByLabelText('Value of Radio group') as HTMLSelectElement;
    expect(select.value).toBe('No');
    fireEvent.change(select, { target: { value: 'Yes' } });
    expect(onChange).toHaveBeenCalledWith('Radio group', 'Yes');
  });

  it('AT-X44 takes a field off its page', () => {
    const onRemoveField = vi.fn();
    renderPanel({ onRemoveField });
    screen.getByLabelText('Delete Radio group').click();
    expect(onRemoveField).toHaveBeenCalledWith('field-1');
  });
});
