/**
 * What a document says, written as it says it in a Markdown file.
 *
 * Markdown gives a sign a meaning: a hash at the start of a line makes a
 * heading, an image link makes a reader fetch a picture, HTML passes through
 * in many readers, a definition of a link names a target. A document can say
 * any of that without meaning it - and a hostile one means it. So every sign
 * the format reads stands escaped in what leaves the machine, and the file
 * shows the words of the document and nothing else.
 */

/** The punctuation of ASCII: every sign a backslash may stand in front of. */
const MARK = /[!-/:-@[-`{-~]/g;

/**
 * The text with every sign Markdown reads escaped. A line break would end
 * the line and let the next one start with a sign of its own, so it becomes
 * a space.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(MARK, '\\$&');
}
