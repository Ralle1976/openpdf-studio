/**
 * The roots the sandbox lends a script (§11.1).
 *
 * `event`, `this`, `Math`, the functions of Acrobat, `util` and `app` stand at
 * the top of every script. Each is an object that answers the members named in
 * `formScriptScope.ts` and nothing else: a script cannot walk up from one of
 * them to the page, to a prototype or to a constructor.
 */
import { entryOf } from './formScriptAst';
import {
  afNumberFormat,
  afPercentFormat,
  afRangeValidate,
  afSimpleCalculate,
  textArgument,
} from './formScriptBuiltins';
import type { Sandbox } from './formScriptBuiltins';
import { truncateText } from './formScriptLex';
import { utilPrintf } from './formScriptPrintf';
import { emptyArray, toNumber, toText } from './formScriptValues';
import type { HostObject, Value } from './formScriptValues';

/** The most alerts a run keeps; the first ones say what is wrong. */
const MOST_ALERTS = 20;
/** The longest text one alert may carry out of the sandbox. */
export const MAX_ALERT_LENGTH = 500;

/** An object with members and nothing to call. */
function members(get: (member: string) => Value | undefined): HostObject {
  return { host: 'object', get };
}

/** A function without members. */
function call(call: (args: readonly Value[]) => Value): HostObject {
  return { host: 'object', get: () => undefined, call };
}

const one = (args: readonly Value[]): number => toNumber(args[0]);

/** `Number`, `String` and `Array`: called they build a value, and they offer the members the scope names. */
const NUMBER: HostObject = {
  host: 'object',
  get: (member) =>
    entryOf(NUMBER_MEMBERS, member) ??
    (member === 'isInteger'
      ? call((args) => Number.isInteger(one(args)))
      : member === 'isNaN'
        ? call((args) => Number.isNaN(one(args)))
        : member === 'parseFloat'
          ? call((args) => Number.parseFloat(toText(args[0])))
          : member === 'parseInt'
            ? call((args) => Number.parseInt(toText(args[0]), toNumber(args[1] ?? 10) || 10))
            : undefined),
  call: (args) => toNumber(args[0]),
};

const NUMBER_MEMBERS: Readonly<Record<string, Value>> = {
  MAX_VALUE: Number.MAX_VALUE,
  MIN_VALUE: Number.MIN_VALUE,
  NaN: Number.NaN,
};

/** `Array(n)` is `n` empty places; `Array(a, b)` is `[a, b]`. */
const ARRAY: HostObject = {
  host: 'object',
  get: (member) => (member === 'isArray' ? call((args): Value => Array.isArray(args[0])) : undefined),
  call: (args) => {
    if (args.length === 1 && typeof args[0] === 'number') return emptyArray(Math.max(0, Math.trunc(args[0])));
    return [...args];
  },
};

const MATH: Readonly<Record<string, Value>> = {
  E: Math.E,
  PI: Math.PI,
  abs: call((args) => Math.abs(one(args))),
  acos: call((args) => Math.acos(one(args))),
  asin: call((args) => Math.asin(one(args))),
  atan: call((args) => Math.atan(one(args))),
  atan2: call((args) => Math.atan2(one(args), toNumber(args[1]))),
  ceil: call((args) => Math.ceil(one(args))),
  cos: call((args) => Math.cos(one(args))),
  exp: call((args) => Math.exp(one(args))),
  floor: call((args) => Math.floor(one(args))),
  log: call((args) => Math.log(one(args))),
  max: call((args) => Math.max(...args.map(toNumber))),
  min: call((args) => Math.min(...args.map(toNumber))),
  pow: call((args) => Math.pow(one(args), toNumber(args[1]))),
  round: call((args) => Math.round(one(args))),
  sin: call((args) => Math.sin(one(args))),
  sqrt: call((args) => Math.sqrt(one(args))),
  tan: call((args) => Math.tan(one(args))),
  trunc: call((args) => Math.trunc(one(args))),
};

/** The roots a script may name, built for one run over one field. */
export function rootObjects(sandbox: Sandbox): Map<string, Value> {
  const roots = new Map<string, Value>();

  const event: HostObject = {
    host: 'object',
    get: (member) => {
      if (member === 'value') return sandbox.eventValue;
      if (member === 'rc') return sandbox.eventRc;
      if (member === 'change') return '';
      if (member === 'willCommit') return true;
      if (member === 'name') return sandbox.fieldName;
      if ((member === 'target' || member === 'source') && sandbox.field(sandbox.fieldName)) {
        return { field: sandbox.fieldName };
      }
      return undefined;
    },
    // `event.value` and `event.rc` are the way a script hands its result over.
    set: (member, value) => {
      if (member === 'value') sandbox.eventValue = value;
      else if (member === 'rc') sandbox.eventRc = value !== false && value !== 0 && value !== 'false';
      else return false;
      return true;
    },
  };
  roots.set('event', event);

  roots.set(
    'this',
    members((member) =>
      member === 'getField'
        ? call((args) => {
            const name = textArgument(args, 0);
            return sandbox.field(name) ? { field: name } : null;
          })
        : undefined,
    ),
  );

  roots.set('Math', members((member) => entryOf(MATH, member)));
  roots.set('Number', NUMBER);
  const string: HostObject = {
    host: 'object',
    get: (member) =>
      member === 'fromCharCode'
        ? call((args) => String.fromCharCode(...args.map((value) => Math.trunc(toNumber(value)))))
        : undefined,
    call: (args) => (args.length === 0 ? '' : toText(args[0])),
  };
  roots.set('String', string);
  roots.set('Array', ARRAY);

  roots.set('parseInt', call((args) => Number.parseInt(toText(args[0]), toNumber(args[1] ?? 10) || 10)));
  roots.set('parseFloat', call((args) => Number.parseFloat(toText(args[0]))));
  roots.set('isNaN', call((args) => Number.isNaN(one(args))));

  roots.set('AFSimple_Calculate', call((args) => afSimpleCalculate(args, sandbox)));
  roots.set('AFNumber_Format', call((args) => afNumberFormat(args, sandbox)));
  roots.set('AFPercent_Format', call((args) => afPercentFormat(args, sandbox)));
  roots.set('AFRange_Validate', call((args) => afRangeValidate(args, sandbox)));
  roots.set('util', members((member) => (member === 'printf' ? call(utilPrintf) : undefined)));

  roots.set(
    'app',
    members((member) =>
      member === 'alert'
        ? call((args) => {
            // The alert is no dialog here: its text becomes the hint of the field.
            if (sandbox.alerts.length < MOST_ALERTS) {
              const raw = args.length === 0 ? '' : toText(args[0]!);
              sandbox.alerts.push(truncateText(raw, MAX_ALERT_LENGTH));
            }
            return 0;
          })
        : undefined,
    ),
  );
  return roots;
}
