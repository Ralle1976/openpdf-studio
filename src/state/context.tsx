import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Dispatch, ReactNode } from 'react';

import { Keeper } from './keeper';
import type { KeeperHooks } from './keeper';
import { openKeepSetting } from './keepSetting';
import type { KeepSetting } from './keepSetting';
import { openKeepSlot } from './keepStore';
import type { KeepSlot } from './keepStore';
import { openDocument } from './opening';
import { initialState, reducer } from './reducer';
import type { Action, SessionState } from './types';

interface SessionValue {
  state: SessionState;
  dispatch: Dispatch<Action>;
  keeper: Keeper;
  /** The run of the export being written; the handle a cancellation pulls. */
  exportRun: { current: AbortController | null };
}

interface SessionProviderProps {
  children: ReactNode;
  /** The place the unsaved work is kept in; the browser's by default. */
  slot?: KeepSlot;
  /** Opens a kept file; the workbench's path by default. */
  open?: KeeperHooks['open'];
  /** The switch of the keeping; the local storage of the origin by default. */
  setting?: KeepSetting;
}

/** The session as it stands at a start that finds the keeping turned off. */
const STARTED_OFF: SessionState = reducer(initialState, { type: 'keep/set', status: 'off', unkept: [] });

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children, slot, open = openDocument, setting }: SessionProviderProps) {
  const [entry] = useState(() => setting ?? openKeepSetting());
  // The switch is read before the first picture, so none shows the keeping on and then off.
  const [state, dispatch] = useReducer(reducer, entry.off() ? STARTED_OFF : initialState);
  // The keeper is made once: a second one would ask for the slot a second time.
  const [keeper] = useState(() => new Keeper(slot ?? openKeepSlot(), { dispatch, open }, entry));

  useEffect(() => {
    keeper.start();
    return () => keeper.stop();
  }, [keeper]);

  useEffect(() => {
    keeper.sync(state);
  }, [keeper, state]);

  // The run of an export is not state: it is the handle of what is being written,
  // and it survives the pictures the state redraws.
  const exportRun = useRef<AbortController | null>(null);
  const value = useMemo<SessionValue>(() => ({ state, dispatch, keeper, exportRun }), [state, keeper]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a SessionProvider');
  return value;
}
