/**
 * The properties of a document (§4.18, v0.4).
 *
 * A PDF carries a handful of properties in its info dictionary: a title, an
 * author, a subject, keywords and the two programs that touched the file.
 * They are read from the file, edited in the inspector and written into the
 * export.
 *
 * The rules live here without a PDF engine: which fields there are, how a
 * value is cleaned and when two sets of properties differ.
 */

/** The properties of a document. */
export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  /** The program that made the file. */
  creator: string;
  /** The program that wrote the file last. */
  producer: string;
}

/** The fields the user may edit. */
export const EDITABLE_METADATA_FIELDS = ['title', 'author', 'subject', 'keywords'] as const;

/** Every field of a metadata set. */
export const METADATA_FIELDS = [
  ...EDITABLE_METADATA_FIELDS,
  'creator',
  'producer',
] as const satisfies readonly (keyof PdfMetadata)[];

/** A metadata set without a single value. */
export const EMPTY_METADATA: PdfMetadata = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
};

/**
 * A metadata set with cleaned values.
 *
 * A value that spans several lines is folded into one, so the property of a
 * file written on a machine with a newline in its title does not break the
 * layout of the panel.
 */
export function normalizeMetadata(metadata: Partial<PdfMetadata>): PdfMetadata {
  return {
    title: clean(metadata.title),
    author: clean(metadata.author),
    subject: clean(metadata.subject),
    keywords: clean(metadata.keywords),
    creator: clean(metadata.creator),
    producer: clean(metadata.producer),
  };
}

/**
 * Two sets of properties differ when a field carries another value.
 *
 * The comparison runs on the cleaned values, so a title that only differs in
 * its spaces is not a change.
 */
export function metadataChanged(metadata: PdfMetadata, original: PdfMetadata): boolean {
  const clean = normalizeMetadata(metadata);
  const before = normalizeMetadata(original);
  return METADATA_FIELDS.some((field) => clean[field] !== before[field]);
}

/**
 * The number of fields that carry a value.
 */
export function filledFieldCount(metadata: PdfMetadata): number {
  const clean = normalizeMetadata(metadata);
  return METADATA_FIELDS.filter((field) => clean[field].length > 0).length;
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}
