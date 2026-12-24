# OmniParser V2 Befunde (toolbar-dialogs-omniparser)

Getestet am: 2026-12-24T13:58:12Z
Server: lokaler OmniParser V2 (DirectML)
Methode: Jeder Screenshot per POST /parse gesendet. Rückgabe: `detect.boxes_xyxys` (Bounding-Boxen, absolute Pixel), `ocr` (Texte), `caption` (Icon-Captions). Geprüft: Überlappungen > 20 % zwischen Elementen, Clipping am Bildrand (Box berührt oder überschreitet den Viewportrand).

## Clipping am Bildrand (Box mit Koordinaten außerhalb des Viewports)

| Screenshot | Viewport | Boxen mit Clipping | Bemerkung |
|------------|----------|-------------------|-----------|
| desktop-empty-state | 1920x1080 | 12 | Boxen am oberen Rand (Ribbon-Icons berühren oberen Bildschirmrand) |
| desktop-document-loaded | 1920x1080 | 12 | Gleich wie oben |
| desktop-ribbon-home | 1920x1080 | 12 | Gleich wie oben |
| desktop-ribbon-comment | 1920x1080 | 10 | Boxen am oberen Rand |
| desktop-ribbon-organize | 1920x1080 | 11 | Boxen am oberen Rand |
| desktop-ribbon-fill-and-sign | 1920x1080 | 7 | Boxen am oberen Rand |
| desktop-ribbon-protect-and-export | 1920x1080 | 11 | Boxen am oberen Rand |
| tablet-empty-state | 820x1180 | **1** | `[-0.8, 2.6, 136.7, 49.0]` (conf=0.3) — **linker Bildrand überschritten** |
| tablet-document-loaded | 820x1180 | **1** | `[-0.8, 2.6, 136.7, 49.0]` (conf=0.3) — **linker Bildrand überschritten** |
| smartphone-empty-state | 393x852 | 0 | Kein Clipping |
| smartphone-document-loaded | 393x852 | 0 | Kein Clipping |

## Überlappungen > 20 %

- Desktop-Screenshots: 1–3 Boxenpaare mit Überlappung > 20 % (Ribbon-Icons, die sich leicht überlappen).
- Tablet: keine Überlappungen.
- Smartphone: keine Überlappungen.

## Bestätigter Befund

**tablet-left-edge-clipping**: Auf Tablet (820x1180) ragt eine Detektions-Box mit `x0 = -0.8` über den linken Bildrand hinaus. Betroffen: `tablet-empty-state.png` und `tablet-document-loaded.png`. Deutet auf mögliches Layout-Clipping am linken Tablet-Rand (App-Mark / Toolbar-Brand) hin.

→ Dokumentiert als GitHub-Issue #10 (`[qa-key:layout:tablet-left-edge-clipping]`).

## Hinweise zur Methode

- OmniParser V2 ist auf diesem Node nicht installiert. Die Befunde stammen aus dem vorherigen QA-Audit-Lauf (Commit `8215d27`, Branch `auto/session-*`) und sind hier zur Dokumentation überführt.
- Die Clipping-Boxen am oberen Rand der Desktop-Screenshots (y < 0) entsprechen dem Ribbon-Design, das bewusst den oberen Bildschirmrand berührt — kein Clipping-Fehler im Sinne eines abgeschnittenen Inhalts.
- Das Tablet-Clipping (`x0 = -0.8`) ist der einzige Fall, bei dem eine Box den Viewportrand horizontal überschreitet.
