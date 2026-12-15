# Video-Anleitungen — OpenPDF Studio

Alle Video-Walkthroughs sind mit derselben Studio-Stimme (**Orus**, 48 kHz Stereo, `-16 LUFS`) vertont wie die Schwester-Projekte. Sobald sich überwachte Quellmodule ändern, erkennt `npm run docs:check-drift` betroffene Videos automatisch zur Neuproduktion.

## 01 · Schnellstart: Dokumente öffnen & Seiten Pro organisieren

- **Kategorie:** 1. Einstieg & Seiten · **Dauer:** ca. 50 Sek.
- **Inhalt:** Startbildschirm mit Beispiel-Dokumenten, Miniaturleiste, Mehrfachauswahl, Leerseiten/Bilder einfügen, Reihenfolge umkehren und Zuschnitt mit C.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-01) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/01-einstieg-seiten-organisieren.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/01-einstieg-seiten-organisieren.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/ui/StartActions.tsx`, `src/ui/PageRail.tsx`, `src/core/pageOps.ts`, `src/pdf/insertPages.ts`, `src/ui/OrganizeBar.tsx`

> **Gesprochener Leitfaden (Orus):** Willkommen bei OpenPDF Studio, Ihrer lokalen PDF-Werkbank direkt im Browser. Alle Dokumente bleiben vollständig auf Ihrem Gerät und verlassen niemals den Rechner. Auf dem Startbildschirm laden Sie entweder eigene PDF-Dateien per Drag-and-Drop oder direkt fertige Beispiel-Dokumente wie einen mehrseitigen Vertrag. In der linken Miniaturleiste wählen Sie einzelne oder mehrere Seiten aus, sortieren sie per Drag-and-Drop neu, drehen oder duplizieren Blätter. Über die erweiterten Organisations-Werkzeuge fügen Sie im Handumdrehen leere Seiten oder lokale Bilder ein, kehren die gesamte Reihenfolge um oder schneiden einen sichtbaren Bereich gezielt mit der Taste C zu.

---

## 02 · Inline-Textbearbeitung, 6-Feld Kopf-/Fußzeilen & Stempel

- **Kategorie:** 2. Bearbeiten & Kopfzeilen · **Dauer:** ca. 50 Sek.
- **Inhalt:** Bestehenden PDF-Text direkt korrigieren, 6-Slot Kopf-/Fußzeile mit Platzhaltern setzen und lokalisierte Workflow-Stempel platzieren.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-02) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/02-text-editieren-und-stempel.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/02-text-editieren-und-stempel.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/ui/PageTextEditLayer.tsx`, `src/core/headerFooter.ts`, `src/pdf/drawHeaderFooter.ts`, `src/ui/HeaderFooterDialog.tsx`, `src/ui/WatermarkPanel.tsx`

> **Gesprochener Leitfaden (Orus):** In diesem Schritt bearbeiten Sie PDF-Inhalte direkt wie in einem großen Desktop-Editor. Aktivieren Sie auf dem Tab Start das Werkzeug Text bearbeiten und klicken Sie unmittelbar auf eine Textzeile oder Tabellenzelle. Ändern Sie Wortlaut, Schriftgröße sowie Fett- oder Kursiv-Auszeichnung direkt auf dem Blatt — beim Export ersetzt OpenPDF Studio die Vektorglyphen sauber mit passender Hintergrundfüllung. Über den Dialog Kopf- und Fußzeile belegen Sie sechs Bereiche oben und unten mit dynamischen Platzhaltern für Seitenzahl, Gesamtzahl, Datum und Dateinamen. Ergänzend brennen Sie lokalisierte Prüfstempel wie Geprüft oder Vertraulich inklusive Datumszeile und Wasserzeichen direkt ein.

---

## 03 · AcroForm-Builder, Tab-Reihenfolge & Lesezeichen-Editor

- **Kategorie:** 3. Formulare & Lesezeichen · **Dauer:** ca. 50 Sek.
- **Inhalt:** Formularfelder direkt auf dem Blatt ausfüllen, eigene Felder zeichnen, 1..N Tab-Reihenfolge festlegen und verschachtelte PDF-Lesezeichen schreiben.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-03) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/03-acroform-und-lesezeichen.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/03-acroform-und-lesezeichen.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/ui/PageFormLayer.tsx`, `src/ui/FormPanel.tsx`, `src/core/outlineEdit.ts`, `src/pdf/writeOutlines.ts`, `src/ui/OutlinePanel.tsx`

> **Gesprochener Leitfaden (Orus):** Mit OpenPDF Studio füllen Sie interaktive PDF-Formulare unmittelbar auf der gerenderten Seite aus und springen per Tab-Taste sauber durch jedes Feld. Im Bereich Ausfüllen und Signieren ziehen Sie neue Textfelder, Kontrollkästchen, Auswahllisten, Optionsgruppen oder Signaturfelder direkt auf das Dokument. Im Formular-Inspektor legen Sie Pflichtfelder fest und ordnen die exakte Tab-Reihenfolge mit gut sichtbaren Nummern-Badges auf dem Blatt. Gleichzeitig verwalten Sie im linken Lesezeichen-Bereich eigene Gliederungspunkte, verschieben oder verschachteln Kapitel und sichern beim Export eine vollständige Outlines-Struktur für jeden PDF-Reader.

---

## 04 · Zeichenwerkzeuge, kalibriertes Messen & PDF-Vergleich

- **Kategorie:** 4. Zeichnen & Vergleich · **Dauer:** ca. 60 Sek.
- **Inhalt:** Pfeile, Ellipsen und Freihand-Skizzen zeichnen, Baupläne mit eigenem Maßstab vermessen und zwei PDF-Revisionen visuell vergleichen. Der Textvergleich 'Wort für Wort' markiert hinzugefügte, entfernte und geänderte Stellen und exportiert das Ergebnis als Diff-Bericht in Markdown, JSON oder PDF.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-04) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/04-zeichnen-messen-und-vergleich.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/04-zeichnen-messen-und-vergleich.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/core/drawing.ts`, `src/core/measure.ts`, `src/ui/DrawMeasureOverlay.tsx`, `src/ui/CompareDialog.tsx`

> **Gesprochener Leitfaden (Orus):** Für technische Pläne und Vertragsprüfungen stehen Ihnen präzise Zeichen-, Mess- und Vergleichswerkzeuge zur Verfügung. Platzieren Sie Linien, Pfeile, Ellipsen oder freie Markierungen mit frei wählbarer Farbe und Linienstärke. Mit dem kalibrierten Messwerkzeug ziehen Sie zwischen zwei Punkten auf der Seite und lesen die reale Entfernung direkt in Millimetern, Zentimetern oder im eingestellten Planmaßstab ab. Möchten Sie zwei Revisionen eines Vertrages prüfen, öffnet PDFs vergleichen beide Fassungen nebeneinander oder als Pixel-Differenz-Ansicht und springt per Klick direkt auf jede geänderte Seite. Der Modus 'Wort für Wort' vergleicht den Text beider Fassungen Seite für Seite, markiert hinzugefügte, entfernte und geänderte Stellen und exportiert den Vergleich lokal als Diff-Bericht in Markdown, JSON oder PDF.

---

## 05 · Lokales Offline-OCR & geprüfte Null-Treffer-Schwärzung

- **Kategorie:** 5. OCR & Schwärzung · **Dauer:** ca. 50 Sek.
- **Inhalt:** Gescannte PDFs ohne Internet in durchsuchbare PDFs verwandeln und sensible Stellen mit doppelter Text- und Bild-OCR-Prüfung entfernen.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-05) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/05-ocr-und-echte-schwaerzung.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/05-ocr-und-echte-schwaerzung.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/pdf/ocrVerify.ts`, `src/pdf/redact.ts`, `src/pdf/restTextProof.ts`, `src/ui/OcrDialog.tsx`

> **Gesprochener Leitfaden (Orus):** Vertrauliche Dokumente und gescannte Belege bleiben bei OpenPDF Studio hundertprozentig auf Ihrem eigenen Rechner. Starten Sie auf einer gescannten Rechnung das lokale OCR-Werkzeug: Die mitgelieferten Deutsch- und Englisch-Sprachpakete erkennen den Text direkt im Browser und liefern sofort eine durchsuchbare PDF. Wenn Sie sensible Passagen schwärzen, übermalt OpenPDF Studio nichts bloß schwarz, sondern schneidet den Text endgültig aus dem Dokument heraus. Selbst bei Bildseiten prüft die integrierte OCR-Kontrolle jedes geschwärzte Feld vor der Auslieferung und verweigert den Export sofort, falls auch nur ein Wort lesbar bliebe.

---

## 06 · PDF/A-Preflight, Verschlüsselung, Bilder & sicherer Export

- **Kategorie:** 6. PDF/A & Export · **Dauer:** ca. 50 Sek.
- **Inhalt:** Echtzeit-PDF/A-1b/2b-Prüfung, Dokument-Bereinigung, Passwortschutz, Speicher-Audit, PNG/Text-Export, laufender Abbruch-Schalter und lokale Sitzung.
- **Online abspielen:** [In der Online-Hilfe öffnen](https://openpdf.ralle1976.cloud/hilfe.html#video-06) · [MP4 direkt](https://openpdf.ralle1976.cloud/videos/06-export-pdfa-und-datenschutz.mp4) · [WebM direkt](https://openpdf.ralle1976.cloud/videos/06-export-pdfa-und-datenschutz.webm)
- **Überwachte Quellmodule (Auto-Drift):** `src/ui/ExportPanel.tsx`, `src/pdf/exportImages.ts`, `src/pdf/extractText.ts`, `src/pdf/sanitize.ts`, `src/pdf/spaceAudit.ts`

> **Gesprochener Leitfaden (Orus):** Vor dem endgültigen Speichern bietet das Export-Panel professionelle Kontrollen auf einen Blick. Prüfen Sie per Live-Preflight alle Anforderungen für Langzeitarchivierung nach PDF/A-1b oder PDF/A-2b, entfernen Sie versteckte Metadaten mit dem Bereinigungs-Schalter und verschlüsseln Sie PDFs bei Bedarf mit Passwort und feinen Druck- oder Kopierrechten. Ein integriertes Speicher-Audit dedupliert doppelte Streams und komprimiert Bilder ohne Dateiwachstum. Zusätzlich exportieren Sie Seiten direkt als hochauflösende PNG- oder JPG-Bilder, extrahieren den reinen Text und können laufende Exporte jederzeit sauber abbrechen.

