// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { ENGLISH_LOSS_WORDS, exportLossMessage } from '../../src/core/exportLoss';
import { ENGLISH_KEEP_WORDS } from '../../src/core/keep';
import { LocaleProvider, LocaleSwitch, useWords } from '../../src/ui/locale';
import {
  LOCALE_KEY,
  browserLocale,
  fillWords,
  keepWordsFor,
  lossWordsFor,
  noticeWordsFor,
  storedLocale,
  wordsFor,
} from '../../src/ui/words';
import { SRC, isTable, sources, tableKeys } from './wordTables';

afterEach(() => {
  cleanup();
});

/* ------------------------------------------------------------------ *
 * The gate of the words: the German table beside the components.      *
 * ------------------------------------------------------------------ */

// The components ask with `t('…')`; the registries (shortcuts, tools, inks)
// hold their labels beside them. Both speak single words of the workbench, so
// the scan reads the source without its comments.
const spokenFiles = sources(SRC).filter((file) => {
  if (file.endsWith('.tsx')) return true;
  // The tables are no askers, and words.ts holds examples in its docstring.
  return file.startsWith(join(SRC, 'ui')) && !isTable(file) && !file.endsWith('words.ts');
});
const spoken = new Set<string>();
for (const file of spokenFiles) {
  const text = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
  for (const match of text.matchAll(/\bt\('([^'\n]+)'\)/g)) {
    const asked = match[1];
    if (asked) spoken.add(asked);
  }
  for (const match of text.matchAll(/'([^'\n]+)'/g)) {
    const word = match[1];
    if (!word) continue;
    // A phrase of the workbench begins its sentence in a capital and carries
    // air, or carries a gap that a number or a name fills.
    if (/\{\w+\}/.test(word) || (word.includes(' ') && /^[A-Z]/.test(word))) spoken.add(word);
  }
}

// Phrases of the source that are no words of the workbench.
const ALLOWED = new Set([
  'OpenPDF Studio', // the name of the app, a word in every language
  'A. Signature', // the pattern a signature field shows, no sentence
  // The stack of faces a value is measured with: names of faces, not words
  // of the workbench.
  'Helvetica, Arial, sans-serif',
  // The log of a developer and the crash before the words exist speak no
  // language of the workbench.
  'A part of the page failed to render.',
  'The root container is missing from the page.',
]);

describe('the gate of the words', () => {
  it('AT-U152 holds every word a component asks for', () => {
    const missing = [...spoken].filter((word) => !tableKeys.has(word) && !ALLOWED.has(word)).sort();
    expect(missing).toEqual([]);
  });

  it('AT-U154 leaves no word in the table that no component asks for', () => {
    const rest = sources(SRC)
      .filter((file) => !isTable(file))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    const orphans = [...tableKeys].filter((word) => !rest.includes(word)).sort();
    expect(orphans).toEqual([]);
  });

  it('AT-U155 speaks English as the identity: every key answers itself', () => {
    const t = wordsFor('en');
    for (const word of tableKeys) expect(t(word)).toBe(word);
  });
});

describe('the words of one language', () => {
  it('AT-U156 reads the first start: the stored choice, then the browser', () => {
    expect(storedLocale('de')).toBe('de');
    expect(storedLocale('en')).toBe('en');
    expect(storedLocale('fr')).toBeNull();
    expect(storedLocale(null)).toBeNull();
    expect(storedLocale(undefined)).toBeNull();

    expect(browserLocale(['de-DE', 'en-US'])).toBe('de');
    expect(browserLocale(['en-US', 'de-AT'])).toBe('en');
    expect(browserLocale(['de'])).toBe('de');
    expect(browserLocale([])).toBe('en');
  });

  it('AT-U151 hands the core tables their German words', () => {
    expect(keepWordsFor('en')).toBe(ENGLISH_KEEP_WORDS);
    expect(keepWordsFor('de').kept).toBe('Im Browser aufbewahrt');

    expect(lossWordsFor('en')).toBe(ENGLISH_LOSS_WORDS);
    const loss = lossWordsFor('de');
    expect(loss.documentNames.bookmarks).toBe('die Lesezeichen');
    expect(loss.formNames['radio-groups']).toBe('die Wahlen der Auswahlschaltflächen');
    expect(exportLossMessage(['fields-not-flattened'], loss)).toBe(
      'Ein Formularwert ließ sich nicht in seine Seite einbrennen und bleibt ausfüllbar: Das Leseprogramm zeichnet ihn.',
    );

    const notice = noticeWordsFor('de');
    expect(notice.broughtOne('proof.pdf')).toBe(
      'Die ungespeicherte Arbeit an „proof.pdf“ wurde zurückgeholt.',
    );
    expect(notice.broughtMany(2)).toContain('2 Dokumenten');
  });
});

/* ------------------------------------------------------------------ *
 * The session: the choice of language and what it changes.            *
 * ------------------------------------------------------------------ */

/** A storage that forgets when the test does, so no test reads another's choice. */
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

function Probe() {
  const t = useWords();
  return (
    <main>
      <p data-testid="probe-open">{t('Open document')}</p>
      <p data-testid="probe-page">{fillWords(t, 'Page {n} / {m}', { n: 2, m: 5 })}</p>
      <LocaleSwitch />
    </main>
  );
}

function mountSession({
  storage,
  languages,
  keeping,
}: {
  storage?: ReturnType<typeof memoryStorage> | null;
  languages?: readonly string[];
  keeping?: () => boolean;
} = {}) {
  return render(
    <LocaleProvider storage={storage} languages={languages} keeping={keeping}>
      <Probe />
    </LocaleProvider>,
  );
}

describe('the switch of the language', () => {
  it('AT-U146 switches the words of the workbench in place', () => {
    mountSession({ storage: null, languages: ['en'] });
    expect(screen.getByTestId('probe-open').textContent).toBe('Open document');
    expect(screen.getByTestId('probe-page').textContent).toBe('Page 2 / 5');

    fireEvent.click(screen.getByRole('button', { name: 'German' }));
    expect(screen.getByTestId('probe-open').textContent).toBe('Dokument öffnen');
    expect(screen.getByTestId('probe-page').textContent).toBe('Seite 2 von 5');

    const group = screen.getByRole('group', { name: 'Sprache' });
    expect(within(group).getByRole('button', { name: 'Deutsch' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(group).getByRole('button', { name: 'Englisch' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(document.documentElement.lang).toBe('de');
  });

  it('AT-U147 keeps the choice for the next visit while the keeping is on', () => {
    const store = memoryStorage();
    const session = mountSession({ storage: store, languages: ['en'], keeping: () => true });
    fireEvent.click(screen.getByRole('button', { name: 'German' }));
    session.unmount();
    expect(store.getItem(LOCALE_KEY)).toBe('de');

    // The stored choice wins over the language of the browser.
    mountSession({ storage: store, languages: ['en'], keeping: () => true });
    expect(screen.getByTestId('probe-open').textContent).toBe('Dokument öffnen');
  });

  it('AT-T66 writes nothing while the keeping is off, and speaks the language of the browser at the next visit', () => {
    const store = memoryStorage();
    const session = mountSession({ storage: store, languages: ['en'], keeping: () => false });
    fireEvent.click(screen.getByRole('button', { name: 'German' }));
    // The choice holds for the tab.
    expect(screen.getByTestId('probe-open').textContent).toBe('Dokument öffnen');
    session.unmount();
    expect(store.getItem(LOCALE_KEY)).toBeNull();

    mountSession({ storage: store, languages: ['en'], keeping: () => false });
    expect(screen.getByTestId('probe-open').textContent).toBe('Open document');
  });

  it('Issue #149: does not read the choice while the keeping is off', () => {
    const store = memoryStorage();
    store.setItem(LOCALE_KEY, 'de');
    const asked: string[] = [];
    mountSession({
      storage: {
        getItem: (key: string) => {
          asked.push(key);
          return store.getItem(key);
        },
        setItem: store.setItem,
      },
      languages: ['en'],
      keeping: () => false,
    });
    expect(screen.getByTestId('probe-open').textContent).toBe('Open document');
    expect(asked).toEqual([]);
  });

  it('AT-U148 speaks the language of the browser on the first start', () => {
    mountSession({ storage: null, languages: ['de-DE', 'en-US'] });
    expect(screen.getByTestId('probe-open').textContent).toBe('Dokument öffnen');
  });

  it('AT-U149 falls back to English where no language is named', () => {
    const store = memoryStorage();
    store.setItem(LOCALE_KEY, 'fr');
    mountSession({ storage: store, languages: ['en'], keeping: () => true });
    expect(screen.getByTestId('probe-open').textContent).toBe('Open document');
  });

  it('AT-U150 names the language of the page from the first start', () => {
    document.documentElement.lang = '';
    mountSession({ storage: null, languages: ['de'] });
    expect(document.documentElement.lang).toBe('de');
  });

  it('AT-U153 holds the words where the choice cannot be written', () => {
    const unwriteable = {
      getItem: () => null,
      setItem: () => {
        throw new Error('The origin may not write.');
      },
    };
    mountSession({ storage: unwriteable, languages: ['en'], keeping: () => true });
    fireEvent.click(screen.getByRole('button', { name: 'German' }));
    expect(screen.getByTestId('probe-open').textContent).toBe('Dokument öffnen');
  });
});
