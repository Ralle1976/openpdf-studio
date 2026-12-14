## What this changes

<!-- One paragraph: the behaviour the user sees, not the files that changed. -->

Closes #

<!-- The issue this pull request belongs to. One issue, one pull request. -->

## The criterion it touches

<!-- The ID from docs/ACCEPTANCE_TESTS.md — AT-U42 for instance. Write "none" if the change needs no new criterion, and say why. -->

## The gates

- [ ] `npm run typecheck` reports no error
- [ ] `npm test` is green
- [ ] `npm run build` succeeds
- [ ] `npm run hygiene` passes
- [ ] `npm run proof` writes the screenshots of `docs/visual-proof/`

<!-- Paste the tail of every run below, so the reviewer does not have to guess. -->

```
typecheck:
tests:
build:
hygiene:
proof:
```

## Notes for the reviewer

<!-- Anything that is not obvious from the diff: a trade-off, a limitation, a
     question you would like answered, a part you would rather not review. -->
