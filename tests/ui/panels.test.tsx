// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import type { CompressionPreset } from '../../src/core/compression';
import { compressionPreset, withMode } from '../../src/core/compression';
import type { FormField } from '../../src/core/acroform';
import type { OutlineEntry } from '../../src/core/outline';
import { BatesPanel } from '../../src/ui/BatesPanel';
import { FormPanel } from '../../src/ui/FormPanel';
import { ExportPanel } from '../../src/ui/ExportPanel';
import { OutlinePanel } from '../../src/ui/OutlinePanel';

afterEach(() => {
  cleanup();
});

function field(overrides: Partial<FormField> = {}): FormField {
  return {
    name: 'invoice.recipient',
    kind: 'text',
    value: 'ACME',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [],
    ...overrides,
  };
}

describe('the form panel', () => {
  it('AT-U11 shows the value of a field', () => {
    render(
      <FormPanel
        fields={[field()]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    const input = screen.getByLabelText('invoice.recipient') as HTMLInputElement;
    expect(input.value).toBe('ACME');
  });

  it('AT-U12 offers a reset for a changed field only', () => {
    const { rerender } = render(
      <FormPanel
        fields={[field()]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    expect(screen.queryByLabelText('Reset invoice.recipient')).toBeNull();

    rerender(
      <FormPanel
        fields={[field()]}
        values={{ 'invoice.recipient': 'Globex' }}
        changed={['invoice.recipient']}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    expect(screen.getByLabelText('Reset invoice.recipient')).toBeTruthy();
  });

  it('AT-U13 shows a read-only field as text', () => {
    render(
      <FormPanel
        fields={[field({ readOnly: true })]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    expect(screen.queryByLabelText('invoice.recipient')).toBeNull();
    expect(screen.getByText('ACME')).toBeTruthy();
  });

  it('AT-X87 marks a field the document hides', () => {
    const box = { pageIndex: 0, rect: { x: 72, y: 100, width: 200, height: 20 }, annotIndex: 0, hidden: true };
    render(
      <FormPanel
        fields={[field({ widgets: [box] })]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    const mark = screen.getByText('hidden');
    expect(mark.getAttribute('title')).toBe('The document hides this field on the page.');
  });

  it('AT-X87 names the box when one box of a field stands hidden beside a visible one', () => {
    const hiddenBox = { pageIndex: 0, rect: { x: 72, y: 100, width: 200, height: 20 }, annotIndex: 0, hidden: true };
    const visibleBox = { pageIndex: 0, hidden: false, rect: { x: 72, y: 100, width: 200, height: 20 }, annotIndex: 1 };
    render(
      <FormPanel
        fields={[field({ widgets: [hiddenBox, visibleBox] })]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    const mark = screen.getByText('hidden');
    expect(mark.getAttribute('title')).toBe('The document hides a box of this field on the page.');
  });

  it('AT-X87 marks no field the document shows', () => {
    const box = { pageIndex: 0, rect: { x: 72, y: 100, width: 200, height: 20 }, annotIndex: 0, hidden: false };
    render(
      <FormPanel
        fields={[field({ widgets: [box] })]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    expect(screen.queryByText('hidden')).toBeNull();
  });

  it('AT-U14 lists the options of a dropdown', () => {
    render(
      <FormPanel
        fields={[field({ kind: 'dropdown', value: 'Germany', options: ['Germany', 'France'] })]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    const select = screen.getByLabelText('invoice.recipient') as HTMLSelectElement;
    expect(select.options).toHaveLength(3);
    expect(select.value).toBe('Germany');
  });

  it('AT-I26 lets the user choose an option of a radio group like the choice of a dropdown', () => {
    const onChange = vi.fn();
    render(
      <FormPanel
        fields={[
          field({ name: 'invoice.plan', kind: 'radio', value: 'first', options: ['first', 'second'] }),
        ]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={onChange}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    const select = screen.getByLabelText('invoice.plan') as HTMLSelectElement;
    // The group is not a read-only row: its words are offered as a choice.
    expect(select.disabled).toBe(false);
    expect(select.options).toHaveLength(3);
    expect(select.value).toBe('first');

    fireEvent.change(select, { target: { value: 'second' } });
    expect(onChange).toHaveBeenCalledWith('invoice.plan', 'second');
  });

  it('AT-U15 says when a document has no fields', () => {
    render(
      <FormPanel
        fields={[]}
        values={{}}
        changed={[]}
        flatten={false}
        onChange={() => undefined}
        onReset={() => undefined}
        onFlatten={() => undefined}
      />,
    );

    expect(screen.getByText('This document has no form fields.')).toBeTruthy();
  });
});

describe('the Bates panel', () => {
  it('AT-U16 shows the settings only when the stamp is on', () => {
    const { rerender } = render(
      <BatesPanel
        config={DEFAULT_BATES}
        enabled={false}
        scope="all"
        onConfig={() => undefined}
        onEnabled={() => undefined}
        onScope={() => undefined}
      />,
    );

    expect(screen.queryByLabelText('Bates prefix')).toBeNull();

    rerender(
      <BatesPanel
        config={DEFAULT_BATES}
        enabled
        scope="all"
        onConfig={() => undefined}
        onEnabled={() => undefined}
        onScope={() => undefined}
      />,
    );

    expect(screen.getByLabelText('Bates prefix')).toBeTruthy();
  });

  it('AT-U17 shows the first stamp of the run', () => {
    render(
      <BatesPanel
        config={{ ...DEFAULT_BATES, prefix: 'INV-' }}
        enabled
        scope="all"
        onConfig={() => undefined}
        onEnabled={() => undefined}
        onScope={() => undefined}
      />,
    );

    expect(screen.getByText('INV-0001')).toBeTruthy();
  });

  it('AT-U18 hands a new configuration to the caller', () => {
    const onConfig = vi.fn();
    render(
      <BatesPanel
        config={DEFAULT_BATES}
        enabled
        scope="all"
        onConfig={onConfig}
        onEnabled={() => undefined}
        onScope={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Bates prefix'), { target: { value: 'INV-' } });
    expect(onConfig).toHaveBeenCalledWith({ prefix: 'INV-' });
  });
});

describe('the outline panel', () => {
  const entries: OutlineEntry[] = [
    {
      id: 'o1',
      title: 'Chapter one',
      pageIndex: 2,
      children: [{ id: 'o2', title: 'Broken', pageIndex: null, children: [] }],
    },
  ];

  it('AT-U19 opens a bookmark with a page', () => {
    const onOpen = vi.fn();
    render(<OutlinePanel entries={entries} onOpen={onOpen} />);

    screen.getByLabelText('Chapter one, page 3').click();
    // The bookmark that was clicked is the one that opens.
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1', pageIndex: 2 }));
  });

  it('AT-U20 keeps a bookmark without a page closed', () => {
    const onOpen = vi.fn();
    render(<OutlinePanel entries={entries} onOpen={onOpen} />);

    screen.getByLabelText('Broken, destination unknown').click();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('AT-U21 says when a document has no bookmarks', () => {
    render(<OutlinePanel entries={[]} onOpen={() => undefined} />);
    expect(screen.getByText('This document has no bookmarks.')).toBeTruthy();
  });
});

describe('the export panel', () => {
  const panel = (compression: CompressionPreset, onCompression: (preset: CompressionPreset) => void) => (
    <ExportPanel
      compression={compression}
      onCompression={onCompression}
      password=""
      onPassword={() => undefined}
      blackInkOnly={false}
      onBlackInkOnly={() => undefined}
      onImages={() => undefined}
    />
  );

  it('AT-X83 offers the words of the pages while the export shrinks', () => {
    const onCompression = vi.fn();
    const { rerender } = render(panel(compressionPreset('medium'), onCompression));

    const toggle = screen.getByLabelText('Keep the words') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(onCompression).toHaveBeenCalledWith(withMode(compressionPreset('medium'), 'images'));

    rerender(panel(withMode(compressionPreset('medium'), 'images'), onCompression));
    expect((screen.getByLabelText('Keep the words') as HTMLInputElement).checked).toBe(true);
  });

  it('AT-X84 asks nothing about the words when the pages stay as they are', () => {
    render(panel(compressionPreset('off'), () => undefined));
    expect(screen.queryByLabelText('Keep the words')).toBeNull();
  });

  it('AT-X85 keeps the words when the strength of the export changes', () => {
    const onCompression = vi.fn();
    render(panel(withMode(compressionPreset('medium'), 'images'), onCompression));

    fireEvent.change(screen.getByLabelText('Compression of the export'), {
      target: { value: 'high' },
    });
    expect(onCompression).toHaveBeenCalledWith(withMode(compressionPreset('high'), 'images'));
  });
});
