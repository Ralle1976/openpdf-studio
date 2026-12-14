import type { MarkupKind } from '../core/types';

/**
 * The annotation tools of the inspector.
 *
 * The key is the shortcut that arms the tool, the label is what the button
 * says and what the aria-label spells out.
 */
export const MARKUP_TOOLS: { kind: MarkupKind; label: string; key: string }[] = [
  { kind: 'highlight', label: 'Highlight', key: 'H' },
  { kind: 'underline', label: 'Underline', key: 'U' },
  { kind: 'strikeout', label: 'Strikeout', key: 'S' },
  { kind: 'box', label: 'Box', key: 'B' },
  { kind: 'note', label: 'Note', key: 'N' },
];
