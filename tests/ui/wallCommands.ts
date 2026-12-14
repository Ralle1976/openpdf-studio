import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SHORTCUTS } from '../../src/ui/shortcuts';

// jsdom serves the module over http, so the tree is read from the working
// directory of the test run instead of from the address of this file.
const ROOT = process.cwd();

/**
 * A row of §3 of the wall: the words the wall uses for a command, the keys it
 * gives that command and the effect it names for it.
 */
export interface WallCommand {
  /** The words of the wall for the command. */
  words: string;
  /** The keys the wall writes, in the order it writes them. */
  keys: string[];
  /** The third column: what the wall says the command does. */
  effect: string;
}

/**
 * The commands of §3, read from the wall.
 *
 * The wall is the only place the commands are written down; the registry names
 * them in its own words. Every row is read as it stands, and the words that
 * the registry names differently are translated in `WALL_WORDS`.
 */
export function commandsOfWall(): WallCommand[] {
  const wall = readFileSync(join(ROOT, 'docs', 'SPEC_WALL.md'), 'utf8');
  const table = wall.slice(wall.indexOf('## 3. Commands'), wall.indexOf('### 3.1'));

  const commands: WallCommand[] = [];
  for (const row of table.split('\n')) {
    if (!row.startsWith('|')) continue;
    const cells = row.split('|');
    // The second column of the table carries the keys of the command.
    const keys = [...(cells[2] ?? '').matchAll(/`([^`]+)`/g)].map((key) => key[1]!);
    if (keys.length === 0) continue; // the head of the table
    commands.push({
      words: (cells[1] ?? '').trim(),
      keys,
      effect: (cells[3] ?? '').trim(),
    });
  }
  return commands;
}

/**
 * The commands of the wall that the registry names in other words.
 *
 * The wall is the source of truth, so its words stand and the registry says
 * which of its commands they are. The ids of a row stand in the order of the
 * keys of that row: the wall writes *Rotate page 90° CW / CCW* with `R` and
 * `Shift+R`, and the first id takes the first key.
 */
export const WALL_WORDS: Record<string, readonly string[]> = {
  'Next / previous page': ['view.nextPage', 'view.previousPage'],
  'Next / previous page in the rail': ['rail.next', 'rail.previous'],
  'Extend the selection in the rail': ['rail.extendDown', 'rail.extendUp'],
  'First / last page in the rail': ['rail.first', 'rail.last'],
  'Zoom in / out': ['view.zoomIn', 'view.zoomOut'],
  'Fit width / fit page': ['view.fitWidth', 'view.fitPage'],
  'Move page up / down': ['page.up', 'page.down'],
  'Rotate page 90° CW / CCW': ['page.rotate', 'page.rotateBack'],
  'Add markup': ['markup.highlight', 'markup.underline', 'markup.strikeout', 'markup.box', 'markup.note'],
  'Next / previous hit': ['find.next', 'find.previous'],
  'Cancel armed tool': ['markup.cancel'],
  'Undo / Redo': ['edit.undo', 'edit.redo'],
  Export: ['export.document'],
};

/**
 * The commands of the registry that a row of the wall names, in the order of
 * the keys of that row.
 */
export function commandsOfRow(row: WallCommand): string[] {
  const named = WALL_WORDS[row.words];
  if (named) return [...named];

  // The other rows of the wall carry the words of the registry unchanged.
  const entry = SHORTCUTS.find((shortcut) => shortcut.label === row.words);
  if (!entry) throw new Error(`The wall names a command the registry does not know: "${row.words}".`);
  return [entry.id];
}

/** The row of the wall that names a command of the registry. */
export function rowOfCommand(id: string): WallCommand {
  const row = commandsOfWall().find((candidate) => commandsOfRow(candidate).includes(id));
  if (!row) throw new Error(`The wall names no command with the id "${id}".`);
  return row;
}
