/**
 * `AT-H19`: a page of the wiki never leads back into the code repository.
 *
 * The handbook has two layers: `docs/wiki/` is generated from the manifest,
 * and GitHub renders the pages beside the repository, never inside it. A page
 * linked to `SECURITY.md` under `blob/main/` — a path that dangles at the first
 * rename of a branch — and nothing checked the pages for it. The rule is read
 * here over the tree as it stands, and the rule itself is read over a page of
 * its own for every kind of target.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readWikiPages, wikiAddresses, wikiLinkFindings } from '../../scripts/wiki-publish.mjs';
import type { WikiLinkFinding } from '../../scripts/wiki-publish.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('the pages of the wiki', () => {
  it('AT-H19: no page of docs/wiki leads to a relative *.md file or to a *.md file of the repository under blob/<branch>', () => {
    expect(wikiLinkFindings(readWikiPages(join(ROOT, 'docs', 'wiki')))).toEqual([]);
  });

  it('reads every page of the tree by its file name', () => {
    const names = [...readWikiPages(join(ROOT, 'docs', 'wiki')).keys()];
    expect(names).toContain('Home.md');
    expect(names).toContain('_Sidebar.md');
    expect(names).toEqual([...names].sort());
  });
});

describe('the rule of a link of a page', () => {
  function findingsOf(text: string): WikiLinkFinding[] {
    return wikiLinkFindings(new Map([['Page.md', text]]));
  }

  it.each([
    ['a file beside the page', 'see [the policy](SECURITY.md)'],
    ['a file a folder up', 'see [the policy](../SECURITY.md)'],
    ['a percent-encoded relative file', 'see [the policy](%2E%2E/SECURITY.md)'],
    ['a file of the repository by its path', 'see [the map](docs/wiki/Home.md)'],
    ['a file from the root, with an anchor', 'see [the policy](/SECURITY.md#reporting)'],
    ['a file of the repository under a branch', 'see [the policy](https://github.com/o/r/blob/main/SECURITY.md)'],
    ['a file under another branch and folder', 'see [x](https://github.com/o/r/blob/develop/docs/x.md#a)'],
    ['a file under a branch with plain query and fragment', 'see [x](https://github.com/o/r/blob/main/SECURITY.md?plain=1#L5)'],
    ['a file under a branch with permalink query and fragment', 'see [x](https://github.com/o/r/blob/main/SECURITY.md?s=09#L5)'],
    ['a file that carries a title', 'see [the policy](SECURITY.md "the policy of the project")'],
    ['an inline target in angle brackets', 'see [x](<../SECURITY.md>)'],
    ['a reference definition to a relative file', 'see [x][p]\n\n[p]: ../SECURITY.md'],
    ['a reference definition under blob/<branch>', 'see [x][p]\n\n[p]: https://github.com/o/r/blob/main/SECURITY.md'],
    ['a reference definition whose label ends in .md with a title', 'see [SECURITY.md]\n\n[SECURITY.md]: SECURITY.md "the policy"'],
    ['a multi-line reference definition', 'see [x][p]\n\n[p]:\n  ../SECURITY.md'],
    ['an inline HTML anchor to a relative file', 'see <a href="../SECURITY.md">the policy</a>'],
    ['an inline HTML anchor under blob/<branch>', 'see <a href="https://github.com/o/r/blob/main/SECURITY.md">the policy</a>'],
    ['an inline HTML anchor under blob/<branch> with query', 'see <a href=\'https://github.com/o/r/blob/main/SECURITY.md?plain=1#L5\'>the policy</a>'],
    ['an inline destination with balanced parentheses', 'see [x](./(draft)/SECURITY.md)'],
    ['a branch name with balanced parentheses under blob/', 'see [x](https://github.com/o/r/blob/fix(1)/SECURITY.md)'],
    ['an inline HTML anchor whose earlier attribute contains a backtick', 'see <a title="`" href="../SECURITY.md">the policy</a> `text`'],
    ['a multi-line inline HTML anchor', 'see <a\n  class="doc"\n  href="../SECURITY.md">the policy</a>'],
    ['a multi-line inline Markdown link', 'see [the policy](\n  ../SECURITY.md\n)'],
  ])('refuses %s', (_case, text) => {
    expect(findingsOf(text).length).toBeGreaterThanOrEqual(1);
    expect(findingsOf(text)[0]).toMatchObject({ page: 'Page.md' });
  });

  it.each([
    ['a page of the wiki', 'continue with [the start](Schnellstart)'],
    ['a page of the wiki with an anchor', 'see [step one](Schnellstart#Schritt-1)'],
    ['a page of the wiki by its double brackets', 'read [[Pro-Workflows]]'],
    ['an anchor of the page itself', 'see [the videos](#videos)'],
    ['the live app', 'open [the app](https://openpdf.ralle1976.cloud/hilfe.html)'],
    ['the repository itself', 'the [code](https://github.com/o/r)'],
    ['the security policy of the repository', 'the [policy](https://github.com/o/r/security/policy)'],
    ['a file of the repository that is not a Markdown page', 'the [workflow](https://github.com/o/r/blob/main/.github/workflows/ci.yml)'],
    ['a link inside a single-backtick code span', 'the page `[Home](Home.md)` is named'],
    ['a link inside a double-backtick code span', 'the page ``[Home](`Home.md`)`` and ``[x](../SECURITY.md)`` are text'],
    ['a link inside a backtick fenced code block', '```md\n[x](../SECURITY.md)\n[p]: https://github.com/o/r/blob/main/SECURITY.md\n```'],
    ['a link inside a tilde fenced code block', '~~~\n<a href="../SECURITY.md">text</a>\n~~~'],
  ])('accepts %s', (_case, text) => {
    expect(findingsOf(text)).toEqual([]);
  });

  it('counts the line of a page whose lines end with a carriage return', () => {
    expect(findingsOf('first\r\nsecond [x](a.md)\r\nthird\r\n')).toMatchObject([
      { page: 'Page.md', line: 2, target: 'a.md' },
    ]);
  });
});

describe('the addresses of the wiki', () => {
  it('derives the wiki repository and the form of the first page from the repository', () => {
    expect(wikiAddresses('https://github.com/Ralle1976/openpdf-studio')).toEqual({
      git: 'https://github.com/Ralle1976/openpdf-studio.wiki.git',
      bootstrap: 'https://github.com/Ralle1976/openpdf-studio/wiki/_new',
      home: 'https://github.com/Ralle1976/openpdf-studio/wiki',
    });
  });

  it.each(['https://github.com/o/r/', 'https://github.com/o/r.git', ' https://github.com/o/r '])(
    'reads a repository written as %s',
    (repository) => {
      expect(wikiAddresses(repository).git).toBe('https://github.com/o/r.wiki.git');
    },
  );

  it.each(['--upload-pack=id', ' -o', 'https://github.com/o/r\nfoo', ''])(
    'rejects unsafe repository target %s',
    (bad) => {
      expect(() => wikiAddresses(bad)).toThrow();
    },
  );
});
