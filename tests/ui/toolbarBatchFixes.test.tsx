// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MEASURE_SCALE_PRESETS } from '../../src/core/measure';
import { LocaleProvider } from '../../src/ui/locale';
import { Toolbar } from '../../src/ui/Toolbar';
import { createSignatureVaultStore } from '../../src/state/signatureVaultStore';

const noop = () => undefined;

function makeToolbarProps(overrides: Partial<ComponentProps<typeof Toolbar>> = {}): ComponentProps<typeof Toolbar> {
  return {
    documentName: 'contract.pdf',
    dirty: false,
    zoom: 100,
    zoomMode: 'fit-width',
    canUndo: false,
    canRedo: false,
    onOpen: noop,
    onUndo: noop,
    onRedo: noop,
    onZoomIn: noop,
    onZoomOut: noop,
    onFitWidth: noop,
    onFitPage: noop,
    onToggleTwoPages: noop,
    onToggleCoverPage: noop,
    onSplit: noop,
    onExtract: noop,
    onMerge: noop,
    onExport: noop,
    onPrint: noop,
    onShortcuts: noop,
    onTemplates: noop,
    onCompare: noop,
    onOcr: noop,
    clearAll: true,
    onClearAll: noop,
    activePage: 0,
    totalPages: 4,
    onGoToPage: noop,
    onSetZoom: noop,
    onRotate: noop,
    onDuplicate: noop,
    onRemovePages: noop,
    onRestorePages: noop,
    tool: null,
    onTool: noop,
    color: '#f2c14e',
    onColor: noop,
    noteColor: '#0f9c8e',
    onNoteColor: noop,
    onSelectStampPreset: noop,
    onSignature: noop,
    onInitials: noop,
    onPlaceSavedSignature: noop,
    vaultStore: createSignatureVaultStore(null),
    searchQuery: '',
    searchMatchesCount: 2,
    searchCursor: 0,
    onSearch: noop,
    onMoveSearch: noop,
    onExportImages: noop,
    onExportText: noop,
    onOpenSection: noop,
    onSelectAll: noop,
    onInvertSelection: noop,
    onMoveSelected: noop,
    onExportSelection: noop,
    onRedactAllHits: noop,
    highlightFields: false,
    onHighlightFields: noop,
    showFormTabOrder: false,
    onToggleFormTabOrder: noop,
    drawStrokeWidth: 2,
    onDrawStrokeWidth: noop,
    measureUnit: 'mm',
    measureScaleRatio: 1,
    onMeasureConfig: noop,
    insertPagePreset: 'match',
    onInsertPagePreset: noop,
    onInsertBlankPage: noop,
    onInsertImages: noop,
    onReplacePageFromPdf: noop,
    onReversePages: noop,
    onOpenHeaderFooter: noop,
    ...overrides,
  };
}

function renderToolbar(overrides: Partial<ComponentProps<typeof Toolbar>> = {}, locale: 'en' | 'de' = 'en') {
  return render(
    // A language the profile remembers is read only while the keeping is on (#149).
    <LocaleProvider storage={{ getItem: () => locale, setItem: () => undefined }} languages={[]} keeping={() => true}>
      <Toolbar {...makeToolbarProps(overrides)} />
    </LocaleProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Issue #18: Quick Find focus and typing after Toolbar split', () => {
  it('focuses the quick-find input on Ctrl+F and preserves typed text across debounce', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    renderToolbar({ searchQuery: '', onSearch });

    const input = screen.getByLabelText('Quick find') as HTMLInputElement;
    expect(document.activeElement).not.toBe(input);

    fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    expect(document.activeElement).toBe(input);

    // Simulate rapid typing before searchQuery prop updates
    fireEvent.change(input, { target: { value: 'C' } });
    fireEvent.change(input, { target: { value: 'Co' } });
    fireEvent.change(input, { target: { value: 'Contract' } });
    expect(input.value).toBe('Contract');

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenLastCalledWith('Contract');
  });
});

describe('Issue #19: Fill & Sign form-authoring buttons, handlers and localized stamps', () => {
  it('renders all 5 form-authoring buttons and wires Highlight, Tab order and Form handlers', () => {
    const onTool = vi.fn();
    const onHighlightFields = vi.fn();
    const onToggleFormTabOrder = vi.fn();
    const onOpenSection = vi.fn();

    renderToolbar({
      ribbonTab: 'sign',
      tool: 'text-field',
      highlightFields: true,
      showFormTabOrder: false,
      onTool,
      onHighlightFields,
      onToggleFormTabOrder,
      onOpenSection,
    });

    const textBtn = screen.getByRole('button', { name: /Text field/i });
    expect(textBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Checkbox/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Dropdown/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Radio group/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Signature field/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Dropdown/i }));
    expect(onTool).toHaveBeenCalledWith('dropdown-field');

    const hlBtn = screen.getByRole('button', { name: 'Highlight form fields' });
    expect(hlBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(hlBtn);
    expect(onHighlightFields).toHaveBeenCalledWith(false);

    const tabOrderBtn = screen.getByRole('button', { name: 'Show tab order badges' });
    expect(tabOrderBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(tabOrderBtn);
    expect(onToggleFormTabOrder).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Form fields' }));
    expect(onOpenSection).toHaveBeenCalledWith('Form');
  });

  it('uses German stamp labels and YYYY-MM-DD date subline in DE locale', () => {
    const onSelectStampPreset = vi.fn();
    renderToolbar({ ribbonTab: 'sign', onSelectStampPreset }, 'de');

    const approvedBtn = screen.getByRole('button', { name: /GEPRÜFT/i });
    expect(approvedBtn).toBeTruthy();
    expect(screen.getByRole('button', { name: /VERTRAULICH/i })).toBeTruthy();

    fireEvent.click(approvedBtn);
    expect(onSelectStampPreset).toHaveBeenCalledTimes(1);
    const [label, _color, subline] = onSelectStampPreset.mock.calls[0]!;
    expect(label).toBe('GEPRÜFT');
    expect(subline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('Issue #20: OrganizeBar, Comment Measurement Scale & Stroke Width Select', () => {
  it('renders OrganizeBar tools, Crop aria-pressed and Demo PDFs on Organize tab', () => {
    renderToolbar({ ribbonTab: 'organize', tool: 'crop' });

    expect(document.querySelector('.organize-pro')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Insert blank before' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Insert blank after' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Insert images as pages' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace page from PDF' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reverse page order' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crop page' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Examples & Demo Documents' })).toBeTruthy();
  });

  it('renders Measurement scale select and gives Stroke width a proper toolbar__select class on Comment tab', () => {
    const onMeasureConfig = vi.fn();
    renderToolbar({ ribbonTab: 'comment', onMeasureConfig });

    const scaleSelect = screen.getByLabelText('Measurement scale') as HTMLSelectElement;
    expect(scaleSelect).toBeTruthy();
    expect(scaleSelect.className).toContain('toolbar__select');
    expect(scaleSelect.className).not.toContain('toolbar__zoomselect');

    const strokeSelect = screen.getByLabelText('Stroke width') as HTMLSelectElement;
    expect(strokeSelect.className).toContain('toolbar__select');
    expect(strokeSelect.className).not.toContain('toolbar__zoomselect');

    // Misplaced form buttons must not appear on Comment tab
    expect(screen.queryByRole('button', { name: 'Highlight form fields' })).toBeNull();
  });
});

describe('Issue #21: No blank buttons on phone and non-color-only stamp buttons', () => {
  it.each(['comment', 'organize', 'sign', 'protect'] as const)(
    'every ribbon button on %s tab has an SVG icon or a non-hidden label/badge when .toolbar__btnlabel is hidden',
    (tab) => {
      const { container } = renderToolbar({ ribbonTab: tab });
      const buttons = [...container.querySelectorAll<HTMLButtonElement>('.toolbar__ops button:not(.swatch)')];
      expect(buttons.length).toBeGreaterThan(0);

      for (const btn of buttons) {
        const hasSvg = btn.querySelector('svg') !== null;
        // Clone and strip .toolbar__btnlabel (which narrow.css hides on <= 479px & phone landscape)
        const clone = btn.cloneNode(true) as HTMLElement;
        for (const el of clone.querySelectorAll('.toolbar__btnlabel')) el.remove();
        const visibleText = clone.textContent?.trim() ?? '';
        expect(
          hasSvg || visibleText.length > 0,
          `Button "${btn.getAttribute('aria-label')}" on ${tab} tab renders blank on phone`,
        ).toBe(true);
      }
    },
  );

  it('keeps visible text labels on stamp presets so they are never color-only dots on phone', () => {
    const { container } = renderToolbar({ ribbonTab: 'sign' });
    const stampGroup = container.querySelector('[aria-label="Stamp presets"]')!;
    const stampButtons = [...stampGroup.querySelectorAll('button')];
    expect(stampButtons).toHaveLength(5);

    for (const btn of stampButtons) {
      const clone = btn.cloneNode(true) as HTMLElement;
      for (const el of clone.querySelectorAll('.toolbar__btnlabel')) el.remove();
      expect(clone.textContent?.trim().length ?? 0).toBeGreaterThan(0);
    }
  });
});

describe('Issue #84: the Measurement scale selector', () => {
  it('gives every preset a value of its own', () => {
    renderToolbar({ ribbonTab: 'comment' });
    const select = screen.getByLabelText('Measurement scale') as HTMLSelectElement;
    const values = [...select.options].map((option) => option.value);

    expect(values).toHaveLength(MEASURE_SCALE_PRESETS.length);
    expect(new Set(values).size).toBe(values.length);
  });

  it('shows the label of every preset while its scale stands', () => {
    for (const preset of MEASURE_SCALE_PRESETS) {
      const { unmount } = renderToolbar({
        ribbonTab: 'comment',
        measureScaleRatio: preset.ratio,
        measureUnit: preset.unit,
      });
      const select = screen.getByLabelText('Measurement scale') as HTMLSelectElement;

      expect(select.options[select.selectedIndex]!.text, preset.id).toBe(preset.label);
      unmount();
    }
  });
});
