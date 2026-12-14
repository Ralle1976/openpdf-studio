import { useEffect, useRef } from 'react';

/**
 * Closes a modal with the escape key.
 *
 * The listener is bound once, for as long as the modal stands. A callback that
 * changes with every render would unbind and rebind it while the key is on its
 * way, and a listener removed in the middle of a dispatch is not called any
 * more — the key would be swallowed and the modal would stay open.
 */
export function useEscapeToClose(onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
