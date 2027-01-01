/**
 * The cases of the reducer that belong to the kept work: what a start or a
 * session file brought back (§2.13), and the work kept on a sealed file, which
 * waits for the password of its file instead of being lost (§4.22). Null for
 * an action that is none of theirs.
 */
import { normalizeBates } from '../core/bates';
import { normalizeHeaderFooter } from '../core/headerFooter';
import { normalizeWatermark } from '../core/watermark';
import { sameSignature } from './keepRecord';
import { initialState } from './initialState';
import type { Action, SessionState } from './types';
import { addWaiting, newcomer, questionAfter, questionBehind, questionFor, sameWork, withoutWaiting } from './waiting';

export function keepCase(state: SessionState, action: Action): SessionState | null {
  switch (action.type) {
    case 'session/restore': {
      // The documents of the record join the open ones; what is open stays active.
      const order = [...state.order, ...action.docs.map((doc) => doc.id).filter((id) => !state.order.includes(id))];
      // Work on a sealed file that did not wait already asks for its password,
      // as a file of a drop does; a question that stands stays.
      const next = state.passwordRequest ? undefined : newcomer(state.waiting, action.sealed);
      return {
        ...state,
        docs: { ...state.docs, ...Object.fromEntries(action.docs.map((doc) => [doc.id, doc])) },
        order,
        activeDocId: state.activeDocId ?? action.activeId ?? order[0] ?? null,
        waiting: addWaiting(state.waiting, action.sealed),
        passwordRequest: next ? questionFor(next) : state.passwordRequest,
        bates: normalizeBates(action.settings.bates),
        batesEnabled: action.settings.batesEnabled,
        batesScope: action.settings.batesScope,
        flattenForms: action.settings.flattenForms,
        watermark: normalizeWatermark(action.settings.watermark),
        watermarkEnabled: action.settings.watermarkEnabled,
        headerFooter: action.settings.headerFooter
          ? normalizeHeaderFooter(action.settings.headerFooter)
          : state.headerFooter,
        notice: {
          restored: action.docs.map(({ id, name }) => ({ id, name })),
          lost: action.lost,
          unreadable: false,
          // What the boundary could not keep is named, so that a layer that
          // stands without its ink is told apart from one that came back whole.
          ...(action.dropped && action.dropped.length > 0 ? { dropped: action.dropped } : {}),
        },
      };
    }

    case 'keep/set':
      if (state.keep.status === action.status && sameSignature(state.keep.unkept, action.unkept)) return state;
      return { ...state, keep: { status: action.status, unkept: action.unkept } };

    case 'notice/set':
      return { ...state, notice: action.notice };

    case 'password/ask':
      // A question of waiting work that closes lets the file behind it ask, as in a drop.
      if (!action.request && state.passwordRequest?.kept) {
        return { ...state, passwordRequest: questionBehind(state.waiting, state.passwordRequest.kept) };
      }
      return { ...state, passwordRequest: action.request };

    case 'sealed/settle': {
      const { waiting: settled, doc } = action;
      // A question of a drop was answered while this opening ran, or the user
      // turned it down: the work is no longer waiting, and nothing is laid down.
      if (!state.waiting.some((one) => sameWork(one, settled))) return state;
      const passwordRequest = questionAfter(state.waiting, state.passwordRequest, settled);
      const waiting = withoutWaiting(state.waiting, settled);
      if (!doc) {
        // The work does not fit the file the password opened: it is lost, and named.
        const notice = state.notice ?? { restored: [], lost: [], unreadable: false };
        return { ...state, waiting, passwordRequest, notice: { ...notice, lost: [...notice.lost, settled.kept.name] } };
      }
      // The document comes as it was laid: the kept work on it, unsaved against the file it was opened from.
      return {
        ...state,
        docs: { ...state.docs, [doc.id]: doc },
        order: [...state.order, doc.id],
        activeDocId: doc.id,
        search: initialState.search,
        waiting,
        passwordRequest,
        error: null,
      };
    }

    case 'sealed/clear':
      // The question of a waiting file goes with the work; a question of a drop stands.
      return {
        ...state,
        waiting: [],
        passwordRequest: state.passwordRequest?.kept ? null : state.passwordRequest,
      };

    default:
      return null;
  }
}
