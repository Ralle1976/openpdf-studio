/**
 * The words of the workbench, in the two languages it speaks.
 *
 * The English word is the key: a component writes `t('Open document')`, and
 * the language answers with its word for it. Where the German table does not
 * name a word, the English word stands — the workbench never draws an empty
 * place where a word should be.
 *
 * A sentence with gaps is a word as well: `fillWords(t, 'Page {n} of {m}',
 * { n, m })` looks the sentence up first and fills its gaps after.
 *
 * This module is pure: no React, no DOM. The language of the session lives in
 * `locale.tsx` on top of it.
 */

/** The language the workbench speaks. */
export type Locale = 'en' | 'de';

/** The key the choice of language is kept under, in the local storage of the origin. */
export const LOCALE_KEY = 'openpdf-studio-locale';

import { german } from './germanWords';

/** The words of one language: an English word in, the word of the language out. */
export type Words = (english: string) => string;

/** Fills the gaps of a sentence: `fillWords(t, 'Page {n}', { n: 3 })`. */
export function fillWords(
  t: Words,
  english: string,
  args: Record<string, string | number>,
): string {
  return t(english).replace(/\{(\w+)\}/g, (gap, name: string) =>
    name in args ? String(args[name]) : gap,
  );
}

/**
 * The German words of the workbench.
 *
 * The table is written beside the components it belongs to; the gate of the
 * words (tests/ui/i18n.test.tsx) holds it complete: every word a component
 * asks for stands in it, and no word stands in it that no component asks for.
 */


/** The words of a language: the identity for English, the table for German. */
export function wordsFor(locale: Locale): Words {
  if (locale === 'de') return (word) => german[word] ?? word;
  return (word) => word;
}

/** The language a stored entry names; anything else is no language. */
export function storedLocale(value: string | null | undefined): Locale | null {
  return value === 'de' || value === 'en' ? value : null;
}

/**
 * The language of the first start: the language of the browser where it is
 * one the workbench speaks, English otherwise.
 */
export function browserLocale(languages: readonly string[]): Locale {
  // The first language of the browser that names one the workbench speaks
  // decides; a German far down the list does not speak over the languages
  // before it.
  const first = languages.find((tag) => /^(de|en)(-|$)/i.test(tag));
  return first !== undefined && first.toLowerCase().startsWith('de') ? 'de' : 'en';
}

import { ENGLISH_LOSS_WORDS } from '../core/exportLoss';
import type { LossWords } from '../core/exportLoss';
import { ENGLISH_KEEP_WORDS, ENGLISH_NOTICE_WORDS } from '../core/keep';
import type { KeepWords, NoticeWords } from '../core/keep';
import { ENGLISH_DIFF_WORDS } from '../core/diffReportWords';
import type { DiffWords } from '../core/diffReportWords';

/** The German words of the keeping. */
const GERMAN_KEEP_WORDS: KeepWords = {
  kept: 'Im Browser aufbewahrt',
  notKept: 'Nicht aufbewahrt — zum Speichern exportieren',
  blocked: 'Ein anderes Tab dieser Site hält die aufbewahrte Arbeit.',
  off: 'Das Aufbewahren ist aus: Ein Neuladen oder ein geschlossenes Tab verliert die ungespeicherte Arbeit.',
  unavailable: 'Dieser Browser kann die ungespeicherte Arbeit nicht aufbewahren.',
  couldNotKeep: (name) => `Dieser Browser konnte „${name}“ nicht aufbewahren.`,
};

/** The words of the keeping, in the language of the session. */
export function keepWordsFor(locale: Locale): KeepWords {
  return locale === 'de' ? GERMAN_KEEP_WORDS : ENGLISH_KEEP_WORDS;
}

/** The German words of an export report. */
const GERMAN_LOSS_WORDS: LossWords = {
  list: (names) =>
    names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`,
  notCarried: (names) => `Der Export übernimmt ${names} nicht.`,
  formDoesNotList: (names) => `Sein Formular führt ${names} nicht auf.`,
  signature:
    'Eine Signatur des Dokuments gilt nicht für eine Datei, die neu geschrieben wurde.',
  signatureImage:
    'Ein Signaturbild ließ sich nicht in die Datei schreiben: Die Signatur steht ohne ihr Bild da.',
  signatureWithoutInk:
    'Eine Signatur der Workbench trägt keine Tinte und wurde ohne eine geschrieben.',
  fieldsGone: 'Die Formularfelder einer geschwärzten Seite sind weg: Die Seite ist ein Bild.',
  fieldsUnderRedactions:
    'Die im Workbench platzierten Felder unter einer Schwärzung sind weg: Was der Kasten verdeckt, lässt sich nicht lesen.',
  fieldsNotRead:
    'Felder eines Formulars wurden nicht gelesen: Der Export trägt sie weiter, wie die Datei sie zeichnet, nicht als Felder.',
  fieldsKept:
    'Ein Formularwert ließ sich nicht in seine Seite einbrennen und bleibt ausfüllbar: Das Leseprogramm zeichnet ihn.',
  annotationsGone:
    'Die Links und Notizen einer geschwärzten Seite sind Teil ihres Bilds und lassen sich nicht öffnen.',
  linkWithoutTarget: 'Ein Link auf einer exportierten Seite wird ohne sein Ziel geschrieben.',
  documentNames: {
    bookmarks: 'die Lesezeichen',
    attachments: 'die Anhänge',
    'page-labels': 'die Seitenbeschriftungen',
    tags: 'die Tags für Screenreader',
  },
  formNames: {
    buttons: 'die Schaltflächen',
    'radio-groups': 'die Wahlen der Auswahlschaltflächen',
    'signature-fields': 'die Signaturfelder',
  },
};

/** The words of an export report, in the language of the session. */
export function lossWordsFor(locale: Locale): LossWords {
  return locale === 'de' ? GERMAN_LOSS_WORDS : ENGLISH_LOSS_WORDS;
}

/** The German words of a notice of the kept work. */
const GERMAN_NOTICE_WORDS: NoticeWords = {
  broughtOne: (name) => `Die ungespeicherte Arbeit an „${name}“ wurde zurückgeholt.`,
  broughtMany: (count) =>
    `Die ungespeicherte Arbeit an ${count} Dokumenten wurde zurückgeholt.`,
  lost: (names) => `Die Arbeit an ${names} konnte nicht zurückgeholt werden.`,
  unreadable:
    'Die vom letzten Mal aufbewahrte Arbeit konnte nicht gelesen werden. Sie wurde unverändert gelassen.',
  waitingHere: (names) =>
    `Die Arbeit an „${names}“ wird weiter in diesem Browser aufbewahrt: Sie kommt mit dem Passwort zurück.`,
  waitingInFile: (names) =>
    `Die Arbeit an „${names}“ steht noch in der Sitzungsdatei: Die Datei erneut öffnen und das Passwort eingeben.`,
  droppedInk:
    'Die Tinte einer Ebene über ihrer Grenze wurde nicht aufbewahrt: Die Ebene steht ohne sie da.',
  droppedImage:
    'Das Bild einer Ebene konnte nicht aufbewahrt werden: Die Ebene steht ohne es da.',
  droppedText:
    'Ein Text wurde nicht aufbewahrt: Er wird als leer gelesen oder weggelassen.',
};

/** The words of a notice of the kept work, in the language of the session. */
export function noticeWordsFor(locale: Locale): NoticeWords {
  return locale === 'de' ? GERMAN_NOTICE_WORDS : ENGLISH_NOTICE_WORDS;
}

/** The German words of a word-compare report. */
const GERMAN_DIFF_WORDS: DiffWords = {
  title: 'Wortvergleich',
  documents: (left, right) => `${left} im Vergleich mit ${right}`,
  page: (pageIndex) => `Seite ${pageIndex}`,
  similarity: (percent) => `Ähnlichkeit ${percent} %`,
  added: 'hinzugefügt',
  removed: 'entfernt',
  changed: 'geändert',
};

/** The words of a word-compare report, in the language of the session. */
export function diffWordsFor(locale: Locale): DiffWords {
  return locale === 'de' ? GERMAN_DIFF_WORDS : ENGLISH_DIFF_WORDS;
}
