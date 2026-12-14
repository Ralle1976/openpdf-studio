# Notice — the assets of the pixel proof

The proof of a redacted picture page reads the picture the page is written
as — the bytes the written file embeds, unchanged — with a local OCR engine.
The engine and its language data are files of this tree, served from the
page's own origin. This file names what they are and under which licence
they travel.

| File | What it is | Licence | Source |
| --- | --- | --- | --- |
| `engine/worker.min.js` | The worker of tesseract.js 6.0.1, corrected in three places by `scripts/fetch-ocr-assets.mjs` (see the note at the head of the file). | Apache-2.0 | <https://github.com/naptha/tesseract.js> |
| `engine/tesseract-core-simd-lstm.wasm.js` | The LSTM-only WebAssembly core with SIMD, embedded. | Apache-2.0 | <https://github.com/naptha/tesseract.js-core> (6.1.2) |
| `engine/tesseract-core-lstm.wasm.js` | The LSTM-only WebAssembly core without SIMD, embedded — for the browsers of the support floor that have no SIMD. | Apache-2.0 | <https://github.com/naptha/tesseract.js-core> (6.1.2) |
| `lang/eng.traineddata.gz` | Fast English language data of tesseract-ocr. | Apache-2.0 | <https://github.com/tesseract-ocr/tessdata_fast> |
| `lang/deu.traineddata.gz` | Fast German language data of tesseract-ocr. | Apache-2.0 | <https://github.com/tesseract-ocr/tessdata_fast> |

The language data was gzipped when it was laid here, so the workbench can
check the gzip signature before it hands the bytes to the engine (§ *The
asset rule*). A host that unpacks the file on the way — with
`Content-Encoding: gzip` — is taken as well; a file that is neither packed
nor unpacked is refused by name and the export waits. The engine's own
licence notices travel inside the files it ships; nothing in this directory
was written by hand except the corrections the worker carries, which are
applied by the script and asserted to hit exactly as often as they must.

Started without the address of its core or of its language data, the worker
of upstream asks a public CDN for them. The workbench always hands both, and
in this copy that address is a path beside the worker where nothing lies: a
worker started without its addresses finds nothing instead of asking another
host.
