/**
 * The built-ins of Acrobat the sandbox offers (§11.2).
 *
 * The platform speaks of a form in these functions: a calculation sums the
 * fields a list names, a format writes the value the way a reader sees it, a
 * validation refuses a value outside its range. They write the field the
 * script runs for and read the fields by name, and they touch nothing else.
 */
import { ScriptError } from './formScriptLex';
import { charge, toNumber, toText } from './formScriptValues';
import type { Value } from './formScriptValues';

/** The names of a list that make one step of a run. */
const NAMES_PER_STEP = 8;

/** A field as the sandbox reads it. */
export interface FieldValue {
  value: Value;
  valueAsString: string;
}

/**
 * What a built-in may touch: the field the script runs for, the text of its
 * alert, and the fields of the form by name.
 */
export interface Sandbox {
  eventValue: Value;
  eventRc: boolean;
  /** The name of the field the script runs for; `event.target` and `event.source` name it. */
  fieldName: string;
  readonly alerts: string[];
  /** The range a validation found the value outside of; the workbench speaks it in its language. */
  range: { greaterThan: number | null; lessThan: number | null } | null;
  field(name: string): FieldValue | null;
}

/** The largest count of decimals a format writes; Acrobat stops at twenty. */
const MOST_DECIMALS = 20;

/** The separators of the four styles: thousands, then decimal. */
const SEPARATORS: readonly (readonly [string, string])[] = [
  [',', '.'],
  ['', '.'],
  ['.', ','],
  ['', ','],
];

/** The longest trimmed text that can still be read as a formatted form number. */
export const MAX_NUMBER_TEXT_LENGTH = 128;

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isWhitespaceChar(char: string): boolean {
  return char.trim().length === 0;
}

/** Strips leading/trailing currency signs or words in a single linear scan without regex backtracking. */
function stripCurrencyAffixes(text: string): string {
  let start = 0;
  while (start < text.length) {
    const ch = text[start]!;
    const code = text.charCodeAt(start);
    if (
      isAsciiDigit(code) ||
      ch === '.' ||
      ch === ',' ||
      ch === '+' ||
      ch === '(' ||
      ch === '-' ||
      isWhitespaceChar(ch)
    ) {
      break;
    }
    start += 1;
  }
  let end = text.length;
  while (end > start) {
    const ch = text[end - 1]!;
    const code = text.charCodeAt(end - 1);
    if (isAsciiDigit(code) || ch === '.' || ch === ',' || ch === ')' || isWhitespaceChar(ch)) {
      break;
    }
    end -= 1;
  }
  return text.slice(start, end);
}

/** True when `text` consists only of ASCII digits with at most one dot and at least one digit. */
function isPlainDecimal(text: string): boolean {
  let digits = 0;
  let dots = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (isAsciiDigit(code)) {
      digits += 1;
    } else if (code === 46) {
      dots += 1;
      if (dots > 1) return false;
    } else {
      return false;
    }
  }
  return digits > 0;
}

/**
 * The number a field value counts as, read the way a number field is written.
 *
 * A currency sign, a percent sign and the separators of thousands are taken
 * for what they say: `$1,234.50` is 1234.5, `1.234,50` is 1234.5, `12%` is
 * 0.12, `(5)` is -5. A value that carries no number is NaN — and a
 * calculation counts it as nothing.
 */
export function parseFormNumber(value: Value): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null || value === undefined) return Number.NaN;
  if (Array.isArray(value)) return value.length === 1 ? parseFormNumber(value[0]!) : Number.NaN;

  const raw = toText(value);
  // The text is walked by its signs.
  charge(raw.length);
  let text = raw.trim();
  if (text.length === 0 || text.length > MAX_NUMBER_TEXT_LENGTH) return Number.NaN;
  let negative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  let percent = false;
  if (text.endsWith('%')) {
    percent = true;
    text = text.slice(0, -1).trim();
  }
  // The sign of the money, or the word of it, stands before or after the digits and is no digit.
  text = stripCurrencyAffixes(text).replaceAll(/\s+/g, '');
  if (text.startsWith('-')) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }

  const hasDot = text.includes('.');
  const hasComma = text.includes(',');
  if (hasDot && hasComma) {
    // Where both stand, the last of them is the decimal sign.
    const decimalSign = text.lastIndexOf('.') > text.lastIndexOf(',') ? '.' : ',';
    const groupSign = decimalSign === '.' ? ',' : '.';
    text = text.replaceAll(groupSign, '').replaceAll(decimalSign, '.');
  } else if (hasComma) {
    // A comma that groups three digits groups thousands; any other comma is the decimal sign.
    const groups = text.split(',');
    const groupsOfThree = groups.slice(1).every((group) => group.length === 3) && groups[0]!.length > 0;
    text = groupsOfThree ? groups.join('') : text.replaceAll(',', '.');
  } else if (hasDot && /^\d{1,3}(\.\d{3}){2,}$/.test(text)) {
    // Two groups of three behind a dot group thousands; one group alone is a decimal.
    text = text.replaceAll('.', '');
  }
  if (!isPlainDecimal(text)) return Number.NaN;
  const number = Number(text);
  if (Number.isNaN(number)) return number;
  const scaled = percent ? number / 100 : number;
  return negative ? -scaled : scaled;
}

/**
 * A number the way a number field shows it.
 *
 * The style of the separators and of the negative sign is named by the
 * numbers Acrobat names: `1,234.57`, `1234.57`, `1.234,57`, `1234,57`; a
 * minus sign or a pair of brackets. A style that draws in red reads the same
 * as its black one — a value is text. A number that is not one shows nothing.
 */
export function formatFormNumber(
  value: number,
  decimals: number,
  separatorStyle: number,
  negativeStyle: number,
  currency: string,
  prepend: boolean,
): string {
  if (!Number.isFinite(value)) return '';
  const places = Math.min(MOST_DECIMALS, Math.max(0, Math.trunc(decimals) || 0));
  const [thousands, decimal] = SEPARATORS[Math.trunc(separatorStyle)] ?? SEPARATORS[0]!;

  const rounded = Math.abs(value).toFixed(places);
  const cut = rounded.indexOf('.');
  const whole = (cut < 0 ? rounded : rounded.slice(0, cut)).replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  const digits = cut < 0 ? '' : `${decimal}${rounded.slice(cut + 1)}`;
  // A value below zero that rounds to nothing carries no sign.
  const belowZero = value < 0 && /[1-9]/.test(rounded);
  const number = `${whole}${digits}`;
  const signed = !belowZero
    ? number
    : negativeStyle === 2 || negativeStyle === 3
      ? `(${number})`
      : `-${number}`;
  if (currency.length === 0) return signed;
  return prepend ? `${currency}${signed}` : `${signed} ${currency}`;
}

/** The argument of a built-in as a whole number; anything else is 0. */
function wholeArgument(args: readonly Value[], place: number): number {
  const number = toNumber(args[place] ?? 0);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}

/** The argument of a built-in as text; nothing and no argument read as an empty text. */
export function textArgument(args: readonly Value[], place: number): string {
  const value = args[place];
  return value === undefined || value === null ? '' : toText(value);
}

/** The names a list names: an array of names, or one name as a string. */
function namesOf(value: Value | undefined): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string') as string[];
  return typeof value === 'string' ? [value] : [];
}

/**
 * `AFSimple_Calculate(op, names)`: the sum, the product, the mean, the least
 * or the greatest of the named fields, written to the field the script runs
 * for. A field that is not a number counts as nothing — in the mean it counts
 * as nothing at all, not as zero — and the least and the greatest skip it.
 */
export function afSimpleCalculate(args: readonly Value[], sandbox: Sandbox): Value {
  const operation = textArgument(args, 0).toUpperCase();
  const names = namesOf(args[1]);
  // Every name is a lookup and a reading: eight of them are a step, or a long list in a loop takes as long as it likes.
  charge(names.length * NAMES_PER_STEP);
  const numbers = names
    .map((name) => sandbox.field(name))
    .filter((field): field is FieldValue => field !== null)
    .map((field) => parseFormNumber(field.value))
    .filter((number) => Number.isFinite(number));

  let result: number;
  switch (operation) {
    case 'SUM': result = numbers.reduce((sum, number) => sum + number, 0); break;
    case 'PRD': result = numbers.reduce((product, number) => product * number, 1); break;
    case 'AVG': result = numbers.length === 0 ? 0 : numbers.reduce((sum, number) => sum + number, 0) / numbers.length; break;
    case 'MIN': result = numbers.length === 0 ? 0 : Math.min(...numbers); break;
    case 'MAX': result = numbers.length === 0 ? 0 : Math.max(...numbers); break;
    default:
      throw ScriptError.of('failure', 'AFSimple_Calculate knows SUM, PRD, AVG, MIN and MAX, and not "{operation}"', {
        operation,
      });
  }
  // The drift of the arithmetic is rounded away: 0.1 and 0.2 sum to 0.3, not to 0.30000000000000004.
  sandbox.eventValue = Math.round(result * 1e12) / 1e12;
  return undefined;
}

/** `AFNumber_Format(nDec, sepStyle, negStyle, currStyle, strCurrency, bCurrencyPrepend)`. */
export function afNumberFormat(args: readonly Value[], sandbox: Sandbox): Value {
  const value = parseFormNumber(sandbox.eventValue);
  sandbox.eventValue = Number.isNaN(value)
    ? ''
    : formatFormNumber(
        value,
        wholeArgument(args, 0),
        wholeArgument(args, 1),
        wholeArgument(args, 2),
        textArgument(args, 4),
        truthArgument(args[5], true),
      );
  return undefined;
}

/** The flag an argument names: a boolean as it is, a number by its being zero, a string by its word. */
function truthArgument(value: Value | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const word = value.trim().toLowerCase();
    if (word === 'true' || word === 'yes' || word === 'on') return true;
    if (word === 'false' || word === 'no' || word === 'off' || word.length === 0) return false;
  }
  return fallback;
}

/** `AFPercent_Format(nDec, sepStyle, fFactor)`: the value times its factor, with its percent sign. */
export function afPercentFormat(args: readonly Value[], sandbox: Sandbox): Value {
  const value = parseFormNumber(sandbox.eventValue);
  if (Number.isNaN(value)) {
    sandbox.eventValue = '';
    return undefined;
  }
  const scaled = value * toNumber(args[2] ?? 100);
  sandbox.eventValue = `${formatFormNumber(scaled, wholeArgument(args, 0), wholeArgument(args, 1), 0, '', true)}%`;
  return undefined;
}

/**
 * `AFRange_Validate(bGreaterThan, nGreaterThan, bLessThan, nLessThan)`: a
 * value outside the range is refused and the range becomes the hint.
 */
export function afRangeValidate(args: readonly Value[], sandbox: Sandbox): Value {
  const greaterThan = truthArgument(args[0], false) ? toNumber(args[1] ?? Number.NaN) : null;
  const lessThan = truthArgument(args[2], false) ? toNumber(args[3] ?? Number.NaN) : null;
  const value = parseFormNumber(sandbox.eventValue);
  const tooSmall = greaterThan !== null && !(value > greaterThan);
  const tooGreat = lessThan !== null && !(value < lessThan);
  if (!tooSmall && !tooGreat) return undefined;

  sandbox.eventRc = false;
  sandbox.range = { greaterThan: tooSmall ? greaterThan : null, lessThan: tooGreat ? lessThan : null };
  return undefined;
}

