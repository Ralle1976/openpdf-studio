/**
 * The German words of the panels of the workbench.
 *
 * The English word is the key; where the table does not name a word, the
 * English word stands (see words.ts). The gate of the words
 * (tests/ui/i18n.test.tsx) holds both tables complete beside each other:
 * every word a component asks for stands in one of them, and no word stands
 * in one that no component asks for.
 *
 * This file carries the words of the inspector and its panels, the dialogs
 * (merge, split, extract), the stamps (Bates, watermark), the metadata and
 * the export panel. The words of the frame of the workbench — the toolbar,
 * the status bar, the first screen, the banners — stand in germanWords.ts.
 */

/** The German words of the panels of the workbench, by their English word. */
export const germanPanels: Record<string, string> = {
  // --- inspector groups and panels ---
  Inspector: 'Inspektor',
  'Inspector sections': 'Inspektor-Bereiche',
  All: 'Alle',
  Forms: 'Formulare',
  Find: 'Suchen',
  Markups: 'Markierungen',
  Keeping: 'Aufbewahren',
  'Save the session': 'Sitzung speichern',
  'Writes the open documents with their unsaved work into one file, to carry them to another machine.':
    'Schreibt die geöffneten Dokumente mit ihrer ungespeicherten Arbeit in eine Datei, um sie auf einen anderen Rechner zu tragen.',
  Form: 'Formular',
  Bookmarks: 'Lesezeichen',
  'Bates numbering': 'Bates-Nummerierung',
  'Watermark on export': 'Wasserzeichen beim Export',
  Properties: 'Eigenschaften',
  Page: 'Seite',
  Markup: 'Markierungen',
  'Selected markup': 'Gewählte Markierung',
  Flatten: 'Einbrennen',
  'Flattened layers': 'Eingebrannte Ebenen',
  Documents: 'Dokumente',
  'Open documents': 'Geöffnete Dokumente',
  'Show {name}': '{name} zeigen',
  'Close {name}': '{name} schließen',

  // --- the page of the inspector ---
  'unknown size': 'unbekannte Größe',
  'Rotate counter-clockwise': 'Gegen den Uhrzeigersinn drehen',
  'Rotate clockwise': 'Im Uhrzeigersinn drehen',
  Duplicate: 'Duplizieren',
  'Delete selected pages': 'Gewählte Seiten löschen',
  'Delete pages': 'Seiten löschen',
  'Restore deleted pages': 'Gelöschte Seiten zurückholen',
  Restore: 'Zurückholen',
  Crop: 'Zuschneiden',
  'Crop page': 'Seite zuschneiden',
  'Cropped page': 'Zugeschnittene Seite',
  'Reset crop': 'Zuschnitt zurücksetzen',
  'Cropped to {width} × {height} pt': 'Zugeschnitten auf {width} × {height} pt',
  'What lies outside the crop stays in the file — redact it to take it out.':
    'Was außerhalb des Zuschnitts liegt, bleibt in der Datei — mit Redigieren wird es entfernt.',
  'Drag on the page to keep the part the file carries.':
    'Auf der Seite ziehen, um den Teil zu behalten, den die Datei trägt.',
  'Drag on the page to keep the part the file carries':
    'Auf der Seite ziehen, um den Teil zu behalten, den die Datei trägt',
  'Export pages': 'Seiten exportieren',
  'Pages to export': 'Zu exportierende Seiten',
  'Export the listed pages': 'Die genannten Seiten exportieren',

  // --- the tools of a page ---
  'Markup tools': 'Markierwerkzeuge',
  'Markup colour': 'Tinte der Markierungen',
  '{label} ({key})': '{label} ({key})',
  highlight: 'Hervorhebung',
  underline: 'Unterstrichen',
  strikeout: 'Durchgestrichen',
  box: 'Rahmen',
  note: 'Notiz',
  Highlight: 'Hervorheben',
  Underline: 'Unterstreichen',
  Strikeout: 'Durchstreichen',
  Box: 'Rahmen',
  Note: 'Notiz',
  'Note body': 'Text der Notiz',
  '{kind} on page {n}': '{kind} auf Seite {n}',
  'Delete {kind} on page {n}': '{kind} auf Seite {n} löschen',
  'Delete markup': 'Markierung löschen',
  'No markup yet.': 'Noch keine Markierungen.',
  'p. {n}': 'S. {n}',

  // --- the tools that flatten ink ---
  'Flatten tools': 'Einbrennwerkzeuge',
  'Drag on the page': 'Auf der Seite ziehen',
  Stamp: 'Stempel',
  'Click on the page': 'Auf die Seite klicken',
  'Slanted text': 'Schräger Text',
  Redact: 'Schwärzen',
  'Drag over what to remove': 'Über das zu Entfernende ziehen',
  'Signature (draw or type)': 'Signatur (zeichnen oder tippen)',
  Sign: 'Signieren',
  'Text of the burned layer': 'Text der Ebene',
  'Size (pt)': 'Größe (pt)',
  'Font size in points': 'Schriftgröße in Punkten',
  'Ink colour': 'Tintenfarbe',
  '{name} ink': 'Tinte: {name}',
  Amber: 'Bernstein',
  Green: 'Grün',
  Cyan: 'Cyan',
  Magenta: 'Magenta',
  Blue: 'Blau',
  Red: 'Rot',
  Slate: 'Schiefer',
  Black: 'Schwarz',
  Teal: 'Blaugrün',
  'Flattened ink becomes part of the file. A redaction is flattened on export, so the text underneath it is gone for good.':
    'Eingebrannte Tinte wird Teil der Datei. Eine Schwärzung wird beim Export eingebrannt, sodass der Text darunter für immer weg ist.',
  'No flattened ink yet.': 'Noch keine eingebrannte Tinte.',
  'Text of the layer': 'Text der Ebene',
  Size: 'Größe',
  Angle: 'Winkel',
  'Angle in degrees': 'Winkel in Grad',
  'Delete burned layer': 'Eingebrannte Ebene löschen',
  'Delete layer': 'Ebene löschen',
  Redaction: 'Schwärzung',
  Signature: 'Signatur',
  'Signature kind': 'Art der Signatur',
  '{n} stroke': '{n} Strich',
  '{n} strokes': '{n} Striche',
  'Signature pad': 'Signaturfeld',
  Draw: 'Zeichnen',
  Type: 'Tippen',
  'Clear signature': 'Signatur löschen',
  Clear: 'Löschen',
  Name: 'Name',
  'Typed signature': 'Getippte Signatur',
  'The signature is placed on the page with the next click, and it is burned into the file.':
    'Die Signatur wird mit dem nächsten Klick auf die Seite gesetzt und in die Datei eingebrannt.',
  'Place the signature': 'Die Signatur setzen',
  'Place signature': 'Signatur setzen',

  // --- find ---
  'Find in document': 'Im Dokument suchen',
  'no hits': 'keine Treffer',
  '{n} of {m}': '{n} von {m}',
  'Previous hit': 'Vorheriger Treffer',
  'Next hit': 'Nächster Treffer',

  // --- form ---
  'Form fields': 'Formularfelder',
  'Interactive form fields': 'Interaktive Formularfelder',
  'Highlight form fields': 'Formularfelder hervorheben',
  fields: 'Felder',
  changed: 'geändert',
  hidden: 'verborgen',
  required: 'erforderlich',
  '{name} on page {n}': '{name} auf Seite {n}',
  '{name}: {option} on page {n}': '{name}: {option} auf Seite {n}',
  'Locate {name} (p. {n})': '{name} auf Seite {n} zeigen',
  'The document hides this field on the page.':
    'Das Dokument verbirgt dieses Feld auf der Seite.',
  'The document hides a box of this field on the page.':
    'Das Dokument verbirgt eine Box dieses Felds auf der Seite.',
  'This document has no form fields.': 'Dieses Dokument hat keine Formularfelder.',
  'Reset {name}': '{name} zurücksetzen',
  Reset: 'Zurücksetzen',
  'Flatten fields on export': 'Felder beim Export einbrennen',
  'Flattening bakes the values into the pages, so they can no longer be edited.':
    'Das Einbrennen schreibt die Werte in die Seiten, sodass sie nicht mehr geändert werden können.',
  'Create fields': 'Felder erstellen',
  'Form field tools': 'Werkzeuge für Formularfelder',
  'Radio group': 'Radio-Gruppe',
  'Signature field': 'Signaturfeld',
  'Created fields': 'Erstellte Felder',
  'Options (comma separated)': 'Optionen (mit Komma getrennt)',
  Value: 'Wert',
  Delete: 'Löschen',
  'Delete {name}': '{name} löschen',
  'Name of {name}': 'Name von {name}',
  'Options of {name}': 'Optionen von {name}',
  'Value of {name}': 'Wert von {name}',
  'The fields stay interactive in the exported file. A redaction drawn over a field takes it off the page on export.':
    'Die Felder bleiben in der exportierten Datei interaktiv. Eine Schwärzung über einem Feld nimmt es beim Export von der Seite.',

  // --- merge ---
  'Every open document adds the pages of its range to one file, in this order.':
    'Jedes offene Dokument fügt die Seiten seines Bereichs in dieser Reihenfolge in eine Datei.',
  'Add a PDF to the merge': 'Ein PDF zum Zusammenführen hinzufügen',
  'Add a document to the merge': 'Ein Dokument zum Zusammenführen hinzufügen',
  'Add a document': 'Dokument hinzufügen',
  '{n} page': '{n} Seite',
  '{n} pages': '{n} Seiten',
  '{n} deleted': '{n} gelöscht',
  'Page range of {name}': 'Seitenbereich von {name}',
  'Move {name} up in the queue': '{name} in der Warteschlange nach oben',
  'Move {name} down in the queue': '{name} in der Warteschlange nach unten',
  Output: 'Ausgabe',
  'No page of this document is named': 'Keine Seite dieses Dokuments ist genannt',
  'No document is open — add one to merge.':
    'Kein Dokument ist offen — fügen Sie eines hinzu, um zusammenzuführen.',
  'No page of any document is named — nothing would be written.':
    'Keine Seite eines Dokuments ist genannt — es würde nichts geschrieben.',
  Cancel: 'Abbrechen',
  'Close dialog': 'Dialog schließen',
  'Merge and export': 'Zusammenführen und exportieren',
  'Merge & export': 'Zusammenführen & exportieren',

  // --- split ---
  'Name the first page of every part.': 'Nennen Sie die erste Seite jedes Teils.',
  Separator: 'Trenner',
  'Example:': 'Beispiel:',
  'splits a six page document into pages 1-3 and 4-6.':
    'teilt ein Dokument mit sechs Seiten in die Seiten 1-3 und 4-6.',
  'The page list must ascend': 'Die Seitenliste muss aufsteigen',
  'Not a page number': 'Keine Seitenzahl',
  'The separator must ascend': 'Der Trenner muss aufsteigen',
  'Part {n} · pages {a}-{b}': 'Teil {n} · Seiten {a}-{b}',
  'Parts of {typed}': 'Teile von {typed}',
  Parts: 'Teile',
  'No part to preview.': 'Kein Teil für die Vorschau.',
  'No part to preview — type the separator above.':
    'Kein Teil für die Vorschau — geben Sie oben den Trenner ein.',
  '{n} file in total.': '{n} Datei insgesamt.',
  '{n} files in total.': '{n} Dateien insgesamt.',
  'Every page of these parts has been deleted — nothing would be written.':
    'Alle Seiten dieser Teile sind gelöscht — es würde nichts geschrieben.',
  ' · no page left': ' · keine Seite übrig',
  'Split and export': 'Teilen und exportieren',
  'Split & export': 'Teilen & exportieren',

  // --- extract ---
  'Name the pages to take out —':
    'Geben Sie die Seiten an, die herausgenommen werden sollen —',
  'takes the first three pages, the fifth and the eighth to the tenth. Pages that are not listed stay out of the result.':
    'nimmt die ersten drei Seiten, die fünfte und die Seiten acht bis zehn. Seiten, die nicht genannt sind, bleiben außen vor.',
  'Nothing to write.': 'Nichts zu schreiben.',
  'No pages named yet.': 'Noch keine Seiten genannt.',
  'Page {n} is not in this document.': 'Seite {n} ist nicht in diesem Dokument.',
  'Pages {n} are not in this document.': 'Die Seiten {n} sind nicht in diesem Dokument.',
  '{label} ({hint})': '{label} ({hint})',
  'Write the pages into one file': 'Die Seiten in eine Datei schreiben',
  'One file': 'Eine Datei',
  'Write one file per range': 'Eine Datei je Bereich schreiben',
  'One file per range': 'Eine Datei je Bereich',
  'Pages in the output': 'Seiten in der Ausgabe',
  'Files to write': 'Zu schreibende Dateien',
  'One file with one page.': 'Eine Datei mit einer Seite.',
  'One file with {n} pages.': 'Eine Datei mit {n} Seiten.',
  ' · deleted': ' · gelöscht',
  'Extract & export': 'Extrahieren & exportieren',
  'Extract each range & export': 'Jeden Bereich extrahieren & exportieren',

  // --- bates ---
  'Stamp pages with a Bates number': 'Seiten mit einer Bates-Nummer stempeln',
  Prefix: 'Präfix',
  'Bates prefix': 'Bates-Präfix',
  'Start number': 'Startnummer',
  'Bates start number': 'Bates-Startnummer',
  Digits: 'Stellen',
  'Bates digits': 'Bates-Stellen',
  Position: 'Position',
  'Bates position': 'Bates-Position',
  'Top left': 'Oben links',
  'Top center': 'Oben mittig',
  'Top right': 'Oben rechts',
  'Bottom left': 'Unten links',
  'Bottom center': 'Unten mittig',
  'Bottom right': 'Unten rechts',
  'Footer text': 'Fußzeilentext',
  'Bates footer text': 'Bates-Fußzeilentext',
  'First stamp': 'Erster Stempel',
  'Pages that carry a stamp': 'Seiten mit einem Stempel',
  'Stamp all pages': 'Alle Seiten stempeln',
  'All pages': 'Alle Seiten',
  'Stamp selected pages': 'Gewählte Seiten stempeln',
  'Selected pages': 'Gewählte Seiten',
  'The numbers run over the stamped pages in the order of the export.':
    'Die Nummern laufen über die gestempelten Seiten in der Reihenfolge des Exports.',

  // --- watermark ---
  'Watermark the exported pages': 'Die exportierten Seiten mit der Marke versehen',
  Text: 'Text',
  'Watermark text': 'Text der Marke',
  'Watermark size': 'Größe der Marke',
  'Opacity (0–1)': 'Deckkraft (0–1)',
  'Watermark opacity': 'Deckkraft der Marke',
  'Angle (°)': 'Winkel (°)',
  'Watermark angle': 'Winkel der Marke',
  Colour: 'Farbe',
  'Watermark colour': 'Farbe der Marke',
  'Pages that carry the watermark': 'Seiten mit der Marke',
  'Page range': 'Seitenbereich',
  'Watermark page range': 'Seitenbereich der Marke',
  'The page list names no page': 'Die Seitenliste nennt keine Seite',
  'One page carries the mark.': 'Eine Seite trägt die Marke.',
  '{n} pages carry the mark.': '{n} Seiten tragen die Marke.',
  'Even pages': 'Gerade Seiten',
  'Odd pages': 'Ungerade Seiten',
  'The mark is burned into the exported pages and cannot be taken out afterwards. The even and the odd pages count the pages of the exported file, not the pages of the source.':
    'Die Marke wird in die exportierten Seiten eingebrannt und lässt sich hinterher nicht herausnehmen. Die geraden und die ungeraden Seiten zählen die Seiten der exportierten Datei, nicht die Seiten der Quelle.',

  // --- metadata ---
  'Document properties': 'Dokumenteigenschaften',
  Title: 'Titel',
  Author: 'Autor',
  Subject: 'Betreff',
  Keywords: 'Schlüsselwörter',
  Creator: 'Ersteller',
  Producer: 'Produzent',
  'not set': 'nicht gesetzt',
  'Strip metadata': 'Eigenschaften entfernen',
  'Restore metadata': 'Eigenschaften zurückholen',
  'The exported file carries no properties at all — not even the ones of the source.':
    'Die exportierte Datei trägt überhaupt keine Eigenschaften — nicht einmal die der Quelle.',
  'The properties above are written into the exported file.':
    'Die Eigenschaften oben werden in die exportierte Datei geschrieben.',

  // --- export panel ---
  Compression: 'Komprimierung',
  'Compression of the export': 'Komprimierung des Exports',
  Off: 'Aus',
  Low: 'Niedrig',
  Medium: 'Mittel',
  High: 'Hoch',
  'The pages stay as they are: the text of the file stays text.':
    'Die Seiten bleiben, wie sie sind: Der Text der Datei bleibt Text.',
  '72 dpi: a small file and soft pictures.': '72 dpi: eine kleine Datei und weiche Bilder.',
  '120 dpi: a good trade between the size of the file and the sharpness.':
    '120 dpi: ein guter Tausch zwischen der Größe der Datei und der Schärfe.',
  '180 dpi: sharp pictures and a bigger file.': '180 dpi: scharfe Bilder und eine größere Datei.',
  'Keep the words': 'Worte behalten',
  '72 dpi: the pictures of the pages shrink, the words stay words.':
    '72 dpi: Die Bilder der Seiten schrumpfen, die Worte bleiben Worte.',
  '120 dpi: the pictures of the pages shrink, the words stay words.':
    '120 dpi: Die Bilder der Seiten schrumpfen, die Worte bleiben Worte.',
  '180 dpi: the pictures of the pages shrink, the words stay words.':
    '180 dpi: Die Bilder der Seiten schrumpfen, die Worte bleiben Worte.',
  'Export the pages as PNG': 'Die Seiten als PNG exportieren',
  'Export as PNG': 'Als PNG exportieren',
  'Export the pages as JPG': 'Die Seiten als JPG exportieren',
  'Export as JPG': 'Als JPG exportieren',
  'Black ink only': 'Nur schwarze Tinte',
  'Translucent ink stays translucent': 'Durchscheinende Tinte bleibt durchscheinend',
  'Marks every visible text-layer hit for redaction; reviewed and cut cleanly on export.':
    'Markiert jeden sichtbaren Texttreffer zur Schwärzung; wird beim Export geprüft und sauber entfernt.',
  'Reset all fields': 'Alle Felder zurücksetzen',
  'Reset all': 'Alle zurücksetzen',
  'Space usage audit': 'Speicheranalyse',
  'Images ({n})': 'Bilder ({n})',
  'Fonts ({n})': 'Schriften ({n})',
  'Content streams': 'Seiteninhalte',
  'Other objects': 'Weitere Objekte',
  '{n} duplicate streams ({size}) and {m} unused resources will be cleaned on export.':
    '{n} doppelte Datenströme ({size}) und {m} ungenutzte Ressourcen werden beim Export bereinigt.',
  'This file has no re-compressible images; existing size is kept.':
    'Diese Datei enthält keine neu komprimierbaren Bilder; die Größe bleibt unverändert.',
  'Sanitize document on export': 'Dokument beim Export bereinigen',
  'Strips metadata, hidden annotations, hidden layers, attachments, scripts and private data while keeping form values.':
    'Entfernt Metadaten, versteckte Anmerkungen, verborgene Ebenen, Anhänge, Skripte und private Daten unter Beibehaltung der Formularwerte.',
  'AES-256 (revision 6)': 'AES-256 (Revision 6)',
  'Allow printing': 'Drucken erlauben',
  'Allow copying text and graphics': 'Kopieren von Text und Grafik erlauben',
  'Allow editing and forms': 'Bearbeiten und Formulare erlauben',
  'The picture was proven by reading it back': 'Das Bild wurde durch Rücklesen bestätigt',
  page: 'Seite',
  at: 'bei',
  '{n} hidden annotation': '{n} versteckte Anmerkung',
  '{n} hidden annotations': '{n} versteckte Anmerkungen',
  'translucent ink': 'durchscheinende Tinte',

  // --- the sheet of the shortcuts ---
  Close: 'Schließen',
  'Close shortcuts': 'Tastenkürzel schließen',
  Document: 'Dokument',
  View: 'Ansicht',
  Selection: 'Auswahl',
  'Close document': 'Dokument schließen',
  'Go to page': 'Zu Seite gehen',
  'Page number': 'Seitennummer',
  'Next page': 'Nächste Seite',
  'Previous page': 'Vorherige Seite',
  'Toggle thumbnail rail': 'Leiste der Seitenvorschauen umschalten',
  'Toggle inspector': 'Inspektor umschalten',
  'Select page': 'Seite wählen',
  'Add to selection': 'Zur Auswahl hinzufügen',
  'Select range': 'Bereich wählen',
  'Next page in the rail': 'Nächste Seite in der Leiste',
  'Previous page in the rail': 'Vorherige Seite in der Leiste',
  'Extend the selection to the next page in the rail':
    'Die Auswahl zur nächsten Seite in der Leiste erweitern',
  'Extend the selection to the previous page in the rail':
    'Die Auswahl zur vorherigen Seite in der Leiste erweitern',
  'First page in the rail': 'Erste Seite in der Leiste',
  'Last page in the rail': 'Letzte Seite in der Leiste',
  'Select the page under the keys': 'Die Seite unter den Tasten wählen',
  'Add the page under the keys to the selection': 'Die Seite unter den Tasten zur Auswahl hinzufügen',
  'Select all pages': 'Alle Seiten wählen',
  'Invert selection': 'Auswahl umkehren',
  'Rotate page 90° clockwise': 'Seite 90° im Uhrzeigersinn drehen',
  'Rotate page 90° counter-clockwise': 'Seite 90° gegen den Uhrzeigersinn drehen',
  'Cancel armed tool or close a dialog': 'Bereitgestelltes Werkzeug abbrechen oder einen Dialog schließen',
  'Flatten text': 'Text einbrennen',
  'Flatten stamp': 'Stempel einbrennen',
  'Flatten slanted text': 'Schrägen Text einbrennen',
  'Flatten redaction': 'Schwärzung einbrennen',
  'Flatten signature': 'Signatur einbrennen',
  'Export selection': 'Auswahl exportieren',
  'Export markup sidecar': 'Markierungs-Seitendatei exportieren',

  // --- outline ---
  'This document has no bookmarks.': 'Dieses Dokument hat keine Lesezeichen.',
  '{title}, page {page}': '{title}, Seite {page}',
  '{title}, destination unknown': '{title}, Ziel unbekannt',

  // --- the screen of a failure ---
  'OpenPDF Studio could not be started': 'OpenPDF Studio konnte nicht gestartet werden',
  'Something went wrong while the page was drawn.': 'Beim Zeichnen der Seite ist etwas schiefgelaufen.',
  'The workbench could not be drawn': 'Die Werkbank konnte nicht gezeichnet werden',
  'Something went wrong while the workbench was drawn. The documents that are open and the work on them are still there.':
    'Beim Zeichnen der Werkbank ist etwas schiefgelaufen. Die geöffneten Dokumente und die Arbeit an ihnen sind noch da.',
  'Try again': 'Erneut versuchen',
  'Reload the page': 'Seite neu laden',
  'A reload loses the work this browser does not keep. Export it first.':
    'Ein Neuladen verliert die Arbeit, die dieser Browser nicht aufbewahrt. Exportieren Sie sie zuerst.',

  // --- bookmarks of the sheet link ---
  'Open {url}': '{url} öffnen',
  'Go to page {n}': 'Zu Seite {n} gehen',

  // --- inline text editing ---
  'Edit text': 'Text bearbeiten',
  'Edit Text': 'Text bearbeiten',
  'Click any text on the page to edit inline': 'Beliebigen Text auf der Seite zum direkten Bearbeiten anklicken',
  'Editable text blocks': 'Bearbeitbare Textblöcke',
  'Edit modified text block': 'Geänderten Textblock bearbeiten',
  'Decrease font size': 'Schriftgröße verkleinern',
  'Increase font size': 'Schriftgröße vergrößern',
  Bold: 'Fett',
  Italic: 'Kursiv',
  'Reset text edit': 'Textänderung zurücksetzen',
  Revert: 'Zurücksetzen',
  'Apply text edit': 'Textänderung übernehmen',
  Done: 'Fertig',
  'Inline text editor': 'Direkter Texteditor',

  // --- extended form builder ---
  'Text field': 'Textfeld',
  Checkbox: 'Kontrollkästchen',
  Dropdown: 'Auswahlliste',
  'Default value': 'Standardwert',
  'Default value of {name}': 'Standardwert von {name}',
  'Checked by default': 'Standardmäßig aktiviert',
  'Required field': 'Pflichtfeld',

  // --- templates gallery & empty start demos ---
  'Examples and templates': 'Beispiele und Vorlagen',
  Templates: 'Vorlagen',
  'Examples & Demo Documents': 'Beispiele & Demo-Dokumente',
  'Demo PDFs': 'Demo-PDFs',
  'Project Contract (4 pages)': 'Projektvertrag (4 Seiten)',
  'Edit Text · Split · Sign': 'Text bearbeiten · Teilen · Signieren',
  'Acceptance Form (2 pages)': 'Abnahmeformular (2 Seiten)',
  'Fill & Form Builder': 'Ausfüllen & Formular-Designer',
  'Offer Revision v1 vs. v2': 'Angebots-Revision v1 vs. v2',
  'Compare PDFs': 'PDFs vergleichen',
  'Scanned Invoice (2 pages)': 'Gescannte Rechnung (2 Seiten)',
  'Local OCR': 'Lokale Texterkennung (OCR)',
  'Load a multi-page sample document at any time to test inline editing, form building, PDF comparison or local OCR.':
    'Laden Sie jederzeit ein mehrseitiges Beispieldokument, um direkte Textbearbeitung, Formularbau, PDF-Vergleich oder lokale OCR zu testen.',
  'Open contract': 'Vertrag öffnen',
  'Open form': 'Formular öffnen',
  'Compare revisions': 'Revisionen vergleichen',
  'Load for OCR': 'Für OCR laden',
  'Loading template...': 'Vorlage wird geladen…',
  'Multi-page turnkey agreement with parties table, milestone pricing, SLA matrix and signature block for inline editing and organization.':
    'Mehrseitiger Projektvertrag mit Parteien-Tabelle, Meilenstein-Preisen, SLA-Matrix und Unterschriftsfeld zum direkten Bearbeiten und Organisieren.',
  'Fillable AcroForm certificate featuring text boxes, dropdowns, radio buttons, checklist checkboxes and punch-list notes.':
    'Ausfüllbares AcroForm-Abnahmeformular mit Textfeldern, Auswahllisten, Optionsgruppen, Kontrollkästchen und Mängelliste.',
  'Two commercial offer revisions with price, quantity, discount and SLA differences that open directly in visual PDF compare.':
    'Zwei Angebotsrevisionen mit Preis-, Mengen-, Rabatt- und SLA-Abweichungen, die direkt im visuellen PDF-Vergleich öffnen.',
  'High-contrast rasterized invoice pages with zero selectable text, prepared for offline client-side OCR and searchable PDF export.':
    'Kontrastreiche gescannte Rechnungsseiten ohne Textebene – vorbereitet für lokale Client-OCR und den Export als durchsuchbares PDF.',

  // --- pdf compare ---
  Compare: 'Vergleichen',
  'Inspect text and pixel differences side by side or in an overlay view.':
    'Text- und Pixelunterschiede nebeneinander oder als überlagerte Differenzansicht prüfen.',
  'Add PDFs to compare': 'PDFs zum Vergleich hinzufügen',
  'Add PDF file...': 'PDF-Datei hinzufügen…',
  'Load demo pair': 'Demo-Paar laden',
  'Base document (v1)': 'Basisdokument (v1)',
  'Revised document (v2)': 'Geprüfte Revision (v2)',
  'Diff view mode': 'Vergleichsansicht',
  'Side by side': 'Nebeneinander',
  'Pixel overlay': 'Pixel-Überlagerung',
  '{n} changed': '{n} geändert',
  '{n} added': '{n} ergänzt',
  '{n} removed': '{n} entfernt',
  '{p}% pixel delta': '{p}% Pixel-Abweichung',
  'Comparing pages...': 'Seiten werden verglichen…',
  'Base page comparison': 'Basis-Seitenvergleich',
  'Revised page comparison': 'Revisions-Seitenvergleich',
  'Overlay diff (red = removed, teal = added)': 'Überlagerungs-Diff (Rot = entfernt, Petrol = ergänzt)',
  'Visual pixel overlay diff': 'Visueller Pixel-Differenzvergleich',
  'Difference list': 'Änderungsliste',
  'No text differences found on these documents.': 'Keine Textunterschiede zwischen diesen Dokumenten gefunden.',
  Added: 'Ergänzt',
  Removed: 'Entfernt',
  Changed: 'Geändert',

  // --- local ocr ---
  'Recognize text (OCR)': 'Text erkennen (OCR)',
  OCR: 'OCR',
  'Runs 100% locally in your browser via bundled Tesseract worker data without uploading any page.':
    'Läuft 100 % lokal im Browser über gebündelte Tesseract-Sprachpakete – ohne jeden Seiten-Upload.',
  'OCR language': 'OCR-Sprache',
  'English + German (eng+deu)': 'Englisch + Deutsch (eng+deu)',
  'Pages to scan': 'Zu scannende Seiten',
  'All document pages': 'Alle Dokumentseiten',
  'Active page only': 'Nur aktive Seite',
  'Run local OCR': 'Lokale OCR starten',
  'Recognizing text...': 'Text wird erkannt…',
  'OCR could not read the document.': 'OCR konnte das Dokument nicht lesen.',
  '{done} of {total} pages processed': '{done} von {total} Seiten verarbeitet',
  '{n} words recognized': '{n} Wörter erkannt',
  'Copy recognized text': 'Erkannten Text kopieren',
  Copied: 'Kopiert',
  'Recognized text output': 'Erkannter Text',
  'Download searchable PDF': 'Durchsuchbare PDF herunterladen',
  'Open searchable PDF': 'Durchsuchbare PDF öffnen',
  'The searchable PDF could not be built.': 'Die durchsuchbare PDF konnte nicht erstellt werden.',

  // --- help & feature guide ---
  Help: 'Hilfe',
  'Help and keyboard shortcuts': 'Hilfe und Tastenkürzel',
  'Help & Keyboard Shortcuts': 'Hilfe & Tastenkürzel',
  'Offline user guide, Acrobat-style workflows and command reference. Full repository documentation: Ralle1976/openpdf-studio (docs/wiki/Home.md).':
    'Offline-Benutzerhandbuch, Acrobat-Pro-Arbeitsabläufe und Befehlsübersicht. Vollständige Dokumentation im Repository: Ralle1976/openpdf-studio (docs/wiki/Home.md).',
  'Quick Feature Guide': 'Schnellstart-Anleitung',
  'Inline Text Editing': 'Direkte Textbearbeitung im PDF',
  'Select Edit Text on the Home tab and click any paragraph or table cell. Adjust font size, bold or italic inline and export crisp vector text with automatic background fill.':
    'Wählen Sie im Reiter Start „Text bearbeiten“ und klicken Sie auf einen Absatz oder eine Tabellenzelle. Schriftgröße, Fett und Kursiv lassen sich direkt anpassen und gestochen scharf als Vektortext exportieren.',
  'Interactive Form Builder': 'Interaktiver Formular-Designer',
  'Switch to Fill & Sign and drag to place Text fields, Checkboxes, Dropdowns, Radio groups or Signature fields. Edit field names, options and required flags in the Form inspector.':
    'Wechseln Sie zu „Ausfüllen & Signieren“, um Textfelder, Kontrollkästchen, Auswahllisten, Optionsgruppen oder Signaturfelder direkt auf die Seite zu ziehen und im Formular-Inspektor zu konfigurieren.',
  'Open Compare PDFs on Home to inspect two revisions side by side or via pixel overlay, with color-coded additions, removals and clickable change navigation.':
    'Öffnen Sie „PDFs vergleichen“ im Reiter Start, um zwei Versionen nebeneinander oder als Pixel-Überlagerung mit farbig markierten Änderungen und Sprungliste zu prüfen.',
  'Local Offline OCR': 'Lokale Offline-Texterkennung (OCR)',
  'Use OCR on Home for scanned PDFs. All recognition runs client-side from bundled language packs and exports a searchable PDF without network uploads.':
    'Nutzen Sie „OCR“ im Reiter Start für eingescannte PDFs. Die Texterkennung läuft lokal über eingebettete Sprachpakete und erzeugt durchsuchbare PDFs ohne jeden Server-Upload.',

  // --- wave 2: sticky note presets, stamp presets, form tab order, pdf/a ---
  'Note colour preset': 'Notiz-Farbvorlage',
  'Sticky note colour presets': 'Farbvorlagen für Notizen',
  'Selected note colour': 'Farbe der gewählten Notiz',
  '{label} note ink': 'Notizfarbe: {label}',
  Review: 'Prüfung',
  Approved: 'Freigegeben',
  Info: 'Info',
  Question: 'Frage',
  Urgent: 'Dringend',
  'Follow-up': 'Nachfassen',
  'Stamp presets': 'Stempelvorlagen',
  'Stamp subline': 'Unterzeile des Stempels',
  'Subline of the stamp': 'Unterzeile des Stempels',
  'Insert today date': 'Heutiges Datum einfügen',
  Today: 'Heute',
  'Stamp {label}': 'Stempel {label}',
  'Show tab order badges': 'Tab-Reihenfolge auf Seite anzeigen',
  'Tab order': 'Tab-Reihenfolge',
  'Reset tab order': 'Tab-Reihenfolge zurücksetzen',
  'Reset order': 'Reihenfolge zurücksetzen',
  'Tab slot {n} position': 'Tab-Position {n}',
  'Move slot {n} earlier in tab order': 'Position {n} in der Tab-Reihenfolge vorziehen',
  'Move slot {n} later in tab order': 'Position {n} in der Tab-Reihenfolge nach hinten setzen',
  'Archival mode (PDF/A)': 'Archivmodus (PDF/A)',
  'Standard PDF': 'Standard-PDF',
  '{level} preflight': '{level}-Vorabprüfung',
  Ready: 'Bereit',
  Attention: 'Hinweis',
  Blocked: 'Blockiert',
  'Password encryption disabled for PDF/A export':
    'Passwortverschlüsselung wird beim PDF/A-Export deaktiviert',
  'No encryption active': 'Keine Verschlüsselung aktiv',
  'Metadata strip blocked by PDF/A (XMP preserved)':
    'Metadaten-Entfernung durch PDF/A blockiert (XMP bleibt erhalten)',
  'Document title missing (fallback title used)':
    'Dokumenttitel fehlt (Ersatztitel wird verwendet)',
  'Descriptive title and XMP metadata ready': 'Titel und XMP-Metadaten sind bereit',
  '{n} source font reference(s) unembedded; Noto Sans embedded for added ink':
    '{n} Quellschrift-Referenz(en) nicht eingebettet; Noto Sans wird für ergänzte Inhalte eingebettet',
  'All fonts embedded': 'Alle Schriften eingebettet',
  'Source transparency detected (flattening or PDF/A-2b recommended)':
    'Quell-Transparenz erkannt (Reduzierung oder PDF/A-2b empfohlen)',
  '{n} translucent layer(s) forced opaque for PDF/A-1b':
    '{n} durchscheinende Ebene(n) werden für PDF/A-1b deckend geschrieben',
  'Transparency conforms to target': 'Transparenz entspricht der Zielnorm',
  '{n} annotation/form item(s) flattened or stripped on PDF/A export':
    '{n} Anmerkung(en)/Formularfeld(er) werden beim PDF/A-Export eingebrannt oder bereinigt',
  'Annotations and appearances ready': 'Anmerkungen und Darstellungen sind bereit',
  'PDF/A export embeds Noto Sans fonts, writes XMP metadata, flattens forms and omits password encryption.':
    'Der PDF/A-Export bettet Noto-Sans-Schriften ein, schreibt XMP-Metadaten, brennt Formulare ein und verzichtet auf Verschlüsselung.',
  'Exported as {level} (embedded fonts + XMP metadata)':
    'Exportiert als {level} (eingebettete Schriften + XMP-Metadaten)',
};
