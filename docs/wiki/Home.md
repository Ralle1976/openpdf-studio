# OpenPDF Studio — Wiki & Handbuch

**Lokale PDF-Werkbank direkt im Browser — inspizieren, Seiten organisieren, Text bearbeiten, AcroForms ausfüllen, OCR erkennen, pixelgeprüft schwärzen und exportieren ohne Cloud-Upload.**

> 🌐 **Live-Anwendung:** [https://openpdf.ralle1976.cloud](https://openpdf.ralle1976.cloud/) · 📖 **Online-Hilfe & Studio-Videos:** [https://openpdf.ralle1976.cloud/hilfe.html](https://openpdf.ralle1976.cloud/hilfe.html) · 💻 **Quellcode:** [Ralle1976/openpdf-studio](https://github.com/Ralle1976/openpdf-studio)

---

## Schnellstart in 5 Schritten

1. **PDF laden oder Beispiel öffnen** — Ziehen Sie eine lokale PDF-Datei ins Fenster oder öffnen Sie auf dem Startbildschirm einen Beispiel-Vertrag, ein ausfüllbares Zertifikat oder eine gescannte Rechnung.
2. **Seiten organisieren & zuschneiden** — Verschieben Sie einzelne oder mehrere Seiten per Drag-and-Drop in der Miniaturleiste, fügen Sie leere Seiten oder Bilder ein, drehen oder beschneiden Sie Blätter mit Taste C.
3. **Text editieren, markieren & stempeln** — Nutzen Sie 'Text bearbeiten' für direkte Wort- und Schriftanpassungen, fügen Sie Kommentare, Zeichnungen, Messlinien, Kopf-/Fußzeilen, Wasserzeichen oder datierte Stempel hinzu.
4. **Formulare, OCR & Schwärzung prüfen** — Füllen Sie AcroForm-Felder direkt auf der Seite aus, erzeugen Sie eigene Formularfelder inkl. Tab-Reihenfolge, erkennen Sie Scans lokal per OCR und prüfen Sie Schwärzungen rückstandsfrei.
5. **Sicher lokal exportieren** — Speichern Sie als PDF, PDF/A-1b/2b, verschlüsseltes PDF, PNG/JPG-Serie oder extrahierten Text — optional im Modus 'Nur schwarze Tinte' oder bereinigt von versteckten Metadaten.

→ Ausführliche Schritt-für-Schritt-Anleitung: [[Schnellstart]]

---

## Vertonte Video-Anleitungen (Orus Studio-Stimme · Deutsch)

Alle Anleitungen werden lokal gegen die gebaute App aufgezeichnet, einheitlich mit derselben Studio-Stimme vertont und bei Funktionsänderungen automatisch per Drift-Check nachgeschärft:

| Nr. | Video & Online-Hilfe | Bereich & Dauer | Inhalt |
| :--- | :--- | :--- | :--- |
| `01` | [**Schnellstart: Dokumente öffnen & Seiten Pro organisieren**](https://openpdf.ralle1976.cloud/hilfe.html#video-01) ([MP4](https://openpdf.ralle1976.cloud/videos/01-einstieg-seiten-organisieren.mp4)) | 1. Einstieg & Seiten (ca. 50 Sek.) | Startbildschirm mit Beispiel-Dokumenten, Miniaturleiste, Mehrfachauswahl, Leerseiten/Bilder einfügen, Reihenfolge umkehren und Zuschnitt mit C. |
| `02` | [**Inline-Textbearbeitung, 6-Feld Kopf-/Fußzeilen & Stempel**](https://openpdf.ralle1976.cloud/hilfe.html#video-02) ([MP4](https://openpdf.ralle1976.cloud/videos/02-text-editieren-und-stempel.mp4)) | 2. Bearbeiten & Kopfzeilen (ca. 50 Sek.) | Bestehenden PDF-Text direkt korrigieren, 6-Slot Kopf-/Fußzeile mit Platzhaltern setzen und lokalisierte Workflow-Stempel platzieren. |
| `03` | [**AcroForm-Builder, Tab-Reihenfolge & Lesezeichen-Editor**](https://openpdf.ralle1976.cloud/hilfe.html#video-03) ([MP4](https://openpdf.ralle1976.cloud/videos/03-acroform-und-lesezeichen.mp4)) | 3. Formulare & Lesezeichen (ca. 50 Sek.) | Formularfelder direkt auf dem Blatt ausfüllen, eigene Felder zeichnen, 1..N Tab-Reihenfolge festlegen und verschachtelte PDF-Lesezeichen schreiben. |
| `04` | [**Zeichenwerkzeuge, kalibriertes Messen & PDF-Vergleich**](https://openpdf.ralle1976.cloud/hilfe.html#video-04) ([MP4](https://openpdf.ralle1976.cloud/videos/04-zeichnen-messen-und-vergleich.mp4)) | 4. Zeichnen & Vergleich (ca. 60 Sek.) | Pfeile, Ellipsen und Freihand-Skizzen zeichnen, Baupläne mit eigenem Maßstab vermessen und zwei PDF-Revisionen visuell vergleichen. Der Textvergleich 'Wort für Wort' markiert hinzugefügte, entfernte und geänderte Stellen und exportiert das Ergebnis als Diff-Bericht in Markdown, JSON oder PDF. |
| `05` | [**Lokales Offline-OCR & geprüfte Null-Treffer-Schwärzung**](https://openpdf.ralle1976.cloud/hilfe.html#video-05) ([MP4](https://openpdf.ralle1976.cloud/videos/05-ocr-und-echte-schwaerzung.mp4)) | 5. OCR & Schwärzung (ca. 50 Sek.) | Gescannte PDFs ohne Internet in durchsuchbare PDFs verwandeln und sensible Stellen mit doppelter Text- und Bild-OCR-Prüfung entfernen. |
| `06` | [**PDF/A-Preflight, Verschlüsselung, Bilder & sicherer Export**](https://openpdf.ralle1976.cloud/hilfe.html#video-06) ([MP4](https://openpdf.ralle1976.cloud/videos/06-export-pdfa-und-datenschutz.mp4)) | 6. PDF/A & Export (ca. 50 Sek.) | Echtzeit-PDF/A-1b/2b-Prüfung, Dokument-Bereinigung, Passwortschutz, Speicher-Audit, PNG/Text-Export, laufender Abbruch-Schalter und lokale Sitzung. |

→ Alle Videos inkl. Transkripten und Direktlinks: [[Video-Anleitungen]]

---

## Funktionsübersicht (Auswahl)

- **Seiten-Organisation Pro & PDF-Zusammenführung** — Komplette Dokumentstrukturierung per Miniaturleiste und Organize-Leiste mit voller Rückgängig-Funktion.
- **Inline-Textbearbeitung & 6-Feld Kopf-/Fußzeilen** — Vorhandene PDF-Texte direkt auf dem Blatt korrigieren und einheitliche Kopf- oder Fußzeilen einbrennen.
- **Lesezeichen-Editor (/Outlines) & Seitennavigation** — Interaktives Inhaltsverzeichnis ansehen, neu aufbauen, verschachteln und in den PDF-Export übernehmen.
- **Zeichnen, Messen, Stempel & Wasserzeichen** — Vektor-Markierungen, Freihand-Unterschriften, kalibrierte Längenmessung und lokalisierte Prüfstempel.
- **AcroForm-Felder ausfüllen, bauen & Tab-Reihenfolge steuern** — Formulare direkt auf dem Blatt ausfüllen oder eigene Text-, Kontroll-, Auswahl-, Options- und Signaturfelder zeichnen.
- **Lokales OCR, PDF-Vergleich, Schwärzung & PDF/A-Archivierung** — Komplett netzwerkfreie Dokumentprüfung von gescannten Rechnungen bis zur gerichtsfesten Schwärzung.
- **Formulare, die rechnen: Berechnungs- & Prüfskripte** — Die Berechnungs- und Prüfskripte eines AcroForm laufen beim Ausfüllen und im Export — in einem eigenen Sandbox-Interpreter ohne eval und ohne Netzwerkzugriff.
- **Signaturen & Zeitstempel prüfen (PKCS#7)** — Integrität, Signatur, Zertifikatskette und Zeitstempel einer PDF-Signatur lokal per WebCrypto geprüft — ehrlich als 'Intakt', 'Verletzt' oder 'Nicht geprüft', nie als vertrauenswürdig.

→ Vollständiger Fachleitfaden: [[Pro-Workflows]] · [[Tastenkuerzel]] · [[FAQ]]

---

## Alle Wiki-Seiten

| Seite | Inhalt |
| :--- | :--- |
| [[Schnellstart]] | Erste Schritte, Oberfläche und typischer Arbeitsablauf |
| [[Video-Anleitungen]] | Alle 6 vertonten Walkthrough-Videos mit Transkript |
| [[Pro-Workflows]] | Vollständiges A–Z Handbuch für alle Profi-Werkzeuge |
| [[PDF-A-OCR-und-Schwaerzung]] | Technische Sicherheitsgarantien für rechtsfeste und datenschutzkonforme PDF-Bearbeitung im Browser. |
| [[Tastenkuerzel]] | Alle Tastaturkürzel im Überblick |
| [[Datenschutz-und-Sicherheit]] | 100 % Browser-lokal, CSP, Opt-in-Speicherung & Zero-Leak-Garantie |
| [[FAQ]] | Häufige Fragen und konkrete Antworten |
