import { describe, expect, it } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { formatPageRange } from '../../src/core/extract';
import { pageFormWidgets } from '../../src/core/formLayout';
import {
  buildTabOrderItems,
  defaultTabOrder,
  moveFieldTabOrder,
  resolveTabOrder,
  setFieldTabPosition,
} from '../../src/core/formTabOrder';
import { NOTE_PRESETS, STAMP_INKS } from '../../src/core/palette';
import { isPdfAMode, pdfaLevelLabel } from '../../src/core/pdfa';
import { movePagesTo } from '../../src/core/selection';
import {
  STAMP_PRESETS,
  defaultStampDate,
  stampDimensions,
  stampPresetLabel,
} from '../../src/core/stamps';
import type { PageEntry } from '../../src/core/types';

function pageEntry(index: number, overrides: Partial<PageEntry> = {}): PageEntry {
  return {
    id: `p-${index}`,
    sourceIndex: index,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
    ...overrides,
  };
}

describe('Wave 2 domain helpers', () => {
  it('moves multiple selected pages as an ordered block', () => {
    const order = [pageEntry(0), pageEntry(1), pageEntry(2), pageEntry(3), pageEntry(4)];
    const movedDown = movePagesTo(order, [0, 2], 4);
    expect(movedDown.map((entry) => entry.sourceIndex)).toEqual([1, 3, 0, 2, 4]);

    const movedUp = movePagesTo(order, [3, 4], 1);
    expect(movedUp.map((entry) => entry.sourceIndex)).toEqual([0, 3, 4, 1, 2]);
  });

  it('formats selected page numbers into compact range expressions', () => {
    expect(formatPageRange([])).toBe('');
    expect(formatPageRange([5, 1, 2, 3, 8, 9, 10, 2])).toBe('1-3, 5, 8-10');
  });

  it('provides localized stamp presets, dates, and high-contrast inks', () => {
    expect(STAMP_PRESETS).toHaveLength(5);
    expect(NOTE_PRESETS).toHaveLength(7);
    expect(Object.keys(STAMP_INKS)).toContain('approved');

    const approved = STAMP_PRESETS.find((preset) => preset.id === 'approved')!;
    expect(stampPresetLabel(approved, 'en')).toBe('APPROVED');
    expect(stampPresetLabel(approved, 'de')).toBe('GEPRÜFT');
    expect(defaultStampDate(new Date(2026, 11, 12))).toBe('2026-12-12');

    const compact = stampDimensions('DRAFT', 14);
    const withSub = stampDimensions('CONFIDENTIAL', 14, '2026-12-12');
    expect(withSub.width).toBeGreaterThanOrEqual(compact.width);
    expect(withSub.height).toBeGreaterThan(compact.height);
  });

  it('computes, resolves, moves, and jumps form field tab order', () => {
    const a4 = { width: 595, height: 842 };
    const fields: FormField[] = [
      {
        name: 'topField',
        kind: 'text',
        value: '',
        options: [],
        readOnly: false,
        required: false,
        multiline: false,
        maxLength: null,
        fontSize: 12,
        widgets: [{ pageIndex: 0, rect: { x: 40, y: 760, width: 120, height: 20 }, annotIndex: 0, hidden: false }],
      },
      {
        name: 'bottomField',
        kind: 'text',
        value: '',
        options: [],
        readOnly: false,
        required: false,
        multiline: false,
        maxLength: null,
        fontSize: 12,
        widgets: [{ pageIndex: 0, rect: { x: 40, y: 660, width: 120, height: 20 }, annotIndex: 1, hidden: false }],
      },
    ];
    const order = [
      pageEntry(0, {
        fields: [
          {
            id: 'f-authored',
            kind: 'checkbox',
            name: 'agreeBox',
            options: [],
            rect: { x: 40, y: 580, width: 18, height: 18 },
          },
        ],
      }),
    ];

    expect(defaultTabOrder(fields, order, [a4])).toEqual(['topField', 'bottomField', 'agreeBox']);

    const custom = resolveTabOrder(['bottomField', 'staleField'], fields, order, [a4]);
    expect(custom).toEqual(['bottomField', 'topField', 'agreeBox']);

    const moved = moveFieldTabOrder(custom, 'topField', 'up');
    expect(moved).toEqual(['topField', 'bottomField', 'agreeBox']);

    const jumped = setFieldTabPosition(moved, 'agreeBox', 1);
    expect(jumped).toEqual(['agreeBox', 'topField', 'bottomField']);

    const widgets = pageFormWidgets(fields, 0, { x: 0, y: 0, ...a4 }, 0, undefined, ['bottomField', 'topField']);
    expect(widgets.map((w) => w.field.name)).toEqual(['bottomField', 'topField']);

    const items = buildTabOrderItems(jumped, fields, order);
    expect(items.map((item) => [item.position, item.name, item.source])).toEqual([
      [1, 'agreeBox', 'placed'],
      [2, 'topField', 'form'],
      [3, 'bottomField', 'form'],
    ]);
  });

  it('identifies PDF/A conformance targets', () => {
    expect(isPdfAMode('off')).toBe(false);
    expect(isPdfAMode('pdfa-1b')).toBe(true);
    expect(isPdfAMode('pdfa-2b')).toBe(true);
    expect(pdfaLevelLabel('pdfa-1b')).toBe('PDF/A-1b');
    expect(pdfaLevelLabel('pdfa-2b')).toBe('PDF/A-2b');
  });
});
