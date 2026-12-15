/**
 * The German words of the text compare: the view inside the compare of the
 * workbench (§11.4) and its report. The gate of the words
 * (tests/ui/i18n.test.tsx) reads this table beside the other two.
 */

/** The German words of the text compare, by their English word. */
export const germanCompare: Record<string, string> = {
  'Word by word': 'Wort für Wort',
  'Compare text': 'Text vergleichen',
  'Compares the words of two documents page by page.':
    'Vergleicht die Wörter zweier Dokumente Seite für Seite.',
  'Comparing words...': 'Wörter werden verglichen...',
  'Drawing the pages...': 'Seiten werden gezeichnet...',
  'Page {n} — {p} %': 'Seite {n} — {p} %',
  'Similarity {p} % · {a} added · {r} removed · {c} changed':
    'Ähnlichkeit {p} % · {a} hinzugefügt · {r} entfernt · {c} geändert',
  Passages: 'Stellen',
  'Filter by kind': 'Nach Art filtern',
  'No passages of this kind.': 'Keine Stellen dieser Art.',
  'This document has no such page.': 'Dieses Dokument hat keine solche Seite.',
  'The page could not be drawn.': 'Die Seite ließ sich nicht zeichnen.',
  'The words could not be compared.': 'Die Wörter ließen sich nicht vergleichen.',
  'The compare needs two documents.': 'Der Vergleich braucht zwei Dokumente.',
  'The report could not be written.': 'Der Bericht konnte nicht geschrieben werden.',
  'Add PDFs': 'PDFs hinzufügen',
  'Export Markdown': 'Markdown exportieren',
  'Export JSON': 'JSON exportieren',
  'Export PDF': 'PDF exportieren',
};
