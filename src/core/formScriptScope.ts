/**
 * The names the sandbox knows (§11.1).
 *
 * A script may name a root of the first table and call a root of the second,
 * and nothing else: no `document`, no `window`, no `globalThis`, no `eval`.
 * The members of a root are named beside it, so the parser refuses a member
 * the sandbox does not offer before a statement runs.
 */

/** The roots that offer members, with the members each one offers. */
export const ROOT_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  event: ['value', 'rc', 'change', 'willCommit', 'name', 'source', 'target'],
  this: ['getField'],
  Math: [
    'abs', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'cos', 'E', 'exp', 'floor', 'log',
    'max', 'min', 'PI', 'pow', 'round', 'sin', 'sqrt', 'tan', 'trunc',
  ],
  Number: ['MAX_VALUE', 'MIN_VALUE', 'NaN', 'isInteger', 'isNaN', 'parseFloat', 'parseInt'],
  String: ['fromCharCode'],
  Array: ['isArray'],
  util: ['printf'],
  app: ['alert'],
};

/** The roots a script calls as they stand. */
export const ROOT_CALLABLE = new Set([
  'AFSimple_Calculate',
  'AFNumber_Format',
  'AFPercent_Format',
  'AFRange_Validate',
  'Array',
  'Number',
  'String',
  'isNaN',
  'parseFloat',
  'parseInt',
]);
