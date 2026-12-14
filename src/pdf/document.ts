/**
 * Loading a PDF and mapping its failures.
 *
 * The file format itself belongs to pdf-lib; this module only decides whether
 * a file may be opened and what the user is told when it may not.
 */
import { PDFDocument } from '@cantoo/pdf-lib';

import { normalizeRotation } from '../core/frame';

export type PdfErrorCode =
  | 'not-a-pdf'
  | 'password-required'
  | 'password-wrong'
  | 'restricted'
  | 'corrupt'
  | 'unsupported'
  | 'too-large';

/**
 * The largest file the workbench opens.
 *
 * A file is read into the memory of the tab twice — once for the structure and
 * once for the rendering — so a file beyond this size takes the tab down with
 * it. The limit is named in the message, so the buyer knows what to do.
 */
export const MAX_FILE_BYTES = 200 * 1024 * 1024;

export class PdfError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message: string) {
    super(message);
    this.name = 'PdfError';
    this.code = code;
  }
}

/** "%PDF-" as bytes. */
const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d];
/** The header may sit behind a small preamble, but never far into the file. */
const HEADER_SCAN_LIMIT = 1024;

export function isPdfBytes(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, HEADER_SCAN_LIMIT);
  for (let start = 0; start <= limit - PDF_HEADER.length; start += 1) {
    let matches = true;
    for (let offset = 0; offset < PDF_HEADER.length; offset += 1) {
      if (bytes[start + offset] !== PDF_HEADER[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

/**
 * Whether the reader of the workbench opens the bytes with no password.
 *
 * pdf-lib refuses to open an encrypted file because it cannot write one; the
 * viewer that only reads can often open it anyway. The probe asks the reader,
 * so the message names a file the user may read *restricted*, not locked.
 */
export type EncryptionProbe = (bytes: Uint8Array) => Promise<boolean>;

/** What a load is given beside the bytes. */
export interface LoadOptions {
  /** The password the file was sealed with; a file with none is left out. */
  password?: string;
  /** The reader that is asked whether a file may be opened without a password. */
  probe?: EncryptionProbe;
}

/**
 * Loads a PDF. Throws PdfError('password-required') for a file that asks for a
 * password none was given for, PdfError('password-wrong') for a password that
 * does not open it, PdfError('restricted') for a file whose reading is open
 * but whose encryption the engine does not speak, PdfError('not-a-pdf') for
 * non-PDF bytes and PdfError('corrupt') for a broken file.
 */
export async function loadPdf(bytes: Uint8Array, options: LoadOptions = {}): Promise<PDFDocument> {
  if (!isPdfBytes(bytes)) {
    throw new PdfError('not-a-pdf', 'The file does not contain a PDF header.');
  }
  try {
    // `updateMetadata: false` keeps the properties the file carries: the
    // engine would otherwise write its own producer over them.
    const loaded = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
      password: options.password,
    });
    // The engine of the tree rebuilds a file whose cross-reference table is
    // gone — bytes with a header and nothing behind them come back as an
    // empty document. A file the engine reads to nothing carries no pages,
    // and a PDF without pages is nothing the workbench opens, so it is
    // refused as corrupt rather than opened as an empty shell.
    if (loaded.getPageCount() === 0) {
      throw new Error('The file carries no pages that can be read.');
    }
    return loaded;
  } catch (error) {
    const mapped = await mapLoadFailure(error, bytes, options);
    if (mapped instanceof PdfError) throw mapped;
    return mapped;
  }
}

/**
 * The turn every page of a file carries: a page that the file turns is opened
 * turned, and the export keeps the turn instead of writing the page flat.
 */
export function pageRotations(pdf: PDFDocument): (0 | 90 | 180 | 270)[] {
  return pdf.getPages().map((page) => normalizeRotation(page.getRotation().angle));
}

/**
 * The turn a load failure takes.
 *
 * The answer is either the error the user is told or, when the reader names a
 * file the reading of which is open, the document the empty password opened:
 * the owner sealed the file and left the reading open, and the empty user
 * password is the one that opens it for the engine too. A file the engine
 * cannot follow — an encryption it does not speak — keeps a word of its own.
 */
async function mapLoadFailure(
  error: unknown,
  bytes: Uint8Array,
  options: LoadOptions,
): Promise<PdfError | PDFDocument> {
  const message = error instanceof Error ? error.message : String(error);
  if (/encrypt|password/i.test(message)) {
    // A password was given and still did not open the file: the password is
    // wrong, and saying "needs a password" would send the user in a circle.
    if (options.password !== undefined) {
      return new PdfError('password-wrong', 'This password does not open the PDF.');
    }
    // A file the reader opens with no password is restricted, not locked: the
    // message must not ask for a password the file does not need.
    if (options.probe && (await options.probe(bytes))) {
      // The empty user password opens it for the engine as well — the file
      // comes in like any other.
      try {
        const opened = await PDFDocument.load(bytes, {
          ignoreEncryption: false,
          updateMetadata: false,
          password: '',
        });
        if (opened.getPageCount() > 0) return opened;
      } catch {
        // The engine cannot follow the reader — an encryption it does not
        // speak. The word for it stays its own.
      }
      return new PdfError(
        'restricted',
        'This PDF is readable without a password, but its encryption is one the workbench cannot follow.',
      );
    }
    return new PdfError(
      'password-required',
      'This PDF is encrypted and needs a password before it can be opened.',
    );
  }
  return new PdfError('corrupt', `The PDF could not be read: ${message}`);
}
