import { describe, expect, it } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import type { PageBox } from '../../src/core/frame';
import {
  firstVisiblePageIndex,
  pageFormWidgets,
  radioInputGroupName,
  widgetCleared,
} from '../../src/core/formLayout';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function makeField(overrides: Partial<FormField>): FormField {
  return {
    name: 'field',
    kind: 'text',
    value: '',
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

describe('the layout of interactive form widgets on a page', () => {
  it('AT-I32 orders widgets in displayed reading order and excludes non-fillable ones', () => {
    const fields: FormField[] = [
      // Lower row right
      makeField({
        name: 'bottom.right',
        widgets: [{ pageIndex: 0, rect: { x: 300, y: 500, width: 120, height: 20 }, annotIndex: 0, hidden: false }],
      }),
      // Top row right (slightly higher by 2 pt — still same horizontal row band as top.left)
      makeField({
        name: 'top.right',
        widgets: [{ pageIndex: 0, rect: { x: 280, y: 702, width: 120, height: 20 }, annotIndex: 1, hidden: false }],
      }),
      // Top row left
      makeField({
        name: 'top.left',
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 700, width: 140, height: 20 }, annotIndex: 2, hidden: false }],
      }),
      // Lower row left
      makeField({
        name: 'bottom.left',
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 500, width: 120, height: 20 }, annotIndex: 3, hidden: false }],
      }),
      // Excluded kinds/states
      makeField({
        name: 'locked',
        readOnly: true,
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 760, width: 120, height: 20 }, annotIndex: 4, hidden: false }],
      }),
      makeField({
        name: 'secret',
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 740, width: 120, height: 20 }, annotIndex: 5, hidden: true }],
      }),
      makeField({
        name: 'sign',
        kind: 'signature',
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 300, width: 160, height: 40 }, annotIndex: 6, hidden: false }],
      }),
      makeField({
        name: 'submit',
        kind: 'button',
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 200, width: 80, height: 24 }, annotIndex: 7, hidden: false }],
      }),
      makeField({
        name: 'unnamed.radio',
        kind: 'radio',
        options: ['a'],
        widgets: [{ pageIndex: 0, rect: { x: 60, y: 250, width: 18, height: 18 }, annotIndex: 8, hidden: false }],
      }),
      makeField({
        name: 'other.page',
        widgets: [{ pageIndex: 1, rect: { x: 60, y: 700, width: 120, height: 20 }, annotIndex: 0, hidden: false }],
      }),
    ];

    const ordered = pageFormWidgets(fields, 0, A4, 0);
    expect(ordered.map((item) => item.field.name)).toEqual([
      'top.left',
      'top.right',
      'bottom.left',
      'bottom.right',
    ]);
  });

  it('AT-I32 reorders widgets when the page is rotated 90 degrees and respects crop boxes', () => {
    const fields: FormField[] = [
      // At 90 CW, user x becomes displayed top-to-bottom (smaller x sits higher on rotated sheet)
      makeField({
        name: 'right.in.source',
        widgets: [{ pageIndex: 0, rect: { x: 400, y: 200, width: 80, height: 20 }, annotIndex: 0, hidden: false }],
      }),
      makeField({
        name: 'left.in.source',
        widgets: [{ pageIndex: 0, rect: { x: 100, y: 200, width: 80, height: 20 }, annotIndex: 1, hidden: false }],
      }),
      makeField({
        name: 'outside.crop',
        widgets: [{ pageIndex: 0, rect: { x: 520, y: 200, width: 40, height: 20 }, annotIndex: 2, hidden: false }],
      }),
    ];

    const crop = { x: 50, y: 50, width: 450, height: 700 };
    const rotated = pageFormWidgets(fields, 0, A4, 90, crop);
    expect(rotated.map((item) => item.field.name)).toEqual(['left.in.source', 'right.in.source']);
  });

  it('AT-I33 identifies cleared source checkboxes and first visible page indexes', () => {
    const checked = makeField({
      name: 'agree',
      kind: 'checkbox',
      value: 'Yes',
      widgets: [
        { pageIndex: 0, rect: { x: 10, y: 10, width: 18, height: 18 }, annotIndex: 0, hidden: true },
        { pageIndex: 2, rect: { x: 10, y: 10, width: 18, height: 18 }, annotIndex: 0, hidden: false },
      ],
    });

    expect(widgetCleared(checked, {})).toBe(false);
    expect(widgetCleared(checked, { agree: 'Yes' })).toBe(false);
    expect(widgetCleared(checked, { agree: 'Off' })).toBe(true);
    expect(firstVisiblePageIndex(checked)).toBe(2);
    expect(radioInputGroupName('slot-3', 'plan')).toBe('sheet-radio-slot-3-plan');
  });

  it('ignores inherited Object.prototype properties in widgetCleared (#99)', () => {
    for (const protoName of ['toString', 'constructor', 'valueOf', '__proto__']) {
      const box = makeField({
        name: protoName,
        kind: 'checkbox',
        value: 'Yes',
        widgets: [{ pageIndex: 0, rect: { x: 10, y: 10, width: 18, height: 18 }, annotIndex: 0, hidden: false }],
      });
      expect(widgetCleared(box, {})).toBe(false);
      expect(widgetCleared(box, { [protoName]: 'Off' })).toBe(true);
      expect(widgetCleared(box, { [protoName]: 'Yes' })).toBe(false);
    }
  });
});
