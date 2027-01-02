/**
 * What a form of a third party hands over as script, and what the resolver
 * reads of it (#164).
 *
 * A form may carry a script on every field. The parse is remembered by the
 * text of the script, so a shared script is read once and a form read again
 * parses nothing again; and the parse is bounded where the run is, so a form
 * of more script than the budget reads ends in a field that does not run -
 * said by name - and not in a freeze.
 */
import { describe, expect, it, vi } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { resolveForm } from '../../src/core/formCalc';
import { FORM_PARSE_BUDGET } from '../../src/core/formParse';
import { MAX_SCRIPT_LENGTH } from '../../src/core/formScriptLex';
import { parseScript } from '../../src/core/formScriptParse';
import * as scriptParse from '../../src/core/formScriptParse';

// The parser is counted where the resolver imports it: what was parsed, and how often.
vi.mock('../../src/core/formScriptParse', async (load) => {
  const actual = await load<typeof scriptParse>();
  return { ...actual, parseScript: vi.fn(actual.parseScript) };
});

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
    widgets: [],
    ...overrides,
  };
}

const calculating = (name: string, calculate: string): FormField =>
  field(name, { script: { calculate } });

/** A script of `signs` signs that parses and runs in a few steps: one long string, and nothing done with it. */
function longScript(id: string, signs: number): string {
  const head = `var ${id} = "`;
  const tail = '";\nevent.value = "done";';
  return head + 'x'.repeat(signs - head.length - tail.length) + tail;
}

const parses = (): number => vi.mocked(parseScript).mock.calls.length;

describe('the parse of the scripts of a form (AT-J11)', () => {
  it('AT-J11 parses a script once, however many fields share it and however often the form is read', () => {
    const shared = longScript('shared', 40_000);
    const fields = Array.from({ length: 40 }, (_, index) => calculating(`f${index}`, shared));

    vi.mocked(parseScript).mockClear();
    // Forty fields of it are longer than the budget of the parse, and nothing is said: the script was parsed once.
    const resolved = resolveForm(fields, {});
    expect(resolved.issues).toEqual([]);
    expect(resolved.calculated.size).toBe(40);
    expect(parses()).toBe(1);

    // The export reads the form again: a new list of fields, the same scripts, nothing parsed again.
    expect(resolveForm([...fields], {}).issues).toEqual([]);
    expect(parses()).toBe(1);
  });

  it('AT-J11 parses no script beyond the budget of the parse, and says of each field that it does not run', () => {
    const fields = Array.from({ length: 20 }, (_, index) => calculating(`f${index}`, longScript(`v${index}`, 65_000)));
    const resolved = resolveForm(fields, {});

    // What the budget takes, in the order of the form.
    let left = FORM_PARSE_BUDGET;
    const read: string[] = [];
    for (const field of fields) {
      const length = field.script!.calculate!.length;
      if (length > left) break;
      left -= length;
      read.push(field.name);
    }
    expect(read.length).toBeGreaterThanOrEqual(15);
    expect(read.length).toBeLessThan(fields.length);

    expect([...resolved.calculated]).toEqual(read);
    const notRun = resolved.issues.filter((issue) => issue.kind === 'not run');
    expect(notRun.map((issue) => issue.field)).toEqual(
      fields.slice(read.length).map((field) => field.name),
    );
    expect(notRun[0]!.detail).toBe(`the scripts of the form are longer than ${FORM_PARSE_BUDGET} signs`);
  });

  it('AT-J11 takes the budget of the parse once per form: a second asking with other values parses nothing and runs the same fields', () => {
    // Thirty-three scripts fit the budget, and the parse remembers thirty-two.
    const fields = Array.from({ length: 40 }, (_, index) => calculating(`w${index}`, longScript(`w${index}`, 30_000)));

    vi.mocked(parseScript).mockClear();
    expect(resolveForm(fields, {}).calculated.size).toBe(33);
    expect(parses()).toBe(33);

    // A typed value asks for a new run. Parsed again, a script the memory no
    // longer holds would take the budget a second time, and the form would
    // run other fields than before.
    expect(resolveForm(fields, { w0: 'typed' }).calculated.size).toBe(33);
    expect(parses()).toBe(33);
  });

  it('AT-J11 remembers a script the sandbox refuses, and refuses it for every field that shares it', () => {
    const tooLong = 'x'.repeat(MAX_SCRIPT_LENGTH + 1);
    const fields = Array.from({ length: 100 }, (_, index) => calculating(`g${index}`, tooLong));

    vi.mocked(parseScript).mockClear();
    const resolved = resolveForm(fields, {});
    expect(resolved.issues).toHaveLength(100);
    expect(
      resolved.issues.every(
        (issue) => issue.kind === 'not run' && issue.detail === `the script is longer than ${MAX_SCRIPT_LENGTH} signs`,
      ),
    ).toBe(true);
    expect(parses()).toBe(1);
  });
});
