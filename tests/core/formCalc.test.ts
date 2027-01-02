import { describe, expect, it, vi } from 'vitest';

import type { FormField, FormScripts } from '../../src/core/acroform';
import { FORM_STEP_BUDGET, FORM_TIME_BUDGET_MS, resolveForm } from '../../src/core/formCalc';
import type { FormIssue } from '../../src/core/formCalc';
import { MAX_ISSUE_DETAIL_LENGTH } from '../../src/core/formScriptLex';
import { createScriptBudget } from '../../src/core/formScriptRun';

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

const calculating = (name: string, calculate: string, script: Partial<FormScripts> = {}): FormField =>
  field(name, { script: { calculate, ...script } });

const issuesOf = (issues: readonly FormIssue[]): Record<string, FormIssue> =>
  Object.fromEntries(issues.map((issue) => [issue.field, issue]));

describe('AT-J05 the calculations run in an order, and what has no order is named', () => {
  it('a field comes after every field it reads, whatever the order of the form and without a named order', () => {
    const fields = [
      calculating('tax', 'event.value = this.getField("net").value * 0.25;'),
      calculating('gross', 'event.value = this.getField("tax").value + this.getField("net").value;'),
      calculating('net', 'AFSimple_Calculate("SUM", ["a", "b"]);'),
      field('a', { value: '10' }),
      field('b', { value: '6' }),
    ];
    const resolved = resolveForm(fields, {});

    expect(resolved.values).toEqual({ net: '16', tax: '4', gross: '20' });
    expect(resolved.calculated).toEqual(new Set(['net', 'tax', 'gross']));
    expect(resolved.issues).toEqual([]);
    expect(resolved.hasRules).toBe(true);
  });

  it('a typed value flows into the fields that read it, and a formatted field is read as its number', () => {
    const fields = [
      field('a'),
      field('b'),
      calculating('net', 'AFSimple_Calculate("SUM", ["a", "b"]);', {
        format: 'AFNumber_Format(2, 0, 0, 0, "EUR", false);',
      }),
      calculating('tax', 'event.value = this.getField("net").value * 0.25;'),
    ];
    const resolved = resolveForm(fields, { a: '1000', b: '250.5' });

    expect(resolved.values).toEqual({ a: '1000', b: '250.5', net: '1,250.50 EUR', tax: '312.625' });
    expect(resolveForm(fields, { a: '1', b: '2' }).values.net).toBe('3.00 EUR');
  });

  it('the order of /CO stands before the order of the form, and a field that still moves is named unsettled', () => {
    // The name of the field is put together while the script runs: the order cannot see that q reads p.
    const readingByName = 'var n = "p"; event.value = this.getField(n).value + 1;';
    const fields = [
      calculating('p', 'event.value = 5;', { order: 1 }),
      calculating('q', readingByName, { order: 0 }),
    ];
    const byOrder = resolveForm(fields, {});
    expect(issuesOf(byOrder.issues).q).toEqual({ field: 'q', kind: 'unsettled', detail: '' });
    expect(byOrder.values).toEqual({ p: '5' });
    expect(byOrder.calculated).toEqual(new Set(['p']));

    const inFormOrder = [calculating('p', 'event.value = 5;'), calculating('q', readingByName)];
    expect(resolveForm(inFormOrder, {}).values).toEqual({ p: '5', q: '6' });
  });

  it('a circle is named with its members and none of them is calculated; a field that reads it is named too', () => {
    const fields = [
      calculating('a', 'event.value = this.getField("b").value + 1;'),
      calculating('b', 'event.value = this.getField("a").value + 1;'),
      calculating('c', 'event.value = this.getField("a").value * 2;'),
      calculating('d', 'event.value = 4;'),
      calculating('e', 'event.value = this.getField("e").value + 1;'),
    ];
    const resolved = resolveForm(fields, { a: 'kept' });
    const issues = issuesOf(resolved.issues);

    expect(issues.a).toEqual({ field: 'a', kind: 'circle', detail: 'a, b' });
    expect(issues.b).toEqual({ field: 'b', kind: 'circle', detail: 'a, b' });
    expect(issues.e).toEqual({ field: 'e', kind: 'circle', detail: 'e' });
    expect(issues.c).toMatchObject({ field: 'c', kind: 'not run', detail: 'it reads the circle of a, b' });
    expect(resolved.values).toEqual({ a: 'kept', d: '4' });
    expect(resolved.calculated).toEqual(new Set(['d']));
  });

  it('a script that fails or is refused keeps the value of its field and is named', () => {
    const fields = [
      field('a', { value: 'kept by the file' }),
      calculating('x', 'event.value = "half"; event.value = this.getField("nowhere").value;'),
      calculating('y', 'event.value = eval("1");'),
      calculating('z', 'while (true) {}'),
      calculating('ok', 'AFSimple_Calculate("PRD", ["a", "a"]);', { order: 0 }),
    ];
    const resolved = resolveForm(fields, { x: 'typed before', y: 'typed before' });
    const issues = issuesOf(resolved.issues);

    expect(issues.x).toMatchObject({ kind: 'not run' });
    expect(issues.x!.detail).toContain('null has no member "value"');
    expect(issues.y).toMatchObject({ kind: 'not run' });
    expect(issues.z!.detail).toContain('50000');
    expect(resolved.values).toEqual({ ok: '1', x: 'typed before', y: 'typed before' });
    expect(resolved.calculated).toEqual(new Set(['ok']));
  });

  it('a script that reads a field only under a condition still waits for it', () => {
    const fields = [
      calculating('twice', 'if (this.getField("a").value !== "") { event.value = this.getField("b").value * 2; } else { event.value = 0; }'),
      field('a', { value: '' }),
      field('b', { value: '21' }),
    ];
    expect(resolveForm(fields, { a: 'x' }).values.twice).toBe('42');
    expect(resolveForm(fields, {}).values.twice).toBe('0');
  });
});

describe('AT-J06 the rules of a form say what is missing and what is refused', () => {
  const validating = (name: string, validate: string): FormField => field(name, { script: { validate } });

  it('a required field without a value is listed, and one with a value is not', () => {
    const fields = [field('name', { required: true }), field('city', { required: true }), field('note')];
    const resolved = resolveForm(fields, { city: 'Berlin' });

    expect(resolved.issues).toEqual([{ field: 'name', kind: 'empty', detail: '' }]);
    expect(resolved.calculated.size).toBe(0);
  });

  it('a validation that sets event.rc to false carries the text of its alert as the hint', () => {
    const fields = [
      validating('word', 'if (event.value != "ok") { app.alert("Type ok."); event.rc = false; }'),
    ];
    const refused = resolveForm(fields, { word: 'nope' });
    expect(refused.issues).toEqual([{ field: 'word', kind: 'invalid', detail: 'Type ok.' }]);
    expect(resolveForm(fields, { word: 'ok' }).issues).toEqual([]);
  });

  it('AFRange_Validate names the range of the field as its hint', () => {
    const fields = [validating('age', 'AFRange_Validate(true, 0, true, 120);')];
    expect(resolveForm(fields, { age: '130' }).issues).toEqual([
      { field: 'age', kind: 'invalid', detail: '', range: { greaterThan: null, lessThan: 120 } },
    ]);
    expect(resolveForm(fields, { age: '30' }).issues).toEqual([]);
  });

  it('a calculated field and a read-only field are not validated', () => {
    const fields = [
      validating('total', 'AFRange_Validate(true, 0, true, 10);'),
      validating('fixed', 'AFRange_Validate(true, 0, true, 10);'),
    ];
    fields[0]!.script = { calculate: 'event.value = 99;', validate: fields[0]!.script!.validate };
    fields[1]!.readOnly = true;
    const resolved = resolveForm(fields, { fixed: '99' });

    expect(resolved.issues).toEqual([]);
    expect(resolved.values).toEqual({ fixed: '99', total: '99' });
  });

  it('a form without rules has none, and the result is remembered for the same values', () => {
    const fields = [field('plain')];
    const resolved = resolveForm(fields, { plain: 'x' });
    expect(resolved.hasRules).toBe(false);
    expect(resolveForm(fields, { plain: 'x' })).not.toBe(resolved);
    const values = { plain: 'x' };
    expect(resolveForm(fields, values)).toBe(resolveForm(fields, values));
  });
});

describe('sandbox resilience: ReDoS, document budgets, wall-clock deadline and output caps (#51, #52)', () => {
  it('resolves a field with a 160,000-character adversarial value in bounded steps and linear time (#51)', () => {
    const evil = `.${'x'.repeat(160_000)}1`;
    const fields = [calculating('target', 'event.value = 1;')];
    const budget = createScriptBudget(FORM_STEP_BUDGET, FORM_TIME_BUDGET_MS * 4);
    const start = performance.now();
    const resolved = resolveForm(fields, { target: evil }, { budget });
    const elapsed = performance.now() - start;

    expect(resolved.values.target).toBe('1');
    expect(resolved.issues).toEqual([]);
    expect(budget.timedOut).toBe(false);
    expect(budget.steps).toBeLessThan(1_000);
    expect(elapsed).toBeLessThan(1_000);
  });

  it('bounds total steps across a document with many budget-burning fields (#52)', () => {
    const fields = Array.from({ length: 200 }, (_, i) => calculating(`f${i}`, 'while (true) {}'));
    const budget = createScriptBudget(FORM_STEP_BUDGET, FORM_TIME_BUDGET_MS * 8);
    const start = performance.now();
    const resolved = resolveForm(fields, {}, { budget });
    const elapsed = performance.now() - start;

    expect(budget.steps).toBeLessThanOrEqual(FORM_STEP_BUDGET);
    expect(resolved.issues).toHaveLength(200);
    expect(resolved.issues.every((issue) => issue.kind === 'not run')).toBe(true);
    expect(resolved.issues.some((issue) => issue.detail.includes(String(FORM_STEP_BUDGET)))).toBe(true);
    expect(elapsed).toBeLessThan(2_000);
  });

  it('stops remaining rules when the wall-clock deadline expires and reports them as not run (#52)', () => {
    let clock = 0;
    const fakeNow = () => {
      clock += 30;
      return clock;
    };
    const fields = Array.from({ length: 40 }, (_, i) =>
      calculating(`slow${i}`, 'var s = 0; for (var j = 0; j < 2000; j++) { s += j; } event.value = s;'),
    );
    const resolved = resolveForm(fields, {}, {
      stepBudget: 10_000_000,
      timeBudgetMs: 100,
      now: fakeNow,
    });

    const timedOut = resolved.issues.filter(
      (issue) => issue.kind === 'not run' && issue.detail.includes('100 ms'),
    );
    expect(timedOut.length).toBeGreaterThan(0);
    expect(resolved.calculated.size).toBeLessThan(fields.length);
  });

  it('AT-J10 keeps a resolution that ran out of time, and runs again when the user changes a value', () => {
    const fields = [calculating('sum', 'event.value = 21 + 21;')];
    const values = {};

    let calls = 0;
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => {
      calls += 1;
      // First call sets deadline = 0 + 250; second call jumps past the deadline to simulate a GC pause.
      if (calls === 1) return 0;
      if (calls === 2) return FORM_TIME_BUDGET_MS + 50;
      return 1_000;
    });

    try {
      const timedOut = resolveForm(fields, values);
      expect(timedOut.issues).toHaveLength(1);
      expect(timedOut.issues[0]!.kind).toBe('not run');
      expect(timedOut.issues[0]!.detail).toContain(`${FORM_TIME_BUDGET_MS} ms`);
      const asked = calls;

      // The page and the panel ask for the same values on every render: the
      // kept answer comes back, and the clock is not asked again.
      expect(resolveForm(fields, values)).toBe(timedOut);
      expect(calls).toBe(asked);

      // A value changed by hand is a new run, and the clock has come to rest by then.
      const changed = {};
      const recovered = resolveForm(fields, changed);
      expect(recovered.issues).toEqual([]);
      expect(recovered.values.sum).toBe('42');
      expect(resolveForm(fields, changed)).toBe(recovered);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('AT-J10 pays a calculation that runs out of time once, however many renders ask for it', () => {
    // Every round parses a string of 640,000 signs as a number, and never ends.
    const hostile = `var s = "${'1'.repeat(40_000)}";s = s + s;s = s + s;s = s + s;s = s + s;for (;;) { parseInt(s); }`;
    const fields = [calculating('stuck', hostile)];
    const values = {};

    const start = performance.now();
    resolveForm(fields, values);
    resolveForm(fields, values);
    resolveForm(fields, values);
    const elapsed = performance.now() - start;

    // Three renders, one wait: with every render paying, the three would take three times the budget.
    expect(elapsed).toBeLessThan(2 * FORM_TIME_BUDGET_MS);
  });

  it('caps issue details from huge alerts and failed member lookups (#52)', () => {
    const huge = 'x'.repeat(1_000_000);
    const fields = [
      field('badMember', { script: { validate: 'event.value = event.value.noSuchMember;' } }),
      field('oneAlert', { script: { validate: 'app.alert(event.value); event.rc = false;' } }),
      field('manyAlerts', {
        script: {
          validate: 'for (var i = 0; i < 40; i++) { app.alert(event.value); } event.rc = false;',
        },
      }),
    ];
    const resolved = resolveForm(fields, { badMember: huge, oneAlert: huge, manyAlerts: huge });
    const byField = issuesOf(resolved.issues);

    expect(byField.badMember!.kind).toBe('not run');
    expect(byField.badMember!.detail.length).toBeLessThanOrEqual(MAX_ISSUE_DETAIL_LENGTH);
    expect(byField.oneAlert!.kind).toBe('invalid');
    expect(byField.oneAlert!.detail.length).toBeLessThanOrEqual(MAX_ISSUE_DETAIL_LENGTH);
    expect(byField.manyAlerts!.kind).toBe('invalid');
    expect(byField.manyAlerts!.detail.length).toBeLessThanOrEqual(MAX_ISSUE_DETAIL_LENGTH);
  });

  it('bounds circle issue detail construction linearly for large circles (#92)', () => {
    const count = 4_000;
    const fields = Array.from({ length: count }, (_, i) =>
      calculating(`f${i}`, `event.value = this.getField("f${(i + 1) % count}").value + 1;`),
    );
    const start = performance.now();
    const resolved = resolveForm(fields, {});
    const elapsedMs = performance.now() - start;

    expect(resolved.issues).toHaveLength(count);
    expect(resolved.issues[0]!.kind).toBe('circle');
    expect(resolved.issues[0]!.detail.length).toBeLessThanOrEqual(MAX_ISSUE_DETAIL_LENGTH);
    expect(resolved.issues[count - 1]!.detail).toBe(resolved.issues[0]!.detail);
    expect(elapsedMs).toBeLessThan(2_000);
  });

  it('does not leak Object.prototype or Object constructor for fields named __proto__ or constructor (#94)', () => {
    const fields = [
      calculating('__proto__', 'event.value = typeof event.value;'),
      calculating('constructor', 'event.value = typeof event.value;'),
      calculating('reader', 'event.value = this.getField("__proto__").value + ":" + this.getField("constructor").value;'),
    ];
    const resolved = resolveForm(fields, {});

    expect(resolved.issues).toEqual([]);
    expect(resolved.values.reader).toBe('string:string');
    expect(Object.prototype.hasOwnProperty.call(resolved.values, '__proto__')).toBe(true);
    expect(resolved.values['__proto__']).toBe('string');
    expect(resolved.values['constructor']).toBe('string');
  });
});
