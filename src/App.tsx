import type { ComponentProps } from 'react';

import { SessionProvider } from './state/context';
import { ErrorBoundary, WorkbenchCrash } from './ui/ErrorBoundary';
import { LocaleProvider } from './ui/locale';
import { Workbench } from './ui/Workbench';

type AppProps = Pick<ComponentProps<typeof SessionProvider>, 'slot' | 'open' | 'setting'>;

/**
 * OpenPDF Studio — a local-first PDF workbench.
 *
 * The language stands above everything, so the net below it speaks the
 * language of the session too. The session stands above the net: when the
 * workbench fails to draw, the documents, their ink and their history stay
 * where they are.
 */
export function App({ slot, open, setting }: AppProps = {}) {
  return (
    <LocaleProvider>
      <SessionProvider slot={slot} open={open} setting={setting}>
        <ErrorBoundary fallback={(tryAgain) => <WorkbenchCrash onTryAgain={tryAgain} />}>
          <Workbench />
        </ErrorBoundary>
      </SessionProvider>
    </LocaleProvider>
  );
}
