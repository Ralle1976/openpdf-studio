// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { KeptNotice } from '../../src/ui/KeptNotice';
import { LocaleProvider } from '../../src/ui/locale';
import { PasswordDialog } from '../../src/ui/PasswordDialog';
import { kept } from '../state/keepHarness';

afterEach(cleanup);

const SEAL = 'sealed.pdf';

/** Work kept on a sealed file, waiting for its password. */
function waitingOn(inSlot: boolean) {
  const one = kept(SEAL);
  return { kept: one.document, file: new File(['%PDF-1.7'], SEAL), inSlot };
}

function mount(node: ReactNode) {
  return render(<LocaleProvider storage={null} languages={['de']}>{node}</LocaleProvider>);
}

const notice = (waiting: ReturnType<typeof waitingOn>) => (
  <KeptNotice
    notice={{ restored: [], lost: [], unreadable: false }}
    waiting={[waiting]}
    onDiscard={() => undefined}
    onUnlock={() => undefined}
    onDismiss={() => undefined}
  />
);

/** What the banner says, without its buttons. */
const sentence = () => screen.getByTestId('kept-notice').querySelector('span')?.textContent;

describe('the German words of the work kept on a sealed file', () => {
  it('AT-U160 speaks German of the question, and of the work that waits in this browser', () => {
    const question = mount(
      <PasswordDialog name={SEAL} wrong={false} kept onClose={() => undefined} onSubmit={() => undefined} />,
    );
    expect(
      screen.getByText(
        'Die Datei sealed.pdf ist verschlüsselt. Die aufbewahrte Arbeit kommt mit dem Passwort zurück.',
      ),
    ).toBeTruthy();
    // The way out of the question is no refusal of the work.
    expect(screen.getByRole('button', { name: 'Dialog schließen' }).textContent).toBe('Jetzt nicht');

    question.unmount();
    mount(notice(waitingOn(true)));
    expect(sentence()).toBe(
      'Die Arbeit an „sealed.pdf“ wird weiter in diesem Browser aufbewahrt: Sie kommt mit dem Passwort zurück.',
    );
    expect(screen.getByRole('button', { name: 'Passwort eingeben' })).toBeTruthy();
  });

  it('AT-U160 speaks German of the work that waits in a session file', () => {
    mount(notice(waitingOn(false)));
    expect(sentence()).toBe(
      'Die Arbeit an „sealed.pdf“ steht noch in der Sitzungsdatei: Die Datei erneut öffnen und das Passwort eingeben.',
    );
  });
});
