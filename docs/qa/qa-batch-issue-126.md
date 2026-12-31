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

All runs on Linux, Node 22, Python 3.12, Chromium of Playwright 1.66, against the bundle of this tree (`npm run build`), the browser started with `--mute-audio`. The production of video 04 and the second round of gates ran in the follow-up on the desk of the owner (Windows, Node 24, Python 3.12, Chromium of Playwright), the browser started with `--mute-audio` there as well.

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
| 04 | studio voice (Orus) | 50.24 s | 59.36 s | 2912.0 kB | 2541.7 kB | none | yes |
| 05 | `v0.21.0` | 38.74 s | 32.68 s | 1931.0 kB | 1736.2 kB | none | yes |
| 06 | `v0.21.0` | 36.35 s | 33.84 s | 1866.4 kB | 1629.1 kB | none | yes |

Video 04 is the one video whose narration changed since `v0.21.0`: no release
speaks it. It was produced afterwards, in the follow-up of this batch, on the
desk of the owner — the one desk that holds the key of the TTS API, loaded
there by the loader of the desk alone, never printed, logged or written. The
run took the studio voice (Orus, German, 48 kHz, loudnorm −16 LUFS, libopus
192 kbps in the WebM) and stamped the video:

```text
[docs-video-drift] Stamped video 04 (de0872cb7226)
[produce-videos] 04: v0.21.0 spoke another narration, or none; the studio voice speaks this one
{"id": "04", "stem": "04-zeichnen-messen-und-vergleich", "audio_sec": 50.24, "vid_sec": 59.36, "webm_kb": 2912.0, "mp4_kb": 2541.7, "steps_skipped": []}
[produce-videos] Completed 1 video(s).
```

The guard after the production:

```text
  - Video 01 (einstieg-seiten-organisieren): OK
  - Video 02 (text-editieren-und-stempel): OK
  - Video 03 (acroform-und-lesezeichen): OK
  - Video 04 (zeichnen-messen-und-vergleich): OK
  - Video 05 (ocr-und-echte-schwaerzung): OK
  - Video 06 (export-pdfa-und-datenschutz): OK
```

All six videos are green: the stamp of 04 names the digest of the narration
of today and the tree that produced it.

### The videos, read

The files are h264 and aac, 1280 × 720, with the lengths of the table above.
Frames were taken from the finished MP4 files and read:

- 01 at 18 s: the tab *Organisieren*, page 2 of 4, the blank page in the rail and *Reihenfolge umkehren* in the ribbon.
- 02 at 21 s: the cell *Target Handover* reads `2027-05-15 (Binding Milestone M5)`, in bold, with the mark *geändert*; at 33 s the dialog *Kopf- und Fußzeile* with `<<Page>>`, `<<Total>>`, `<<Date>>` and *Unten rechts* filled.
- 03 at 19 s: the tab *Ausfüllen & Signieren*, field 4 reads `Dr. Hannah Richter`, the inspector on *Formulare*.
- 04 at 29 s: the contract sheet with an arrow drawn across the table of the parties, *121%* in the zoom box, the rail and the ribbon unbroken; at 50 s the dialog *Text vergleichen* with the two revisions side by side and *Wort für Wort* chosen. The dialog *Hilfe & Video-Akademie* names the studio voice on its tab and lists the video under *4. Zeichnen & Vergleich* — a picture of that dialog was read beside the frames of the take.
- 05, one frame every two seconds: the OCR dialog from 5 s, the recognized text from 10 s to 15 s, the dialog closed at 16 s, the blackening on the invoice from 24 s, the tab *Schützen & Exportieren* from 28 s.
- 06 at 18 s: *Archivmodus (PDF/A)* on `PDF/A-2b` with the preflight below; at 31 s the dialog *Hilfe & Video-Akademie* on the tab *Video-Akademie*.

No layout of the ribbon, the sheet or the inspector broke in a frame.

### The live target

The batch found the target without the videos: the smoke named every file
with a `404` and ended `12 of 13 checks are green` — the twelve other checks
green, the academy the one that failed.

The follow-up put them there. The twelve files stand in a folder of their own
beside the releases of the preview, the `location /videos/` of the host
serves that folder with an `alias` — the way `docs/RELEASE_CHECKLIST.md`
names now —, the bundle of the merged tree went into a release of its own
(`build-meta.json` reads `sha 4cd7210`) and `current` points at it. Every
head request answers `200` with `video/webm` or `video/mp4` and the length of
the file. The smoke after the deploy, with `--expect-this-build`:

```text
  ok      every video of the academy is served as a video, in both of its containers
  …
the target carries assets/index-CNcQ7WPR.js; this tree builds assets/index-CNcQ7WPR.js.
the target carries the build of this tree.

13 of 13 checks are green.
```

One note on the way: the first bundle this desk made carried the build
number of its environment instead of the commit, so the artefact that went
to the target was built from the commit itself, and the smoke compares the
build of this tree against the one the target carries.

### The gates

- `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm test` (`vitest run`): 249 files, 1918 tests, pass — among them `AT-H21` (`tests/config/docsDrift.test.ts`) and `AT-H22` (`tests/config/liveVideos.test.ts`).
- `npm run hygiene` (`node scripts/zero-leak-guard.mjs --worktree --history`): `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`.
- Second round, on the desk of the owner, after the production of 04: `npm test` (249 files, pass), `npm run docs:check-drift` (six of six `OK`), `npm run videos:rehearse` (six of six scenarios ready for a recording, every step happened: 41.6 s / 53.7 s / 47.5 s / 55.6 s / 36.1 s / 35.6 s), `npm run hygiene` (`PASS`).

## What is open

The batch closes with all six videos produced, stamped and on the target, and
the target carries the build of the merged tree. One thing stays open, and it
is not a matter of this tree:

- The wiki of the project on GitHub has no page yet: GitHub holds no wiki
  repository for it (`Repository not found`), and the pages of `docs/wiki/`
  are not on GitHub. The first page is written once by hand, at
  `https://github.com/Ralle1976/openpdf-studio/wiki/_new`, in the web interface
  by a person who is signed in — `npm run wiki:publish -- --open` puts the page
  on the clipboard and opens the form — and `npm run wiki:publish:check` ends
  with the code 2 until then.

The produced files are artefacts and not in the tree: they are kept under
`<artifacts>/openpdf-studio/videos-2026-12-31/` of the producing node — the
videos beside `public/videos/` of `<worktree>`, and the mid frames that
were read under `frames/` — until they are put on the target and on the
release by hand.
