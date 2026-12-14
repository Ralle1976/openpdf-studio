import { useActions } from '../state/actions';
import { useSession } from '../state/context';
import { keptNotice } from '../state/keepRecord';
import { KeptNotice } from './KeptNotice';

/**
 * The notice of what was brought back, or could not be, and of the work that
 * waits for the password of its file — and whether it stands at all.
 *
 * The notice stands while no question of a kept file stands: the question says
 * the same thing, and closer. Where it stands decides the shell: over the page
 * while a document is open, and in the row of the first screen while nothing
 * is, because there it would cover a way (§4.19).
 */
export function WorkbenchNotice() {
  const { state, dispatch } = useSession();
  const actions = useActions();
  const notice = keptNotice(state);
  if ((notice === null && state.waiting.length === 0) || state.passwordRequest?.kept !== undefined) return null;

  return (
    <KeptNotice
      notice={notice ?? { restored: [], lost: [], unreadable: false }}
      waiting={state.waiting}
      onDiscard={actions.discardKept}
      onUnlock={() => {
        // The question is answered file by file: the one that waits longest asks first.
        const entry = state.waiting[0];
        if (entry) actions.askSealed(entry);
      }}
      onDismiss={() => {
        // A notice of work that a session file carried takes the session's copy
        // with it; the file holds it still. The notice itself goes either way.
        if (state.waiting.length > 0) dispatch({ type: 'sealed/clear' });
        dispatch({ type: 'notice/set', notice: null });
      }}
    />
  );
}
