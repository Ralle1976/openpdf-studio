// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import type { PageViewport } from 'pdfjs-dist';
import { afterEach, describe, expect, it } from 'vitest';

import type { FormField, FormWidget } from '../../src/core/acroform';
import type { PageBox } from '../../src/core/frame';
import type { PageEntry } from '../../src/core/types';
import { typedValues } from '../../src/core/typedValue';
import { PageOverlay } from '../../src/ui/PageOverlay';

afterEach(() => {
  cleanup();
});

/** An A4 sheet with its origin at zero, which is what pdf.js hands over. */
const BOX: PageBox = { x: 0, y: 0, width: 595, height: 842 };

/** A page of the source, as the file stores a rectangle: 72 pt in, 100 pt up. */
const WIDGET: FormWidget = {
  pageIndex: 0,
  rect: { x: 72, y: 100, width: 200, height: 20 },
  annotIndex: 0,
  hidden: false,
};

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
    fontSize: 10,
    widgets: [WIDGET],
    ...overrides,
  };
}

/**
 * The viewport pdf.js hands over for an unturned sheet at the given scale: the
 * place of the reader, where the y axis runs down from the top edge.
 */
function viewportAt(scale: number): PageViewport {
  return {
    scale,
    width: BOX.width * scale,
    height: BOX.height * scale,
    convertToViewportPoint: (x: number, y: number): number[] => [x * scale, (BOX.height - y) * scale],
  } as unknown as PageViewport;
}

/** The one page of a document, without ink of its own. */
const ENTRY: PageEntry = {
  id: 'page-0',
  sourceIndex: 0,
  rotation: 0,
  deleted: false,
  markups: [],
  burns: [],
};

function overlay(fields: FormField[], values: Record<string, string>, scale = 1) {
  return render(
    <PageOverlay
      entry={ENTRY}
      box={BOX}
      rotation={0}
      viewport={viewportAt(scale)}
      width={BOX.width * scale}
      height={BOX.height * scale}
      scale={scale}
      hits={[]}
      selectedBurnId={null}
      typed={typedValues(fields, values, 0)}
    />,
  );
}

describe('the page that shows what was typed', () => {
  it('AT-X71 writes the value the user typed into the box of its widget', () => {
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    const text = container.querySelector('.field--typed .field__value');
    expect(text?.textContent).toBe('Globex');

    // The value stands in the box: the widget is 72 pt from the left edge and
    // its top edge is 120 pt up, which is 722 pt down from the top of the sheet.
    const group = container.querySelector('.field--typed')!;
    expect(group.getAttribute('transform')).toBe('matrix(1 0 0 -1 72 742)');

    // Because userMatrix flips the y axis to point up in PDF user space, each
    // <text> element un-flips around its own baseline so letters stand upright.
    const y = Number(text?.getAttribute('y'));
    expect(text?.getAttribute('transform')).toBe(`translate(0, ${2 * y}) scale(1, -1)`);
  });

  it('AT-X71 writes nothing for a field the user did not change', () => {
    const { container } = overlay([field()], {});
    expect(container.querySelector('.field--typed')).toBeNull();
  });

  it('AT-X71 cuts the value off at its box', () => {
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    // A value longer than the box is cut by the clip path, not wrapped or let
    // out: the reader sees what a file of the export would show.
    const clip = container.querySelector('.field--typed clipPath rect');
    expect(clip?.getAttribute('width')).toBe('200');
    expect(clip?.getAttribute('height')).toBe('20');
    expect(container.querySelector('.field--typed [clip-path]')).not.toBeNull();
  });

  it('AT-X71 takes the look of the source out of the way of the typed value', () => {
    // The look the source drew still paints the value of the file inside the
    // box; without the paper under it the two values would stand on each other.
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    const paper = container.querySelector('.field--typed .field__paper');
    expect(paper?.getAttribute('width')).toBe('200');
    expect(paper?.getAttribute('height')).toBe('20');
    // The paper stands before the value, or it would be painted over it.
    const drawn = [...container.querySelectorAll('.field--typed .field__paper, .field--typed .field__value')];
    expect(drawn.map((node) => node.getAttribute('class'))).toEqual(['field__paper', 'field__value']);
  });

  it('AT-X88 paints the value on the background the box names', () => {
    const tinted = { ...WIDGET, tint: { r: 1, g: 0, b: 0 } };
    const { container } = overlay([field({ widgets: [tinted] })], { 'invoice.recipient': 'Globex' });
    const paper = container.querySelector('.field--typed .field__paper');
    expect(paper?.getAttribute('style')).toContain('rgb(255, 0, 0)');
  });

  it('AT-X88 washes with the accent where the box names no background', () => {
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    const paper = container.querySelector('.field--typed .field__paper');
    expect(paper?.getAttribute('style')).toBeNull();
  });

  it('AT-X99 paints the value in the colour the field names', () => {
    const { container } = overlay([field({ textColor: { r: 1, g: 0, b: 0 } })], {
      'invoice.recipient': 'Globex',
    });
    const value = container.querySelector('.field--typed .field__value');
    expect(value?.getAttribute('style')).toContain('rgb(255, 0, 0)');
  });

  it('AT-X99 leaves the ink of the interface where the field names no colour', () => {
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    const value = container.querySelector('.field--typed .field__value');
    expect(value?.getAttribute('style')).not.toContain('fill');
  });

  it('AT-X71 turns the value with the page', () => {
    const turned = render(
      <PageOverlay
        entry={ENTRY}
        box={BOX}
        rotation={90}
        viewport={
          {
            scale: 1,
            width: BOX.height,
            height: BOX.width,
            convertToViewportPoint: (x: number, y: number): number[] => [y, x],
          } as unknown as PageViewport
        }
        width={BOX.height}
        height={BOX.width}
        scale={1}
        hits={[]}
        selectedBurnId={null}
        typed={typedValues([field()], { 'invoice.recipient': 'Globex' }, 0)}
      />,
    );
    // A turned page puts the length of the box on the y axis and its height on
    // the x axis, so the value runs down the sheet the way the page stands.
    const matrix = turned.container.querySelector('.field--typed')!.getAttribute('transform')!;
    const [a, b] = matrix.replace('matrix(', '').split(' ').map(Number);
    expect(a).toBe(0);
    expect(b).toBe(1);
  });

  it('AT-X72 draws the check of a box the user ticked', () => {
    const box = field({ kind: 'checkbox', name: 'agree', value: 'Off', fontSize: null });
    const { container } = overlay([box], { agree: 'Yes' });
    expect(container.querySelector('.field--typed .field__check')).not.toBeNull();
    expect(container.querySelector('.field--typed .field__value')).toBeNull();
  });

  it('AT-X72 draws nothing for a box the user cleared', () => {
    const box = field({ kind: 'checkbox', name: 'agree', value: 'Yes', fontSize: null });
    const { container } = overlay([box], { agree: 'Off' });
    expect(container.querySelector('.field--typed')).toBeNull();
  });

  it('AT-X73 draws the dot inside the widget the option names', () => {
    const chosen = { ...WIDGET, rect: { x: 72, y: 100, width: 20, height: 20 }, onValue: 'first' };
    const other = { ...WIDGET, rect: { x: 72, y: 60, width: 20, height: 20 }, onValue: 'second' };
    const group = field({ kind: 'radio', name: 'plan', value: 'first', options: ['first', 'second'], fontSize: null, widgets: [chosen, other] });

    const { container } = overlay([group], { plan: 'second' });
    const typed = [...container.querySelectorAll('.field--typed')];
    expect(typed).toHaveLength(2);
    // The dot stands inside the box of the widget the option names.
    const dot = typed[1]!.querySelector('.field__dot');
    expect(dot).not.toBeNull();
    expect(dot?.getAttribute('cx')).toBe('10');
    expect(dot?.getAttribute('cy')).toBe('10');
    expect(dot?.getAttribute('r')).toBe(String(20 * 0.28));
    // The widget the file chose carries the paper and no dot of its own.
    expect(typed[0]!.querySelector('.field__dot')).toBeNull();
    expect(typed[0]!.querySelector('.field__paper')).not.toBeNull();
  });

  it('AT-X73 covers the dot of the file where the choice was taken back', () => {
    const chosen = { ...WIDGET, rect: { x: 72, y: 100, width: 20, height: 20 }, onValue: 'first' };
    const group = field({ kind: 'radio', name: 'plan', value: 'first', options: ['first'], fontSize: null, widgets: [chosen] });

    const { container } = overlay([group], { plan: '' });
    const typed = container.querySelector('.field--typed')!;
    expect(typed.querySelector('.field__paper')).not.toBeNull();
    expect(typed.querySelector('.field__dot')).toBeNull();
  });

  it('AT-X73 draws nothing where the look of the source names no on value', () => {
    const plain = { ...WIDGET, rect: { x: 72, y: 100, width: 20, height: 20 } };
    const group = field({ kind: 'radio', name: 'plan', value: 'first', options: ['first'], fontSize: null, widgets: [plain] });

    const { container } = overlay([group], { plan: 'second' });
    expect(container.querySelector('.field--typed')).toBeNull();
  });

  it('AT-X74 writes the value with the family of the face the field names', () => {
    const { container } = overlay([field({ font: 'Times-Roman' })], { 'invoice.recipient': 'Globex' });
    const text = container.querySelector('.field--typed .field__value') as SVGTextElement | null;
    expect(text?.getAttribute('style')).toContain('serif');
  });

  it('AT-X74 draws the sans of the standard fonts for a field that names no face', () => {
    const { container } = overlay([field()], { 'invoice.recipient': 'Globex' });
    const text = container.querySelector('.field--typed .field__value') as SVGTextElement | null;
    expect(text?.getAttribute('style')).toContain('Helvetica');
  });

  it('AT-X75 wraps the lines the width of the box makes', () => {
    // A long line runs past its box, and the page breaks it where the width
    // ends: more than one line stands in the box, the words of the value are
    // all still there, and the baselines step down by the line height.
    const tall = { ...WIDGET, rect: { x: 72, y: 100, width: 200, height: 60 } };
    const wrap = field({ multiline: true, fontSize: 10, widgets: [tall] });
    const value = Array.from({ length: 20 }, () => 'word').join(' ');
    const { container } = overlay([wrap], { 'invoice.recipient': value });
    const lines = [...container.querySelectorAll('.field--typed .field__value')];
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((line) => line.textContent).join(' ')).toBe(value);
    const step = Number(lines[1]?.getAttribute('y')) - Number(lines[0]?.getAttribute('y'));
    expect(step).toBeLessThan(0);
  });

  it('AT-X76 sinks the size of a field that names none until the block fits', () => {
    // A sixty-letter word in a box of 100 pt does not stand at the size the
    // box asks of nobody: the size sinks under it, and the block of lines it
    // leaves fits the box where the asked size filled it past the edge.
    const tall = { ...WIDGET, rect: { x: 72, y: 100, width: 200, height: 100 } };
    const wrap = field({ multiline: true, fontSize: null, widgets: [tall] });
    const { container } = overlay([wrap], { 'invoice.recipient': 'a'.repeat(60) });
    const lines = [...container.querySelectorAll('.field--typed .field__value')];
    const size = Number(lines[0]?.getAttribute('font-size'));
    expect(size).toBeGreaterThan(3);
    expect(size).toBeLessThan(55);
  });

  it('AT-X77 washes the paper of the workbench under a ticked box', () => {
    const box = field({ kind: 'checkbox', name: 'agree', value: 'Off', fontSize: null });
    const { container } = overlay([box], { agree: 'Yes' });
    const drawn = [
      ...container.querySelectorAll('.field--typed .field__paper, .field--typed .field__check'),
    ];
    expect(drawn.map((node) => node.getAttribute('class'))).toEqual(['field__paper', 'field__check']);
  });

  it('AT-X77 washes the paper under the dot of the widget the choice names', () => {
    const chosen = { ...WIDGET, rect: { x: 72, y: 100, width: 20, height: 20 }, onValue: 'second' };
    const group = field({
      kind: 'radio',
      name: 'plan',
      value: 'first',
      options: ['first', 'second'],
      fontSize: null,
      widgets: [chosen],
    });
    const { container } = overlay([group], { plan: 'second' });
    const drawn = [
      ...container.querySelectorAll('.field--typed .field__paper, .field--typed .field__dot'),
    ];
    expect(drawn.map((node) => node.getAttribute('class'))).toEqual(['field__paper', 'field__dot']);
  });
});
