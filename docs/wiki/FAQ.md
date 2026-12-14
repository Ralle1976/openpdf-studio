# Häufige Fragen (FAQ) — OpenPDF Studio

### Werden meine PDF-Dateien auf einen Server hochgeladen?

Nein. OpenPDF Studio lädt alle PDF-Engines, Schriften und OCR-Sprachpakete (eng/deu) vom eigenen Ursprung und verarbeitet jede Seite ausschließlich im Arbeitsspeicher Ihres Browsers.

### Ist geschwärzter Text wirklich endgültig aus der PDF entfernt?

Ja. Text unter Schwärzungsboxen wird aus den PDF-Content-Streams geschnitten; bei Bild- oder Scan-Seiten prüft eine automatische Pixel-OCR-Schleife jede einzelne Box vor dem Download.

### Kann ich ausfüllbare Formulare auch direkt fest einbrennen (Flatten)?

Ja. Im Export-Panel wählen Sie frei, ob Formulare bearbeitbar bleiben oder mit ihren eingetragenen Werten fest in die Seite gebacken werden.

### Wie bleiben Hilfe und Video-Anleitungen bei neuen Funktionen aktuell?

Jede Video-Anleitung ist über docs/help-manifest.json an die zugehörigen Quellmodule gekoppelt. Der Drift-Check (npm run docs:check-drift) erkennt Änderungen automatisch und löst bei Bedarf die Neuvertonung und Wiki-Aktualisierung aus.

