/**
 * The one rule a page of the wiki must keep: no link leads back into the
 * code repository.
 *
 * A page of the wiki is rendered beside the code repository and never inside
 * it. A relative link to a file of the repository, and a link to a file under
 * `blob/<branch>/`, dangles at the first rename of a file or of a branch; the
 * wiki has pages of its own (`(Schnellstart)`, `[[Home]]`) and absolute
 * addresses.
 */

/** What is wrong with the target of a link, or nothing. */
function linkProblem(target) {
  // <host>/<owner>/<repository>/blob/<branch>/<file>
  if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/blob\/[^/]+\//i.test(target) && /\.md(#.*)?$/i.test(target)) {
    return 'a file of the code repository under blob/<branch>';
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#') && /\.md(#.*)?$/i.test(target)) {
    return 'a relative file of the code repository';
  }
  return null;
}

/**
 * The links of the pages that break the rule.
 *
 * `pages` holds a page by its file name. A link in a code span is text and
 * is not read.
 */
export function wikiLinkFindings(pages) {
  const findings = [];
  for (const [page, text] of pages) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    lines.forEach((line, index) => {
      const prose = line.replace(/`[^`]*`/g, '');
      for (const match of prose.matchAll(/\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g)) {
        const target = match[1];
        const problem = linkProblem(target);
        if (problem) findings.push({ page, line: index + 1, target, problem });
      }
    });
  }
  return findings;
}
