# OmniParser V2 Befunde (toolbar-dialogs-omniparser)

Getestet am: 2026-12-24T13:58:12.598475
Server: http://127.0.0.1:8765 (DirectML)

## Methode
- Jeder Screenshot wurde per POST /parse an OmniParser V2 gesendet.
- Rückgabe: `detect.boxes_xyxys` (Bounding-Boxen, absolute Pixel), `ocr` (Texte), `caption` (Icon-Captions).
- Geprüft: Überlappungen > 20 % zwischen elementen, Clipping am Bildrand (Box berührt oder überschreitet den Viewportrand).

## desktop/desktop-empty-state.png (1920x1080)

- Elemente erkannt (detect): 53
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 12 Boxen
  - conf=0.7: [1595.4, -0.1, 1641.0, 51.8]
  - conf=0.7: [1749.3, 0.4, 1824.5, 50.7]
  - conf=0.7: [1648.0, 0.8, 1695.8, 52.1]
  - conf=0.7: [1827.0, 0.6, 1909.7, 50.5]
  - conf=0.7: [1696.1, 0.6, 1745.5, 52.3]
  - conf=0.6: [437.3, 1.4, 484.5, 50.9]
  - conf=0.6: [1358.4, -0.8, 1550.2, 49.5]
  - conf=0.5: [485.8, 1.4, 531.7, 50.3]
  - conf=0.5: [381.0, 0.4, 428.9, 50.9]
  - conf=0.3: [330.4, -0.0, 379.6, 50.5]
  - conf=0.3: [561.7, -0.1, 616.2, 43.5]
  - conf=0.3: [228.9, 1.0, 324.9, 50.2]
- **Überlappungen > 20 %:** 2 Paare
  - 0.36: [282.5, 103.8, 339.0, 155.1] <> [325.2, 104.1, 363.7, 154.9]
  - 0.72: [162.1, 289.7, 194.7, 317.6] <> [160.7, 278.4, 193.5, 310.7]

## desktop/desktop-document-loaded.png (1920x1080)

- Elemente erkannt (detect): 53
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 12 Boxen
  - conf=0.7: [1595.4, -0.1, 1641.0, 51.8]
  - conf=0.7: [1749.3, 0.4, 1824.5, 50.7]
  - conf=0.7: [1648.0, 0.8, 1695.8, 52.1]
  - conf=0.7: [1827.0, 0.6, 1909.7, 50.5]
  - conf=0.7: [1696.1, 0.6, 1745.5, 52.3]
  - conf=0.6: [437.3, 1.4, 484.5, 50.9]
  - conf=0.6: [1358.4, -0.8, 1550.2, 49.5]
  - conf=0.5: [485.8, 1.4, 531.7, 50.3]
  - conf=0.5: [381.0, 0.4, 428.9, 50.9]
  - conf=0.3: [330.4, -0.0, 379.6, 50.5]
  - conf=0.3: [561.7, -0.1, 616.2, 43.5]
  - conf=0.3: [228.9, 1.0, 324.9, 50.2]
- **Überlappungen > 20 %:** 2 Paare
  - 0.36: [282.5, 103.8, 339.0, 155.1] <> [325.2, 104.1, 363.7, 154.9]
  - 0.72: [162.1, 289.7, 194.7, 317.6] <> [160.7, 278.4, 193.5, 310.7]

## desktop/desktop-ribbon-home.png (1920x1080)

- Elemente erkannt (detect): 53
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 12 Boxen
  - conf=0.7: [1595.4, -0.1, 1641.0, 51.8]
  - conf=0.7: [1749.3, 0.4, 1824.5, 50.7]
  - conf=0.7: [1648.0, 0.8, 1695.8, 52.1]
  - conf=0.7: [1827.0, 0.6, 1909.7, 50.5]
  - conf=0.7: [1696.1, 0.6, 1745.5, 52.3]
  - conf=0.6: [437.3, 1.4, 484.5, 50.9]
  - conf=0.6: [1358.4, -0.8, 1550.2, 49.5]
  - conf=0.5: [485.8, 1.4, 531.7, 50.3]
  - conf=0.5: [381.0, 0.4, 428.9, 50.9]
  - conf=0.3: [330.4, -0.0, 379.6, 50.5]
  - conf=0.3: [561.7, -0.1, 616.2, 43.5]
  - conf=0.3: [228.9, 1.0, 324.9, 50.2]
- **Überlappungen > 20 %:** 2 Paare
  - 0.36: [282.5, 103.8, 339.0, 155.1] <> [325.2, 104.1, 363.7, 154.9]
  - 0.72: [162.1, 289.7, 194.7, 317.6] <> [160.7, 278.4, 193.5, 310.7]

## desktop/desktop-ribbon-comment.png (1920x1080)

- Elemente erkannt (detect): 51
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 10 Boxen
  - conf=0.8: [1595.9, 1.5, 1639.9, 51.3]
  - conf=0.8: [1750.5, 2.0, 1825.3, 50.6]
  - conf=0.8: [1648.3, 1.9, 1695.7, 51.8]
  - conf=0.7: [1696.6, 1.4, 1744.4, 52.0]
  - conf=0.7: [1356.6, -1.0, 1550.0, 50.7]
  - conf=0.7: [1827.1, 0.8, 1908.9, 50.4]
  - conf=0.6: [438.1, 1.7, 484.5, 51.3]
  - conf=0.5: [485.4, 2.0, 531.8, 51.0]
  - conf=0.5: [380.9, 0.7, 428.8, 51.2]
  - conf=0.4: [330.4, 0.6, 378.4, 50.8]
- **Überlappungen > 20 %:** 2 Paare
  - 0.96: [1114.5, 159.1, 1148.0, 195.1] <> [1114.9, 169.6, 1146.9, 196.3]
  - 0.83: [156.1, 313.8, 189.2, 340.3] <> [156.8, 317.7, 191.5, 344.5]

## desktop/desktop-ribbon-organize.png (1920x1080)

- Elemente erkannt (detect): 64
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 11 Boxen
  - conf=0.8: [1548.5, 1.2, 1594.9, 50.8]
  - conf=0.8: [1595.5, 0.3, 1640.8, 51.5]
  - conf=0.8: [1750.1, 1.6, 1825.6, 50.7]
  - conf=0.8: [1648.2, 1.0, 1695.7, 51.9]
  - conf=0.7: [1696.3, 0.5, 1746.0, 52.3]
  - conf=0.7: [1827.0, 0.6, 1909.3, 50.6]
  - conf=0.7: [377.0, -0.5, 429.0, 51.3]
  - conf=0.7: [1356.7, -1.5, 1549.1, 50.3]
  - conf=0.7: [485.6, 0.7, 532.9, 51.5]
  - conf=0.6: [330.6, -0.8, 378.5, 50.4]
  - conf=0.5: [228.2, -0.2, 324.6, 49.8]
- **Überlappungen > 20 %:** 2 Paare
  - 0.91: [1038.3, 872.1, 1086.6, 903.8] <> [1037.1, 879.5, 1085.3, 905.5]
  - 0.81: [1247.7, 881.2, 1278.0, 905.3] <> [1247.4, 874.3, 1280.7, 900.7]

## desktop/desktop-ribbon-fill-and sign.png (1920x1080)

- Elemente erkannt (detect): 60
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 7 Boxen
  - conf=0.8: [1356.9, -1.0, 1549.8, 50.8]
  - conf=0.7: [376.9, -0.4, 429.0, 51.4]
  - conf=0.7: [1750.6, 1.6, 1823.6, 50.4]
  - conf=0.6: [1827.4, 1.6, 1908.5, 50.3]
  - conf=0.6: [227.0, -0.6, 325.7, 50.2]
  - conf=0.6: [330.5, -0.7, 379.0, 50.8]
  - conf=0.3: [562.9, 1.4, 614.9, 45.3]
- **Überlappungen > 20 %:** 3 Paare
  - 0.79: [1286.8, 855.2, 1312.7, 879.1] <> [1253.9, 854.8, 1308.9, 877.3]
  - 0.27: [1286.8, 855.2, 1312.7, 879.1] <> [1253.0, 855.2, 1295.1, 875.2]
  - 0.98: [1253.9, 854.8, 1308.9, 877.3] <> [1253.0, 855.2, 1295.1, 875.2]

## desktop/desktop-ribbon-protect-and export.png (1920x1080)

- Elemente erkannt (detect): 45
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 11 Boxen
  - conf=0.8: [1595.8, 0.8, 1640.5, 51.3]
  - conf=0.8: [1648.1, 1.1, 1695.9, 51.9]
  - conf=0.7: [1696.3, 0.6, 1745.4, 52.3]
  - conf=0.7: [1749.5, 1.7, 1825.9, 50.6]
  - conf=0.7: [1827.0, 0.4, 1909.5, 50.6]
  - conf=0.6: [486.1, 1.3, 530.9, 50.6]
  - conf=0.6: [1357.5, -0.7, 1549.6, 49.5]
  - conf=0.6: [381.1, 0.4, 431.7, 50.7]
  - conf=0.5: [229.3, 0.5, 323.9, 49.3]
  - conf=0.5: [329.0, 0.2, 378.7, 49.8]
  - conf=0.3: [564.0, 0.4, 615.5, 44.3]
- **Überlappungen > 20 %:** 1 Paare
  - 0.65: [162.8, 291.2, 196.1, 318.3] <> [161.1, 276.9, 194.4, 309.9]

## tablet/tablet-empty-state.png (820x1180)

- Elemente erkannt (detect): 17
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 1 Boxen
  - conf=0.3: [-0.8, 2.6, 136.7, 49.0]
- Überlappungen > 20 %: keine

## tablet/tablet-document-loaded.png (820x1180)

- Elemente erkannt (detect): 17
- OCR-Texte: 3
- Icon-Captions: 3
- **Clipping am Bildrand:** 1 Boxen
  - conf=0.3: [-0.8, 2.6, 136.7, 49.0]
- Überlappungen > 20 %: keine

## smartphone/smartphone-empty-state.png (393x852)

- Elemente erkannt (detect): 18
- OCR-Texte: 3
- Icon-Captions: 3
- Clipping am Bildrand: keines
- Überlappungen > 20 %: keine

## smartphone/smartphone-document-loaded.png (393x852)

- Elemente erkannt (detect): 18
- OCR-Texte: 3
- Icon-Captions: 3
- Clipping am Bildrand: keines
- Überlappungen > 20 %: keine

## Zusammenfassung

### Auffälligkeiten
- desktop/desktop-empty-state.png: 12 Boxen mit Clipping am Bildrand
- desktop/desktop-empty-state.png: 2 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-document-loaded.png: 12 Boxen mit Clipping am Bildrand
- desktop/desktop-document-loaded.png: 2 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-ribbon-home.png: 12 Boxen mit Clipping am Bildrand
- desktop/desktop-ribbon-home.png: 2 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-ribbon-comment.png: 10 Boxen mit Clipping am Bildrand
- desktop/desktop-ribbon-comment.png: 2 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-ribbon-organize.png: 11 Boxen mit Clipping am Bildrand
- desktop/desktop-ribbon-organize.png: 2 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-ribbon-fill-and sign.png: 7 Boxen mit Clipping am Bildrand
- desktop/desktop-ribbon-fill-and sign.png: 3 Boxenpaare mit Überlappung > 20 %
- desktop/desktop-ribbon-protect-and export.png: 11 Boxen mit Clipping am Bildrand
- desktop/desktop-ribbon-protect-and export.png: 1 Boxenpaare mit Überlappung > 20 %
- tablet/tablet-empty-state.png: 1 Boxen mit Clipping am Bildrand
- tablet/tablet-document-loaded.png: 1 Boxen mit Clipping am Bildrand

