/**
 * The tree of a form script and the words of its language (§11.1).
 *
 * The tree names every construct the sandbox runs — and nothing else exists:
 * a script that needs a construct outside these types is refused by the
 * parser.
 */

export interface ExpressionNode {
  readonly type:
    | 'literal'
    | 'name'
    | 'array'
    | 'newArray'
    | 'unary'
    | 'update'
    | 'binary'
    | 'logical'
    | 'cond'
    | 'member'
    | 'index'
    | 'call';
  /** The literal: a number, a string, a boolean, null or undefined. */
  readonly value?: number | string | boolean | null;
  /** The name of a variable, of an operator, or of a member. */
  readonly name?: string;
  /** Whether an update stands before its target. */
  readonly prefix?: boolean;
  readonly argument?: ExpressionNode;
  readonly left?: ExpressionNode;
  readonly right?: ExpressionNode;
  readonly test?: ExpressionNode;
  readonly consequent?: ExpressionNode;
  readonly alternate?: ExpressionNode;
  readonly object?: ExpressionNode;
  readonly callee?: ExpressionNode;
  readonly elements?: readonly ExpressionNode[];
  readonly args?: readonly ExpressionNode[];
}

export interface StatementNode {
  readonly type: 'var' | 'expr' | 'if' | 'for' | 'while' | 'function' | 'return' | 'block' | 'empty';
  readonly test?: ExpressionNode;
  readonly consequent?: StatementNode;
  readonly alternate?: StatementNode;
  readonly init?: StatementNode | null;
  readonly update?: ExpressionNode | null;
  readonly body?: StatementNode | readonly StatementNode[];
  readonly expression?: ExpressionNode;
  readonly argument?: ExpressionNode | null;
  readonly name?: string;
  readonly params?: readonly string[];
  /** The names a `var` declares, with the value each starts from. */
  readonly declarations?: readonly { readonly name: string; readonly init: ExpressionNode | null }[];
}

/** A parsed script, ready to run. */
export interface ScriptProgram {
  readonly body: readonly StatementNode[];
  /** The fields the script names when it reads a field: `this.getField("…")` and the list of a calculation. */
  readonly dependencies: readonly string[];
}

/** The names of the subset that begin a statement or a value; a script cannot name them as variables. */
export const KEYWORDS = new Set([
  'var', 'if', 'else', 'for', 'while', 'function', 'return', 'new', 'true', 'false',
  'null', 'undefined', 'typeof', 'this',
]);

/** The entry of a table by a name a script chose: a name of the prototype chain is no entry. */
export function entryOf<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

/** The names of JavaScript the subset leaves out, with the reason a script hears. */
export const REFUSED_KEYWORDS: Readonly<Record<string, string>> = {
  let: 'a block-scoped declaration',
  const: 'a constant',
  class: 'a class',
  try: 'a try statement',
  catch: 'a try statement',
  finally: 'a try statement',
  throw: 'a thrown error',
  switch: 'a switch statement',
  case: 'a switch statement',
  default: 'a switch statement',
  break: 'a break',
  continue: 'a continue',
  do: 'a do loop',
  delete: 'a deletion',
  in: 'an in operator',
  instanceof: 'an instanceof operator',
  void: 'the void operator',
  with: 'a with statement',
  import: 'an import',
  export: 'an export',
  debugger: 'a debugger statement',
  yield: 'a generator',
  async: 'an async function',
  await: 'an await',
  super: 'a super',
  static: 'a static member',
  get: 'an accessor',
  set: 'an accessor',
};

/** The deepest a value or a statement may nest inside another: `((x + 1) * y)` nests two deep. */
export const MAX_NESTING = 48;
