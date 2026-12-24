# E2E-Workflow-Befunde (toolbar-dialogs-omniparser)

Getestet am: 2026-12-24T12:48:38.384Z
Viewports: desktop 1920x1080, tablet 820x1180, smartphone 393x852
URL: http://localhost:4173

## App-Modus
- Oberfläche: durchgehend **Dark** (matte Graphit, DESIGN.md). Ein separater Light-Modus existiert nicht — Kontrastprüfung erfolgt ausschließlich im Dark-Modus.

## Befunde
- desktop: PDF-Upload fehlgeschlagen: locator.setInputFiles: Error: strict mode violation: locator('input[aria-label="Open a PDF"]') resolved to 2 elements:
    1) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByRole('group', { name: 'Quick access' }).getByRole('button', { name: 'Open a PDF' })
    2) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByTestId('empty-state').getByRole('button', { name: 'Open a PDF' })

Call log:
[2m  - waiting for locator('input[aria-label="Open a PDF"]')[22m

- desktop: Dialog "extract-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m
[2m    - locator resolved to <button disabled type="button" title="Extract pages" class="btn toolbar__btn" aria-label="Extract pages">…</button>[22m
[2m  - attempting click action[22m
[2m    2 × waiting for element to be visible, enabled and stable[22m
[2m      - element is not enabled[22m
[2m    - retrying click action[22m
[2m    - waiting 20ms[22m
[2m    2 × waiting for element to be visible, enabled and stable[22m
[2m      - element is not enabled[22m
[2m    - retrying click action[22m
[2m      - waiting 100ms[22m
[2m    58 × waiting for element to be visible, enabled and stable[22m
[2m       - element is not enabled[22m
[2m     - retrying click action[22m
[2m       - waiting 500ms[22m

- desktop: Dialog "shortcuts-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Help' })[22m

- desktop: Extract-Validierungs-Fall nicht reproduzierbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m
[2m    - locator resolved to <button disabled type="button" title="Extract pages" class="btn toolbar__btn" aria-label="Extract pages">…</button>[22m
[2m  - attempting click action[22m
[2m    2 × waiting for element to be visible, enabled and stable[22m
[2m      - element is not enabled[22m
[2m    - retrying click action[22m
[2m    - waiting 20ms[22m
[2m    2 × waiting for element to be visible, enabled and stable[22m
[2m      - element is not enabled[22m
[2m    - retrying click action[22m
[2m      - waiting 100ms[22m
[2m    58 × waiting for element to be visible, enabled and stable[22m
[2m       - element is not enabled[22m
[2m     - retrying click action[22m
[2m       - waiting 500ms[22m

- tablet: PDF-Upload fehlgeschlagen: locator.setInputFiles: Error: strict mode violation: locator('input[aria-label="Open a PDF"]') resolved to 2 elements:
    1) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByRole('group', { name: 'Quick access' }).getByRole('button', { name: 'Open a PDF' })
    2) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByTestId('empty-state').getByRole('button', { name: 'Open a PDF' })

Call log:
[2m  - waiting for locator('input[aria-label="Open a PDF"]')[22m

- tablet: Ribbon-Tab "Comment" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Comment' })[22m

- tablet: Ribbon-Tab "Organize" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Organize' })[22m

- tablet: Ribbon-Tab "Fill & Sign" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Fill & Sign' })[22m

- tablet: Ribbon-Tab "Protect & Export" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Protect & Export' })[22m

- tablet: Ribbon-Tab "Home" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Home' })[22m

- tablet: Dialog "extract-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m

- tablet: Dialog "shortcuts-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Help' })[22m

- tablet: Extract-Validierungs-Fall nicht reproduzierbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m

- smartphone: PDF-Upload fehlgeschlagen: locator.setInputFiles: Error: strict mode violation: locator('input[aria-label="Open a PDF"]') resolved to 2 elements:
    1) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByRole('group', { name: 'Quick access' }).getByRole('button', { name: 'Open a PDF' })
    2) <input type="file" tabindex="-1" class="visually-hidden" aria-label="Open a PDF" accept="application/pdf,.pdf,.opsession"/> aka getByTestId('empty-state').getByRole('button', { name: 'Open a PDF' })

Call log:
[2m  - waiting for locator('input[aria-label="Open a PDF"]')[22m

- smartphone: Ribbon-Tab "Comment" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Comment' })[22m

- smartphone: Ribbon-Tab "Organize" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Organize' })[22m

- smartphone: Ribbon-Tab "Fill & Sign" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Fill & Sign' })[22m

- smartphone: Ribbon-Tab "Protect & Export" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Protect & Export' })[22m

- smartphone: Ribbon-Tab "Home" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('tab', { name: 'Home' })[22m

- smartphone: Dialog "extract-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m

- smartphone: Dialog "shortcuts-dialog" nicht erreichbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Help' })[22m

- smartphone: Extract-Validierungs-Fall nicht reproduzierbar: locator.click: Timeout 30000ms exceeded.
Call log:
[2m  - waiting for getByRole('button', { name: 'Extract pages' })[22m


## Screenshots
- desktop: empty-state, document-loaded, ribbon-home, ribbon-comment, ribbon-organize, ribbon-fill-and-sign, ribbon-protect-and-export, extract-dialog, shortcuts-dialog, extract-empty-validation
- tablet: empty-state, document-loaded, ribbon-home, ribbon-comment, ribbon-organize, ribbon-fill-and-sign, ribbon-protect-and-export, extract-dialog, shortcuts-dialog, extract-empty-validation
- smartphone: empty-state, document-loaded, ribbon-home, ribbon-comment, ribbon-organize, ribbon-fill-and-sign, ribbon-protect-and-export, extract-dialog, shortcuts-dialog, extract-empty-validation

## Methode
- Geführter E2E-Workflow: App öffnen → PDF laden → alle Ribbon-Tabs durchschalten → Extract- und Shortcuts-Dialog öffnen → leeren Extract abschicken (Validierung) → Console-Fehler sammeln.
- Jeder Viewport als eigener Browser-Kontext (isoliert).
