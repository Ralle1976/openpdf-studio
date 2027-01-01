# Contributing to OpenPDF Studio

Thank you for your interest in contributing. We keep this repository focused, verifiable, and free of unverified bloat.

The workbench runs as a demo at <https://openpdf.ralle1976.cloud/> — the
behaviour a reader sees there is the behaviour an issue describes, and the
pages of the workbench are mapped, each in a few words, in
[`docs/wiki/Home.md`](docs/wiki/Home.md).

## Ground Rules

1. **One Issue = One Focused PR:** Open or claim an issue before submitting non-trivial changes.
2. **DCO Sign-Off Required:** Sign every commit with `git commit -s` (Developer Certificate of Origin).
3. **Clean-Room Standard:** Never submit proprietary code, copied binaries, trademarks, or copyrighted third-party assets.
4. **Tests & Reproduction Required:** Include automated tests and reproducible verification steps for every fix or feature.
5. **Zero-Leak Hygiene Gate:** Run `node scripts/zero-leak-guard.mjs --worktree --history` locally before opening a PR. All CI checks must pass before review/merge.

## The wall

[`docs/SPEC_WALL.md`](docs/SPEC_WALL.md) is the only permitted input. It describes
what the product does — never how a reference implementation does it. The
acceptance criteria in [`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md) are
deterministic and mechanically checkable; a test name carries the ID of the
criterion it proves.

A change that is not written down in the specification needs a specification first.

## The flow of a change

1. **Issue.** Describe the behaviour, not the code. Reference the criterion it
   touches or the behaviour it adds.
2. **Branch.** One branch per issue: `git checkout -b feature/<short-description>`.
3. **Test.** A new behaviour needs a test that fails without the change. The
   test name carries the ID of the criterion — `AT-U42` for instance.
4. **Commit.** `git commit -s -m "fix: <what the user sees>"`. The sign-off is
   required; a commit without it cannot be merged.
5. **Pull request.** Fill in the template, name the issue it closes, and paste
   the output of the gates below.

## The gates

Run all of them before you open a pull request. The zero-leak gate among them
runs in CI on every push and every pull request. The gates need one of the Node
versions named under `engines` in `package.json`: the acceptance suite does not
run on Node 20.

```bash
npm install
npm run typecheck   # tsc --noEmit, no error
npm test            # the acceptance suite
npm run build       # typecheck + the production bundle
npm run hygiene     # the zero-leak gate over worktree and history
npm run proof       # the visual proof: the pictures of the tree are the ones of the run
npm run proof:bands # the bands of the ribbon and the room of the status bar, in both tongues
npm run veto        # the walk of the buyer veto against the built bundle
```

`npm run proof` needs a browser and starts a preview server on a port the
system gives it; it fails if a step of the workflow does not happen, so it is
a gate and not only a screenshot script. It writes its pictures into a scratch
directory and leaves the tree clean; `npm run proof:commit` renews the pictures
of the directory of its platform under `docs/visual-proof/` and is the only
thing that does.

`npm run proof:bands` builds the workbench as well and measures in a real
browser: the lines of the ribbon at every width from 320 to 2560 px, in English
and in German, against the bands `docs/SPEC_WALL.md` §12 names — and the room
of the status bar at six windows and while a file is written. The suite runs it
once (`tests/config/bandsProof.test.ts`); on its own it prints the bands and
fails when one moved.

`npm run veto` drives the built bundle with real drops, real keys and real
downloads, and reads every file it wrote back with the engine. It is a gate of
the release and not of the suite: the suite renders the workbench with the
doubles of jsdom.

`npm run live:smoke -- <address>` is not a gate of a pull request. It asks a
target that stands somewhere whether it works and which build it carries, and
it changes nothing there; [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md)
names when it runs.

`npm run privacy` is the defensive probe of the local promise:
it drives the built bundle and holds what the page promises against the
browser itself — every request stays on the origin the page came from, a
first visitor leaves nothing in the browser, the word of a sealed file stands
in no store, and the way out of everything empties the registers. It builds,
serves a preview of its own and changes nothing in the repository; the
[`security policy`](SECURITY.md) names what it holds.

`npm run wiki:publish` is not a gate of a pull request either: it writes the
pages of `docs/wiki/` into the wiki repository of the project on GitHub.
`npm run wiki:publish:check` looks at that repository and writes nothing — it
ends with the code 1 when the wiki carries other pages than the tree does, and
with the code 2 when the wiki has no page yet, because GitHub makes that
repository with the first page.

## The hygiene gate

The gate blocks a commit that carries an absolute local path, a private or LAN
address, a secret, a password inside an address (a user and a password before
the host, as in `https://user:password@example.com`), a key file or an AI
attribution trace. It scans the worktree and the whole history.

```bash
node scripts/zero-leak-guard.mjs --worktree --history   # what CI runs
node scripts/zero-leak-guard.mjs --staged                # what the pre-commit hook runs
```

The Git hooks in `.githooks/` call the gate themselves. Install them once per
clone:

```bash
git config core.hooksPath .githooks
```

## The videos of the academy

The six walkthroughs of the help centre are made from
`docs/help-manifest.json`: the narration of a video, the sources it watches
and the scenario `scripts/video-scenarios.py` walks in a browser. The videos
are not in the tree — they are put on the live target and on the release by
hand — and `docs/help-sync-state.json` keeps the digest of the sources and of
the narration each one was made from. `npm run docs:check-drift` says which
videos are stale against the tree.

A production needs Python 3 with `av`, `imageio-ffmpeg`, `google-genai` and
`playwright`, ffmpeg on the path, and a built bundle:

```bash
pip install av imageio-ffmpeg google-genai playwright && playwright install chromium
npm run build
npm run videos:rehearse                              # every scenario, without a take
npm run videos:refresh-stale -- --voice-from <tag>   # the stale videos
npm run live:smoke -- <address>                      # after the videos were put on the target
```

`npm run videos:rehearse` is the gate before a recording: it walks every
scenario against the built bundle and ends with the code 1 on a step the
narration speaks about that did not happen, naming the step. A scenario does
not leave a step out in silence — `step()` writes the step down — and the
producer stamps a video only when its scenario took every step: a video with
a step that did not happen is written, named and not stamped, so the guard
stays red for it.

The voice of a video is a request to the TTS API, and a video that is made
again for a changed source keeps its track when the narration is the same.
`--voice-from <tag>` takes the track from the assets of the release `<tag>`
for every video whose stamp in that release names the digest of the narration
of today, and the studio voice speaks the others; `GEMINI_API_KEY` is needed
for those alone. A video without a track does not keep the others from
theirs: the run names it, goes on and ends with the code 1.

## House rules of the code

- The core layer knows neither a canvas nor a PDF file, so it stays unit-testable without a DOM.
- One file, one job. A file that passes 300 lines is a signal to split it.
- Match the code around you: the same naming, the same comment density, the same idioms.
- Explain the *why* in a comment; the *what* is in the code.
