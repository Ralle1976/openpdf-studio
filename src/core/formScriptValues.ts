/**
 * The values of the sandbox (§11.1).
 *
 * A value inside a script is a number, a string, a boolean, nothing, an array
 * of the sandbox, a reference to a field or an object the workbench lends.
 * The script reaches a lent object through the members the sandbox names and
 * through nothing else: there is no prototype to walk up and no constructor to
 * call. The conversions follow JavaScript where a calculation depends on them.
 */
import { MAX_MESSAGE_ARG_LENGTH, ScriptError, truncateText } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import type { StatementNode } from './formScriptAst';

/** A field the script reads: `this.getField("total")`. */
export interface FieldRef {
  readonly field: string;
}

/** A function the script declared. */
export interface UserFunction {
  readonly script: 'function';
  readonly params: readonly string[];
  readonly body: readonly StatementNode[];
}

/**
 * An object the workbench lends: a root (`Math`, `app`, …), a function of a
 * root, or a method of a string. It answers the members it offers and no
 * others; `set` stands only where the script may write.
 */
export interface HostObject {
  readonly host: 'object';
  get(member: string): Value | undefined;
  set?(member: string, value: Value): boolean;
  call?(args: readonly Value[]): Value;
}

export type Value =
  | number
  | string
  | boolean
  | null
  | undefined
  | readonly Value[]
  | FieldRef
  | UserFunction
  | HostObject;

/** The longest string a script may build; a longer one stops the run. */
export const MAX_STRING_LENGTH = 1_000_000;
/** The longest array a script may build. */
export const MAX_ARRAY_LENGTH = 10_000;

/**
 * The meter of the run. The steps of a run count its statements; what a
 * script makes the platform build or walk — a long text, a long array — is
 * work as well and is charged to the same budget, or a run of a few steps
 * could take as long as it likes. `runScript` sets the meter for its run.
 */
let meter: ((steps: number) => void) | null = null;

/** Hands the meter of a run over; `null` takes it away. */
export function setMeter(next: ((steps: number) => void) | null): void {
  meter = next;
}

/** How many signs of a text, or places of an array, make one step. */
const SIGNS_PER_STEP = 64;

/** Charges `size` signs or places to the run. */
export function charge(size: number): void {
  if (size > 0) meter?.(Math.ceil(size / SIGNS_PER_STEP));
}

const stringLimit = (): ScriptError =>
  ScriptError.of('limit', 'a string grew past {limit} signs', { limit: MAX_STRING_LENGTH });

export function isHostObject(value: Value): value is HostObject {
  return typeof value === 'object' && value !== null && 'host' in value;
}

export function isFieldRef(value: Value): value is FieldRef {
  return typeof value === 'object' && value !== null && 'field' in value;
}

export function isUserFunction(value: Value): value is UserFunction {
  return typeof value === 'object' && value !== null && 'script' in value;
}

/** Whether a value counts as true in a condition. */
export function truthy(value: Value): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (typeof value === 'string') return value.length > 0;
  return value !== null && value !== undefined;
}

/** The number a value counts as, the way JavaScript counts it. */
export function toNumber(value: Value): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null) return 0;
  if (typeof value === 'string') {
    // A number is read out of a text sign by sign: a long one is work.
    charge(value.length);
    const text = value.trim();
    return text.length === 0 ? 0 : Number(text);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return 0;
    return value.length === 1 ? toNumber(value[0]!) : Number.NaN;
  }
  return Number.NaN;
}

/** The text a value reads as, the way JavaScript reads it. */
export function toText(value: Value): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return itemsText(value, ',');
  if (isFieldRef(value)) return value.field;
  return 'function';
}

/** The items of an array as one text: read one by one, so that a long one stops the run before its text is built. */
export function itemsText(items: readonly Value[], separator: string): string {
  const parts: string[] = [];
  let size = -separator.length;
  for (const item of items) {
    const part = item === null || item === undefined ? '' : toText(item);
    size += separator.length + part.length;
    if (size > MAX_STRING_LENGTH) throw stringLimit();
    parts.push(part);
  }
  charge(size);
  return parts.join(separator);
}

/** How a number, a string or a boolean is named in a message of the sandbox. */
const VALUE_WORDS: Readonly<Record<'boolean' | 'number' | 'string', string>> = {
  number: 'the number {value}',
  string: 'the string {value}',
  boolean: 'the boolean {value}',
};

/** The word of a value for a message of the sandbox: a sentence with its gap. */
export function describe(value: Value): ScriptReason {
  if (value === null) return { word: 'null', args: {} };
  if (value === undefined) return { word: 'undefined', args: {} };
  if (Array.isArray(value)) return { word: 'an array', args: {} };
  if (isFieldRef(value)) {
    return { word: 'the field "{name}"', args: { name: truncateText(value.field, MAX_MESSAGE_ARG_LENGTH) } };
  }
  if (isHostObject(value) || isUserFunction(value)) return { word: 'a function', args: {} };
  const quoted =
    typeof value === 'string'
      ? truncateText(JSON.stringify(truncateText(value, MAX_MESSAGE_ARG_LENGTH - 2)), MAX_MESSAGE_ARG_LENGTH)
      : JSON.stringify(value);
  return { word: VALUE_WORDS[typeof value as 'boolean' | 'number' | 'string'], args: { value: quoted } };
}

/** Whether two values are equal by `==`: the types count less than the values. */
export function looseEquals(left: Value, right: Value): boolean {
  comparedTexts(left, right);
  if (typeof left === typeof right && !Array.isArray(left) && !Array.isArray(right)) return left === right;
  if ((left === null && right === undefined) || (left === undefined && right === null)) return true;
  if (typeof left === 'boolean') return looseEquals(left ? 1 : 0, right);
  if (typeof right === 'boolean') return looseEquals(left, right ? 1 : 0);
  if (typeof left === 'number' && typeof right === 'string') return left === toNumber(right);
  if (typeof left === 'string' && typeof right === 'number') return toNumber(left) === right;
  return false;
}

/** Joins texts and stops the run where a script builds a string without end — before the string is built. */
export function joined(parts: readonly string[]): string {
  let size = 0;
  for (const part of parts) {
    size += part.length;
    if (size > MAX_STRING_LENGTH) throw stringLimit();
  }
  charge(size);
  return parts.join('');
}

/** An array of empty places; a run stops where a script asks for too many. */
export function emptyArray(length: number): readonly Value[] {
  if (length > MAX_ARRAY_LENGTH) {
    throw ScriptError.of('limit', 'an array of {count} places is longer than {limit}', {
      count: length,
      limit: MAX_ARRAY_LENGTH,
    });
  }
  charge(length);
  return Array.from({ length }, () => undefined);
}

/** Two texts are compared sign by sign: a long pair is work and is charged. */
function comparedTexts(left: Value, right: Value): void {
  if (typeof left === 'string' && typeof right === 'string') charge(left.length + right.length);
}

/**
 * Writes a member of a value.
 *
 * The sandbox lets a script write one place of a value it built itself: a
 * place of an array. Everything else that is written goes through an object
 * the workbench lends, and that decides in its own `set`.
 */
export function setArrayPlace(items: readonly Value[], place: number, value: Value): readonly Value[] | undefined {
  if (!Number.isInteger(place) || place < 0 || place > items.length) return undefined;
  if (place === items.length && place >= MAX_ARRAY_LENGTH) return undefined;
  // The array is built anew: its places are charged, lightly, as a copy costs less than a step each.
  charge(items.length);
  const next = [...items];
  next[place] = value;
  return next;
}

/** The name of a place of an array, where a script writes `a[0]`; null for anything else. */
export function placeOf(value: Value): number | null {
  const place = toNumber(value);
  return Number.isInteger(place) && place >= 0 ? place : null;
}

/** `typeof` as the sandbox speaks it: a function is a function, an array and a field are objects. */
export function typeofValue(value: Value): string {
  if (typeof value === 'object' && value !== null) {
    return isUserFunction(value) || (isHostObject(value) && value.call) ? 'function' : 'object';
  }
  return typeof value;
}

const ARITHMETIC: Readonly<Record<string, (left: number, right: number) => number>> = {
  '+': (left, right) => left + right,
  '-': (left, right) => left - right,
  '*': (left, right) => left * right,
  '/': (left, right) => left / right,
  '%': (left, right) => left % right,
};

/**
 * Joins two values by an operator, the way JavaScript joins them.
 *
 * A plus with a text, an array or a field on one side joins texts; every
 * other operator counts. `===` is the identity: an array equals only itself,
 * and a number that is not one equals nothing.
 */
export function applyOperator(operator: string, left: Value, right: Value): Value {
  const sum = ARITHMETIC[operator];
  if (sum) {
    const textual = (value: Value) => typeof value === 'string' || (typeof value === 'object' && value !== null);
    if (operator === '+' && (textual(left) || textual(right))) return joined([toText(left), toText(right)]);
    return sum(toNumber(left), toNumber(right));
  }
  comparedTexts(left, right);
  if (operator === '==') return looseEquals(left, right);
  if (operator === '!=') return !looseEquals(left, right);
  if (operator === '===') return left === right;
  if (operator === '!==') return left !== right;

  const ordered =
    typeof left === 'string' && typeof right === 'string'
      ? [left, right]
      : ([toNumber(left), toNumber(right)] as const);
  const [first, second] = ordered;
  if (operator === '<') return first < second;
  if (operator === '>') return first > second;
  if (operator === '<=') return first <= second;
  if (operator === '>=') return first >= second;
  throw ScriptError.of('failure', 'the operator "{operator}" is not part of the subset', { operator });
}
