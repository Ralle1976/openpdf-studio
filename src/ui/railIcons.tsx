/**
 * The icons of the bar of the page operations.
 *
 * The bar used to carry font glyphs: `⟲` and `⟳` are read as undo and redo by
 * most readers, and `✕` and `↑` carry no name at all. Every icon is drawn here
 * in the weight of the interface, so the shape says what the button does, and
 * every button carries the same words as its tooltip.
 */
import type { JSX } from 'react';

function Icon({ children }: { children: JSX.Element | JSX.Element[] }): JSX.Element {
  return (
    <svg className="rail__icon" viewBox="0 0 14 14" aria-hidden="true">
      {children}
    </svg>
  );
}

/** A page turned a quarter turn against the clock. */
export function RotateBackIcon(): JSX.Element {
  return (
    <Icon>
      <path d="M2.05 8.75a5.25 5.25 0 1 0 1.24-5.46L0.58 5.83" />
      <path d="M0.58 2.33v3.5h3.5" />
    </Icon>
  );
}

/** A page turned a quarter turn with the clock. */
export function RotateForwardIcon(): JSX.Element {
  return (
    <Icon>
      <path d="M11.95 8.75a5.25 5.25 0 1 1-1.24-5.46L13.42 5.83" />
      <path d="M13.42 2.33v3.5h-3.5" />
    </Icon>
  );
}

/** A page behind a page. No font glyph of a copy reads well at 16 px. */
export function DuplicateIcon(): JSX.Element {
  return (
    <Icon>
      <rect x="1.5" y="1.5" width="8" height="8" rx="1.2" />
      <path d="M12.5 4.5v6a2 2 0 0 1-2 2h-6" />
    </Icon>
  );
}

/** A cross. */
export function DeleteIcon(): JSX.Element {
  return (
    <Icon>
      <path d="M3 3l8 8M11 3l-8 8" />
    </Icon>
  );
}

/** An arrow that points up the list. */
export function MoveUpIcon(): JSX.Element {
  return (
    <Icon>
      <path d="M7 12V2.5M3.2 6.3L7 2.5l3.8 3.8" />
    </Icon>
  );
}

/** An arrow that points down the list. */
export function MoveDownIcon(): JSX.Element {
  return (
    <Icon>
      <path d="M7 2v9.5M3.2 7.7L7 11.5l3.8-3.8" />
    </Icon>
  );
}
