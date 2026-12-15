/**
 * The words a word-compare report is written in (§11, Wave P6).
 *
 * The report leaves the machine as Markdown, JSON or PDF; the words of its
 * head lines and of its kinds stand here, the way the words of an export
 * report do (exportLoss.ts): the English table in the core, the German one
 * beside the words of the workbench (words.ts), so a report reads the
 * language of the session.
 */

export interface DiffWords {
  /** The title of the report. */
  title: string;
  /** The line that names the two documents that were compared. */
  documents(left: string, right: string): string;
  /** The name of a page of the report, 1-based. */
  page(pageIndex: number): string;
  /** The similarity in percent, none of its decimals. */
  similarity(percent: number): string;
  /** What a passage that only the right side has is called. */
  added: string;
  /** What a passage that only the left side has is called. */
  removed: string;
  /** What a passage whose words differ on both sides is called. */
  changed: string;
}

/** The words the workbench was written in. */
export const ENGLISH_DIFF_WORDS: DiffWords = {
  title: 'Word compare',
  documents: (left, right) => `${left} compared with ${right}`,
  page: (pageIndex) => `Page ${pageIndex}`,
  similarity: (percent) => `Similarity ${percent} %`,
  added: 'added',
  removed: 'removed',
  changed: 'changed',
};
