import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { openKeepSetting } from '../state/keepSetting';
import {
  browserLocale,
  LOCALE_KEY,
  storedLocale,
  wordsFor,
  keepWordsFor,
  lossWordsFor,
  noticeWordsFor,
} from './words';
import type { Locale, Words } from './words';

/**
 * The language of the session.
 *
 * The choice is one entry in the local storage of the origin, the way the
 * switch of the keeping is (§2.14): no entry means the language of the
 * browser where the workbench speaks it, English otherwise. The entry follows
 * the keeping: it is written and read only while the switch is on, and the
 * keeper takes it away when the keeping is turned off. Where the entry cannot
 * be read or written, the choice holds for the tab that made it.
 */
interface LocaleProviderProps {
  children: ReactNode;
  /** The storage the choice is kept in; the local storage of the origin. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The languages of the browser, for the first start. */
  languages?: readonly string[];
  /** Whether the keeping is on; the choice stands in the storage only then. */
  keeping?: () => boolean;
}

const LocaleContext = createContext<Locale>('en');
const WordsContext = createContext<Words>(wordsFor('en'));
const SetLocaleContext = createContext<(locale: Locale) => void>(() => {});

/** The languages of the browser, where the browser names them. */
function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages ?? [navigator.language];
}

/** The local storage of the origin, where the browser has one. */
function originStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // A storage the origin may not touch is no storage (§2.14).
    return null;
  }
}

/** The switch of the keeping, read where it stands in the local storage of the origin. */
function keepingOn(): boolean {
  return !openKeepSetting().off();
}

export function LocaleProvider({ children, storage, languages, keeping = keepingOn }: LocaleProviderProps) {
  const store = storage !== undefined ? storage : originStorage();
  const tongues = languages ?? browserLanguages();

  const [locale, setLocale] = useState<Locale>(() => {
    // While the keeping is off the entry is not read: the language is the
    // browser's, as for a visitor who never threw the switch.
    const stored = keeping() ? storedLocale(store?.getItem(LOCALE_KEY) ?? null) : null;
    return stored ?? browserLocale(tongues);
  });

  const choose = (next: Locale): void => {
    setLocale(next);
    // Nothing is written while the keeping is off: the choice holds for this tab only.
    if (!keeping()) return;
    try {
      store?.setItem(LOCALE_KEY, next);
    } catch {
      // Where the choice cannot be written, it holds for this tab only.
    }
  };

  const words = useMemo(() => wordsFor(locale), [locale]);

  // The page names its language for the reader of a screen, on the first
  // start as well: a workbench that speaks German under lang="en" reads wrong.
  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
  }, [locale]);

  return (
    <SetLocaleContext.Provider value={choose}>
      <LocaleContext.Provider value={locale}>
        <WordsContext.Provider value={words}>{children}</WordsContext.Provider>
      </LocaleContext.Provider>
    </SetLocaleContext.Provider>
  );
}

/** The language of the session. */
export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** The words of the session: an English word in, the word of the language out. */
export function useWords(): Words {
  return useContext(WordsContext);
}

/** The choice of language, kept in the local storage of the origin. */
export function useSetLocale(): (locale: Locale) => void {
  return useContext(SetLocaleContext);
}

/** Removes any stored locale preference from browser storage. */
export function clearStoredLocale(storage?: Pick<Storage, 'removeItem'> | null): void {
  try {
    const store = storage !== undefined ? storage : (typeof localStorage === 'undefined' ? null : localStorage);
    store?.removeItem(LOCALE_KEY);
  } catch {
    // Ignore storage removal errors in restricted browser contexts.
  }
}

/** The words of an export report, in the language of the session. */
export function useLossWords() {
  return lossWordsFor(useLocale());
}

/** The words of a notice of the kept work, in the language of the session. */
export function useNoticeWords() {
  return noticeWordsFor(useLocale());
}

/** The words of the keeping, in the language of the session. */
export function useKeepWords() {
  return keepWordsFor(useLocale());
}

/**
 * The switch of the language: the workbench speaks English or German, and the
 * word of the choice stands beside the words it changes.
 */
export function LocaleSwitch() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useWords();

  const spoken: { id: Locale; name: string }[] = [
    { id: 'en', name: 'EN' },
    { id: 'de', name: 'DE' },
  ];

  return (
    <div className="toolbar__locale" role="group" aria-label={t('Language')}>
      {spoken.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          className="btn btn--ghost toolbar__locale-btn"
          aria-label={id === 'en' ? t('English') : t('German')}
          aria-pressed={locale === id}
          onClick={() => setLocale(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
