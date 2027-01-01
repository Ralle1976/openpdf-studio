// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { AA_BODY, contrastRatio } from '../../src/core/contrast';
import { resolveForm, typedChange } from '../../src/core/formCalc';
import { DocumentPanels } from '../../src/ui/DocumentPanels';
import { FormCheckPanel } from '../../src/ui/FormCheckPanel';
import { LocaleProvider } from '../../src/ui/locale';
import { initialState, reducer } from '../../src/state/reducer';
import { makeDocState } from '../state/fixture';

afterEach(() => {
  cleanup();
});

const WIDGET = { pageIndex: 1, rect: { x: 72, y: 100, width: 200, height: 20 }, annotIndex: 0, hidden: false };

function field(name: string, overrides: Partial<FormField> = {}): FormField {
  return {
    name,
    kind: 'text',
    value: '',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: null,
    widgets: [WIDGET],
    ...overrides,
  };
}

/** A form with a calculated field, one that refuses its value, one whose script is refused, two that read each other in a circle and a required one. */
function ruleForm() {
  const fields = [
    field('amount', { value: '10' }),
    field('count', { value: '4' }),
    field('total', { script: { calculate: 'AFSimple_Calculate("SUM", ["amount", "count"]);' } }),
    field('word', { script: { validate: 'if (event.value != "ok") { app.alert("Type ok."); event.rc = false; }' } }),
    field('mystery', { script: { calculate: 'event.value = eval("1");' } }),
    field('left', { script: { calculate: 'event.value = this.getField("right").value + 1;' } }),
    field('right', { script: { calculate: 'event.value = this.getField("left").value + 1;' } }),
    field('name', { required: true }),
  ];
  return { fields, form: resolveForm(fields, { word: 'nope' }) };
}

// A language the profile remembers is read only while the keeping is on (#149).
const keepingOn = () => true;

const tree = (children: ReactNode, locale = 'en') => (
  <LocaleProvider storage={{ getItem: () => locale, setItem: () => undefined }} languages={[]} keeping={keepingOn}>
    {children}
  </LocaleProvider>
);

/** Every entry of the list by the name of its field: the word of its kind and the hint of its rule. */
function entries(): Record<string, [string | null, string | null]> {
  return Object.fromEntries(
    screen.getAllByRole('listitem').map((item) => [
      item.querySelector('.formcheck__field')?.textContent,
      [item.querySelector('.formcheck__kind')?.textContent ?? null, item.querySelector('.formcheck__hint')?.textContent ?? null],
    ]),
  );
}

describe('the group of the form rules (AT-J08)', () => {
  it('AT-J08 lists every rule with the word of its kind and the sentence of its rule', () => {
    const { fields, form } = ruleForm();
    render(tree(<FormCheckPanel fields={fields} form={form} />));
    const group = screen.getByRole('region', { name: 'Form rules' });
    expect(entries()).toEqual({
      name: ['Empty', 'This field must be filled in.'],
      word: ['Invalid', 'The field refuses the value: "Type ok.".'],
      mystery: ['Not run', expect.stringMatching(/^The script of this field did not run: .+\.$/)],
      left: ['Circle', 'This field calculates in a circle with left, right.'],
      right: ['Circle', 'This field calculates in a circle with left, right.'],
    });
    expect(
      within(group).getByText('Calculated by the form and not to be typed into: total.'),
    ).toBeTruthy();
  });

  it('AT-J08 brings the field of a rule into view', () => {
    const { fields, form } = ruleForm();
    const onLocateField = vi.fn();
    render(tree(<FormCheckPanel fields={fields} form={form} onLocateField={onLocateField} />));
    fireEvent.click(screen.getByRole('button', { name: 'Locate word (p. 2)' }));
    expect(onLocateField).toHaveBeenCalledWith('word', 1);
    // Every entry offers its field.
    expect(screen.getAllByRole('button', { name: /^Locate / })).toHaveLength(5);
  });

  it('AT-J08 shows no group over a document without rules', () => {
    const fields = [field('plain')];
    render(tree(<FormCheckPanel fields={fields} form={resolveForm(fields, { plain: 'x' })} />));
    expect(screen.queryByText('Form rules')).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('AT-J08 shows a calculated field as text with its computed value, and takes no typing', () => {
    const { fields, form } = ruleForm();
    const onChange = vi.fn();
    // The page layer takes typing through the same gate.
    const gate = typedChange(form, onChange);
    gate('total', '999');
    expect(onChange).not.toHaveBeenCalled();
    gate('amount', '12');
    expect(onChange).toHaveBeenLastCalledWith('amount', '12');

    const doc = makeDocState({ formFields: fields, formValues: { word: 'nope' } });
    const state = reducer(initialState, { type: 'doc/open', doc });
    render(
      tree(
        <DocumentPanels
          state={state}
          doc={state.docs[state.activeDocId!]!}
          onFieldChange={onChange}
          onFieldReset={() => undefined}
          onRenameField={() => undefined}
          onFieldOptions={() => undefined}
          onRemoveField={() => undefined}
          onFlattenForms={() => undefined}
          onBatesConfig={() => undefined}
          onBatesEnabled={() => undefined}
          onBatesScope={() => undefined}
          onWatermarkConfig={() => undefined}
          onWatermarkEnabled={() => undefined}
          onMetadataChange={() => undefined}
          onStripMetadata={() => undefined}
          onRestoreMetadata={() => undefined}
          onOpenOutline={() => undefined}
        />,
      ),
    );
    // A field the form calculates is text, the way a read-only field is; its value is the computed one.
    expect(screen.queryByLabelText('total')).toBeNull();
    expect(screen.getByText('14')).toBeTruthy();
    // A field whose script did not run keeps taking typing.
    expect((screen.getByLabelText('mystery') as HTMLInputElement).disabled).toBe(false);
  });

  it('AT-J08 speaks German', () => {
    const { fields, form } = ruleForm();
    render(tree(<FormCheckPanel fields={fields} form={form} />, 'de'));
    expect(screen.getByRole('region', { name: 'Formularregeln' })).toBeTruthy();
    expect(entries()).toEqual({
      name: ['Leer', 'Dieses Feld muss ausgefüllt werden.'],
      word: ['Ungültig', 'Das Feld nimmt den Wert nicht an: „Type ok.“.'],
      mystery: ['Nicht gelaufen', expect.stringMatching(/^Das Skript dieses Feldes lief nicht: .+\.$/)],
      left: ['Zirkelschluss', 'Dieses Feld rechnet im Kreis mit left, right.'],
      right: ['Zirkelschluss', 'Dieses Feld rechnet im Kreis mit left, right.'],
    });
    expect(
      screen.getByText('Vom Formular berechnet und nicht einzugeben: total.'),
    ).toBeTruthy();
  });

  it('AT-J08 names in German why a script did not run, down to the word of a value', () => {
    const fields = [
      field('mystery', { script: { calculate: 'event.value = eval("1");' } }),
      field('endless', { script: { calculate: 'while (true) {}' } }),
      field('nothing', { script: { calculate: 'event.value = null.value;' } }),
    ];
    render(tree(<FormCheckPanel fields={fields} form={resolveForm(fields, {})} />, 'de'));
    expect(entries()).toEqual({
      mystery: [
        'Nicht gelaufen',
        'Das Skript dieses Feldes lief nicht: „eval“ ist weder deklariert noch ein Objekt, das die Sandbox anbietet.',
      ],
      endless: ['Nicht gelaufen', 'Das Skript dieses Feldes lief nicht: Der Lauf brauchte mehr als 50000 Schritte.'],
      nothing: ['Nicht gelaufen', 'Das Skript dieses Feldes lief nicht: null hat in der Sandbox kein Mitglied „value“.'],
    });
  });

  it('renders bounded hints in both English and German for oversized alerts and member failures (#52)', () => {
    const huge = 'z'.repeat(200_000);
    const fields = [
      field('hugeAlert', { script: { validate: 'app.alert(event.value); event.rc = false;' } }),
      field('hugeMember', { script: { validate: 'event.value = event.value.noSuchMember;' } }),
    ];
    const form = resolveForm(fields, { hugeAlert: huge, hugeMember: huge });

    render(tree(<FormCheckPanel fields={fields} form={form} />, 'de'));
    const deHints = entries();
    expect(deHints.hugeAlert![0]).toBe('Ungültig');
    expect(deHints.hugeAlert![1]!.length).toBeLessThan(1200);
    expect(deHints.hugeMember![0]).toBe('Nicht gelaufen');
    expect(deHints.hugeMember![1]!.length).toBeLessThan(1200);
  });

  it('AT-J08 writes the word of a kind and its hint in colours that stand AA on the card', () => {
    const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    const css = read('../../src/styles/panels/formcheck.css');
    const theme = read('../../src/styles/theme.css');
    const token = (name: string): string => {
      const found = theme.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
      if (!found) throw new Error(`The theme has no --${name} token.`);
      return found[1]!;
    };
    const card = css.match(/\.formcheck__item\s*\{[^}]*background:\s*var\(--([a-z0-9-]+)\)/);
    if (!card) throw new Error('The card names no surface.');
    const surface = token(card[1]!);
    for (const rule of ['.formcheck__kind', '.formcheck__hint']) {
      const colour = css.match(new RegExp(`\\${rule}\\s*\\{[^}]*color:\\s*var\\(--([a-z0-9-]+)\\)`));
      if (!colour) throw new Error(`${rule} names no colour.`);
      expect(contrastRatio(token(colour[1]!), surface), rule).toBeGreaterThanOrEqual(AA_BODY);
    }
  });
});
