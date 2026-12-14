/**
 * The net under a part of the page.
 *
 * A throw while a part is drawn takes the whole page down unless something
 * catches it. The net stands inside the session, around the workbench, and
 * once more under the root: what the session holds — the open documents,
 * their ink and their history — stays mounted above the workbench, so a part
 * that fails costs nothing of the work.
 *
 * It catches a throw of the drawing, of a lifecycle and of an effect. A throw
 * inside an event handler, or work that was started and fails later, is not
 * caught here: it ends in the message of the workbench.
 */
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

import { useActions } from '../state/actions';
import { useSession } from '../state/context';
import { needsLeaveGuard } from '../state/keepRecord';
import { activeDocument } from '../state/selectors';
import { ErrorBanner } from './ErrorBanner';
import { useWords } from './locale';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** What stands in place of the children after a throw; it gets the way back. */
  fallback?: (tryAgain: () => void) => ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Whoever looks for the cause finds the throw and the part that threw.
    console.error('A part of the page failed to render.', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const tryAgain = (): void => this.setState({ failed: false });
    return (
      this.props.fallback?.(tryAgain) ?? (
        <Crash
          onTryAgain={tryAgain}
          title="OpenPDF Studio could not be started"
          text="Something went wrong while the page was drawn."
        />
      )
    );
  }
}

interface CrashProps {
  onTryAgain: () => void;
  title: string;
  text: string;
  /** A way out that stands beside the two the screen always has. */
  action?: ReactNode;
  /** What stands under the ways out: a warning, a message of the workbench. */
  children?: ReactNode;
}

/** The screen of a failure: what happened, and the ways out of it. */
function Crash({ onTryAgain, title, text, action, children }: CrashProps) {
  const t = useWords();

  return (
    <section className="crash">
      <div role="alert">
        <h1 className="crash__title">{t(title)}</h1>
        <p className="crash__text">{t(text)}</p>
      </div>
      <div className="crash__actions">
        <button type="button" className="btn btn--primary" onClick={onTryAgain}>
          {t('Try again')}
        </button>
        {action}
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          {t('Reload the page')}
        </button>
      </div>
      {children}
    </section>
  );
}

/**
 * The screen of a workbench that failed to draw.
 *
 * The session is still there and says so. The open document can be written
 * from here — a workbench that fails again and again must not be the only way
 * to its work — and a reload that would cost work is named as one.
 */
export function WorkbenchCrash({ onTryAgain }: { onTryAgain: () => void }) {
  const t = useWords();
  const { state, dispatch } = useSession();
  const { exportWorking } = useActions();
  const doc = activeDocument(state);

  return (
    <Crash
      onTryAgain={onTryAgain}
      title={t('The workbench could not be drawn')}
      text={t('Something went wrong while the workbench was drawn. The documents that are open and the work on them are still there.')}
      action={
        doc && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              void exportWorking().catch(() =>
                dispatch({ type: 'error/set', message: t('The document could not be exported.') }),
              )
            }
          >
            {t('Export document')}
          </button>
        )
      }
    >
      {needsLeaveGuard(state) && (
        <p className="crash__note">{t('A reload loses the work this browser does not keep. Export it first.')}</p>
      )}
      {state.error && (
        <ErrorBanner
          message={state.error}
          onDismiss={() => dispatch({ type: 'error/set', message: null })}
        />
      )}
    </Crash>
  );
}
