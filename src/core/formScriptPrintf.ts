/**
 * `util.printf` of the platform (§11.2).
 *
 * A format script builds its text with a mask: `%,0.2f` writes a number with
 * the groups of thousands and two decimals. The conversions are the ones the
 * platform names; a mask the function cannot read fails the script.
 */
import { ScriptError } from './formScriptLex';
import { textArgument } from './formScriptBuiltins';
import { charge, joined, MAX_STRING_LENGTH, toNumber, toText } from './formScriptValues';
import type { Value } from './formScriptValues';

/** The flags, the width, the precision and the kind of one conversion.
 * Width starts at `[1-9]` so `'0'` stays disjoint from flags (no quadratic backtracking). */
const CONVERSION = /%([-+0,#]*)([1-9]\d*)?(?:\.(\d+))?([dfsxXceg%])/y;

/** The most decimals the engine writes; above a hundred it throws its own error. */
const MOST_PLACES = 100;

/**
 * `util.printf(mask, …)`: the text of the mask with its conversions filled,
 * the way the platform fills them. The flags are `-` (left), `0` (zeros),
 * `+` (the sign of what is not below zero) and `,` (the groups of thousands).
 */
export function utilPrintf(args: readonly Value[]): Value {
  const mask = textArgument(args, 0);
  // The mask is walked sign by sign.
  charge(mask.length);
  const rest = args.slice(1);
  const out: string[] = [];
  let next = 0;
  for (let index = 0; index < mask.length; ) {
    if (mask[index] !== '%') {
      out.push(mask[index]!);
      index += 1;
      continue;
    }
    CONVERSION.lastIndex = index;
    const found = CONVERSION.exec(mask);
    if (!found) {
      throw ScriptError.of('failure', 'util.printf does not read its mask from "{mask}"', {
        mask: mask.slice(index, index + 8),
      });
    }
    index += found[0].length;
    const [, flags, width, precision, kind] = found;
    if (kind === '%') {
      out.push('%');
      continue;
    }
    out.push(converted(rest[next++], flags ?? '', Number(width ?? ''), precision, kind!));
  }
  return joined(out);
}

function converted(
  value: Value | undefined,
  flags: string,
  width: number,
  precision: string | undefined,
  kind: string,
): string {
  const numeric = kind !== 's' && kind !== 'c';
  const number = numeric ? toNumber(value) : 0;
  const places = precision === undefined ? undefined : Number(precision);
  // A width or a count of decimals without an end is refused here: the engine would throw, or build a text nobody can hold.
  if (width > MAX_STRING_LENGTH || (places ?? 0) > MOST_PLACES) {
    throw ScriptError.of('limit', 'util.printf writes at most {places} decimals and a text of {limit} signs', {
      places: MOST_PLACES,
      limit: MAX_STRING_LENGTH,
    });
  }

  let text: string;
  switch (kind) {
    case 's':
      text = value === null || value === undefined ? '' : toText(value);
      break;
    case 'c':
      text = String.fromCharCode(Number.isFinite(number) ? Math.trunc(number) : 0);
      break;
    case 'f':
      text = number.toFixed(places ?? 6);
      break;
    case 'e':
      text = number.toExponential(places);
      break;
    case 'g':
      // The platform reads no decimals as one, as C does; the engine refuses none.
      text = number.toPrecision(places === undefined || places === 0 ? 1 : places);
      break;
    case 'd':
      text = String(Number.isFinite(number) ? Math.trunc(number) : number);
      break;
    default:
      text = Number.isFinite(number) ? Math.trunc(number).toString(16).padStart(places ?? 0, '0') : 'NaN';
  }
  if (kind === 'X') text = text.toUpperCase();
  if (numeric && flags.includes(',') && Number.isFinite(number)) {
    const [whole, ...rest] = text.split('.');
    text = [whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ','), ...rest].join('.');
  }
  if (numeric && flags.includes('+') && Number.isFinite(number) && number >= 0) text = `+${text}`;

  if (text.length >= width) return text;
  if (numeric && flags.includes('0') && !flags.includes('-') && Number.isFinite(number)) {
    const sign = /^[-+]/.test(text) ? text[0]! : '';
    return sign + text.slice(sign.length).padStart(width - sign.length, '0');
  }
  return flags.includes('-') ? text.padEnd(width) : text.padStart(width);
}
