# PDF/A-Archivierung, Offline-OCR & Pixel-geprüfte Schwärzung

Technische Sicherheitsgarantien für rechtsfeste und datenschutzkonforme PDF-Bearbeitung im Browser.

## Null-Treffer-Schwärzung mit doppeltem Nachweis

Auf Vektor-Seiten entfernt OpenPDF Studio die unter einer Schwärzungsbox liegenden Zeichen-Operatoren direkt aus dem Content-Stream und prüft das Ergebnis anschließend mit pdfjs-dist getTextContent() auf 0 Resttreffer. Auf Bildseiten wird die Seite gerastert und per lokalem tesseract.js-Worker Box für Box verifiziert.

## Offline-OCR: Gelesen wird, was das Blatt zeigt

Der OCR-Lauf liest nicht die geöffnete Datei, sondern die, die die Werkbank zeigt: Er schreibt sie zuerst — ohne die gelöschten Seiten, mit den Schwärzungsboxen auf dem Blatt — und liest dann jede Seite dieser Datei mit den eingebauten Deutsch/Englisch-Sprachpaketen, ohne Serverkontakt. Der erkannte Text und die durchsuchbare PDF führen damit nur die Seiten und Wörter, die auf dem Blatt zu sehen sind.

## PDF/A-1b & PDF/A-2b Preflight

Vor dem Archiv-Export prüft das Preflight-Modul Verschlüsselung, Titel-/Metadaten, eingebettete Noto-Sans-Schriften, Transparenzen und nicht-geflattete Annotationen. Der Export schreibt unkomprimierte XMP-/Metadata-Streams inkl. pdfaid:part und pdfaid:conformance.

## Speicher-Audit & Verlustfreie Optimierung

Das Audit analysiert Bilder, Schriften und Content-Streams nach Byte-Anteil, dedupliert identische Streams, entfernt unbenutzte Ressourcen und garantiert durch einen strikten Größenvergleich, dass ein komprimierter Export niemals größer wird als die Ausgangsdatei.

