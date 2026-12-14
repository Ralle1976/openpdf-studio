import { SessionFileError } from '../core/sessionFile';
import { PdfError } from '../pdf/document';

/** The word of the workbench over a file that did not open: what is wrong with the file, never a word of the engine. */
export function describeError(error: unknown): string {
  if (error instanceof PdfError) {
    if (error.code === 'password-required') return 'This PDF is password protected. Remove the protection first.';
    if (error.code === 'restricted') return 'That PDF is readable without a password, but its encryption is one the workbench cannot follow.';
    if (error.code === 'not-a-pdf') return 'That file is not a PDF.';
    if (error.code === 'corrupt') return 'That PDF could not be read — the file looks damaged.';
    // The message of a refusal names what the file cannot carry.
    if (error.code === 'unsupported') return error.message;
    // The message of the size names the limit the buyer ran into.
    if (error.code === 'too-large') return error.message;
    return 'That PDF cannot be processed.';
  }
  // A file that speaks for a session and is refused is named as one.
  if (error instanceof SessionFileError) return 'That file is not a session this workbench wrote.';
  return error instanceof Error ? error.message : 'Something went wrong.';
}
