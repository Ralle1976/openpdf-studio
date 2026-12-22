import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// The suite runs at the root of the repository, so the sources are one step
// down; the jsdom page names no file of its own to count from.
export const SRC = join(process.cwd(), 'src');

/** Every TypeScript file under a folder, at any depth. */
export function sources(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sources(path));
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(path);
  }
  return found;
}

// The tables of the words: the frame of the workbench, its panels, its later
// tools, the text compare and the rules the workbench checks. A gate reads
// every table, so a word that moves between them keeps its gate.
export const TABLES = [
  'germanWords.ts',
  'germanWordsPanels.ts',
  'germanWordsTools.ts',
  'germanWordsCompare.ts',
  'germanWordsRules.ts',
];
export const isTable = (file: string): boolean => TABLES.includes(basename(file));

const dictText = TABLES.map((name) => readFileSync(join(SRC, 'ui', name), 'utf8')).join('\n');

// The keys of the table, quoted or bare: `Language: 'Sprache'` and
// `'Page {n} / {m}': 'Seite {n} von {m}'` are keys of the same kind.
export const tableKeys: ReadonlySet<string> = new Set(
  [...dictText.matchAll(/^\s*(?:'([^'\n]+)'|([A-Za-z_$][\w$]*))\s*:/gm)]
    .map((match) => match[1] ?? match[2])
    .filter((word): word is string => word !== undefined),
);
