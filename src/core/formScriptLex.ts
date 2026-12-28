/**
 * The words of a form script (§11.1).
 *
 * A script is read sign by sign before anything of it is parsed or run. The
 * reader knows the words of the subset and nothing else: a regular
 * expression, a template string or a sign the subset does not carry is
 * refused here, so the parser never sees a construct the sandbox cannot run.
 */

export type TokenKind = 'number' | 'string' | 'name' | 'punctuator' | 'end';

export interface Token {
  readonly kind: TokenKind;
  /** The word as it stands in the script. */
  readonly text: string;
  /** The value of a number or of a string. */
  readonly value?: number | string;
}

/** Why a script did not run to its end. */
export type ScriptErrorKind =
  /** The script is outside the subset: refused before a statement runs. */
  | 'unsupported'
  /** The run stopped at a limit: the step budget, the call depth, the nesting. */
  | 'limit'
  /** A statement failed while it ran: a member the sandbox does not offer, a value of the wrong kind. */
  | 'failure';

/**
 * A sentence of the sandbox with its gaps: the word as the workbench speaks it
 * in English, and what fills its gaps. A gap may hold a sentence of its own.
 */
export interface ScriptReason {
  readonly word: string;
  readonly args: Readonly<Record<string, string | number | ScriptReason>>;
}

/** The longest text one argument of a sandbox message may carry. */
export const MAX_MESSAGE_ARG_LENGTH = 200;
/** The longest detail text a form issue or sandbox message may hand out. */
export const MAX_ISSUE_DETAIL_LENGTH = 1_000;

/** Cuts a text at `maxLength` characters with a trailing ellipsis so no unbounded string leaves the sandbox. */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, Math.max(0, maxLength));
  return `${text.slice(0, maxLength - 1)}…`;
}

function boundReason(reason: ScriptReason): ScriptReason {
  const keys = Object.keys(reason.args);
  if (keys.length === 0) return reason;
  const bounded: Record<string, string | number | ScriptReason> = {};
  for (const key of keys) {
    const arg = reason.args[key]!;
    if (typeof arg === 'string') bounded[key] = truncateText(arg, MAX_MESSAGE_ARG_LENGTH);
    else if (typeof arg === 'object') bounded[key] = boundReason(arg);
    else bounded[key] = arg;
  }
  return { word: reason.word, args: bounded };
}

/**
 * Speaks a reason in a language: the word as the language names it, and the
 * gaps filled with what they name. A gap the args do not name stays as it is.
 */
export function say(reason: ScriptReason, t: (word: string) => string = (word) => word): string {
  const spoken = t(reason.word).replace(/\{(\w+)\}/g, (gap, name: string) => {
    const arg = reason.args[name];
    if (typeof arg === 'object') return say(arg, t);
    if (typeof arg === 'string') return truncateText(arg, MAX_MESSAGE_ARG_LENGTH);
    return arg === undefined ? gap : String(arg);
  });
  return truncateText(spoken, MAX_ISSUE_DETAIL_LENGTH);
}

export class ScriptError extends Error {
  readonly kind: ScriptErrorKind;
  /** The reason in English. */
  readonly detail: string;
  readonly reason: ScriptReason;

  private constructor(kind: ScriptErrorKind, reason: ScriptReason) {
    super(`${kind}: ${say(reason)}`);
    this.name = 'ScriptError';
    this.kind = kind;
    this.reason = reason;
    this.detail = say(reason);
  }

  /**
   * The error of a reason. The word is a sentence of the workbench with its
   * gaps in braces, never a text put together, so that a language speaks it;
   * what is not a word of the workbench fills a gap.
   */
  static of(kind: ScriptErrorKind, word: string, args: ScriptReason['args'] = {}): ScriptError {
    return new ScriptError(kind, boundReason({ word, args }));
  }
}

/** The longest script the sandbox reads; a longer one is not a calculation. */
export const MAX_SCRIPT_LENGTH = 64 * 1024;

const END: Token = { kind: 'end', text: '' };

const REFUSED_OPERATORS: Readonly<Record<string, string>> = {
  '=>': 'an arrow function',
  '**': 'the exponent operator',
  '<<': 'a bit shift',
  '>>': 'a bit shift',
  '>>>': 'a bit shift',
  '&': 'a bit operator',
  '|': 'a bit operator',
  '^': 'a bit operator',
  '~': 'a bit operator',
};

const OPERATORS = [
  ...Object.keys(REFUSED_OPERATORS),
  '===',
  '!==',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '=',
  '!',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ';',
  '?',
  ':',
  '.',
].sort((a, b) => b.length - a.length);

const NUMBER = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/;
const NAME = /^[A-Za-z_$][A-Za-z0-9_$]*/;

/** The names after which a `/` cannot divide: a regular expression would stand there. */
const OPERAND_KEYWORDS = new Set(['return', 'typeof', 'new']);

function isSpace(code: number): boolean {
  return (
    code === 32 ||
    (code >= 9 && code <= 13) ||
    code === 0xa0 ||
    code === 0xfeff ||
    (code >= 0x2000 && code <= 0x200a)
  );
}

function isNameChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 ||
    code === 36
  );
}

/** Whether the next word has to begin a value; where it has to, a `/` opens a regular expression. */
function expectsOperand(tokens: readonly Token[]): boolean {
  const last = tokens.at(-1);
  if (!last) return true;
  if (last.kind === 'punctuator') return last.text !== ')' && last.text !== ']' && last.text !== '}' && last.text !== '++' && last.text !== '--';
  return last.kind === 'name' && OPERAND_KEYWORDS.has(last.text);
}

/** The text of a string literal, with its escapes read; `index` stands on the opening quote. */
function readString(source: string, index: number): { text: string; end: number } {
  const quote = source[index];
  let text = '';
  let cursor = index + 1;
  while (cursor < source.length) {
    const sign = source[cursor];
    if (sign === quote) return { text, end: cursor + 1 };
    if (sign === '\n' || sign === '\r') break;
    if (sign !== '\\') {
      text += sign;
      cursor += 1;
      continue;
    }
    const escape = source[cursor + 1];
    cursor += 2;
    switch (escape) {
      case 'n': text += '\n'; break;
      case 't': text += '\t'; break;
      case 'r': text += '\r'; break;
      case 'b': text += '\b'; break;
      case 'f': text += '\f'; break;
      case 'v': text += '\v'; break;
      case '0': text += '\0'; break;
      case '\n': break;
      case '\r': if (source[cursor] === '\n') cursor += 1; break;
      case 'x': {
        const hex = source.slice(cursor, cursor + 2);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw ScriptError.of('unsupported', 'an escape of a string is not closed');
        text += String.fromCharCode(Number.parseInt(hex, 16));
        cursor += 2;
        break;
      }
      case 'u': {
        const hex = source.slice(cursor, cursor + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw ScriptError.of('unsupported', 'an escape of a string is not closed');
        text += String.fromCharCode(Number.parseInt(hex, 16));
        cursor += 4;
        break;
      }
      case undefined: break;
      default: text += escape;
    }
  }
  throw ScriptError.of('unsupported', 'a string is not closed');
}

/**
 * Reads a script into its words.
 *
 * Throws a `ScriptError` of the kind `unsupported` for every construct the
 * subset does not carry.
 */
export function lex(source: string): Token[] {
  if (source.length > MAX_SCRIPT_LENGTH) {
    throw ScriptError.of('unsupported', 'the script is longer than {limit} signs', { limit: MAX_SCRIPT_LENGTH });
  }
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const code = source.charCodeAt(index);
    if (isSpace(code)) {
      index += 1;
      continue;
    }

    // A comment is air between the words: the parser never sees it.
    if (code === 0x2f && source[index + 1] === '/') {
      const end = source.indexOf('\n', index);
      index = end < 0 ? source.length : end + 1;
      continue;
    }
    if (code === 0x2f && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      if (end < 0) throw ScriptError.of('unsupported', 'a comment is not closed');
      index = end + 2;
      continue;
    }

    if (code === 0x22 || code === 0x27) {
      const { text, end } = readString(source, index);
      tokens.push({ kind: 'string', text: source.slice(index, end), value: text });
      index = end;
      continue;
    }

    const number = NUMBER.exec(source.slice(index, index + 40))?.[0];
    if (number) {
      if (index + number.length < source.length && isNameChar(source.charCodeAt(index + number.length))) {
        throw ScriptError.of('unsupported', 'a number carries a letter at its end');
      }
      tokens.push({ kind: 'number', text: number, value: Number(number) });
      index += number.length;
      continue;
    }

    const name = NAME.exec(source.slice(index, index + 128))?.[0];
    if (name) {
      tokens.push({ kind: 'name', text: name });
      index += name.length;
      continue;
    }

    // A slash where a value has to stand opens a regular expression.
    if (code === 0x2f && source[index + 1] !== '=') {
      if (expectsOperand(tokens)) {
        throw ScriptError.of('unsupported', 'a regular expression is not part of the subset');
      }
      tokens.push({ kind: 'punctuator', text: '/' });
      index += 1;
      continue;
    }

    const operator = OPERATORS.find((word) => source.startsWith(word, index));
    if (operator) {
      const refused = REFUSED_OPERATORS[operator];
      if (refused) throw ScriptError.of('unsupported', '{what} is not part of the subset', { what: { word: refused, args: {} } });
      tokens.push({ kind: 'punctuator', text: operator });
      index += operator.length;
      continue;
    }

    if (code === 0x60) {
      throw ScriptError.of('unsupported', 'a template string is not part of the subset');
    }
    throw ScriptError.of('unsupported', 'a sign the subset does not carry ({code})', {
      code: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
    });
  }
  return tokens;
}

export { END as END_TOKEN };
