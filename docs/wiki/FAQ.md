# Häufige Fragen (FAQ) — OpenPDF Studio

### Werden meine PDF-Dateien auf einen Server hochgeladen?

Nein. OpenPDF Studio lädt alle PDF-Engines, Schriften und OCR-Sprachpakete (eng/deu) vom eigenen Ursprung und verarbeitet jede Seite ausschließlich im Arbeitsspeicher Ihres Browsers.

### Ist geschwärzter Text wirklich endgültig aus der PDF entfernt?

Ja. Text unter Schwärzungsboxen wird aus den PDF-Content-Streams geschnitten; bei Bild- oder Scan-Seiten prüft eine automatische Pixel-OCR-Schleife jede einzelne Box vor dem Download.

### Kann ich ausfüllbare Formulare auch direkt fest einbrennen (Flatten)?

Ja. Im Export-Panel wählen Sie frei, ob Formulare bearbeitbar bleiben oder mit ihren eingetragenen Werten fest in die Seite gebacken werden.

### Führt OpenPDF Studio das JavaScript aus PDF-Formularen aus?

Nur in einem eigenen Sandbox-Interpreter, nie im Browser selbst. Die Berechnungs- und Prüfskripte eines AcroForm (z. B. AFSimple_Calculate oder AFNumber_Format) laufen in einer Teilmenge der Sprache: eval, Function und Zugriffe auf Seite, Netzwerk oder Dateisystem gibt es dort nicht. Unbekannte Befehle werden abgelehnt, bevor ein Statement läuft, jeder Lauf stoppt an einem Budget von Schritten, Tiefe und Textgröße — das Feld behält in dem Fall seinen Wert.

### Bedeutet 'Intakt' bei einer Signatur, dass der Unterzeichner vertrauenswürdig ist?

Nein. 'Intakt' sagt nur: Der Hash der signierten Bytes stimmt mit dem Hash in der Signatur überein, und die Signatur darüber ist mit dem öffentlichen Schlüssel des Zertifikats in der Datei verifiziert. Wer das Zertifikat ausgestellt hat, ob es gesperrt wurde und ob der Unterzeichner der ist, den es nennt, prüft die Werkbank nicht: Es wird keine Vertrauens- und keine Sperrliste gefragt, sondern der Stand als 'Selbstsigniert' oder als Kette mit benanntem Aussteller angezeigt.

### Kann ich zwei Seiten nebeneinander lesen, wie in einem aufgeschlagenen Buch?

Ja. Klicken Sie im Menüband auf 'Zwei Seiten' oder drücken Sie Strg+2: Die Seiten liegen dann paarweise nebeneinander, und mit 'Deckblatt' steht die erste Seite allein wie ein Buchumschlag. Zoom und Seitenzahl folgen im Gleichtakt, und Markierung, Schwärzung und Formularfelder arbeiten auf der Seite, auf die Sie klicken. Die Ansicht ändert nur die Anzeige, nie die Datei.

### Wie bleiben Hilfe und Video-Anleitungen bei neuen Funktionen aktuell?

Jede Video-Anleitung ist über docs/help-manifest.json an die zugehörigen Quellmodule gekoppelt. Der Drift-Check (npm run docs:check-drift) erkennt Änderungen automatisch und löst bei Bedarf die Neuvertonung und Wiki-Aktualisierung aus.

