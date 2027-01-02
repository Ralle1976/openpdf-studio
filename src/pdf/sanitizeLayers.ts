/**
 * The hidden layers of a document, out of the streams that mark them.
 *
 * A layer the document hides can leave its mark in a content stream: a block
 * of marked content that names a property of the layer. The text of the block
 * is not shown - but it is in the file, and can be read out of it. Every
 * stream a page draws is read: the streams of its content, and the forms it
 * names with the forms they name, each with the properties that are in
 * effect where it is drawn.
 */
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import { PdfError } from './document';
import { hiddenNamesOf, ocgNameOf } from './optionalContent';
import { installStream, rebuilt, rebuiltDict, streamBytes } from './redactPatch';
import type { BlankSpan } from './redactPatch';
import type { PdfSource } from './exportTypes';

const RESOURCES = PDFName.of('Resources');
const PROPERTIES = PDFName.of('Properties');
const SUBTYPE = PDFName.of('Subtype');
const XOBJECT = PDFName.of('XObject');

function hiddenPropertyNames(
  context: PDFContext,
  dict: PDFDict | undefined,
  hiddenNames: ReadonlySet<string>,
): Set<string> {
  const propKeys = new Set<string>();
  if (!dict) return propKeys;
  for (const [key, val] of dict.entries()) {
    const group = val instanceof PDFDict ? val : context.lookupMaybe(val, PDFDict);
    const groupName = group ? ocgNameOf(group) : null;
    if (groupName !== null && hiddenNames.has(groupName)) {
      propKeys.add(key.decodeText());
    }
  }
  return propKeys;
}

/**
 * Strips `/OC /<propKey> BDC ... EMC` spans from a stream for hidden layer names.
 * Throws `PdfError('unsupported', ...)` if the stream cannot be parsed cleanly.
 */
function stripHiddenLayerSpans(bytes: Uint8Array | null, propKeys: ReadonlySet<string>): BlankSpan[] {
  if (!bytes) {
    throw new PdfError(
      'unsupported',
      'Sanitize could not read a content stream with hidden layers, so no file was written.',
    );
  }
  let operators;
  try {
    operators = readOperators(bytes);
  } catch {
    throw new PdfError(
      'unsupported',
      'Sanitize could not parse a content stream with hidden layers, so no file was written.',
    );
  }

  const spans: BlankSpan[] = [];
  const stack: Array<{ start: number; hidden: boolean }> = [];
  let hiddenDepth = 0;

  for (const op of operators) {
    if (op.name === 'BDC' || op.name === 'BMC') {
      const start = op.operands[0]?.start ?? Math.max(0, op.end - op.name.length);
      const tag = op.operands[0]?.kind === 'name' ? op.operands[0].name : '';
      const prop = op.operands[1]?.kind === 'name' ? op.operands[1].name : '';
      const isHidden = op.name === 'BDC' && tag === 'OC' && prop !== undefined && propKeys.has(prop);
      if (hiddenDepth === 0 && isHidden) {
        hiddenDepth = 1;
        stack.push({ start, hidden: true });
      } else {
        if (hiddenDepth > 0) hiddenDepth += 1;
        stack.push({ start, hidden: false });
      }
    } else if (op.name === 'EMC') {
      const top = stack.pop();
      if (!top) {
        throw new PdfError(
          'unsupported',
          'Sanitize found unbalanced marked content around hidden layers, so no file was written.',
        );
      }
      if (hiddenDepth > 0) {
        hiddenDepth -= 1;
        if (hiddenDepth === 0 && top.hidden) {
          spans.push({ start: top.start, end: op.end, put: '' });
        }
      }
    }
  }

  if (stack.length > 0 || hiddenDepth > 0) {
    throw new PdfError(
      'unsupported',
      'Sanitize found unclosed marked content around hidden layers, so no file was written.',
    );
  }
  return spans;
}

/**
 * Takes the hidden layers out of a document: the hidden blocks of the streams
 * its pages draw, and the entry of the catalog that lists the layers. Returns
 * how many layers the source documents hide.
 *
 * A stream that carries a hidden block and cannot be read stops the export:
 * no file is written with the block in it.
 */
export function stripHiddenLayersFromDoc(output: PDFDocument, sources: readonly PdfSource[]): number {
  const hiddenNames = hiddenNamesOf(sources);
  if (hiddenNames.size === 0) return 0;

  const context = output.context;
  const seenStreams = new Set<PDFStream>();

  /** The stream with its hidden blocks taken out; the same stream where none is in it. */
  const withoutHiddenBlocks = (stream: PDFStream, active: ReadonlySet<string>): PDFStream => {
    const bytes = streamBytes(stream);
    const spans = stripHiddenLayerSpans(bytes, active);
    if (spans.length === 0 || !bytes) return stream;
    const nextBytes = rebuilt(bytes, spans);
    return PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
  };

  /**
   * Scrubs a form and the forms it names, and returns the properties that are
   * in effect inside it. A form brings its own resources, so a property it
   * marks its content with can stand hidden there while the page that draws
   * it names none - the form is read whether or not the page has a hidden
   * property of its own.
   */
  const scrubForm = (form: PDFStream, inEffect: ReadonlySet<string>): ReadonlySet<string> => {
    const propDict = form.dict.lookupMaybe(RESOURCES, PDFDict)?.lookupMaybe(PROPERTIES, PDFDict);
    const own = hiddenPropertyNames(context, propDict, hiddenNames);
    const active = new Set([...inEffect, ...own]);
    if (!seenStreams.has(form)) {
      seenStreams.add(form);
      if (active.size > 0) {
        const fresh = withoutHiddenBlocks(form, active);
        // Replace the form under the reference it has, so every place that names it gets the scrubbed one.
        if (fresh !== form) {
          for (const [ref, object] of context.enumerateIndirectObjects()) {
            if (object === form) {
              context.assign(ref, fresh);
              break;
            }
          }
        }
      }
      for (const key of own) propDict?.delete(PDFName.of(key));
    }
    formsOf(form.dict.lookupMaybe(RESOURCES, PDFDict), active);
    return active;
  };

  /** Scrubs the forms a resource dictionary names. */
  const formsOf = (resources: PDFDict | undefined, inEffect: ReadonlySet<string>): void => {
    const xobjects = resources?.lookupMaybe(XOBJECT, PDFDict);
    for (const [, raw] of xobjects?.entries() ?? []) {
      const form = raw instanceof PDFStream ? raw : context.lookupMaybe(raw, PDFStream);
      // The subtype may stand behind a reference, as any value of the file may.
      if (form?.dict.lookupMaybe(SUBTYPE, PDFName)?.decodeText() === 'Form') scrubForm(form, inEffect);
    }
  };

  for (const page of output.getPages()) {
    const pageProps = page.node.lookupMaybe(PROPERTIES, PDFDict);
    const res = page.node.Resources();
    const resProps = res?.lookupMaybe(PROPERTIES, PDFDict);
    const hiddenKeys = new Set([
      ...hiddenPropertyNames(context, pageProps, hiddenNames),
      ...hiddenPropertyNames(context, resProps, hiddenNames),
    ]);

    if (hiddenKeys.size > 0) {
      const contents = page.node.Contents();
      const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
      const inArray = contents instanceof PDFArray;
      for (const [index, entry] of entries.entries()) {
        const stream = entry instanceof PDFStream ? entry : context.lookupMaybe(entry, PDFStream);
        if (!stream) continue;
        const fresh = withoutHiddenBlocks(stream, hiddenKeys);
        if (fresh !== stream) installStream(context, page.node, PDFName.of('Contents'), stream, fresh, inArray ? index : -1);
      }

      for (const key of hiddenKeys) {
        pageProps?.delete(PDFName.of(key));
        resProps?.delete(PDFName.of(key));
      }
    }

    formsOf(res, hiddenKeys);
  }

  output.catalog.delete(PDFName.of('OCProperties'));
  return hiddenNames.size;
}
