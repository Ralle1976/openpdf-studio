# Notice — the assets of the pixel proof

The proof of a redacted picture page reads the picture the page is written
as — the bytes the written file embeds, unchanged — with a local OCR engine.
The engine and its language data are files of this tree, served from the
page's own origin. This file names what they are, under which licence they
travel, and the pinned SHA-256 digest of each shipped file.

| File | What it is | Licence | Source | SHA-256 |
| --- | --- | --- | --- | --- |
| `engine/worker.min.js` | The worker of tesseract.js 6.0.1, corrected in three places by `scripts/fetch-ocr-assets.mjs` (see the note at the head of the file). | Apache-2.0 | <https://github.com/naptha/tesseract.js> | `1ae21bdd97fdb976decbf3a3da388da04be52b8ba59320dafaa16a6a51539d61` |
| `engine/tesseract-core-simd-lstm.wasm.js` | The LSTM-only WebAssembly core with SIMD, embedded. | Apache-2.0 | <https://github.com/naptha/tesseract.js-core> (6.1.2) | `9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7` |
| `engine/tesseract-core-lstm.wasm.js` | The LSTM-only WebAssembly core without SIMD, embedded — for the browsers of the support floor that have no SIMD. | Apache-2.0 | <https://github.com/naptha/tesseract.js-core> (6.1.2) | `775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687` |
| `lang/eng.traineddata.gz` | Fast English language data of tesseract-ocr (raw SHA-256 `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`). | Apache-2.0 | <https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd> | `22d975baf864a9d30757dccd47020e08c433ba4b2324d1edbfc645df996a15be` |
| `lang/deu.traineddata.gz` | Fast German language data of tesseract-ocr (raw SHA-256 `19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d`). | Apache-2.0 | <https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd> | `f5bb2017edf9026b96f6eaf19520051bdd7527041b5cde7744c82c43b31dd13e` |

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
