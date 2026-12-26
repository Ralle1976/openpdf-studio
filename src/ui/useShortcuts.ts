import { useEffect, useRef } from 'react';

import { shortcutByKeys } from './shortcuts';

const KEY_ALIASES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  Delete: 'Delete',
};

/**
 * The key combination of an event, written the way the registry writes it.
 */
export function comboFrom(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  let key = event.key;
  if (key === '=') key = '+';
  const alias = KEY_ALIASES[key];
  if (alias) key = alias;
  if (key === '+') {
    // "+" needs the shift key on most layouts; the binding is written without it.
    const index = parts.indexOf('Shift');
    if (index >= 0) parts.splice(index, 1);
  }

  parts.push(key.length === 1 ? key.toUpperCase() : key);
  return parts.join('+');
}

/** An input of one of these types takes no text: it is a setting, not a field. */
const SETTINGS = new Set(['checkbox', 'radio', 'color', 'range', 'button', 'submit', 'reset']);

/** The keys that belong to the field they are pressed in as much as to the page. */
const KEYS_OF_A_FIELD = new Set(['markup.cancel', 'find.next', 'find.previous']);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !SETTINGS.has(target.type);
  return target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
}

/**
 * Binds the command registry to the keyboard.
 *
 * Typing into a field never triggers a shortcut — except the escape key,
 * which disarms the markup tool, and the two keys of the find, which walk the
 * hits from the field they are typed in. A control that takes no text, as a
 * check box or a radio button, leaves the keys to the workbench.
 *
 * A modal holds the keyboard: while one stands open the workbench behind it
 * must not react to the keys, or a page would turn while the user reads a
 * dialog. The escape key belongs to the modal and closes it.
 */
export function useShortcuts(handlers: Record<string, () => void>, held = false): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  const heldByModal = useRef(held);
  heldByModal.current = held;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (heldByModal.current) return;

      // Support `?` for Help Center and `Ctrl+Y` as a familiar Redo alias
      // documented in public/hilfe.html without changing the core SHORTCUTS table.
      if (!isTypingTarget(event.target)) {
        if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const openHelp = latest.current['help.open'];
          if (openHelp) {
            event.preventDefault();
            openHelp();
            return;
          }
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'y'
        ) {
          const redo = latest.current['edit.redo'];
          if (redo) {
            event.preventDefault();
            redo();
            return;
          }
        }
      }

      const shortcut = shortcutByKeys(comboFrom(event));
      if (!shortcut) return;
      if (isTypingTarget(event.target) && !KEYS_OF_A_FIELD.has(shortcut.id)) return;

      const handler = latest.current[shortcut.id];
      if (!handler) return;

      event.preventDefault();
      handler();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
