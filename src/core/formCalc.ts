/**
 * Forms that calculate and validate (§11.3).
 *
 * The calculations of a form run in an order built from the fields each script
 * reads, and every run is made twice: a field whose value does not come to
 * rest is named and keeps what it had. A script that stops leaves the value of
 * its field as it was. Nothing here reaches the document: the rules and the
 * values go in, and values with their issues come out.
 */
import { fieldValue } from './acroform';
import type { FormField, FormValues } from './acroform';
import { parseFormNumber } from './formScriptBuiltins';
import { cloneFormValues } from './formValues';
import type { Sandbox } from './formScriptBuiltins';
import type { ScriptProgram } from './formScriptAst';
import { MAX_ISSUE_DETAIL_LENGTH, say, ScriptError, truncateText } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import { orderOf } from './formOrder';
import { parseScript } from './formScriptParse';
import { checkBudget, createScriptBudget, runScript } from './formScriptRun';
import type { ScriptBudget } from './formScriptRun';
import { toText } from './formScriptValues';
import type { Value } from './formScriptValues';

/** Maximum total interpreter steps across all scripts in one form resolution. */
export const FORM_STEP_BUDGET = 250_000;
/** Maximum wall-clock duration in milliseconds for one form resolution. */
export const FORM_TIME_BUDGET_MS = 250;

export interface ResolveFormOptions {
  /** Override the document-wide step budget (defaults to `FORM_STEP_BUDGET`). */
  stepBudget?: number;
  /** Override the wall-clock deadline in milliseconds (defaults to `FORM_TIME_BUDGET_MS`). */
  timeBudgetMs?: number;
  /** Custom monotonic clock in milliseconds (for deterministic testing). */
  now?: () => number;
  /** Optional shared budget object (mutated with consumed steps and timeout flag). */
  budget?: ScriptBudget;
}

export type FormIssueKind = 'empty' | 'invalid' | 'not run' | 'unsettled' | 'circle';

/** The range a validation names: the value is greater than the one and less than the other. */
export interface FormRange {
  readonly greaterThan: number | null;
  readonly lessThan: number | null;
}

export interface FormIssue {
  readonly field: string;
  readonly kind: FormIssueKind;
  /** What the rule says: the text of an alert, the reason a script stopped, the members of a circle. */
  readonly detail: string;
  /** The reason a script stopped, as a sentence with its gaps; a language speaks it its own way. */
  readonly reason?: ScriptReason;
  readonly range?: FormRange;
}

export interface ResolvedForm {
  /** The values with every calculated field written and formatted as its scripts say. */
  readonly values: FormValues;
  /** The fields a calculation wrote; the user does not type into them by hand. */
  readonly calculated: ReadonlySet<string>;
  readonly issues: readonly FormIssue[];
  /** Whether the form carries a rule at all: a script or a field that must be filled in. */
  readonly hasRules: boolean;
}

interface Rule {
  readonly field: FormField;
  readonly program: ScriptProgram;
  readonly format?: ScriptProgram;
}

interface Validation {
  readonly field: FormField;
  readonly program: ScriptProgram;
}

interface Parsed {
  readonly rules: readonly Rule[];
  readonly validations: readonly Validation[];
  /** The fields whose script the sandbox refuses; their value is never calculated here. */
  readonly stopped: readonly FormIssue[];
}

const parsedOf = new WeakMap<readonly FormField[], Parsed>();
const resolvedBy = new WeakMap<readonly FormField[], WeakMap<FormValues, ResolvedForm>>();

const reasonOf = (error: unknown): ScriptReason =>
  error instanceof ScriptError ? error.reason : { word: 'the script failed', args: {} };

/**
 * The values of a form with its calculations run and its fields checked.
 *
 * The result is remembered for the same fields and the same values, so the
 * page and the panel may ask for it on every change without cost.
 */
export function resolveForm(
  fields: readonly FormField[],
  values: FormValues,
  options?: ResolveFormOptions,
): ResolvedForm {
  if (!options) {
    const known = resolvedBy.get(fields)?.get(values);
    if (known) return known;
  }

  let parsed = parsedOf.get(fields);
  if (!parsed) {
    parsed = parseFields(fields);
    parsedOf.set(fields, parsed);
  }
  const budget =
    options?.budget ??
    createScriptBudget(
      options?.stepBudget ?? FORM_STEP_BUDGET,
      options?.timeBudgetMs ?? FORM_TIME_BUDGET_MS,
      options?.now,
    );
  const result = resolve(fields, parsed, values, budget);
  // Skip caching a wall-clock timeout so a transient stall recovers on the next call.
  if (!options && !budget.timedOut) {
    let byValues = resolvedBy.get(fields);
    if (!byValues) {
      byValues = new WeakMap();
      resolvedBy.set(fields, byValues);
    }
    byValues.set(values, result);
  }
  return result;
}

/** The change the page or the panel hands over: a calculated field takes nothing by hand. */
export function typedChange(
  form: ResolvedForm,
  onChange: (name: string, value: string) => void,
): (name: string, value: string) => void {
  return (name, value) => {
    if (!form.calculated.has(name)) onChange(name, value);
  };
}

function parseFields(fields: readonly FormField[]): Parsed {
  const rules: Rule[] = [];
  const validations: Validation[] = [];
  const stopped: FormIssue[] = [];
  for (const field of fields) {
    const scripts = field.script;
    if (!scripts) continue;
    const calculate = parseOrStop(scripts.calculate, field, stopped);
    if (calculate) {
      rules.push({ field, program: calculate, format: parseOrStop(scripts.format, field, stopped) });
    } else if (!field.readOnly) {
      // A calculated field is not typed into, so its value is not validated.
      const validate = parseOrStop(scripts.validate, field, stopped);
      if (validate) validations.push({ field, program: validate });
    }
  }
  return { rules, validations, stopped };
}

/** A parsed script; one the sandbox refuses is named and counts as absent. */
function parseOrStop(script: string | undefined, field: FormField, stopped: FormIssue[]): ScriptProgram | undefined {
  if (script === undefined) return undefined;
  try {
    return parseScript(script);
  } catch (error) {
    const reason = reasonOf(error);
    stopped.push({ field: field.name, kind: 'not run', detail: say(reason), reason });
    return undefined;
  }
}

interface Pass {
  readonly values: Map<string, string>;
  /** The reason a script stopped, by the field it runs for. */
  readonly stopped: Map<string, ScriptReason>;
}

/** Every calculation once, in its order, over the values as they stand at its start. */
function runPass(
  order: readonly Rule[],
  fields: readonly FormField[],
  start: FormValues,
  budget: ScriptBudget,
  skip?: ReadonlySet<string>,
): Pass {
  const values = new Map(fields.map((field) => [field.name, fieldValue(field, start)]));
  const stopped = new Map<string, ScriptReason>();
  for (const rule of order) {
    const name = rule.field.name;
    if (skip?.has(name)) continue;
    try {
      checkBudget(budget);
      let text = toText(runFor(rule.program, name, valueOf(values.get(name)!), values, budget).eventValue);
      if (rule.format) text = toText(runFor(rule.format, name, text, values, budget).eventValue);
      values.set(name, text);
    } catch (error) {
      stopped.set(name, reasonOf(error));
    }
  }
  return { values, stopped };
}

/** Runs one script for a field; the fields of the form are read from the values as they stand. */
function runFor(
  program: ScriptProgram,
  name: string,
  value: Value,
  values: ReadonlyMap<string, string>,
  budget: ScriptBudget,
): Sandbox {
  const sandbox: Sandbox = {
    eventValue: value,
    eventRc: true,
    fieldName: name,
    alerts: [],
    range: null,
    field: (field) => {
      const text = values.get(field);
      return text === undefined ? null : { value: valueOf(text), valueAsString: text };
    },
  };
  runScript(program, sandbox, budget);
  return sandbox;
}

/** The value of a field as a script reads it: a number where the text is one, written as a number field writes it. */
function valueOf(text: string): Value {
  const number = parseFormNumber(text);
  return Number.isFinite(number) ? number : text;
}

function resolve(
  fields: readonly FormField[],
  parsed: Parsed,
  values: FormValues,
  budget: ScriptBudget,
): ResolvedForm {
  const issues: FormIssue[] = [...parsed.stopped];
  const { order, circles, blocked } = orderOf(parsed.rules);
  const nameCache = new Map<readonly Rule[], string>();
  const names = (group: readonly Rule[]) => {
    const cached = nameCache.get(group);
    if (cached !== undefined) return cached;
    let joined = '';
    for (let i = 0; i < group.length; i += 1) {
      const part = i === 0 ? group[i]!.field.name : `, ${group[i]!.field.name}`;
      joined += part;
      if (joined.length >= MAX_ISSUE_DETAIL_LENGTH) break;
    }
    const result = truncateText(joined, MAX_ISSUE_DETAIL_LENGTH);
    nameCache.set(group, result);
    return result;
  };
  for (const circle of circles) {
    const detail = names(circle);
    for (const member of circle) issues.push({ field: member.field.name, kind: 'circle', detail });
  }
  for (const [rule, circle] of blocked) {
    const reason: ScriptReason = { word: 'it reads the circle of {names}', args: { names: names(circle) } };
    issues.push({ field: rule.field.name, kind: 'not run', detail: say(reason), reason });
  }

  // The second run starts where the first ended: a value that still moves does not come to rest.
  // Rules that already stopped in the first pass are not re-run in the second pass.
  const first = runPass(order, fields, values, budget);
  const second = runPass(order, fields, Object.fromEntries(first.values), budget, new Set(first.stopped.keys()));
  const out: FormValues = cloneFormValues(values);
  const calculated = new Set<string>();
  for (const rule of order) {
    const name = rule.field.name;
    const reason = first.stopped.get(name) ?? second.stopped.get(name);
    if (reason !== undefined) issues.push({ field: name, kind: 'not run', detail: say(reason), reason });
    else if (first.values.get(name) !== second.values.get(name)) {
      issues.push({ field: name, kind: 'unsettled', detail: '' });
    } else {
      Object.defineProperty(out, name, {
        value: second.values.get(name)!,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      calculated.add(name);
    }
  }

  const shown = new Map(
    fields.map((field) => [
      field.name,
      Object.prototype.hasOwnProperty.call(out, field.name) ? out[field.name]! : fieldValue(field, values),
    ]),
  );
  for (const field of fields) {
    if (field.required && (shown.get(field.name) ?? '').trim() === '') {
      issues.push({ field: field.name, kind: 'empty', detail: '' });
    }
  }
  for (const { field, program } of parsed.validations) {
    const name = field.name;
    const text = shown.get(name) ?? '';
    try {
      checkBudget(budget);
      const sandbox = runFor(program, name, text, shown, budget);
      if (!sandbox.eventRc) {
        issues.push({
          field: name,
          kind: 'invalid',
          detail: truncateText(sandbox.alerts.join('\n'), MAX_ISSUE_DETAIL_LENGTH),
          ...(sandbox.range ? { range: sandbox.range } : {}),
        });
      }
    } catch (error) {
      const reason = reasonOf(error);
      issues.push({ field: name, kind: 'not run', detail: say(reason), reason });
    }
  }

  return {
    values: out,
    calculated,
    issues,
    hasRules:
      parsed.rules.length > 0 || parsed.validations.length > 0 || fields.some((field) => field.required),
  };
}
