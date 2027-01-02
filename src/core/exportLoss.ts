/**
 * What an export leaves behind (§4.11).
 *
 * An export writes a new file from the pages it was asked for. What hangs on
 * the document and not on its pages — the bookmarks, the attachments, the page
 * labels, the tags for screen readers — is not carried over, and a signature
 * does not hold for a file that was written again. A page that was flattened
 * for a redaction is a picture, and what stood on it is part of the picture.
 *
 * The export says so: the kinds it left behind come back as a list, and the
 * workbench turns the list into one message.
 */

/** The kinds of loss an export can report, in the order they are named in. */
export const EXPORT_LOSSES = [
  'bookmarks',
  'attachments',
  'page-labels',
  'tags',
  'buttons',
  'radio-groups',
  'signature-fields',
  'signatures',
  'signature-images',
  'signatures-without-ink',
  'fields-on-flattened-pages',
  'fields-under-redactions',
  'fields-not-read',
  'fields-not-flattened',
  'annotations-on-flattened-pages',
  'links-to-pages',
] as const;

/** One kind of loss. */
export type ExportLoss = (typeof EXPORT_LOSSES)[number];

/** The parts of a document that do not travel with its pages. */
const DOCUMENT_PARTS = ['bookmarks', 'attachments', 'page-labels', 'tags'] as const;

/** The fields of a form the export does not write. */
const FORM_PARTS = ['buttons', 'radio-groups', 'signature-fields'] as const;

/**
 * The words an export report is written in.
 *
 * A sentence names the parts that were left behind, and a name stands inside
 * the sentence in every language differently.
 */
export interface LossWords {
  /** How a list of names reads out: `a and b`, or `a, b und c`. */
  list(names: readonly string[]): string;
  /** The sentence over the parts of the document that were left behind. */
  notCarried(names: string): string;
  /** The sentence over the fields of the form that were left behind. */
  formDoesNotList(names: string): string;
  /** The sentence over a signature that does not hold. */
  signature: string;
  /** The sentence over a signature image that is not in the file. */
  signatureImage: string;
  /** The sentence over a signature layer that carries no ink. */
  signatureWithoutInk: string;
  /** The sentence over the fields of a flattened page. */
  fieldsGone: string;
  /** The sentence over the fields of the workbench that lie under a redaction. */
  fieldsUnderRedactions: string;
  /** The sentence over the fields of a form the reader did not read. */
  fieldsNotRead: string;
  /** The sentence over a value that stayed fillable when the form was flattened. */
  fieldsKept: string;
  /** The sentence over the annotations of a flattened page. */
  annotationsGone: string;
  /** The sentence over a link that lost its target. */
  linkWithoutTarget: string;
  /** What each part of a document is called in the message. */
  documentNames: Record<(typeof DOCUMENT_PARTS)[number], string>;
  /** What each kind of field is called in the message. */
  formNames: Record<(typeof FORM_PARTS)[number], string>;
}

/** The words the workbench was written in. */
export const ENGLISH_LOSS_WORDS: LossWords = {
  list: (names) => names.join(' and '),
  notCarried: (names) => `The export does not carry ${names}.`,
  formDoesNotList: (names) => `Its form does not list ${names}.`,
  signature: 'A signature of the document does not hold for a file that was written again.',
  signatureImage:
    'A signature image could not be written into the file: the signature stands without its image.',
  signatureWithoutInk:
    'A signature of the workbench carries no ink and was written without one.',
  fieldsGone: 'The form fields of a redacted page are gone: the page is a picture.',
  fieldsUnderRedactions:
    'The fields authored in the workbench under a redaction are gone: what the box hides cannot be read.',
  fieldsNotRead:
    'Fields of a form were not read: the export carries them as the file drew them, not as fields.',
  fieldsKept:
    'A value of the form could not be baked into its page and stays fillable: the reader draws it.',
  annotationsGone:
    'The links and the notes of a redacted page are part of its picture and cannot be opened.',
  linkWithoutTarget: 'A link on an exported page is written without its target.',
  documentNames: {
    bookmarks: 'the bookmarks',
    attachments: 'the attachments',
    'page-labels': 'the page labels',
    tags: 'the tags for screen readers',
  },
  formNames: {
    buttons: 'the buttons',
    'radio-groups': 'the choices of the radio groups',
    'signature-fields': 'the signature fields',
  },
};

/**
 * The kinds in the order they are named in, each of them once.
 *
 * A merge names the union over its documents, and a split the union over its
 * parts: both are said in one message, and the message reads the same way
 * every time.
 */
export function orderLosses(losses: Iterable<ExportLoss>): ExportLoss[] {
  const present = new Set(losses);
  return EXPORT_LOSSES.filter((kind) => present.has(kind));
}

/**
 * The one message that names what an export left behind.
 *
 * Every kind is named once, and the kinds come in the fixed order, so that
 * two exports that left the same things behind read the same. An export that
 * carried everything says nothing.
 */
export function exportLossMessage(
  losses: readonly ExportLoss[],
  words: LossWords = ENGLISH_LOSS_WORDS,
): string {
  const present = new Set(losses);
  const sentences: string[] = [];

  const parts = DOCUMENT_PARTS.filter((kind) => present.has(kind));
  if (parts.length > 0) {
    sentences.push(words.notCarried(names(parts, words.documentNames, words.list)));
  }

  const fields = FORM_PARTS.filter((kind) => present.has(kind));
  if (fields.length > 0) {
    sentences.push(words.formDoesNotList(names(fields, words.formNames, words.list)));
  }

  if (present.has('signatures')) sentences.push(words.signature);
  if (present.has('signature-images')) sentences.push(words.signatureImage);
  if (present.has('signatures-without-ink')) sentences.push(words.signatureWithoutInk);
  if (present.has('fields-on-flattened-pages')) sentences.push(words.fieldsGone);
  if (present.has('fields-under-redactions')) sentences.push(words.fieldsUnderRedactions);
  if (present.has('fields-not-read')) sentences.push(words.fieldsNotRead);
  if (present.has('fields-not-flattened')) sentences.push(words.fieldsKept);
  if (present.has('annotations-on-flattened-pages')) sentences.push(words.annotationsGone);
  if (present.has('links-to-pages')) sentences.push(words.linkWithoutTarget);

  return sentences.join(' ');
}

/**
 * The names of the kinds, joined the way a list is read out in the words.
 */
function names<K extends string>(
  kinds: readonly K[],
  table: Record<K, string>,
  list: (names: readonly string[]) => string,
): string {
  return list(kinds.map((kind) => table[kind]));
}
