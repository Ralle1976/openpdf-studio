import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { say } from '../../src/core/formScriptLex';
import { wordsFor } from '../../src/ui/words';
import { SRC, tableKeys } from './wordTables';

// The sandbox throws every sentence as a literal where it stands, with its
// gaps in braces, and a language speaks it its own way. The gate reads the
// sentences where they stand, so one that changes is seen by the table.
const CORE = join(SRC, 'core');
const sandboxText = readdirSync(CORE)
  .filter((name) => name.startsWith('formScript') || name === 'formCalc.ts')
  .map((name) => readFileSync(join(CORE, name), 'utf8'))
  .join('\n');

/** The values of a table of refused words, by its name. */
function valuesOf(name: string): string[] {
  const start = sandboxText.indexOf(`${name}: Readonly<Record<`);
  const end = sandboxText.indexOf('};', start);
  return [...sandboxText.slice(start, end).matchAll(/:\s*'([^'\n]+)'/g)].map((match) => match[1]!);
}

const sentences = new Set<string>();
const literals = (pattern: RegExp, ...groups: number[]): string[] =>
  [...sandboxText.matchAll(pattern)].flatMap((match) => groups.map((group) => match[group] ?? ''));
for (const word of literals(
  /(?:ScriptError\.of\(\s*'\w+'\s*,\s*|\.refuse\(|(?<![\w.])failure\(|(?<![\w.])word: )'([^'\n]+)'/g,
  1,
)) {
  sentences.add(word);
}
for (const word of literals(/built\.kind === 'name' \? '([^'\n]+)' : '([^'\n]+)'/g, 1, 2)) {
  sentences.add(word);
}
for (const word of literals(/^[ \t]+(?:number|string|boolean): '([^'\n]+)'/gm, 1)) {
  sentences.add(word);
}
for (const word of [...valuesOf('REFUSED_KEYWORDS'), ...valuesOf('REFUSED_OPERATORS'), ...valuesOf('VALUE_WORDS')]) {
  sentences.add(word);
}

describe('the sentences of the sandbox', () => {
  it('AT-U152 holds every sentence the sandbox throws, in German', () => {
    // A gate that read no sentence would fail for nothing and pass for everything.
    expect(sentences.size).toBeGreaterThan(60);
    expect([...sentences].filter((word) => !tableKeys.has(word)).sort()).toEqual([]);
    // Every sentence goes through the one door the gate reads.
    expect(sandboxText.match(/new ScriptError\(/g)).toHaveLength(1);
  });

  it('AT-J08 speaks every sentence in German, but for the two words every language writes the same', () => {
    const english = wordsFor('en');
    const german = wordsFor('de');
    for (const word of sentences) {
      if (word === 'null' || word === 'undefined') continue;
      expect(german(word), word).not.toBe(english(word));
    }
  });

  it('AT-J08 fills the gaps of a sentence, and a sentence that stands in a gap', () => {
    const english = wordsFor('en');
    const german = wordsFor('de');
    const budget: Parameters<typeof say>[0] = {
      word: 'the run took more than {budget} steps',
      args: { budget: 50_000 },
    };
    expect(say(budget, english)).toBe('the run took more than 50000 steps');
    expect(say(budget, german)).toBe('Der Lauf brauchte mehr als 50000 Schritte');

    const member: Parameters<typeof say>[0] = {
      word: '{what} has no member "{member}" in the sandbox',
      args: { what: { word: 'null', args: {} }, member: 'value' },
    };
    expect(say(member, english)).toBe('null has no member "value" in the sandbox');
    expect(say(member, german)).toBe('null hat in der Sandbox kein Mitglied „value“');

    const call: Parameters<typeof say>[0] = {
      word: '{what} is not a function',
      args: { what: { word: 'the string {value}', args: { value: '"x"' } } },
    };
    expect(say(call, german)).toBe('die Zeichenkette "x" ist keine Funktion');
    // A gap the sentence does not fill stands as it is.
    expect(say({ word: '"{name}" is not declared', args: {} }, german)).toBe('„{name}“ ist nicht deklariert');
  });
});
