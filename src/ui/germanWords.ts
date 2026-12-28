/**
 * The German words of the workbench.
 *
 * The English word is the key; where the table does not name a word, the
 * English word stands (see words.ts). The gate of the words
 * (tests/ui/i18n.test.tsx) holds the tables complete beside each other: every
 * word a component asks for stands in one of them, and no word stands in one
 * that no component asks for.
 *
 * This file carries the words of the frame of the workbench — the toolbar,
 * the status bar, the first screen, the banners and the password of a sealed
 * file. The words of the panels, of the later tools, of the text compare and
 * of the rules the workbench checks stand in their own tables beside it.
 */
import { germanCompare } from './germanWordsCompare';
import { germanPanels } from './germanWordsPanels';
import { germanRules } from './germanWordsRules';
import { germanTools } from './germanWordsTools';

/** The German words of the workbench, by their English word. */
export const german: Record<string, string> = {
  // --- toolbar ---
  'Quick access': 'Schnellzugriff',
  'Open document': 'Dokument öffnen',
  Open: 'Öffnen',
  Undo: 'Rückgängig',
  Redo: 'Wiederholen',
  'Quick find': 'Schnellsuche',
  'Find (Ctrl+F)': 'Suchen (Strg+F)',
  'Find previous': 'Vorheriges Ergebnis',
  'Find next': 'Nächstes Ergebnis',
  'Ribbon tabs': 'Menüband-Reiter',
  Home: 'Start',
  Comment: 'Kommentieren',
  Organize: 'Organisieren',
  'Fill & Sign': 'Ausfüllen & Signieren',
  'Protect & Export': 'Schützen & Exportieren',
  'Select and pan': 'Auswählen und verschieben',
  'Select / Pan': 'Auswahl / Hand',
  'Page jump': 'Seitensprung',
  'Zoom presets': 'Zoom-Vorgaben',
  'Zoom out': 'Verkleinern',
  'Zoom in': 'Vergrößern',
  'Fit width': 'Breite einpassen',
  'Fit page': 'Seite einpassen',
  'Two pages': 'Zwei Seiten',
  'Cover page': 'Deckblatt',
  'Split document': 'Dokument teilen',
  Split: 'Teilen',
  'Extract pages': 'Seiten extrahieren',
  Extract: 'Extrahieren',
  'Merge documents': 'Dokumente zusammenführen',
  Merge: 'Zusammenführen',
  'Keyboard shortcuts': 'Tastenkürzel',
  Shortcuts: 'Tastenkürzel',
  'Print document': 'Dokument drucken',
  Print: 'Drucken',
  'Export document': 'Dokument exportieren',
  Export: 'Exportieren',
  'Close everything and clear this browser': 'Alles schließen und diesen Browser leeren',
  'Clear all': 'Alles löschen',
  'No document': 'Kein Dokument',
  Unsaved: 'Ungespeichert',
  Language: 'Sprache',
  English: 'Englisch',
  German: 'Deutsch',

  // --- status bar ---
  'Status bar': 'Statusleiste',
  'No document open': 'Kein Dokument geöffnet',
  'Local · Zero uploads': 'Lokal · Kein Upload',
  'Unsaved changes': 'Ungespeicherte Änderungen',
  'Page {n} / {m}': 'Seite {n} von {m}',
  'Pages {a}–{b} / {m}': 'Seiten {a}–{b} von {m}',
  'Pages {a}, {b} / {m}': 'Seiten {a}, {b} von {m}',
  'Spread {n} / {m}': 'Doppelseite {n} von {m}',
  'Kept in this browser': 'Im Browser aufbewahrt',
  'Not kept — export to save': 'Nicht aufbewahrt — zum Speichern exportieren',
  'Drag on the page to mark': 'Auf der Seite ziehen, um zu markieren',

  // --- the words of the keeping ---
  'Another tab of this site holds the kept work.':
    'Ein anderes Tab dieser Site hält die aufbewahrte Arbeit.',
  'Nothing is kept in this browser, and a reload or a closed tab loses the unsaved work.':
    'In diesem Browser wird nichts aufbewahrt: Ein Neuladen oder ein geschlossenes Tab verliert die ungespeicherte Arbeit.',
  'This browser cannot keep the unsaved work.':
    'Dieser Browser kann die ungespeicherte Arbeit nicht aufbewahren.',

  // --- first screen ---
  'Local PDF Workbench': 'Lokale PDF-Werkbank',
  'Zero uploads · Browser-only': 'Kein Upload · Nur im Browser',
  'Drop a PDF here or choose a file': 'PDF hier ablegen oder Datei wählen',
  'Open a PDF': 'PDF öffnen',
  'Choose a file': 'Datei wählen',
  'The file never leaves this machine — every page is read, edited and written in the browser. Nothing is stored in this browser unless you turn the keeping on below.':
    'Die Datei verlässt diesen Rechner nie — jede Seite wird im Browser gelesen, bearbeitet und geschrieben. In diesem Browser wird nichts gespeichert, solange Sie das Aufbewahren unten nicht einschalten.',
  Press: 'Drücken Sie',
  'to open a document': ', um ein Dokument zu öffnen',
  'Load sample PDF': 'Beispiel-PDF laden',
  '2-page A4 sample report': '2-seitiger A4-Musterbericht',
  'Create blank PDF': 'Leeres PDF erstellen',
  'Empty A4 document': 'Leeres A4-Dokument',
  'Images to PDF (PNG/JPG)': 'Bilder zu PDF (PNG/JPG)',
  'Combine PNG or JPG files': 'PNG- oder JPG-Dateien bündeln',
  'Choose images': 'Bilder wählen',
  'The document could not be built.': 'Das Dokument konnte nicht erstellt werden.',
  'The file could not be read.': 'Die Datei konnte nicht gelesen werden.',
  'The images could not be turned into a document.':
    'Die Bilder konnten nicht in ein Dokument verwandelt werden.',
  'Keep unsaved work in this browser': 'Ungespeicherte Arbeit in diesem Browser aufbewahren',
  'Nothing is stored in this browser unless you turn this switch on. A document with unsaved changes and your saved signatures are kept in the browser profile until exported or discarded. The copy is not encrypted. While the keeping is off, a reload or a closed tab loses the unsaved work.':
    'In diesem Browser wird nichts gespeichert, solange Sie diesen Schalter nicht einschalten. Ein Dokument mit ungespeicherten Änderungen und Ihre gespeicherten Unterschriften werden im Browser-Profil aufbewahrt, bis sie exportiert oder verworfen werden. Die Kopie ist nicht verschlüsselt. Während das Aufbewahren aus ist, verliert ein Neuladen oder ein geschlossenes Tab die ungespeicherte Arbeit.',
  'All documents were closed. Nothing is kept in this browser.':
    'Alle Dokumente wurden geschlossen. In diesem Browser wird nichts aufbewahrt.',
  'All documents were closed, but another tab holds the browser storage slot. The kept copy stays until that tab closes and this tab comes back into view.':
    'Alle Dokumente wurden geschlossen, aber ein anderes Tab hält den Browser-Speicherplatz. Die aufbewahrte Kopie bleibt bestehen, bis jenes Tab geschlossen wird und dieses Tab wieder in den Vordergrund kommt.',
  'All documents were closed, but this browser cannot lock the storage slot to clear it. Clear this site data in your browser settings if a kept copy remains.':
    'Alle Dokumente wurden geschlossen, aber dieser Browser kann den Speicherplatz zum Leeren nicht sperren. Löschen Sie die Websitedaten in den Browsereinstellungen, falls noch eine Kopie vorhanden ist.',
  'All documents were closed, but the kept copy in this browser could not be discarded right now. It will be discarded when this tab comes back into view.':
    'Alle Dokumente wurden geschlossen, aber die aufbewahrte Kopie konnte gerade nicht verworfen werden. Sie wird verworfen, sobald dieses Tab wieder in den Vordergrund kommt.',
  'The pages could not be compared because one page exceeds the line budget.':
    'Die Seiten konnten nicht verglichen werden, weil eine Seite das Zeilenbudget überschreitet.',
  'The pages could not be compared.':
    'Die Seiten konnten nicht verglichen werden.',
  'Writes the work that waits for its password into one file, to carry it to another machine.':
    'Schreibt die Arbeit, die auf ihr Passwort wartet, in eine Datei, um sie auf einen anderen Rechner zu tragen.',

  // --- banners and the words of a failure ---
  'Dismiss message': 'Meldung schließen',
  Discard: 'Verwerfen',
  'Something went wrong.': 'Etwas ist schiefgelaufen.',
  'The document could not be exported.': 'Das Dokument konnte nicht exportiert werden.',
  'The file could not be written.': 'Die Datei konnte nicht geschrieben werden.',
  'That PDF cannot be processed.': 'Dieses PDF kann nicht verarbeitet werden.',
  'This PDF is password protected. Remove the protection first.':
    'Dieses PDF ist passwortgeschützt. Entfernen Sie den Schutz zuerst.',
  // --- the password of a sealed file ---
  'The password of a file': 'Das Passwort einer Datei',
  'Password for the file': 'Passwort für die Datei',
  'The file {name} is sealed.': 'Die Datei {name} ist verschlüsselt.',
  'The file {name} is sealed. The work kept on it comes back with the password.':
    'Die Datei {name} ist verschlüsselt. Die aufbewahrte Arbeit kommt mit dem Passwort zurück.',
  'This password does not open the file.': 'Dieses Passwort öffnet die Datei nicht.',
  'That file is not a session this workbench wrote.':
    'Diese Datei ist keine Sitzung, die diese Werkbank geschrieben hat.',
  'Not now': 'Jetzt nicht',
  'Enter password': 'Passwort eingeben',
  Password: 'Passwort',
  'Open the file': 'Datei öffnen',
  'Password of the file': 'Passwort der Datei',
  'No password': 'Kein Passwort',
  'Seals the export so it opens with this password.':
    'Verschlüsselt den Export, sodass er sich mit diesem Passwort öffnen lässt.',
  'That PDF is readable without a password, but its encryption is one the workbench cannot follow.':
    'Dieses PDF lässt sich ohne Passwort lesen, aber seine Verschlüsselung ist eine, die die Arbeitsoberfläche nicht versteht.',
  'Sealed with AES-256 (revision 6). One password opens the file; it takes no right away. The seal blocks this tab while it writes.':
    'Verschlüsselt mit AES-256 (Revision 6). Ein Passwort öffnet die Datei; es nimmt kein Recht weg. Die Verschlüsselung blockiert diese Registerkarte, während sie schreibt.',
  '{n} page keys the redaction dropped': '{n} Seitenschlüssel, die die Schwärzung entfernt hat',
  '{n} popups and replies that went with their note': '{n} Hinweisfenster und Antworten, die mit ihrer Notiz gingen',
  '{n} lists of offered values that went with their field': '{n} Wertelisten, die mit ihrem Feld gingen',
  '{n} optional-content groups in the file, {m} of them hidden':
    '{n} optionale Ebenen in der Datei, {m} davon verborgen',
  'That file is not a PDF.': 'Diese Datei ist kein PDF.',
  'That PDF could not be read — the file looks damaged.':
    'Dieses PDF konnte nicht gelesen werden — die Datei sieht beschädigt aus.',
  'Select at least one page to export.': 'Wählen Sie mindestens eine Seite zum Exportieren.',
  'Every selected page has been deleted.': 'Alle gewählten Seiten sind gelöscht.',
  'The page list is not a valid range.': 'Die Seitenliste ist kein gültiger Bereich.',
  'Every page of the list has been deleted.': 'Alle Seiten der Liste sind gelöscht.',
  'Every page of the queue has been deleted.': 'Alle Seiten der Warteschlange sind gelöscht.',
  'The merge queue resolves to zero pages.': 'Die Warteschlange des Zusammenführens ergibt keine Seiten.',
  'The separator is not a valid page list.': 'Der Trenner ist keine gültige Seitenliste.',
  'There is no page to write.': 'Es gibt keine Seite zum Schreiben.',
  'There is no page to print.': 'Es gibt keine Seite zum Drucken.',

  // --- sheet and canvas ---
  'Page canvas': 'Seitenfläche',
  'Rendering page': 'Seite wird gerendert',
  'page unavailable': 'Seite nicht verfügbar',
  'Open a document to jump to a page': 'Dokument öffnen, um zu einer Seite zu springen',
  'Select all': 'Alle wählen',
  Invert: 'Umkehren',
  'Export selection ({n})': 'Auswahl exportieren ({n})',
  'Highlight fields': 'Felder hervorheben',
  'Redact all search hits': 'Alle Suchtreffer schwärzen',
  'Redact all ({n})': 'Alle schwärzen ({n})',
  'Redact all hits': 'Alle Treffer schwärzen',
  Tools: 'Werkzeuge',
  'Sanitize and security': 'Bereinigung & Sicherheit',
  printing: 'Drucken',
  copying: 'Kopieren',
  editing: 'Bearbeiten',
  'Sealed with AES-256 (revision 6); restricted rights: no {list}. The seal blocks this tab while it writes.':
    'Mit AES-256 (Revision 6) versiegelt; eingeschränkte Rechte: kein {list}. Das Versiegeln blockiert diesen Tab während des Schreibens.',
  'Sanitized document: {n} hidden items removed': 'Dokument bereinigt: {n} verborgene Elemente entfernt',
  'Kept original size because image re-encoding offered no reduction.':
    'Originalgröße beibehalten, da die Bildkomprimierung keine Einsparung brachte.',
  'The mark {text} on a page, {size} pt, opacity {opacity}, at {angle}°':
    'Die Marke {text} auf einer Seite, {size} pt, Deckkraft {opacity}, bei {angle}°',

  // --- page rail ---
  'Navigation panels': 'Navigationsbereiche',
  Thumbnails: 'Seiten',
  'Document info': 'Dokumentinfo',
  Workspace: 'Arbeitsbereich',
  'No document loaded': 'Kein Dokument geladen',
  'Open a PDF file or start from a template on the right to inspect pages, bookmarks and properties.':
    'Öffnen Sie eine PDF-Datei oder starten Sie rechts mit einer Vorlage, um Seiten, Lesezeichen und Eigenschaften zu prüfen.',
  'File name': 'Dateiname',
  'Page count': 'Seitenzahl',
  'Page size': 'Seitengröße',
  'File size': 'Dateigröße',
  'Page thumbnails': 'Seitenvorschauen',
  'Page operations': 'Seitenoperationen',
  'Rotate page counter-clockwise': 'Seite gegen den Uhrzeigersinn drehen',
  'Rotate page clockwise': 'Seite im Uhrzeigersinn drehen',
  'Duplicate page': 'Seite duplizieren',
  'Delete page': 'Seite löschen',
  'Move page up': 'Seite nach oben',
  'Move page down': 'Seite nach unten',
  Pages: 'Seiten',
  'Page {n}': 'Seite {n}',
  'Page {n}, deleted': 'Seite {n}, gelöscht',
  markup: 'Markierung',
  markups: 'Markierungen',
  'burned layer': 'eingebrannte Ebene',
  'burned layers': 'eingebrannte Ebenen',
  '{n} markup': '{n} Markierung',
  '{n} markups': '{n} Markierungen',
  '{n} burned layer': '{n} eingebrannte Ebene',
  '{n} burned layers': '{n} eingebrannte Ebenen',
  'Create initials': 'Initialen erstellen',
  'Quick marks': 'Schnellzeichen',
  Checkmark: 'Häkchen',
  Cross: 'Kreuz',
  Dot: 'Punkt',
  'Circle mark': 'Kreis',
  'Date stamp': 'Datumsstempel',
  'Place saved {name}': 'Gespeicherte Signatur {name} platzieren',
  'Delete saved {name}': 'Gespeicherte Signatur {name} löschen',
  'No saved signatures yet.': 'Noch keine Signaturen gespeichert.',
  'Create signature': 'Signatur erstellen',
  'Click on the page to place signature': 'Auf die Seite klicken, um die Signatur zu platzieren',
  'Click on the page to place mark': 'Auf die Seite klicken, um das Zeichen zu platzieren',
  and: 'und',
  ...germanPanels,
  ...germanTools,
  ...germanCompare,
  ...germanRules,
};
