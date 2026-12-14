/**
 * The stylesheets of the workbench, read for the tests that prove them.
 *
 * The tests that assert a rule read the sheet that carries it. This module
 * holds the way in: the folder of the styles, the text of a sheet, the sheets
 * of the workbench as one, and the body of a media query.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const styles = fileURLToPath(new URL('../../src/styles/', import.meta.url));

/** The text of one stylesheet. */
export const sheet = (path: string): string => readFileSync(join(styles, path), 'utf8');

export const theme = sheet('theme.css');
export const shell = sheet('workbench/shell.css');
export const narrow = sheet('workbench/narrow.css');

/** Every sheet of the workbench as one stylesheet. */
export const workbench = readdirSync(join(styles, 'workbench'))
  .filter((name) => name.endsWith('.css'))
  .map((name) => sheet(`workbench/${name}`))
  .join('\n');

/** The body of a media query, braces included. */
export function mediaBlock(css: string, condition: string): string {
  const start = css.indexOf(condition);
  if (start === -1) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    else if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, index);
    }
  }
  return '';
}
