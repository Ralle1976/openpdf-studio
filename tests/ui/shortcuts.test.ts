import { describe, expect, it } from 'vitest';

import { MARKUP_TOOLS } from '../../src/ui/inspectorTools';
import { SHORTCUTS, SHORTCUT_GROUPS, shortcutById, shortcutByKeys } from '../../src/ui/shortcuts';
import { WALL_WORDS, commandsOfRow, commandsOfWall } from './wallCommands';

describe('the shortcut registry', () => {
  it('AT-U01 binds every command of the specification exactly once', () => {
    const named = commandsOfWall().flatMap(commandsOfRow);
    const twice = named.filter((command, index) => named.indexOf(command) !== index);
    expect(twice, 'a command of the specification is named twice').toEqual([]);
    for (const command of named) {
      const matches = SHORTCUTS.filter((shortcut) => shortcut.id === command);
      expect(matches, command).toHaveLength(1);
    }
  });

  it('AT-U01 binds nothing that the specification does not list', () => {
    const named = commandsOfWall().flatMap(commandsOfRow);
    for (const shortcut of SHORTCUTS) {
      expect(named, shortcut.id).toContain(shortcut.id);
    }
  });

  it('AT-U01 uses every key combination only once', () => {
    const keys = SHORTCUTS.filter((shortcut) => shortcut.kind === 'key').map((shortcut) => shortcut.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('AT-U01 gives every command a label and a group', () => {
    const groups = new Set(SHORTCUT_GROUPS.map((group) => group.id));
    for (const shortcut of SHORTCUTS) {
      expect(shortcut.label.length, shortcut.id).toBeGreaterThan(0);
      expect(shortcut.keys.length, shortcut.id).toBeGreaterThan(0);
      expect(groups.has(shortcut.group), shortcut.id).toBe(true);
    }
  });

  it('finds a command by its key combination', () => {
    expect(shortcutByKeys('Ctrl+S')?.id).toBe('export.document');
    expect(shortcutByKeys('Ctrl+Shift+S')?.id).toBe('export.selection');
    expect(shortcutByKeys('Ctrl+Alt+S')?.id).toBe('export.sidecar');
    expect(shortcutByKeys('Ctrl+F19')).toBeUndefined();
  });

  it('does not bind the pointer gestures to the keyboard', () => {
    expect(shortcutByKeys('Click')).toBeUndefined();
    expect(SHORTCUTS.filter((shortcut) => shortcut.kind === 'pointer')).toHaveLength(3);
  });

  it('AT-U118 names the tools of the sheet the way the tools name themselves', () => {
    const label = (id: string) => SHORTCUTS.find((shortcut) => shortcut.id === id)?.label;
    // The sheet said *Sticky note* where the tool says *Note*.
    for (const tool of MARKUP_TOOLS) {
      expect(label(`markup.${tool.kind}`), tool.kind).toBe(tool.label);
    }
    // And it said *Burn in watermark* for a tool the inspector calls *Slanted
    // text*, beside a panel that is the only *Watermark*.
    expect(label('burn.watermark')).toBe('Flatten slanted text');
    expect(label('burn.text')).toBe('Flatten text');
    expect(label('burn.stamp')).toBe('Flatten stamp');
    expect(label('burn.redaction')).toBe('Flatten redaction');
    expect(label('burn.signature')).toBe('Flatten signature');
    expect(SHORTCUT_GROUPS.find((group) => group.id === 'burn')?.label).toBe('Flatten');
  });

  it('AT-U117 speaks one word for the ink that becomes part of the file', () => {
    // *Burn-in* against *Flatten* was one thing under two names, and the note of
    // the redaction said the second while the heading beside it said the first.
    const labels = SHORTCUTS.map((shortcut) => shortcut.label);
    for (const name of labels) {
      expect(name, name).not.toMatch(/burn[- ]in/i);
    }
    expect(SHORTCUT_GROUPS.map((group) => group.label)).not.toContain('Burn-in');
  });

  it('AT-U126 binds the keys the specification names and binds nothing else', () => {
    // The set is what this proves: a key that was added, changed or given up
    // in either of the two shows up here. A key that stands at the wrong
    // command does not — the set does not say which command a key belongs to,
    // and the test below is the one that asks.
    const keysOfWall = new Set(commandsOfWall().flatMap((row) => row.keys));
    expect([...keysOfWall].sort()).toEqual([...new Set(SHORTCUTS.map((s) => s.keys))].sort());
  });

  it('AT-U127 binds every key at the command the specification names', () => {
    // Two commands that swapped their key left the set of keys as it was, so
    // the set could not see it. The wall names the command of every key, so
    // the key of every command is read from the wall and compared with the
    // key the registry binds.
    const rows = commandsOfWall();
    for (const row of rows) {
      const commands = commandsOfRow(row);
      expect(commands.length, row.words).toBe(row.keys.length);
      commands.forEach((command, index) => {
        expect(shortcutById(command).keys, `${row.words}: ${command}`).toBe(row.keys[index]);
      });
    }

    // A word of the wall that no row carries any more is a translation that
    // rotted; it would stand in for the row that took its place.
    const words = rows.map((row) => row.words);
    for (const word of Object.keys(WALL_WORDS)) {
      expect(words, word).toContain(word);
    }
  });
});
