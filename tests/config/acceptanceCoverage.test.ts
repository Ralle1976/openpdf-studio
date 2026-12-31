/**
 * The traceability of the acceptance criteria.
 *
 * CONTRIBUTING.md says that the name of a test carries the ID of the criterion
 * it proves. This test makes that rule checkable, so a criterion cannot slip
 * into the specification without a test behind it: every criterion of
 * `docs/ACCEPTANCE_TESTS.md` is named by a test, and no test names an ID the
 * specification does not know.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SPEC = join(ROOT, 'docs', 'ACCEPTANCE_TESTS.md');
const TESTS = join(ROOT, 'tests');

/**
 * The criteria of section K are proven by the gates themselves — the hygiene
 * gate, the typecheck, the build, the suite and the visual proof — and not by
 * a test of their own.
 *
 * AT-H08 belongs to that tier as well: it is proven by running the visual
 * proof twice and finding the tree unchanged. So is AT-V05: the privacy
 * probe proves that a proof run sends every request to the origin. So is
 * AT-H23: the rehearsal and a production of the videos are runs of the
 * scenarios in a browser, against a built bundle.
 */
const PROVEN_BY_GATE = [
  'AT-H01',
  'AT-H02',
  'AT-H03',
  'AT-H04',
  'AT-H05',
  'AT-H06',
  'AT-H07',
  'AT-H08',
  'AT-H23',
  'AT-V05',
];

// Two digits, and three since the table grew past AT-U99. The rows of the
// blueprint (§AH) carry their own `AT-P2-…` range and are checked the same
// way: a lifted row without a test behind it must fail here, by name.
const ID = 'AT-(?:P2-)?[A-Z]\\d{2,3}';

/** The criteria of the table, in the order they stand in it. */
function criteriaOfSpec(): string[] {
  const rows = readFileSync(SPEC, 'utf8').matchAll(/^\|\s*`?(AT-(?:P2-)?[A-Z]\d{2,3})`?\s*\|/gm);
  return [...rows].map((row) => row[1]!);
}

/** Every file of the test suite. */
function testFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...testFiles(path));
    } else if (/\.test\.tsx?$/.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/**
 * The criteria the test names prove, and the file each one lives in.
 *
 * A criterion may be proven at more than one level — the ink of a burn is
 * proven in the core and in the written file — so a criterion is named by the
 * first file that names it. A table of cases names its criterion in the name
 * of its rows: `it.each` counts as well as `it`.
 */
function provenByTests(): Map<string, string> {
  const proven = new Map<string, string>();
  // A name that groups cases carries its criterion as much as a single case
  // does: `describe` counts beside `it` and `test`.
  const names = /\b(?:describe|it|test)(?:\.each\([\s\S]*?\))?\(\s*['"`]([^'"`]*)/g;
  for (const file of testFiles(TESTS)) {
    const source = readFileSync(file, 'utf8');
    for (const name of source.matchAll(names)) {
      for (const id of name[1]!.match(new RegExp(ID, 'g')) ?? []) {
        if (!proven.has(id)) {
          proven.set(id, relative(ROOT, file).replace(/\\/g, '/'));
        }
      }
    }
  }
  return proven;
}

describe('the traceability of the acceptance criteria', () => {
  it('proves every criterion of the specification with a test', () => {
    const proven = provenByTests();
    const missing = criteriaOfSpec().filter(
      (id) => !proven.has(id) && !PROVEN_BY_GATE.includes(id),
    );
    expect(missing).toEqual([]);
  });

  it('names no criterion the specification does not know', () => {
    const known = new Set(criteriaOfSpec());
    const unknown = [...provenByTests().keys()].filter((id) => !known.has(id));
    expect(unknown).toEqual([]);
  });

  it('gives every criterion of the table an ID of its own', () => {
    const criteria = criteriaOfSpec();
    expect(new Set(criteria).size).toBe(criteria.length);
  });
});
