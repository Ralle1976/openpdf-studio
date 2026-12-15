/**
 * The command registry (§3).
 *
 * Every command of the workbench is listed here exactly once, with the key
 * combination that triggers it. The shortcuts sheet renders this list, so the
 * documentation cannot drift away from the bindings.
 */

export type ShortcutGroup =
  | 'document'
  | 'view'
  | 'selection'
  | 'pages'
  | 'markup'
  | 'burn'
  | 'find'
  | 'export';

/**
 * What a command is bound to: a key of the workbench, a gesture of the pointer,
 * or a key that acts only where the list of the pages has the focus.
 */
export type ShortcutKind = 'key' | 'pointer' | 'rail';

export interface Shortcut {
  /** Stable command id; also the id of the keyboard event handler. */
  id: string;
  /** The label the user sees in the toolbar and the shortcuts sheet. */
  label: string;
  /** The key combination as it is written on the key cap, e.g. `Ctrl+Shift+S`. */
  keys: string;
  kind: ShortcutKind;
  group: ShortcutGroup;
}

export const SHORTCUTS: readonly Shortcut[] = [
  // Documents
  { id: 'doc.open', label: 'Open document', keys: 'Ctrl+O', kind: 'key', group: 'document' },
  { id: 'doc.close', label: 'Close document', keys: 'Ctrl+W', kind: 'key', group: 'document' },
  { id: 'doc.goto', label: 'Go to page', keys: 'Ctrl+G', kind: 'key', group: 'document' },

  // View
  { id: 'view.nextPage', label: 'Next page', keys: 'Ctrl+↓', kind: 'key', group: 'view' },
  { id: 'view.previousPage', label: 'Previous page', keys: 'Ctrl+↑', kind: 'key', group: 'view' },
  { id: 'view.zoomIn', label: 'Zoom in', keys: 'Ctrl++', kind: 'key', group: 'view' },
  { id: 'view.zoomOut', label: 'Zoom out', keys: 'Ctrl+-', kind: 'key', group: 'view' },
  { id: 'view.fitWidth', label: 'Fit width', keys: 'Ctrl+0', kind: 'key', group: 'view' },
  { id: 'view.fitPage', label: 'Fit page', keys: 'Ctrl+1', kind: 'key', group: 'view' },
  { id: 'view.twoPages', label: 'Two pages', keys: 'Ctrl+2', kind: 'key', group: 'view' },
  { id: 'view.rail', label: 'Toggle thumbnail rail', keys: 'Ctrl+B', kind: 'key', group: 'view' },
  { id: 'view.inspector', label: 'Toggle inspector', keys: 'Ctrl+J', kind: 'key', group: 'view' },

  // Selection
  { id: 'select.one', label: 'Select page', keys: 'Click', kind: 'pointer', group: 'selection' },
  { id: 'select.add', label: 'Add to selection', keys: 'Ctrl+Click', kind: 'pointer', group: 'selection' },
  { id: 'select.range', label: 'Select range', keys: 'Shift+Click', kind: 'pointer', group: 'selection' },
  { id: 'rail.next', label: 'Next page in the rail', keys: '↓', kind: 'rail', group: 'selection' },
  { id: 'rail.previous', label: 'Previous page in the rail', keys: '↑', kind: 'rail', group: 'selection' },
  {
    id: 'rail.extendDown',
    label: 'Extend the selection to the next page in the rail',
    keys: 'Shift+↓',
    kind: 'rail',
    group: 'selection',
  },
  {
    id: 'rail.extendUp',
    label: 'Extend the selection to the previous page in the rail',
    keys: 'Shift+↑',
    kind: 'rail',
    group: 'selection',
  },
  { id: 'rail.first', label: 'First page in the rail', keys: 'Home', kind: 'rail', group: 'selection' },
  { id: 'rail.last', label: 'Last page in the rail', keys: 'End', kind: 'rail', group: 'selection' },
  { id: 'rail.replace', label: 'Select the page under the keys', keys: 'Space', kind: 'rail', group: 'selection' },
  {
    id: 'rail.toggle',
    label: 'Add the page under the keys to the selection',
    keys: 'Ctrl+Space',
    kind: 'rail',
    group: 'selection',
  },
  { id: 'select.all', label: 'Select all pages', keys: 'Ctrl+A', kind: 'key', group: 'selection' },
  { id: 'select.invert', label: 'Invert selection', keys: 'Ctrl+Shift+I', kind: 'key', group: 'selection' },

  // Pages
  { id: 'page.up', label: 'Move page up', keys: 'Alt+↑', kind: 'key', group: 'pages' },
  { id: 'page.down', label: 'Move page down', keys: 'Alt+↓', kind: 'key', group: 'pages' },
  { id: 'page.rotate', label: 'Rotate page 90° clockwise', keys: 'R', kind: 'key', group: 'pages' },
  { id: 'page.rotateBack', label: 'Rotate page 90° counter-clockwise', keys: 'Shift+R', kind: 'key', group: 'pages' },
  { id: 'page.delete', label: 'Delete page', keys: 'Delete', kind: 'key', group: 'pages' },
  { id: 'page.duplicate', label: 'Duplicate page', keys: 'D', kind: 'key', group: 'pages' },
  { id: 'page.crop', label: 'Crop page', keys: 'C', kind: 'key', group: 'pages' },

  // Markup
  { id: 'markup.highlight', label: 'Highlight', keys: 'H', kind: 'key', group: 'markup' },
  { id: 'markup.underline', label: 'Underline', keys: 'U', kind: 'key', group: 'markup' },
  { id: 'markup.strikeout', label: 'Strikeout', keys: 'S', kind: 'key', group: 'markup' },
  { id: 'markup.box', label: 'Box', keys: 'B', kind: 'key', group: 'markup' },
  { id: 'markup.note', label: 'Note', keys: 'N', kind: 'key', group: 'markup' },
  { id: 'markup.cancel', label: 'Cancel armed tool or close a dialog', keys: 'Esc', kind: 'key', group: 'markup' },

  // Flatten
  { id: 'burn.text', label: 'Flatten text', keys: 'T', kind: 'key', group: 'burn' },
  { id: 'burn.stamp', label: 'Flatten stamp', keys: 'A', kind: 'key', group: 'burn' },
  { id: 'burn.watermark', label: 'Flatten slanted text', keys: 'W', kind: 'key', group: 'burn' },
  { id: 'burn.redaction', label: 'Flatten redaction', keys: 'X', kind: 'key', group: 'burn' },
  { id: 'burn.signature', label: 'Flatten signature', keys: 'P', kind: 'key', group: 'burn' },

  // Find
  { id: 'find.next', label: 'Next hit', keys: 'F3', kind: 'key', group: 'find' },
  { id: 'find.previous', label: 'Previous hit', keys: 'Shift+F3', kind: 'key', group: 'find' },

  // History
  { id: 'edit.undo', label: 'Undo', keys: 'Ctrl+Z', kind: 'key', group: 'document' },
  { id: 'edit.redo', label: 'Redo', keys: 'Ctrl+Shift+Z', kind: 'key', group: 'document' },

  // Export
  { id: 'export.split', label: 'Split', keys: 'Ctrl+E', kind: 'key', group: 'export' },
  { id: 'export.extract', label: 'Extract pages', keys: 'Ctrl+Shift+E', kind: 'key', group: 'export' },
  { id: 'export.merge', label: 'Merge', keys: 'Ctrl+M', kind: 'key', group: 'export' },
  { id: 'export.document', label: 'Export document', keys: 'Ctrl+S', kind: 'key', group: 'export' },
  { id: 'export.selection', label: 'Export selection', keys: 'Ctrl+Shift+S', kind: 'key', group: 'export' },
  { id: 'export.sidecar', label: 'Export markup sidecar', keys: 'Ctrl+Alt+S', kind: 'key', group: 'export' },
  { id: 'export.print', label: 'Print', keys: 'Ctrl+P', kind: 'key', group: 'export' },
];

export const SHORTCUT_GROUPS: readonly { id: ShortcutGroup; label: string }[] = [
  { id: 'document', label: 'Document' },
  { id: 'view', label: 'View' },
  { id: 'selection', label: 'Selection' },
  { id: 'pages', label: 'Pages' },
  { id: 'markup', label: 'Markup' },
  { id: 'burn', label: 'Flatten' },
  { id: 'find', label: 'Find' },
  { id: 'export', label: 'Export' },
];

/**
 * The command bound to a key combination, if any. The keys of the rail are
 * left out: they walk the pages only where the list has the focus, and must
 * not run from anywhere else on the page.
 */
export function shortcutByKeys(keys: string): Shortcut | undefined {
  return SHORTCUTS.find((shortcut) => shortcut.kind === 'key' && shortcut.keys === keys);
}

/** The command of the list that carries the id; a name that is not listed is a fault of the code. */
export function shortcutById(id: string): Shortcut {
  const shortcut = SHORTCUTS.find((entry) => entry.id === id);
  if (!shortcut) throw new Error(`No shortcut carries the id "${id}".`);
  return shortcut;
}
