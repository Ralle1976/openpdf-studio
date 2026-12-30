// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PageViewport } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { pageFormWidgets } from '../../src/core/formLayout';
import type { PageBox } from '../../src/core/frame';
import { FormPanel } from '../../src/ui/FormPanel';
import { PageFormLayer } from '../../src/ui/PageFormLayer';

afterEach(cleanup);

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function viewportAt(scale = 1): PageViewport {
  return {
    scale,
    width: A4.width * scale,
    height: A4.height * scale,
    convertToViewportPoint: (x: number, y: number): number[] => [x * scale, (A4.height - y) * scale],
  } as unknown as PageViewport;
}

const FIELDS: FormField[] = [
  {
    name: 'applicant.name',
    kind: 'text',
    value: 'Alice',
    options: [],
    readOnly: false,
    required: true,
    multiline: false,
    maxLength: 40,
    fontSize: 12,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 740, width: 200, height: 24 }, annotIndex: 0, hidden: false }],
  },
  {
    name: 'applicant.notes',
    kind: 'text',
    value: '',
    options: [],
    readOnly: false,
    required: false,
    multiline: true,
    maxLength: null,
    fontSize: null,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 650, width: 200, height: 60 }, annotIndex: 1, hidden: false }],
  },
  {
    name: 'applicant.agree',
    kind: 'checkbox',
    value: 'Yes',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 600, width: 18, height: 18 }, annotIndex: 2, hidden: false }],
  },
  {
    name: 'applicant.plan',
    kind: 'radio',
    value: 'basic',
    options: ['basic', 'pro'],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [
      { pageIndex: 0, rect: { x: 64, y: 550, width: 18, height: 18 }, annotIndex: 3, hidden: false, onValue: 'basic' },
      { pageIndex: 0, rect: { x: 140, y: 550, width: 18, height: 18 }, annotIndex: 4, hidden: false, onValue: 'pro' },
    ],
  },
  {
    name: 'applicant.country',
    kind: 'dropdown',
    value: 'Germany',
    options: ['Germany', 'France'],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: 12,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 500, width: 180, height: 24 }, annotIndex: 5, hidden: false }],
  },
];

describe('on-page interactive AcroForm layer', () => {
  it('AT-I33 fills text, multiline, checkbox, radio and dropdown widgets on the page and masks cleared boxes', () => {
    const onChange = vi.fn();
    const widgets = pageFormWidgets(FIELDS, 0, A4, 0);
    const { container, rerender } = render(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt()}
        scale={1}
        highlight
        activeFieldName={null}
        focusRequest={null}
        disabled={false}
        onChange={onChange}
        onFocusField={vi.fn()}
      />,
    );

    const nameInput = screen.getByLabelText('applicant.name on page 1') as HTMLInputElement;
    expect(nameInput.value).toBe('Alice');
    expect(nameInput.getAttribute('aria-required')).toBe('true');
    fireEvent.change(nameInput, { target: { value: 'Bob' } });
    expect(onChange).toHaveBeenCalledWith('applicant.name', 'Bob');

    const notesInput = screen.getByLabelText('applicant.notes on page 1') as HTMLTextAreaElement;
    fireEvent.change(notesInput, { target: { value: 'Line 1\nLine 2' } });
    expect(onChange).toHaveBeenCalledWith('applicant.notes', 'Line 1\nLine 2');

    const checkInput = screen.getByLabelText('applicant.agree on page 1') as HTMLInputElement;
    expect(checkInput.checked).toBe(true);
    fireEvent.click(checkInput);
    expect(onChange).toHaveBeenCalledWith('applicant.agree', 'Off');

    // Rerendering with 'Off' adds the cleared mask class so the underlying checkmark is covered.
    rerender(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{ 'applicant.agree': 'Off' }}
        viewport={viewportAt()}
        scale={1}
        highlight
        activeFieldName={null}
        focusRequest={null}
        disabled={false}
        onChange={onChange}
        onFocusField={vi.fn()}
      />,
    );
    expect(container.querySelector('.sheet__field--cleared')).not.toBeNull();

    const proRadio = screen.getByLabelText('applicant.plan: pro on page 1') as HTMLInputElement;
    fireEvent.click(proRadio);
    expect(onChange).toHaveBeenCalledWith('applicant.plan', 'pro');

    const countrySelect = screen.getByLabelText('applicant.country on page 1') as HTMLSelectElement;
    fireEvent.change(countrySelect, { target: { value: 'France' } });
    expect(onChange).toHaveBeenCalledWith('applicant.country', 'France');
  });

  it('AT-I34 toggles field highlighting, syncs active field ring, and removes tab stops when armed', () => {
    const onFocusField = vi.fn();
    const widgets = pageFormWidgets(FIELDS, 0, A4, 0);
    const { container, rerender } = render(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt()}
        scale={1}
        highlight
        activeFieldName="applicant.name"
        focusRequest={null}
        disabled={false}
        onChange={vi.fn()}
        onFocusField={onFocusField}
      />,
    );

    expect(container.querySelector('.sheet__form--highlighted')).not.toBeNull();
    expect(
      screen.getByLabelText('applicant.name on page 1').className,
    ).toContain('sheet__field--active');

    rerender(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt()}
        scale={1}
        highlight={false}
        activeFieldName={null}
        focusRequest={null}
        disabled
        onChange={vi.fn()}
        onFocusField={onFocusField}
      />,
    );

    expect(container.querySelector('.sheet__form--highlighted')).toBeNull();
    expect(screen.getByLabelText('applicant.name on page 1').getAttribute('tabindex')).toBe('-1');
  });

  it('AT-I35 preserves reading order across controls and blurs active field on Escape', () => {
    const widgets = pageFormWidgets(FIELDS, 0, A4, 0);
    const { container } = render(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt()}
        scale={1}
        highlight
        activeFieldName={null}
        focusRequest={{ name: 'applicant.name', seq: 1 }}
        disabled={false}
        onChange={vi.fn()}
        onFocusField={vi.fn()}
      />,
    );

    const orderedLabels = [...container.querySelectorAll('.sheet__field')].map((el) =>
      el.getAttribute('aria-label'),
    );
    expect(orderedLabels).toEqual([
      'applicant.name on page 1',
      'applicant.notes on page 1',
      'applicant.agree on page 1',
      'applicant.plan: basic on page 1',
      'applicant.plan: pro on page 1',
      'applicant.country on page 1',
    ]);

    const first = screen.getByLabelText('applicant.name on page 1');
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(document.activeElement).not.toBe(first);
  });

  it('AT-I36 shows highlight switch, required badge, and locate button in FormPanel', () => {
    const onHighlight = vi.fn();
    const onLocateField = vi.fn();
    render(
      <FormPanel
        fields={FIELDS}
        values={{}}
        changed={[]}
        flatten={false}
        highlight
        onHighlight={onHighlight}
        onLocateField={onLocateField}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onFlatten={vi.fn()}
      />,
    );

    const toggle = screen.getByLabelText('Highlight form fields') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(onHighlight).toHaveBeenCalledWith(false);

    expect(screen.getByText('required')).toBeTruthy();

    const locate = screen.getByRole('button', { name: 'Locate applicant.name (p. 1)' });
    fireEvent.click(locate);
    expect(onLocateField).toHaveBeenCalledWith('applicant.name', 0);
  });

  it('renders a checkbox and placed field named toString without prototype-read errors (#99)', () => {
    const protoField: FormField = {
      name: 'toString',
      kind: 'checkbox',
      value: 'Yes',
      options: [],
      readOnly: false,
      required: false,
      multiline: false,
      maxLength: null,
      fontSize: null,
      widgets: [{ pageIndex: 0, rect: { x: 64, y: 600, width: 18, height: 18 }, annotIndex: 0, hidden: false }],
    };
    const widgets = pageFormWidgets([protoField], 0, A4, 0);
    render(
      <PageFormLayer
        pageId="page-0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt(1)}
        scale={1}
        highlight
        activeFieldName={null}
        focusRequest={null}
        disabled={false}
        onChange={vi.fn()}
        onFocusField={vi.fn()}
      />,
    );
    const box = screen.getByLabelText('toString on page 1') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.className).not.toContain('sheet__field--cleared');

    cleanup();
    render(
      <FormPanel
        fields={[protoField]}
        values={{}}
        changed={[]}
        flatten={false}
        placed={[
          {
            id: 'placed-1',
            kind: 'radio',
            name: 'toString',
            options: ['Yes', 'No'],
            rect: { x: 64, y: 500, width: 120, height: 40 },
          },
        ]}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onFlatten={vi.fn()}
      />,
    );
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(selects[0]!.value).toBe('');
  });
});
