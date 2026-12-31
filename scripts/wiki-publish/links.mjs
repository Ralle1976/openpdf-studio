/**
 * The one rule a page of the wiki must keep: no link leads back to a Markdown
 * page of the code repository.
 *
 * A page of the wiki is rendered beside the code repository and never inside
 * it. A relative link to a `*.md` file of the repository, and a link to a
 * `*.md` file under `blob/<branch>/`, dangles at the first rename of a file or
 * of a branch; the wiki has pages of its own (`(Schnellstart)`, `[[Home]]`)
 * and absolute addresses.
 */

/** Removes query and fragment components so path checks see the file path. */
function pathOf(target) {
  const withoutQueryOrHash = target.split(/[?#]/, 1)[0];
  try {
    return decodeURIComponent(withoutQueryOrHash);
  } catch {
    return withoutQueryOrHash;
  }
}

/** What is wrong with the target of a link, or nothing. */
function linkProblem(rawTarget) {
  const target = rawTarget.trim();
  if (target === '') return null;
  const path = pathOf(target);
  // <host>/<owner>/<repository>/blob/<branch>/<file>.md
  if (/^(?:https?:)?\/\/[^/]+\/[^/]+\/[^/]+\/blob\/[^/]+\//i.test(path) && /\.md$/i.test(path)) {
    return 'a Markdown file of the code repository under blob/<branch>';
  }
  if (
    !/^[a-z][a-z0-9+.-]*:/i.test(target) &&
    !target.startsWith('//') &&
    !target.startsWith('#') &&
    /\.md$/i.test(path)
  ) {
    return 'a relative file of the code repository';
  }
  return null;
}

/** Parses an opening CommonMark fenced code block marker, or returns null. */
function parseFenceOpen(line) {
  const match = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) return null;
  const marker = match[1];
  const info = match[2];
  // CommonMark: backtick fence info strings cannot contain backticks.
  if (marker[0] === '`' && info.includes('`')) return null;
  return { char: marker[0], length: marker.length };
}

/** Returns true when a line closes the active fenced code block. */
function isFenceClose(line, fence) {
  const match = /^[ ]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match) return false;
  return match[1][0] === fence.char && match[1].length >= fence.length;
}

/**
 * Replaces fenced code blocks with blank lines so 1-based line numbers stay
 * intact while fenced code content is never scanned for links.
 */
function blankFencedBlocks(normalizedText) {
  const lines = normalizedText.split('\n');
  let fence = null;
  const out = lines.map((line) => {
    if (fence !== null) {
      if (isFenceClose(line, fence)) fence = null;
      return '';
    }
    const opened = parseFenceOpen(line);
    if (opened !== null) {
      fence = opened;
      return '';
    }
    return line;
  });
  return out.join('\n');
}

/**
 * Blanks out CommonMark inline code spans (preserving newlines so 1-based line
 * numbers remain exact) while skipping over raw HTML tags (`<tag ...>`) and
 * quoted link titles so a backtick inside an HTML attribute or title cannot
 * swallow subsequent links on the same line.
 */
function blankInlineCodeSpans(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // Preserve HTML tag internals verbatim so `<a title="`" href="...">` never opens a code span.
    if (ch === '<' && i + 1 < text.length && /[a-zA-Z/!]/.test(text[i + 1])) {
      let j = i + 1;
      let quote = null;
      while (j < text.length) {
        const c = text[j];
        if (quote !== null) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") {
          quote = c;
        } else if (c === '>') {
          j++;
          break;
        }
        j++;
      }
      out += text.slice(i, j);
      i = j;
      continue;
    }

    if (ch !== '`') {
      out += ch;
      i++;
      continue;
    }

    let ticks = 0;
    while (i + ticks < text.length && text[i + ticks] === '`') ticks++;
    let j = i + ticks;
    let closedAt = -1;
    // CommonMark code spans cannot cross a blank line (paragraph boundary).
    while (j < text.length) {
      if (text[j] === '\n' && text[j + 1] === '\n') break;
      if (text[j] !== '`') {
        j++;
        continue;
      }
      let run = 0;
      while (j + run < text.length && text[j + run] === '`') run++;
      if (run === ticks) {
        closedAt = j + run;
        break;
      }
      j += run;
    }
    if (closedAt !== -1) {
      // Preserve newlines inside multi-line code spans so line numbers stay exact.
      for (let k = i; k < closedAt; k++) {
        out += text[k] === '\n' ? '\n' : ' ';
      }
      i = closedAt;
    } else {
      out += text.slice(i, i + ticks);
      i += ticks;
    }
  }
  return out;
}

/** Computes the 1-based line number for a character offset in `\n`-normalized text. */
function lineAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

/**
 * The links of the pages that break the rule.
 *
 * `pages` holds a page by its file name. Links inside fenced code blocks and
 * inline code spans (of any backtick length) are text and are not read.
 */
export function wikiLinkFindings(pages) {
  const findings = [];
  for (const [page, text] of pages) {
    const normalized = text.replace(/\r\n/g, '\n');
    const prose = blankInlineCodeSpans(blankFencedBlocks(normalized));
    const pageFindings = [];

    // 1. Markdown reference link definitions (single-line and multi-line):
    //    `[label]: <dest>` or `[label]: dest "title"` or `[label]:\n  dest`
    const refDefRe =
      /^[ ]{0,3}\[(?:[^\]\\]|\\.)+\]:[ \t]*(?:\n[ \t]*)?(?:<([^>\n]+)>|([^\s]+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm;
    for (const match of prose.matchAll(refDefRe)) {
      const target = match[1] ?? match[2];
      const problem = linkProblem(target);
      if (problem) {
        const targetOffset = match.index + match[0].indexOf(target);
        pageFindings.push({ page, line: lineAt(prose, targetOffset), target, problem });
      }
    }

    // 2. Markdown inline links (supports `<dest>`, balanced parens like `(draft)/x.md`,
    //    optional title, and multi-line `](\n  dest\n)`).
    const inlineRe =
      /\]\(\s*(?:<([^>\n]+)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
    for (const match of prose.matchAll(inlineRe)) {
      const target = match[1] ?? match[2];
      const problem = linkProblem(target);
      if (problem) {
        const targetOffset = match.index + match[0].indexOf(target);
        pageFindings.push({ page, line: lineAt(prose, targetOffset), target, problem });
      }
    }

    // 3. Inline HTML `<a href="...">` / `<area href="...">` (single- and multi-line).
    const htmlHrefRe = /<(?:a|area)\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
    for (const match of prose.matchAll(htmlHrefRe)) {
      const target = match[1] ?? match[2] ?? match[3];
      const problem = linkProblem(target);
      if (problem) {
        const targetOffset = match.index + match[0].indexOf(target);
        pageFindings.push({ page, line: lineAt(prose, targetOffset), target, problem });
      }
    }

    pageFindings.sort((a, b) => a.line - b.line);
    findings.push(...pageFindings);
  }
  return findings;
}
