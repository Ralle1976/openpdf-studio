# Pro-Workflows A–Z — OpenPDF Studio

Vollständiger Funktionsleitfaden (Stand: v0.23.0).

## Seiten-Organisation Pro & PDF-Zusammenführung

Komplette Dokumentstrukturierung per Miniaturleiste und Organize-Leiste mit voller Rückgängig-Funktion.

1. Wählen Sie eine oder mehrere Miniaturen per Klick, Shift-Klick oder Strg-Klick aus und ziehen Sie den gesamten Block an die gewünschte Position.
2. Fügen Sie über die Organize-Leiste leere A4-/Letter-Seiten, lokale PNG/JPG-Bilder als neue Seiten oder einzelne Seiten aus einer zweiten PDF-Datei ein.
3. Drehen Sie die Seitenreihenfolge komplett um oder teilen Sie lange Dokumente in gleichmäßige Pakete (z. B. je 2 Seiten).
4. Führen Sie mehrere Dokumente unter 'Dokumente zusammenführen' in eine Datei zusammen: Kopf- und Fußzeile, Dateiname, Datum und Lesezeichen jedes Dokuments kommen mit, so wie der Export eines einzelnen sie schreibt; ein Lesezeichen öffnet die Seite, auf der sie in der Zusammenführung liegt.

## Inline-Textbearbeitung & 6-Feld Kopf-/Fußzeilen

Vorhandene PDF-Texte direkt auf dem Blatt korrigieren und einheitliche Kopf- oder Fußzeilen einbrennen.

1. Aktivieren Sie 'Text bearbeiten' im Tab 'Start', klicken Sie einen Textblock an und ändern Sie Wortlaut, Schriftgröße, Fett oder Kursiv direkt im Blatt.
2. Öffnen Sie den Dialog 'Kopf- & Fußzeile' für alle 6 Positionen (Oben/Unten × Links/Mitte/Rechts) mit dynamischen Platzhaltern wie <<Page>>, <<Total>>, <<Date>> und <<Filename>>.

## Lesezeichen-Editor (/Outlines) & Seitennavigation

Interaktives Inhaltsverzeichnis ansehen, neu aufbauen, verschachteln und in den PDF-Export übernehmen.

1. Öffnen Sie die Lesezeichen-Seitenleiste, legen Sie neue Einträge für die aktuelle Seite an und benennen Sie diese um.
2. Verschieben oder verschachteln Sie Unterpunkte per Einrücken/Ausrücken; beim Export wird der vollständige /Outlines-Baum normgerecht mitgeschrieben.

## Zeichnen, Messen, Stempel & Wasserzeichen

Vektor-Markierungen, Freihand-Unterschriften, kalibrierte Längenmessung und lokalisierte Prüfstempel.

1. Wählen Sie Linie, Pfeil, Ellipse oder Freihand-Stift mit eigener Farbe und Linienstärke für technische Skizzen oder Korrekturen.
2. Nutzen Sie das kalibrierte Messwerkzeug (z. B. 1 cm = 1 m auf Bauplänen), um Abstände direkt auf der PDF-Seite in pt, mm, cm oder Zoll abzulesen.
3. Platzieren Sie Stempel wie GEPRÜFT, ENTWURF oder VERTRAULICH optional mit Datums- und Prüferzeile.

## AcroForm-Felder ausfüllen, bauen & Tab-Reihenfolge steuern

Formulare direkt auf dem Blatt ausfüllen oder eigene Text-, Kontroll-, Auswahl-, Options- und Signaturfelder zeichnen.

1. Klicken Sie in ein vorhandenes Formularfeld direkt auf der Seite oder springen Sie per Tab-Taste in Lesereihenfolge weiter.
2. Wechseln Sie in 'Ausfüllen & Signieren', ziehen Sie neue Felder auf die Seite und legen Sie im Formular-Inspektor die exakte 1..N Tab-Reihenfolge fest.

## Lokales OCR, PDF-Vergleich, Schwärzung & PDF/A-Archivierung

Komplett netzwerkfreie Dokumentprüfung von gescannten Rechnungen bis zur gerichtsfesten Schwärzung.

1. Starten Sie 'OCR' für gescannte Seiten: Die eingebauten Deutsch/Englisch-Sprachpakete erzeugen eine durchsuchbare PDF ohne Serverkontakt. Gelesen werden nur die Seiten, die die Werkbank zeigt: Eine gelöschte Seite kommt nicht vor, und was unter einer Schwärzungsbox liegt, ist geschwärzt, bevor es gelesen wird.
2. Vergleichen Sie zwei PDF-Versionen im Modus 'PDFs vergleichen' nebeneinander, als Pixel-Überlagerung oder 'Wort für Wort': Jede Seite zeigt ihre Ähnlichkeit, jeder Absatz ist als hinzugefügt, entfernt oder geändert markiert.
3. Exportieren Sie den Wortvergleich mit 'Markdown exportieren', 'JSON exportieren' oder 'PDF exportieren' als lokalen Diff-Bericht; ein angeklickter Absatz wird auf der Seite markiert.
4. Ziehen Sie Schwärzungsboxen über sensible Daten: OpenPDF Studio schneidet Text aus dem Content-Stream und verifiziert gescannte Bildseiten per Pixel-OCR vor dem Export.

## Formulare, die rechnen: Berechnungs- & Prüfskripte

Die Berechnungs- und Prüfskripte eines AcroForm laufen beim Ausfüllen und im Export — in einem eigenen Sandbox-Interpreter ohne eval und ohne Netzwerkzugriff.

1. Öffnen Sie ein Formular mit Rechenregeln (z. B. Summe, Durchschnitt oder Preis × Menge über AFSimple_Calculate): Berechnete Felder aktualisieren sich beim Ausfüllen und lassen sich nicht von Hand überschreiben.
2. Lesen Sie die Gruppe 'Formularregeln' im Inspektor: Sie nennt Pflichtfelder, Werte außerhalb ihres Bereichs, Skripte, die nicht laufen, und Felder, die im Kreis rechnen; 'Zeigen' springt zum Feld.
3. Ein Skript mit Befehlen, die der Sandbox fehlen, oder ein Lauf ohne Ende wird als 'Nicht gelaufen' benannt, und die Gruppe sagt mit einem Satz, warum — das Feld behält seinen Wert, die Werkbank hängt nicht.

## Signaturen & Zeitstempel prüfen (PKCS#7)

Integrität, Signatur, Zertifikatskette und Zeitstempel einer PDF-Signatur lokal per WebCrypto geprüft — ehrlich als 'Intakt', 'Verletzt' oder 'Nicht geprüft', nie als vertrauenswürdig.

1. Öffnen Sie eine signierte PDF: Die Gruppe 'Signaturen' im Inspektor listet jede Signatur mit Integrität (Hash des ByteRange-Bereichs), Signatur (Prüfung der signierten Attribute), Hash-Verfahren, Unterzeichner, Zertifikat und Gültigkeit.
2. Lesen Sie, wo das Zertifikat steht: 'Selbstsigniert' oder eine Kette mit ihren Ausstellern; fehlt ein Aussteller, wird er benannt. Es wird keine Vertrauens- und keine Sperrliste gefragt — kein Request verlässt den Rechner.
3. Stimmt der Hash, aber die Signatur darüber hält nicht, bleibt die Integrität 'Nicht geprüft' mit diesem Grund — ebenso die Prägung eines Zeitstempels, dessen Token niemand signiert hat.

## Zwei-Seiten-Ansicht (Buchansicht) & Deckblatt

Seiten wie in einem aufgeschlagenen Buch nebeneinander lesen: zwei Seiten mit oder ohne allein stehendem Deckblatt, Zoom und Seitenwahl im Gleichtakt — und jedes Werkzeug arbeitet auf der Seite, auf die Sie klicken.

1. Öffnen Sie eine PDF und klicken Sie im Menüband auf 'Zwei Seiten' (oder drücken Sie Strg+2): Die Seiten liegen nun paarweise nebeneinander, jede Doppelseite mittig und mit demselben Abstand wie untereinander. In einem schmalen Fenster zeigt 'Deckblatt' nur sein Symbol (unter 1024 px Breite) und 'Zwei Seiten' ebenso (unter 600 px Breite); der Name erscheint, wenn Sie mit dem Zeiger darauf zeigen. Die Ansicht ändert nur die Anzeige, nie die Datei.
2. Klicken Sie daneben auf 'Deckblatt', damit die erste Seite allein steht und die Seiten danach Paare bilden — wie bei einem Buch mit Umschlag. Eine am Ende übrig bleibende Seite steht ebenfalls allein in der Mitte.
3. Blättern und zoomen Sie wie gewohnt: 'Breite einpassen' und 'Seite einpassen' nehmen jede Doppelseite des Dokuments — die breiteste gibt die Breite, egal welche Seite aktiv ist —, die Bildlaufleiste und die Seitenzahl folgen im Gleichtakt, und aktiv ist die Seite unter der Bildmitte.
4. Arbeiten Sie auf beiden Seiten weiter: Markierung, Schwärzung, Formularfelder, Textkorrektur und Unterschrift landen auf der Seite, auf die Sie klicken — die Nachbarseite bleibt unberührt. Ein weiterer Klick auf 'Zwei Seiten' oder Strg+2 stellt die Ansicht mit einer Seite unter der anderen wieder her.

