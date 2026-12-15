/**
 * The reader of the words of a script (§11.1).
 *
 * The parser walks the words through this cursor and notes what it sees: the
 * names a script declares, the names it asks for, and the fields it reads.
 */
import { END_TOKEN, lex, ScriptError } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import type { Token } from './formScriptLex';
import type { ExpressionNode } from './formScriptAst';

export class Reader {
  readonly declared = new Set<string>();
  readonly names = new Set<string>();
  readonly dependencies = new Set<string>();
  private readonly tokens: Token[];
  private position = 0;

  constructor(source: string) {
    this.tokens = lex(source);
  }

  peek(): Token {
    return this.tokens[this.position] ?? END_TOKEN;
  }

  next(): Token {
    return this.tokens[this.position++] ?? END_TOKEN;
  }

  /** Whether a punctuator or a word of the language stands here. */
  at(word: string): boolean {
    const found = this.peek();
    return (found.kind === 'punctuator' || found.kind === 'name') && found.text === word;
  }

  eat(word: string): boolean {
    if (!this.at(word)) return false;
    this.position += 1;
    return true;
  }

  expect(word: string): void {
    if (!this.eat(word)) {
      throw this.refuse('"{expected}" was expected and "{found}" stands there', {
        expected: word,
        found: this.peek().text || { word: 'the end', args: {} },
      });
    }
  }

  refuse(word: string, args: ScriptReason['args'] = {}): ScriptError {
    return ScriptError.of('unsupported', word, args);
  }
}

/** Every string that stands in a value, wherever it nests. */
export function stringsOf(node: ExpressionNode, into: Set<string>): void {
  if (node.type === 'literal' && typeof node.value === 'string') into.add(node.value);
  for (const child of [
    node.argument,
    node.left,
    node.right,
    node.test,
    node.consequent,
    node.alternate,
    node.object,
    node.callee,
  ]) {
    if (child) stringsOf(child, into);
  }
  for (const child of [...(node.elements ?? []), ...(node.args ?? [])]) stringsOf(child, into);
}
