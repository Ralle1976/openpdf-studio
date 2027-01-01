# Release checklist — OpenPDF Studio

For whoever cuts the release. It states what has to be true before a version is
published, which command proves each claim, and what the release consists of.

OpenPDF Studio has no server, no container and no runtime to deploy. It is a
static bundle that runs in a browser tab. A release is therefore **a tag, the
public repository, and the release notes** — not a deployment. Nothing in this
file publishes anything; every step that leaves the machine is a manual act of
the release manager.

## 1. The state that is being released

| | |
| :--- | :--- |
| Version | the one `package.json` and `package-lock.json` name |
| Supported line | the current minor, as [`SECURITY.md`](../SECURITY.md) names it |
| Commit | the tip of the branch that is tagged |
| What changed | the section of this version in [`CHANGELOG.md`](../CHANGELOG.md) |
| Licence | MIT ([`LICENSE`](../LICENSE)) |
| Trunk | the default branch of the remote |

## 2. The gates

All of them, on the tree that is tagged, on a Node named under `engines` in
`package.json`. A gate that was not run on the tagged tree is not a gate.

| # | Gate | Command | Passes when |
| --- | :--- | :--- | :--- |
| G1 | Types | `npm run typecheck` | no error |
| G2 | Tests | `npm test` | every test green |
| G3 | Build | `npm run build` | the production bundle is written |
| G4 | Hygiene | `npm run hygiene` | the zero-leak gate passes over worktree and history |
| G5 | Visual proof | `npm run proof` | the twenty-three pictures are written, the pictures of the tree are the ones of this run, and the tree stays clean |

The bands of the ribbon in both tongues and the room of the status bar
(`npm run proof:bands`, `docs/SPEC_WALL.md` §12) are run by the suite under
G2; on its own the command prints the bands and fails when one moved.

Two more that are not in `package.json` but belong to the release:

| # | Gate | Command | Passes when |
| --- | :--- | :--- | :--- |
| G6 | Dependencies | `npm audit` | no vulnerability |
| G7 | Lockfile | `npm ci` | the lockfile installs without a change |

And the walk of the buyer veto, which is a gate of the release and not of the
suite:

| # | Gate | Command | Passes when |
| --- | :--- | :--- | :--- |
| G8 | Buyer veto | `npm run veto` | every check of the walk is green |

The build is the gate that produces the artefact; everything else checks the
tree that produced it. `npm run proof` is a gate and not only a screenshot
script: it fails when a step of the workflow does not happen or a measurement
finds a defect.

G2, G5 and G8 are not self-contained: the suite builds the bundle, starts a
preview on a port the system gives it and needs a browser. A machine that
runs them for the first time needs `npx playwright install chromium`.

## 3. Before the tag

- [ ] G1–G8 are green on the commit that will be tagged, and the output is kept
- [ ] `git status` is clean — the tree carries no uncommitted change
- [ ] `npm run proof` left the tree clean, so the twenty-three pictures in the
      directory of the platform under `docs/visual-proof/` are the ones of this
      tree. They are renewed by `npm run proof:commit` and by nothing else, and
      an eye has read them — a run reads and renews the pictures of its own
      platform; the pictures of another platform are renewed by a run of
      `npm run proof:commit` on a machine of that platform (§6)
- [ ] Every commit of the release carries a DCO sign-off, the merges among
      them (`git log --format='%h %s' --invert-grep --grep='Signed-off-by'
      <range>` prints the commits that have none; the subject of a commit does
      not show a sign-off)
- [ ] Both GitHub Actions workflows (`.github/workflows/ci.yml` and
      `.github/workflows/zero-leak-hygiene.yml`) pin every `uses:` action to a
      40-character commit SHA, declare `permissions: contents: read`, and pass
      `persist-credentials: false` on checkout
- [ ] Branch protection / rulesets on `main` require `build-test-hygiene` and
      `zero-leak-guard` (with up-to-date branch enforcement), block force
      pushes, and require pull requests:
      `node scripts/check-branch-protection.mjs` (reads
      `gh api repos/Ralle1976/openpdf-studio/branches/main/protection` and
      `gh api repos/Ralle1976/openpdf-studio/rulesets`)
- [ ] The Git hooks are armed in the clone that cuts the release:
      `git config core.hooksPath .githooks` — the `pre-commit`, `commit-msg`
      and `pre-push` hooks run the zero-leak gate themselves
- [ ] `CHANGELOG.md` names this version; the date of the release goes into the
      heading of the section when the tag is cut
- [ ] `ROADMAP.md` and `SECURITY.md` agree with the version in `package.json`.
      The README carries no version of its own — it links to the roadmap
      instead, and that is what has to stay true
- [ ] The acceptance criteria of `docs/ACCEPTANCE_TESTS.md` are green —
      `npm test` proves each of them, and `tests/config/acceptanceCoverage.test.ts`
      fails when a criterion has no test or a test has no criterion. The
      criteria `AT-H01` to `AT-H08` are the exception: they are proven by the
      gates themselves, not by a test of their own
- [ ] The gates ran on a Node named under `engines` — `npm ci` warns
      `EBADENGINE` on a Node below the floor, and the warning is the tell
- [ ] The identity of the author was settled: `.mailmap` is in the tree, and
      the question of whether the objects themselves may keep the address is
      answered — see the section on the addresses of the author
- [ ] The place of `docs/BRANCH_CONSOLIDATION.md` is settled. It is the log of
      the consolidation of the branches and it names the branches of that
      work; it is not linked from the README and it may as well stay that way
      or move to a repository of its own

## 4. The release

- [ ] `git tag -s -a v<version> -m "v<version>"` — an annotated, signed tag
- [ ] The clone that cuts the tag names the account address
      (`git config user.email`): the tag carries the identity of its tagger,
      and a fresh clone takes the address the machine is set to
- [ ] `git push origin v<version>`
- [ ] The release notes carry the section of `CHANGELOG.md` of this version and
      the `Unreleased` section beside it, as long as it is not empty — and
      nothing else
- [ ] The repository description, the topics and the licence are set on the
      remote
- [ ] The default branch holds the tagged tree — the tag and the trunk point at
      the same commit

## 5. After the tag

- [ ] A fresh clone installs with `npm ci`, has its browser (`npx playwright
      install chromium`) and passes G1–G5
- [ ] The release notes link to the tag, not to a branch

### The live preview

Beside the release there is a preview of the workbench that stands on a
server of its own, and a bundle is put there by hand. Putting a bundle there
is an act of its own and never a side effect of a push or of a merge: it is
done when the owner says so, and only with a bundle built from the tree that
is meant to stand there.

- [ ] The bundle was built from that tree with `npm run build`, after G1–G4
      were green on it
- [ ] The bundle was put there by hand, and the host carries the security
      headers documented in [`docs/HOST_SECURITY_HEADERS.md`](HOST_SECURITY_HEADERS.md)
      (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
      `Referrer-Policy`, `Permissions-Policy`,
      `Cross-Origin-Opener-Policy`, page `Content-Security-Policy` with
      `frame-ancestors 'none'`, worker CSP on every worker script, HTML vs
      `/assets/` `Cache-Control`, and HTTP-to-HTTPS redirect)
- [ ] The videos of the academy were put there as well: the twelve files of
      `public/videos/` — every video of `docs/help-manifest.json` as `.webm`
      and as `.mp4` — under `/videos/` beside the bundle. They are no part of
      the bundle; a target without them shows the workbench where the help
      centre plays a walkthrough
- [ ] The videos stand on the target once, not in every release: they live in
      a folder of their own beside the releases of the preview (a sibling of
      `current`), and the `location /videos/` of the host serves that folder
      with an `alias`. The copy of a release to the target excludes
      `videos/`, and a release that is put there never carries the twelve
      files itself. A host whose `location /videos/` resolves against the
      root of the server answers a release that does not carry them with
      `404` — the academy breaks with the next release.
- [ ] `npm run live:smoke -- <address> --expect-this-build` is green: the
      target answers, carries the required host security headers on `/` and
      every worker script the bundle names, redirects HTTP to HTTPS,
      hands out `robots.txt` and
      `sitemap.xml` as files of their own, answers every video of the academy
      as a video with a body, opens a document, writes it out with
      every page, asks the network for nothing outside its own origin, and
      carries the build of that tree
- [ ] The target was opened in a browser and a document was opened in it by
      hand

Without the flag the walk only says whether the target is stale against the
tree it runs on, and passes otherwise; with the flag a stale target fails.

`robots.txt` and `sitemap.xml` stand in `dist/` beside `index.html`. A host
that answers an unknown path with the page — the usual rule of a single-page
app — answers a crawler with the workbench instead of the two files, and the
smoke fails on their content type. Such a host needs a rule that serves the
files of the bundle before the fallback (`try_files $uri $uri/ /index.html`
in the rule of the root, or a `location = /robots.txt` and a
`location = /sitemap.xml` of their own).

## 6. Known limits of this release

These are known and accepted. They are not fixed by the release; they are
recorded so that nobody finds them for the first time in production.

| Limit | Effect | Where it is recorded |
| :--- | :--- | :--- |
| The proof is reproducible on a platform, not from one platform to the next | The fonts ship with the bundle — `src/main.tsx` imports them and the build writes them into `dist/assets` — so the difference between two machines is not a missing font but the way the browser draws the glyphs. The page is the exception: the document of the proof embeds no font, so its text is drawn with a font of the machine. The pictures of the tree are carried per platform (`docs/visual-proof/linux/`, `windows/`), and a run compares its pictures with the ones of its own platform | `docs/VISUAL_PROOF.md`, `docs/VISUAL_PROOF.md` §8 |
| The proof draws its pictures without the text stack of the operating system | The fonts ship with the bundle, and the browser draws them without the subpixel antialiasing, the hinting and the subpixel position of the machine, so a picture is a function of the letter shapes alone (`AT-H15`). Two runs of the same tree on one platform are byte for byte the same; what the flags cannot take away is the rasteriser under them — FreeType on Linux and DirectWrite on Windows draw the same letterforms with a different weight — so the pictures of the tree are carried per platform | `docs/VISUAL_PROOF.md`, `docs/VISUAL_PROOF.md` §8 |
| The kept work lives in one browser profile | A copy of an unsaved document is written to the storage of the site in the browser. Nothing leaves the machine, but the copy outlives the tab and it is not encrypted. It goes away when the last unsaved document is exported, closed or discarded, when the site data is cleared, or when the switch of v0.6 turns the keeping off | [`SECURITY.md`](../SECURITY.md) |
| The counter of the exports lives in one browser profile | The count of the files that were written from a name of a source document is kept in the storage of the site, so it is not forgotten by a reload. It goes away when the site data is cleared | [`SECURITY.md`](../SECURITY.md) |
| The visual proof and the buyer veto do not run in CI | CI runs the build, the suite and the hygiene gate on every push and every pull request (`.github/workflows/ci.yml`). The suite carries the proofs that compare one run with another — of the pictures, of the book view and of the bands — but nothing compares a run with the pictures of `docs/visual-proof/linux/`; `npm run proof` and `npm run veto` are run by hand before a release | `.github/workflows/ci.yml` |
| The faces of the export are unpacked in the page | The faces travel gzipped inside the bundle and the browser unpacks them when the export first asks for them. A browser without the unpacker — Chrome before 80, Firefox before 113, Safari before 16.4 — opens the workbench and refuses the export with a word about it (`AT-X69`) | [`SPEC_WALL.md`](SPEC_WALL.md) §8 |

## 7. What the hygiene gate does not cover

The gate is the safety net of the release, so its blind spots are worth
knowing. It scans the worktree, the history of every ref, the commit messages
and the file names. It looks for secrets and key material, for absolute paths
of the home directories, for RFC1918 addresses, for private host names and for
traces of an AI assistant.

It does **not** look for:

- e-mail addresses, phone numbers, IBANs or other personal data — in the files
  or in the metadata of a commit
- a bare machine name without a dot — the rule for a host name wants a label
  and a suffix, so a name of that kind belongs in the local deny list
  (`.zero-leak-local-deny.txt` or `ZERO_LEAK_EXTRA_PATTERNS`)
- absolute paths outside the home directories — a drive letter and a folder
  that is none of the ones the rule names, for instance
- binary files; they are skipped whole
- a secret that was committed and removed again — this one **is** covered, the
  history scan reads the added lines of every commit

## 8. If something goes wrong

A release of this project is a tag. Undoing it is cheap and does not touch a
runtime:

```bash
git push origin :refs/tags/v<version>     # withdraw the tag
```

Nothing was deployed, so nothing has to be rolled back. If a defect is found
after the tag, the fix goes on the trunk as an ordinary commit and the next
patch version carries it.

## The gates that CI runs

CI runs the build, the suite and the zero-leak gate on every push and every
pull request, the gate over the worktree and the whole history. The visual
proof and the buyer veto are run by hand before a release;
[`CONTRIBUTING.md`](../CONTRIBUTING.md) names them.
