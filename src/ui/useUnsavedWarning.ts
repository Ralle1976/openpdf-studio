import { useEffect } from 'react';

/**
 * Asks before a tab with unsaved work is closed.
 *
 * The close inside the application asks; the tab did not. Work that would be
 * lost with the tab is worth a question, and work the browser keeps is not
 * lost at all: the caller says which of the two stands.
 */
export function useUnsavedWarning(guarded: boolean): void {
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => {
      if (!guarded) return;
      event.preventDefault();
      // The browser asks with its own words; a text of our own is ignored.
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [guarded]);
}
