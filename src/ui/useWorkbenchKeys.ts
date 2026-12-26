import { useMemo } from 'react';

import { useShortcuts } from './useShortcuts';
import { workbenchKeys } from './workbenchKeys';
import type { WorkbenchKeys } from './workbenchKeys';

/**
 * Binds the command registry of the workbench to the keyboard.
 *
 * While a modal stands open the workbench behind it must not react to the
 * keys, so the registry is held back until the modal is gone.
 */
export function useWorkbenchKeys(
  deps: WorkbenchKeys,
  dialogOpen: boolean,
  onOpenHelp?: () => void,
): void {
  const { actions, commands, doc, selectedMarkupId, words, setPosition, setZoomMode, step, toggleTwoPages, openDialog } =
    deps;

  const handlers = useMemo(() => {
    const base = workbenchKeys({
      actions,
      words,
      commands,
      doc,
      selectedMarkupId,
      setPosition,
      setZoomMode,
      step,
      toggleTwoPages,
      openDialog,
    });
    return onOpenHelp ? { ...base, 'help.open': onOpenHelp } : base;
  }, [actions, commands, doc, selectedMarkupId, words, setPosition, setZoomMode, step, toggleTwoPages, openDialog, onOpenHelp]);

  useShortcuts(handlers, dialogOpen);
}
