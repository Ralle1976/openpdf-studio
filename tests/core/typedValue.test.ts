import { describe, expect, it } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { typedValues } from '../../src/core/typedValue';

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
    widgets: [{ pageIndex: 1, rect: { x: 72, y: 700, width: 200, height: 20 }, annotIndex: 0, hidden: false }],
    ...overrides,
  };
}

describe('the value a page shows', () => {
  it('AT-X71 shows the value the user typed in the box of its widget', () => {
    const written = typedValues([field()], { 'invoice.recipient': 'Globex' }, 1);
    expect(written).toHaveLength(1);
    expect(written[0]!.value).toBe('Globex');
    expect(written[0]!.widget.rect).toEqual({ x: 72, y: 700, width: 200, height: 20 });
  });

  it('AT-X71 leaves a field the user did not change to the look of the source', () => {
    // The look the source drew already carries the value of the file: a page
    // that wrote it again would stand the value twice.
    expect(typedValues([field()], {}, 1)).toEqual([]);
    expect(typedValues([field()], { 'invoice.recipient': 'ACME' }, 1)).toEqual([]);
  });

  it('AT-X71 writes a value only on the page its widget stands on', () => {
    expect(typedValues([field()], { 'invoice.recipient': 'Globex' }, 0)).toEqual([]);
    expect(typedValues([field()], { 'invoice.recipient': 'Globex' }, 1)).toHaveLength(1);
  });

  it('AT-X71 writes nothing into a widget the document hides', () => {
    const hidden = field({
      widgets: [{ pageIndex: 1, rect: { x: 72, y: 700, width: 200, height: 20 }, annotIndex: 0, hidden: true }],
    });
    expect(typedValues([hidden], { 'invoice.recipient': 'Globex' }, 1)).toEqual([]);
  });

  it('AT-X71 writes the value of every kind a user types into', () => {
    const kinds: FormField['kind'][] = ['text', 'checkbox', 'dropdown', 'optionlist'];
    for (const kind of kinds) {
      const typed = field({ kind, name: `field-${kind}` });
      expect(typedValues([typed], { [`field-${kind}`]: 'Off' }, 1), kind).toHaveLength(1);
    }
  });

  it('AT-X71 writes nothing for a signature or a button', () => {
    // A signature is drawn by hand and a button carries no value a user types:
    // neither carries a value a reader writes as text.
    for (const kind of ['signature', 'button'] as const) {
      const typed = field({ kind });
      expect(typedValues([typed], { 'invoice.recipient': 'Globex' }, 1), kind).toEqual([]);
    }
  });

  it('AT-X73 writes the dot of a radio group into the widget the option names', () => {
    // Every widget of the group stands for one option, named by the on value
    // the widget reads out of its /AP: only the chosen widget carries a value.
    const chosen = { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: false, onValue: 'first' };
    const other = { pageIndex: 1, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false, onValue: 'second' };
    const group = field({ kind: 'radio', value: 'first', options: ['first', 'second'], widgets: [chosen, other] });

    const written = typedValues([group], { 'invoice.recipient': 'second' }, 1);
    expect(written).toHaveLength(2);
    // The widget the file chose keeps its dot painted by the look of the
    // source: it carries the paper that takes that look out of the way.
    expect(written[0]).toEqual({ field: group, widget: chosen, value: '' });
    expect(written[1]).toEqual({ field: group, widget: other, value: 'second' });
  });

  it('AT-X73 writes nothing for the widgets the choice does not touch', () => {
    const first = { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: false, onValue: 'first' };
    const second = { pageIndex: 1, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false, onValue: 'second' };
    const third = { pageIndex: 1, rect: { x: 72, y: 620, width: 20, height: 20 }, annotIndex: 2, hidden: false, onValue: 'third' };
    const group = field({ kind: 'radio', value: 'first', options: ['first', 'second', 'third'], widgets: [first, second, third] });

    const written = typedValues([group], { 'invoice.recipient': 'second' }, 1);
    expect(written).toHaveLength(2);
    expect(written.map((entry) => entry.widget)).toEqual([first, second]);
  });

  it('AT-X73 shows a radio group the document hides like every other field', () => {
    const hidden = { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: true, onValue: 'first' };
    const shown = { pageIndex: 1, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false, onValue: 'second' };
    const group = field({ kind: 'radio', value: 'first', options: ['first', 'second'], widgets: [hidden, shown] });

    const written = typedValues([group], { 'invoice.recipient': 'second' }, 1);
    expect(written).toEqual([{ field: group, widget: shown, value: 'second' }]);
  });

  it('AT-X73 leaves a radio group without on values to the look of the source', () => {
    // A widget whose /AP names no on state cannot be told apart from its
    // neighbours: nothing is written, and the look of the source keeps what it
    // painted.
    const widgets = [
      { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: false },
      { pageIndex: 1, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false },
    ];
    const group = field({ kind: 'radio', widgets });
    expect(typedValues([group], { 'invoice.recipient': 'second' }, 1)).toEqual([]);
  });

  it('AT-X73 draws the dot on the page the widget of the option stands on', () => {
    const chosen = { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: false, onValue: 'first' };
    const other = { pageIndex: 2, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false, onValue: 'second' };
    const group = field({ kind: 'radio', value: 'first', options: ['first', 'second'], widgets: [chosen, other] });

    expect(typedValues([group], { 'invoice.recipient': 'second' }, 1)).toEqual([
      { field: group, widget: chosen, value: '' },
    ]);
    expect(typedValues([group], { 'invoice.recipient': 'second' }, 2)).toEqual([
      { field: group, widget: other, value: 'second' },
    ]);
  });

  it('AT-X73 takes a cleared radio group back to the dot the file chose', () => {
    // A value of none means the user took the choice back: the dot of the file
    // is covered again and no new dot stands anywhere.
    const chosen = { pageIndex: 1, rect: { x: 72, y: 700, width: 20, height: 20 }, annotIndex: 0, hidden: false, onValue: 'first' };
    const other = { pageIndex: 1, rect: { x: 72, y: 660, width: 20, height: 20 }, annotIndex: 1, hidden: false, onValue: 'second' };
    const group = field({ kind: 'radio', value: 'first', options: ['first', 'second'], widgets: [chosen, other] });

    const written = typedValues([group], { 'invoice.recipient': '' }, 1);
    expect(written).toEqual([{ field: group, widget: chosen, value: '' }]);
  });

  it('AT-X71 writes a field that stands on a page twice into both of them', () => {
    const twice = field({
      widgets: [
        { pageIndex: 1, rect: { x: 72, y: 700, width: 200, height: 20 }, annotIndex: 0, hidden: false },
        { pageIndex: 1, rect: { x: 72, y: 600, width: 200, height: 20 }, annotIndex: 1, hidden: false },
      ],
    });
    expect(typedValues([twice], { 'invoice.recipient': 'Globex' }, 1)).toHaveLength(2);
  });

  it('ignores inherited Object.prototype properties for fields named toString or constructor (#99)', () => {
    for (const protoName of ['toString', 'constructor', 'valueOf', '__proto__']) {
      const checkbox = field({ name: protoName, kind: 'checkbox', value: 'Yes' });
      const text = field({ name: protoName, kind: 'text', value: 'initial' });
      expect(typedValues([checkbox], {}, 1)).toEqual([]);
      expect(typedValues([text], {}, 1)).toEqual([]);

      const cleared = typedValues([checkbox], { [protoName]: 'Off' }, 1);
      expect(cleared).toHaveLength(1);
      expect(cleared[0]!.value).toBe('Off');
    }
  });
});
