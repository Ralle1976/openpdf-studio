# E2E-Workflow-Befunde (toolbar-dialogs-omniparser)

Getestet am: 2026-12-24T18:19:35Z
Viewports: desktop 1920x1080, tablet 820x1180, smartphone 393x852
URL: http://localhost:4173 (lokaler Preview-Server, Produktions-Build)

## App-Modus

- Oberfläche: durchgehend **Dark** (matte Graphit, DESIGN.md). Ein separater Light-Modus existiert nicht — Kontrastprüfung erfolgt ausschließlich im Dark-Modus.
- Getestet mit Produktions-Build (`npm run build` + `vite preview`).

## Befunde

### Bestätigt (bereits als GitHub-Issue dokumentiert)

| # | Bereich | Befund | Issue |
|---|---------|--------|-------|
| 1 | Layout / Tablet (820x1180) | OmniParser V2 erkennt Detektions-Box mit `x0 = -0.8`, die den linken Bildrand überschreitet (tablet-empty-state, tablet-document-loaded). Mögliches Clipping am linken Bildrand (App-Mark / Toolbar-Brand). | #10 |
| 2 | Auth / Eingabe | Zwei `<input type="file">`-Elemente teilen sich `aria-label="Open a PDF"` (strict-mode-Verstoss bei E2E-Upload, beide Elemente sichtbar/enbar). | #9 |

### Neu bestätigt (dieser Audit-Lauf)

| # | Bereich | Befund | Repro |
|---|---------|--------|-------|
| 3 | UI / Dialog | Dialog-Öffner "Help" ist auf keinem der drei Viewports (Desktop, Tablet, Smartphone) sichtbar oder enbar. Der Shortcuts-Dialog kann über die E2E-Workflow-Methode nicht geöffnet werden. | App öffnen → PDF laden → `getByRole('button', { name: 'Help' })` zählt 0 Elemente oder ist disabled |

### Nicht bestätigt / ohne Befund

- Ribbon-Tabs (Comment, Organize, Fill & Sign, Protect & Export, Home): auf allen Viewports sichtbar, enbar und screenshots-fähig.
- Extract-Dialog: öffnet sich korrekt (wenn ein Dokument geladen ist), Screenshot angefertigt.
- Leeren Extract abschicken (Validierung): kein separater Validierungs-Fehler beobachtet (Button bleibt disabled, wie erwartet ohne Seitenauswahl).
- Console-Fehler: keine auf allen Viewports.
- PDF-Upload: funktioniert auf allen Viewports (korrektes Handling der beiden `aria-label="Open a PDF"`-Elemente durch Auswahl des ersten sichtbaren/enbaren).

## Screenshots

Pro Viewport: `empty-state`, `document-loaded`, `ribbon-home`, `ribbon-comment`, `ribbon-organize`, `ribbon-fill-and-sign`, `ribbon-protect-and-export`, `extract-dialog`, `extract-empty-validation`. (shortcuts-dialog fehlt, da "Help"-Öffner nicht erreichbar — siehe Befund #3.)

Alle Screenshots unter `docs/qa/screenshots/`.

## Methode

- Geführter E2E-Workflow: App öffnen → PDF laden → alle Ribbon-Tabs durchschalten → Extract- und Shortcuts-Dialog öffnen → leeren Extract abschicken (Validierung) → Console-Fehler sammeln.
- Jeder Viewport als eigener isolierter Browser-Kontext (Playwright Chromium).
- PDF-Upload erfolgt über den ersten sichtbaren/enbaren `input[type="file"][accept*="pdf"]` (vermeidet strict-mode-Verstoss durch doppeltes `aria-label`).
- Light-Modus: nicht vorhanden, Kontrastprüfung ausschließlich im Dark-Modus.
- OmniParser V2: auf diesem Node nicht installiert; Clipping-/Überlappungs-Prüfung erfolgt per DOM-Bounding-Box und `elementFromPoint` statt OmniParser. Die OmniParser-Befunde des vorherigen Audits (Branch `auto/session-...-qa-audit`, Commit `8215d27`) sind unter `docs/qa/omniparser/omniparser-findings.md` überführt.
