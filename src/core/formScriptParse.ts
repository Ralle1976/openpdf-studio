/**
 * The parser of a form script (§11.1).
 *
 * The words of a script are turned into a tree, and the tree holds only what
 * the sandbox runs. Everything else is refused here, before a statement runs:
 * a construct outside the subset, a name that is neither declared nor a root,
 * and a member a root does not offer. A refused script changes no value.
 */
import { entryOf, KEYWORDS, MAX_NESTING, REFUSED_KEYWORDS } from './formScriptAst';
import type { ExpressionNode, ScriptProgram, StatementNode } from './formScriptAst';
import { Reader, stringsOf } from './formScriptReader';
import { ROOT_CALLABLE, ROOT_MEMBERS } from './formScriptScope';

const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);
const EQUALITY = ['==', '!=', '===', '!=='];
const RELATIONAL = ['<', '>', '<=', '>='];
const ADDITIVE = ['+', '-'];
const MULTIPLICATIVE = ['*', '/', '%'];
const UNARY = new Set(['!', '+', '-', 'typeof', '++', '--']);
const TARGETS = new Set(['name', 'member', 'index']);

export function parseScript(source: string): ScriptProgram {
  const reader = new Reader(source);
  const body: StatementNode[] = [];
  while (reader.peek().kind !== 'end') body.push(statement(reader, 0));

  const unknown = [...reader.names].filter(
    (name) => !ROOT_CALLABLE.has(name) && !Object.hasOwn(ROOT_MEMBERS, name) && !reader.declared.has(name),
  );
  if (unknown.length > 0) {
    throw reader.refuse('"{name}" is neither declared nor a root of the sandbox', { name: unknown[0] ?? '' });
  }
  return { body, dependencies: [...reader.dependencies] };
}

function statement(reader: Reader, depth: number): StatementNode {
  if (depth > MAX_NESTING) throw reader.refuse('the statements nest deeper than {depth}', { depth: MAX_NESTING });
  if (reader.eat(';')) return { type: 'empty' };
  if (reader.eat('{')) return block(reader, depth);

  const word = reader.peek();
  if (word.kind === 'name') {
    if (word.text === 'var') return varStatement(reader);
    if (word.text === 'if') return ifStatement(reader, depth);
    if (word.text === 'for') return forStatement(reader, depth);
    if (word.text === 'while') return whileStatement(reader, depth);
    if (word.text === 'function') return functionStatement(reader, depth);
    if (word.text === 'return') {
      reader.next();
      if (reader.eat(';') || reader.at('}') || reader.peek().kind === 'end') {
        return { type: 'return', argument: null };
      }
      const argument = expression(reader, 0);
      reader.eat(';');
      return { type: 'return', argument };
    }
    refuseKeyword(reader, word.text);
  }

  const found = expression(reader, 0);
  reader.eat(';');
  return { type: 'expr', expression: found };
}

function block(reader: Reader, depth: number): StatementNode {
  const body: StatementNode[] = [];
  while (!reader.eat('}')) {
    if (reader.peek().kind === 'end') throw reader.refuse('a block is not closed');
    body.push(statement(reader, depth + 1));
  }
  return { type: 'block', body };
}

function varStatement(reader: Reader): StatementNode {
  reader.next();
  const declarations: { name: string; init: ExpressionNode | null }[] = [];
  for (;;) {
    const name = variableName(reader);
    reader.declared.add(name);
    declarations.push({ name, init: reader.eat('=') ? expression(reader, 0) : null });
    if (!reader.eat(',')) break;
  }
  reader.eat(';');
  return { type: 'var', declarations };
}

function ifStatement(reader: Reader, depth: number): StatementNode {
  reader.next();
  reader.expect('(');
  const test = expression(reader, 0);
  reader.expect(')');
  const consequent = statement(reader, depth + 1);
  const alternate = reader.eat('else') ? statement(reader, depth + 1) : undefined;
  return { type: 'if', test, consequent, alternate };
}

function forStatement(reader: Reader, depth: number): StatementNode {
  reader.next();
  reader.expect('(');
  // The first part is a declaration or an expression, and each ends its own semicolon.
  const init = reader.eat(';') ? null : statement(reader, depth + 1);
  const test = reader.at(';') ? undefined : expression(reader, 0);
  reader.expect(';');
  const update = reader.at(')') ? null : expression(reader, 0);
  reader.expect(')');
  return { type: 'for', init, test, update, body: statement(reader, depth + 1) };
}

function whileStatement(reader: Reader, depth: number): StatementNode {
  reader.next();
  reader.expect('(');
  const test = expression(reader, 0);
  reader.expect(')');
  return { type: 'while', test, body: statement(reader, depth + 1) };
}

function functionStatement(reader: Reader, depth: number): StatementNode {
  reader.next();
  if (reader.at('(')) throw reader.refuse('a function has no name');
  const name = variableName(reader);
  reader.declared.add(name);
  reader.expect('(');
  const params: string[] = [];
  if (!reader.at(')')) {
    for (;;) {
      const param = variableName(reader);
      reader.declared.add(param);
      params.push(param);
      if (!reader.eat(',')) break;
    }
  }
  reader.expect(')');
  reader.expect('{');
  const body: StatementNode[] = [];
  while (!reader.eat('}')) {
    if (reader.peek().kind === 'end') throw reader.refuse('a block is not closed');
    body.push(statement(reader, depth + 1));
  }
  return { type: 'function', name, params, body };
}

/** A name a script declares: not a word of the language, and made of the letters the subset carries. */
function variableName(reader: Reader): string {
  const word = reader.next();
  if (word.kind !== 'name') {
    throw reader.refuse('a name was expected and "{word}" stands there', {
      word: word.text || { word: 'the end', args: {} },
    });
  }
  if (KEYWORDS.has(word.text)) {
    throw reader.refuse('"{name}" is a word of the language and names no variable', { name: word.text });
  }
  refuseKeyword(reader, word.text);
  return word.text;
}

function refuseKeyword(reader: Reader, word: string): void {
  const refused = entryOf(REFUSED_KEYWORDS, word);
  if (refused) throw reader.refuse('{what} is not part of the subset', { what: { word: refused, args: {} } });
}

function expression(reader: Reader, depth: number): ExpressionNode {
  if (depth > MAX_NESTING) throw reader.refuse('a value nests deeper than {depth} brackets', { depth: MAX_NESTING });

  const left = logicalOr(reader, depth);
  const word = reader.peek();
  if (TARGETS.has(left.type) && word.kind === 'punctuator' && ASSIGNMENTS.has(word.text)) {
    reader.next();
    return { type: 'binary', name: word.text, left, right: expression(reader, depth + 1) };
  }
  return left;
}

function logicalOr(reader: Reader, depth: number): ExpressionNode {
  const test = chain(reader, ['||'], 'logical', () => logicalAnd(reader, depth));
  if (!reader.eat('?')) return test;
  const consequent = expression(reader, depth + 1);
  reader.expect(':');
  return { type: 'cond', test, consequent, alternate: expression(reader, depth + 1) };
}

const logicalAnd = (reader: Reader, depth: number): ExpressionNode =>
  chain(reader, ['&&'], 'logical', () => equality(reader, depth));

const equality = (reader: Reader, depth: number): ExpressionNode =>
  chain(reader, EQUALITY, 'binary', () => relational(reader, depth));

function relational(reader: Reader, depth: number): ExpressionNode {
  const found = chain(reader, RELATIONAL, 'binary', () => additive(reader, depth));
  // The operators the subset leaves out stand where `in` and `instanceof` stand.
  if (reader.peek().kind === 'name') refuseKeyword(reader, reader.peek().text);
  return found;
}

const additive = (reader: Reader, depth: number): ExpressionNode =>
  chain(reader, ADDITIVE, 'binary', () => multiplicative(reader, depth));

const multiplicative = (reader: Reader, depth: number): ExpressionNode =>
  chain(reader, MULTIPLICATIVE, 'binary', () => unary(reader, depth + 1));

/** Joins the values of one level of the grammar: `a + b - c` is read left to right. */
function chain(
  reader: Reader,
  operators: readonly string[],
  type: 'binary' | 'logical',
  next: () => ExpressionNode,
): ExpressionNode {
  const accepted = new Set(operators);
  let left = next();
  // A chain is a tree on its side, one branch per operator: the run walks it, so it has an end.
  for (let count = 0; reader.peek().kind === 'punctuator' && accepted.has(reader.peek().text); count += 1) {
    if (count >= MAX_NESTING) throw reader.refuse('a chain of operators is longer than {limit}', { limit: MAX_NESTING });
    const name = reader.next().text;
    left = { type, name, left, right: next() };
  }
  return left;
}

function unary(reader: Reader, depth: number): ExpressionNode {
  const word = reader.peek();
  if ((word.kind === 'punctuator' || word.kind === 'name') && UNARY.has(word.text)) {
    // Operators in front of operators nest as brackets do: the run walks them.
    if (depth > MAX_NESTING) throw reader.refuse('the operators nest deeper than {depth}', { depth: MAX_NESTING });
    reader.next();
    const argument = unary(reader, depth + 1);
    return word.text === '++' || word.text === '--'
      ? { type: 'update', name: word.text, prefix: true, argument }
      : { type: 'unary', name: word.text, argument };
  }
  return postfix(reader, depth);
}

function postfix(reader: Reader, depth: number): ExpressionNode {
  let value = primary(reader, depth);
  // A chain of members, places and calls is a tree on its side, one branch per step: the run walks it, so it has an end.
  for (let count = 0; ; count += 1) {
    if (count >= MAX_NESTING) throw reader.refuse('a chain of members is longer than {limit}', { limit: MAX_NESTING });
    if (reader.eat('.')) {
      const member = reader.next();
      if (member.kind !== 'name') throw reader.refuse('a member was expected after the dot');
      refuseKeyword(reader, member.text);
      const root = value.type === 'name' ? value.name : undefined;
      if (root !== undefined && Object.hasOwn(ROOT_MEMBERS, root) && !ROOT_MEMBERS[root]!.includes(member.text)) {
        throw reader.refuse('{root}.{member} is not part of the sandbox', { root, member: member.text });
      }
      value = { type: 'member', object: value, name: member.text };
    } else if (reader.eat('[')) {
      value = { type: 'index', object: value, argument: expression(reader, depth + 1) };
      reader.expect(']');
    } else if (reader.at('(')) {
      value = call(reader, depth, value);
    } else if (reader.at('++') || reader.at('--')) {
      value = { type: 'update', name: reader.next().text, argument: value };
    } else {
      return value;
    }
  }
}

function call(reader: Reader, depth: number, callee: ExpressionNode): ExpressionNode {
  reader.expect('(');
  const args: ExpressionNode[] = [];
  while (!reader.at(')')) {
    args.push(expression(reader, depth + 1));
    if (!reader.eat(',')) break;
  }
  reader.expect(')');
  const found: ExpressionNode = { type: 'call', callee, args };

  // The order of a form is built from the names a script reads as they stand:
  // the list of `AFSimple_Calculate` and the argument of `this.getField`. A
  // name put together while the script runs is not seen here, and the second
  // run of §11.3 stands for it.
  const reads =
    (callee.type === 'name' && callee.name === 'AFSimple_Calculate' ? args.slice(1) : undefined) ??
    (callee.type === 'member' &&
    callee.name === 'getField' &&
    callee.object?.type === 'name' &&
    callee.object.name === 'this'
      ? args
      : undefined);
  if (reads) for (const argument of reads) stringsOf(argument, reader.dependencies);
  return found;
}

function primary(reader: Reader, depth: number): ExpressionNode {
  const word = reader.next();
  if (word.kind === 'number' || word.kind === 'string') return { type: 'literal', value: word.value };

  if (word.kind === 'punctuator') {
    if (word.text === '(') {
      const inner = expression(reader, depth + 1);
      reader.expect(')');
      return inner;
    }
    if (word.text === '[') {
      const elements: ExpressionNode[] = [];
      while (!reader.at(']')) {
        elements.push(expression(reader, depth + 1));
        if (!reader.eat(',')) break;
      }
      reader.expect(']');
      return { type: 'array', elements };
    }
    throw reader.refuse('a value was expected and "{word}" stands there', { word: word.text });
  }
  if (word.kind === 'end') throw reader.refuse('a value was expected and the script ends');

  if (word.text === 'true' || word.text === 'false') return { type: 'literal', value: word.text === 'true' };
  if (word.text === 'null') return { type: 'literal', value: null };
  if (word.text === 'undefined') return { type: 'literal', value: undefined };
  if (word.text === 'new') {
    // `new` builds an array and nothing else: an object of the page has no place in the sandbox.
    const built = reader.next();
    if (built.kind !== 'name' || built.text !== 'Array') {
      throw reader.refuse(
        built.kind === 'name' ? '"new" builds nothing of "{name}"' : '"new" builds nothing here',
        { name: built.text },
      );
    }
    const args: ExpressionNode[] = [];
    reader.expect('(');
    while (!reader.at(')')) {
      args.push(expression(reader, depth + 1));
      if (!reader.eat(',')) break;
    }
    reader.expect(')');
    return { type: 'newArray', elements: args };
  }
  if (word.text === 'function') throw reader.refuse('a function expression is not part of the subset');
  refuseKeyword(reader, word.text);
  if (KEYWORDS.has(word.text) && word.text !== 'this') {
    throw reader.refuse('"{name}" begins a statement and names no value', { name: word.text });
  }
  reader.names.add(word.text);
  return { type: 'name', name: word.text };
}
