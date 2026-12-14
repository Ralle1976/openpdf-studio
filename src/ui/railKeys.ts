import type { KeyboardEvent } from 'react';

/** Where a key of the rail goes: along the list, or onto the page the keys stand on. */
export type RailKey = 'next' | 'previous' | 'first' | 'last' | 'replace' | 'toggle';

/**
 * The key of the rail in an event, or null when the key is not one of the rail.
 *
 * The keys do what the clicks on a page do: the arrows and Home and End walk
 * the pages, Space selects the page the keys stand on the way a click does,
 * and with Ctrl it toggles that page. Ctrl with an arrow and Alt with one are
 * commands of the workbench — the next and the previous page, a page moved —
 * wherever the focus stands, so the rail leaves them alone.
 */
export function railKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): RailKey | null {
  const command = event.ctrlKey || event.metaKey;
  if (event.altKey || (command && event.key !== ' ')) return null;

  switch (event.key) {
    case 'ArrowDown':
      return 'next';
    case 'ArrowUp':
      return 'previous';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    case ' ':
      return command ? 'toggle' : 'replace';
    default:
      return null;
  }
}
