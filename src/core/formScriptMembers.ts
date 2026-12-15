/**
 * The members of a string, a number and an array inside the sandbox (§11.1).
 *
 * A value answers the methods named here and no others: nothing stands above
 * a value, so a method the sandbox does not offer is not found elsewhere.
 */
import { entryOf } from './formScriptAst';
import { ScriptError } from './formScriptLex';
import { charge, itemsText, joined, looseEquals, MAX_ARRAY_LENGTH, toNumber, toText } from './formScriptValues';
import type { HostObject, Value } from './formScriptValues';

/** A lent function without members. */
export function host(call: (args: readonly Value[]) => Value): HostObject {
  return { host: 'object', get: () => undefined, call };
}

const indexOf = (value: Value | undefined, fallback = 0): number => {
  const number = toNumber(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
};

/** The parts a text is cut into, counted before they are built. */
function partsOf(text: string, separator: string): number {
  if (separator === '') return text.length;
  let count = 1;
  for (let at = text.indexOf(separator); at !== -1; at = text.indexOf(separator, at + separator.length)) count += 1;
  return count;
}

const STRING_METHODS: Readonly<Record<string, (text: string, args: readonly Value[]) => Value>> = {
  charAt: (text, args) => text.charAt(indexOf(args[0])),
  charCodeAt: (text, args) => text.charCodeAt(indexOf(args[0])),
  indexOf: (text, args) => text.indexOf(toText(args[0] ?? undefined)),
  lastIndexOf: (text, args) => text.lastIndexOf(toText(args[0] ?? undefined)),
  includes: (text, args) => text.includes(toText(args[0] ?? undefined)),
  startsWith: (text, args) => text.startsWith(toText(args[0] ?? undefined)),
  endsWith: (text, args) => text.endsWith(toText(args[0] ?? undefined)),
  toLowerCase: (text) => text.toLowerCase(),
  toUpperCase: (text) => text.toUpperCase(),
  trim: (text) => text.trim(),
  substring: (text, args) => text.substring(indexOf(args[0]), indexOf(args[1], text.length)),
  substr: (text, args) => text.substr(indexOf(args[0]), indexOf(args[1], text.length)),
  slice: (text, args) => text.slice(indexOf(args[0]), indexOf(args[1], text.length)),
  split: (text, args) => {
    if (args[0] === undefined) return [text];
    const separator = toText(args[0]!);
    const count = partsOf(text, separator);
    if (count > MAX_ARRAY_LENGTH) {
      throw ScriptError.of('limit', 'an array of {count} places is longer than {limit}', {
        count,
        limit: MAX_ARRAY_LENGTH,
      });
    }
    return text.split(separator);
  },
  replace: (text, args) => joined([text.replace(toText(args[0] ?? undefined), toText(args[1] ?? undefined))]),
  concat: (text, args) => joined([text, ...args.map(toText)]),
};

/** The methods that walk a text from end to end, or build one as long: charged by the length of the text. */
const WALKING = new Set(['indexOf', 'lastIndexOf', 'includes', 'toLowerCase', 'toUpperCase', 'trim', 'split', 'replace']);

const NUMBER_METHODS: Readonly<Record<string, (value: number, args: readonly Value[]) => Value>> = {
  toFixed: (value, args) => value.toFixed(indexOf(args[0])),
  toString: (value: number, args: readonly Value[]) => value.toString(args[0] === undefined ? 10 : indexOf(args[0])),
};

const ARRAY_METHODS: Readonly<Record<string, (items: readonly Value[], args: readonly Value[]) => Value>> = {
  join: (items, args) => itemsText(items, args[0] === undefined ? ',' : toText(args[0])),
  indexOf: (items, args) => items.findIndex((item) => looseEquals(item, args[0] ?? undefined)),
  includes: (items, args) => items.some((item) => looseEquals(item, args[0] ?? undefined)),
  slice: (items, args) => items.slice(indexOf(args[0]), indexOf(args[1], items.length)),
  concat: (items, args) => {
    const length = args.reduce<number>((sum, item) => sum + (Array.isArray(item) ? item.length : 1), items.length);
    if (length > MAX_ARRAY_LENGTH) {
      throw ScriptError.of('limit', 'an array of {count} places is longer than {limit}', {
        count: length,
        limit: MAX_ARRAY_LENGTH,
      });
    }
    return [...items, ...args.flatMap((item) => (Array.isArray(item) ? item : [item]))];
  },
  toString: (items: readonly Value[]) => toText(items),
};

/** The member of a string, a number or an array; undefined where the kind has no such member. */
export function memberOf(value: Value, member: string): Value | undefined {
  if (typeof value === 'string') {
    if (member === 'length') return value.length;
    const method = entryOf(STRING_METHODS, member);
    return method
      ? host((args) => {
          if (WALKING.has(member)) charge(value.length);
          return method(value, args);
        })
      : undefined;
  }
  if (typeof value === 'number') {
    const method = entryOf(NUMBER_METHODS, member);
    return method ? host((args) => method(value, args)) : undefined;
  }
  if (Array.isArray(value)) {
    if (member === 'length') return value.length;
    const method = entryOf(ARRAY_METHODS, member);
    // Every method of an array walks it or builds it anew.
    return method
      ? host((args) => {
          charge(value.length);
          return method(value, args);
        })
      : undefined;
  }
  return undefined;
}
