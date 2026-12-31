# QA batch: issue #126 — the six videos of the academy

Base of the audit: `f4efc68` (the merge of PR #120).

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #126 | `npm run docs:check-drift` reports all six videos stale with `watched_source_changed`. | Real drift. The watched sources moved in the QA batches #71–#106 and in the security fixes #104–#106, after the stamps of 2026-12-14. The guard was right. |
| #126 | Video 02 never showed the inline text edit its narration speaks about. | The scenario selected classes the sheet does not have, and the guard around the click left the step out in silence. A text block carries its text as its `aria-label`, not as text. |
| #126 | Video 06 did not reach the help and the video academy. | The scenario looked for a button named `Tastenkürzel`; the button is named `Hilfe`. |
| #126 | Video 05 showed the end of the OCR by chance. | A fixed dwell stood in for the end of the run. |
| — | Any scenario could leave a narrated step out without a word, and the video was stamped anyway. | The guards around the clicks were plain visibility checks; nothing read what was left out. |
| — | A video made again for a changed source needed the TTS API although its narration was the same. | The voice cache lived only in the gitignored `.artifacts/` of the desk that produced it. |
| — | The live target answers `404` for all twelve `/videos/*` files, and `npm run live:smoke` was green. | The smoke asked for the page, the workers and the files for the crawlers, never for a video. |

## What was changed

- `scripts/video-scenarios.py`: a step the narration speaks about goes through `step()`, which writes the step down when the control is not there. Video 02 corrects the cell of the handover date on the sheet and sets it in bold and larger; video 05 waits for the recognized text; video 06 opens the help by its name of today.
- `scripts/video-tape.py`, `scripts/video-voice.py`, `scripts/produce-videos.py`: the producer in three parts — the tape, the voice and the one that puts them together. `--rehearse` walks every scenario against the built bundle and ends with the code 1 on a step that did not happen. A video with such a step is written and not stamped. `--voice-from <tag>` takes the track of a release for every video whose stamp in that release names the digest of the narration of today. A video without a track does not stop the others.
- `scripts/docs-video-drift.mjs`: the JSON report names both digests of a video (`AT-H21`).
- `scripts/live-smoke.mjs`, `scripts/live-smoke.d.mts`: the smoke asks with `HEAD` for every video of the manifest in both containers and fails on one that is not served as a video with a body (`AT-H22`).
- `package.json`: `npm run videos:rehearse`.
- `docs/ACCEPTANCE_TESTS.md`: `AT-H21`, `AT-H22`, `AT-H23`.
- `CONTRIBUTING.md`, `docs/RELEASE_CHECKLIST.md`, `CHANGELOG.md`: the production of the videos, the rehearsal as the gate before a recording, and the videos on the target.
- `docs/help-sync-state.json`: the stamps of videos 01, 02, 03, 05 and 06.

## Evidence

All runs on Linux, Node 22, Python 3.12, Chromium of Playwright 1.66, against the bundle of this tree (`npm run build`), the browser started with `--mute-audio`.

### The rehearsal (`AT-H23`)

`<venv>/bin/python scripts/produce-videos.py --rehearse` from `<worktree>`, the preview of `dist/` started and stopped by the script:

```text
[rehearse] 01 (einstieg-seiten-organisieren): every step happened (37.4s)
[rehearse] 02 (text-editieren-und-stempel): NOT READY (39.0s)
    - step did not happen: Textzeile auf dem Blatt anklicken
[rehearse] 03 (acroform-und-lesezeichen): every step happened (46.0s)
[rehearse] 04 (zeichnen-messen-und-vergleich): every step happened (54.4s)
[rehearse] 05 (ocr-und-echte-schwaerzung): every step happened (33.1s)
[rehearse] 06 (export-pdfa-und-datenschutz): every step happened (34.3s)
[rehearse] 1 of 6 scenario(s) are not ready for a recording.        exit 1
```

The gate found the last gap by itself: the first selector of the text cell
matched text nodes, and the sheet has none. After the change to the
`aria-label` of the block:

```text
[rehearse] 02 (text-editieren-und-stempel): every step happened (51.0s)
[rehearse] 1 of 1 scenario(s) are ready for a recording.        exit 0
```

No process of the preview was left after either run.

### The production

`<venv>/bin/python scripts/produce-videos.py --ids 01,02,03 --voice-from v0.21.0`, then `--ids 04,05,06`:

| Video | Track | Spoken | Walked | WebM | MP4 | Steps left out | Stamped |
|---|---|---|---|---|---|---|---|
| 01 | `v0.21.0` | 41.39 s | 36.96 s | 2032.7 kB | 1872.2 kB | none | yes |
| 02 | `v0.21.0` | 45.76 s | 50.52 s | 2229.9 kB | 2036.5 kB | none | yes |
| 03 | `v0.21.0` | 38.36 s | 45.48 s | 2047.5 kB | 1784.5 kB | none | yes |
| 04 | — | — | — | — | — | — | no |
| 05 | `v0.21.0` | 38.74 s | 32.68 s | 1931.0 kB | 1736.2 kB | none | yes |
| 06 | `v0.21.0` | 36.35 s | 33.84 s | 1866.4 kB | 1629.1 kB | none | yes |

Video 04 is the one video whose narration changed since `v0.21.0`: no release
speaks it, and the node that produced has no key for the TTS API. The run said
so and went on:

```text
[produce-videos] 04: v0.21.0 spoke another narration, or none; the studio voice speaks this one
[produce-videos] 04-zeichnen-messen-und-vergleich: not written — RuntimeError: Missing GEMINI_API_KEY env var and ~/.fleet/load_gemini_key.py
[produce-videos] 2 of 3 video(s) written and stamped; still open: 04.        exit 1
```

The guard after the production:

```text
  - Video 01 (einstieg-seiten-organisieren): OK
  - Video 02 (text-editieren-und-stempel): OK
  - Video 03 (acroform-und-lesezeichen): OK
  - Video 04 (zeichnen-messen-und-vergleich): STALE [watched_source_changed]
  - Video 05 (ocr-und-echte-schwaerzung): OK
  - Video 06 (export-pdfa-und-datenschutz): OK                                             exit 1
```

Five of six videos are green. Video 04 stays red on purpose: a stamp without
a walkthrough is what this batch takes away.

### The videos, read

The files are h264 and aac, 1280 × 720, with the lengths of the table above.
Frames were taken from the finished MP4 files and read:

- 01 at 18 s: the tab *Organisieren*, page 2 of 4, the blank page in the rail and *Reihenfolge umkehren* in the ribbon.
- 02 at 21 s: the cell *Target Handover* reads `2027-05-15 (Binding Milestone M5)`, in bold, with the mark *geändert*; at 33 s the dialog *Kopf- und Fußzeile* with `<<Page>>`, `<<Total>>`, `<<Date>>` and *Unten rechts* filled.
- 03 at 19 s: the tab *Ausfüllen & Signieren*, field 4 reads `Dr. Hannah Richter`, the inspector on *Formulare*.
- 05, one frame every two seconds: the OCR dialog from 5 s, the recognized text from 10 s to 15 s, the dialog closed at 16 s, the blackening on the invoice from 24 s, the tab *Schützen & Exportieren* from 28 s.
- 06 at 18 s: *Archivmodus (PDF/A)* on `PDF/A-2b` with the preflight below; at 31 s the dialog *Hilfe & Video-Akademie* on the tab *Video-Akademie*.

No layout of the ribbon, the sheet or the inspector broke in a frame.

### The live target

`npm run live:smoke -- https://openpdf.ralle1976.cloud/`:

```text
  FAILED  every video of the academy is served as a video, in both of its containers
          videos/01-einstieg-seiten-organisieren.webm answered 404. videos/01-einstieg-seiten-organisieren.mp4 answered 404. …
          … videos/06-export-pdfa-und-datenschutz.webm answered 404. videos/06-export-pdfa-und-datenschutz.mp4 answered 404.
12 of 13 checks are green.                                                          exit 1
```

All twelve files are named. The other twelve checks are green, and the target
is stale against this tree. The videos are not on the target: putting them
there is the act of the owner named in `docs/RELEASE_CHECKLIST.md`, and the
smoke is the check after it.

### The gates

- `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm test` (`vitest run`): 249 files, 1918 tests, pass — among them `AT-H21` (`tests/config/docsDrift.test.ts`) and `AT-H22` (`tests/config/liveVideos.test.ts`).
- `npm run hygiene` (`node scripts/zero-leak-guard.mjs --worktree --history`): `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`.

## What is open

The batch ends with five of six videos. Three things stay open, and none of
them happens from the branch of this batch — they are the follow-up of the
owner:

- Video 04 (`zeichnen-messen-und-vergleich`) needs the Orus studio voice: its
  narration of today is spoken by no release, so `--voice-from` has nothing to
  hand it, and only a desk with the key of the TTS API can produce it
  (`npm run videos:refresh-stale` there). `npm run docs:check-drift` is green
  for all six only after it.
- The videos on the target: the ten produced files of 01, 02, 03, 05 and 06 —
  `.webm` and `.mp4` — go under `/videos/` beside the bundle, as
  `docs/RELEASE_CHECKLIST.md` names it. They are not in the tree and no
  workflow ships them, so they are put there by hand, and `npm run live:smoke`
  is green only after the twelve files stand there.
- The wiki of the project on GitHub has no page yet: GitHub holds no wiki
  repository for it (`Repository not found`), and the pages of `docs/wiki/`
  are not on GitHub. The first page is written once by hand, at
  `https://github.com/Ralle1976/openpdf-studio/wiki/_new`, in the web interface
  by a person who is signed in — `npm run wiki:publish -- --open` puts the page
  on the clipboard and opens the form — and `npm run wiki:publish:check` ends
  with the code 2 until then.

The produced files are artefacts and not in the tree: they are kept under
`<artifacts>/openpdf-studio/videos-2026-12-31/` of the producing node — the
videos beside `public/videos/` of `<worktree>`, and the five mid frames that
were read under `frames/` — until they are put on the target and on the
release by hand.
