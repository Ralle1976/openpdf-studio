/**
 * Opening a document.
 *
 * A file becomes a document: the bytes are read, the structure is taken from
 * the PDF engine and the rendering from the viewer. Everything the workbench
 * knows about a file before the user touches it is gathered here.
 */
import { uid } from '../core/ids';
import { sanitizeDocumentName } from '../core/keptRecord';
import { emptyFormValues } from '../core/formValues';
import { loadPdf, MAX_FILE_BYTES, pageRotations, PdfError } from '../pdf/document';
import { readForm } from '../pdf/formRead';
import { readMetadata } from '../pdf/metadata';
import { readOutline } from '../pdf/outline';
import { openViewer } from '../pdf/render';
import type { OutlineEntry } from '../core/outline';
import type { DocumentState } from './types';

let counter = 0;

/** The id of a document opened from a file of this name. */
export function nextDocumentId(name: string): string {
  counter += 1;
  return `doc-${counter}-${name}`;
}

/** A document that was opened, with the bookmarks that were read from it. */
export interface OpenedDocument {
  doc: Omit<DocumentState, 'initial'>;
  outline: OutlineEntry[];
}

/** Refuses files above MAX_FILE_BYTES before reading their bytes into memory. */
export function assertFileSizeLimit(file: Pick<File, 'size'>): void {
  if (file.size > MAX_FILE_BYTES) {
    throw new PdfError(
      'too-large',
      `The file is ${Math.round(file.size / (1024 * 1024))} MB and larger than the limit of 200 MB.`,
    );
  }
}

/**
 * Reads a file and builds the document it holds.
 *
 * The bookmarks are read from the viewer, because the outline of a PDF is a
 * tree of destinations and not a flat list of fields.
 */
export async function openDocument(id: string, file: File, password?: string): Promise<OpenedDocument> {
  // The limit is checked before the file is read: a file beyond it would be
  // held in the memory of the tab twice.
  assertFileSizeLimit(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await loadPdf(bytes, { password, probe: probeReader });

  // pdf-lib refuses to open an encrypted file — it cannot write one — while
  // the viewer that only reads can often open it. The probe of the viewer
  // names a file the user may read restricted, not locked.
  function probeReader(bytes: Uint8Array): Promise<boolean> {
    return openViewer(bytes).then(
      () => true,
      () => false,
    );
  }
  const viewer = await openViewer(bytes, password).catch((error: unknown) => {
    // The engine reads a file the viewer cannot show, e.g. a body without a
    // page. The viewer then speaks the words of its library; the failure is
    // the one of a damaged file — the words of a password stay theirs.
    if (error instanceof PdfError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new PdfError('corrupt', `The PDF could not be read: ${message}`);
  });
  const pageCount = pdf.getPageCount();
  const form = readForm(pdf);

  const doc: Omit<DocumentState, 'initial'> = {
    id,
    name: sanitizeDocumentName(file.name),
    sizeBytes: bytes.byteLength,
    source: file,
    pageCount,
    pdf,
    viewer,
    pageSizes: pdf.getPages().map((page) => page.getSize()),
    order: pageRotations(pdf).map((rotation, index) => ({
      id: uid('page'),
      sourceIndex: index,
      rotation,
      deleted: false,
      markups: [],
      burns: [],
    })),
    selection: [],
    anchor: null,
    active: 0,
    formFields: form?.fields ?? [],
    formUnread: form?.unread ?? 0,
    formValues: emptyFormValues(),
    metadata: readMetadata(pdf),
    stripMetadata: false,
    outline: [],
    past: [],
    future: [],
  };

  return { doc, outline: await readOutline(viewer) };
}
