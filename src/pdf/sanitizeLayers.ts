/**
 * The hidden layers of a document, taken out of the written file.
 *
 * A layer the author hid is not only out of sight: its words stand in the
 * page, and a reader that finds no layer configuration draws them. The export
 * writes no configuration of a sanitized file, so every span a hidden layer
 * holds goes with it — whether the page names the layer in /Properties or
 * writes its group straight into the stream.
 */
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument } from '@cantoo/pdf-lib';

import { readOperators } from './contentStream';
import { DEFAULT_LIMITS, readValue, skipInsignificant } from './contentSyntax';
import type { Token } from './contentSyntax';
import { PdfError } from './document';
import { dictOf, nameOf } from './entries';
import { ocgNameOf } from './optionalContent';
import { pdfTextOf } from './pdfText';
import { installStream, rebuilt, rebuiltDict, streamBytes } from './redactPatch';
import type { BlankSpan } from './redactPatch';

function hiddenPropertyNames(
  context: PDFContext,
  dict: PDFDict | undefined,
  hiddenNames: ReadonlySet<string>,
): Set<string> {
  const propKeys = new Set<string>();
  if (!dict) return propKeys;
  for (const [key, val] of dict.entries()) {
    const resolved = val instanceof PDFRef ? context.lookup(val) : val;
    const group = resolved instanceof PDFDict ? resolved : undefined;
    const groupName = group ? ocgNameOf(group) : null;
    if (groupName !== null && hiddenNames.has(groupName)) {
      propKeys.add(key.decodeText());
    }
  }
  return propKeys;
}

/**
 * The /Name of a group written straight into a stream, as the dictionary of a
 * BDC operand. Null when the dictionary names none: the strip cannot say
 * whether such a layer is hidden.
 *
 * The words are read as a text string is read, the way the name of the same
 * group in the configuration of the document is read — otherwise a group whose
 * name carries an escape or a sign above the Latin-1 is two groups.
 */
function inlineGroupName(bytes: Uint8Array, dict: Token): string | null {
  let at = dict.start + 2;
  try {
    while (at < dict.end - 2) {
      at = skipInsignificant(bytes, at);
      const key = readValue(bytes, at, 0, DEFAULT_LIMITS);
      at = skipInsignificant(bytes, key.end);
      const value = readValue(bytes, at, 0, DEFAULT_LIMITS);
      at = value.end;
      if (key.kind !== 'name' || key.name !== 'Name') continue;
      if (value.kind === 'name') return value.name ?? null;
      if (value.kind === 'string') return pdfTextOf(value.bytes ?? new Uint8Array());
      return null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Strips `/OC <properties> BDC ... EMC` spans of hidden layers from a stream.
 * The properties name an entry of /Properties or carry the group itself.
 * Throws `PdfError('unsupported', ...)` when the stream cannot be read cleanly,
 * or a layer written into the stream carries no name.
 */
function stripHiddenLayerSpans(
  bytes: Uint8Array | null,
  propKeys: ReadonlySet<string>,
  hiddenNames: ReadonlySet<string>,
): BlankSpan[] {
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
      const properties = op.operands[1];
      let isHidden = false;
      if (op.name === 'BDC' && tag === 'OC' && properties) {
        if (properties.kind === 'name') {
          isHidden = propKeys.has(properties.name ?? '');
        } else if (properties.kind === 'dict') {
          const name = inlineGroupName(bytes, properties);
          if (name === null) {
            throw new PdfError(
              'unsupported',
              'Sanitize found a layer it cannot name, so it cannot say whether it is hidden; no file was written.',
            );
          }
          isHidden = hiddenNames.has(name);
        }
      }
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
 * Takes every span of a hidden layer out of the pages and the forms they
 * show, and the configuration of the layers with them. Returns how many
 * layers the source kept hidden.
 */
export function stripHiddenLayersFromDoc(output: PDFDocument, hiddenNames: ReadonlySet<string>): number {
  if (hiddenNames.size === 0) return 0;

  const context = output.context;
  const seenStreams = new Set<PDFStream>();

  const replaceStream = (stream: PDFStream, bytes: Uint8Array, spans: BlankSpan[]) => {
    const nextBytes = rebuilt(bytes, spans);
    return PDFRawStream.of(rebuiltDict(stream, context, nextBytes.length), nextBytes);
  };

  const scrubForm = (stream: PDFStream, inheritedProps: ReadonlySet<string>): void => {
    if (seenStreams.has(stream)) return;
    seenStreams.add(stream);
    const res = dictOf(stream.dict, 'Resources');
    const propDict = res ? dictOf(res, 'Properties') : undefined;
    const ownProps = hiddenPropertyNames(context, propDict, hiddenNames);
    const active = new Set([...inheritedProps, ...ownProps]);
    // Every form is read: a group can be written straight into it, named by nothing.
    const bytes = streamBytes(stream);
    const spans = stripHiddenLayerSpans(bytes, active, hiddenNames);
    if (spans.length > 0 && bytes) {
      const fresh = replaceStream(stream, bytes, spans);
      // Replace referenced form XObject in-place across IndirectObjects so caller keeps same ref.
      for (const [ref, obj] of context.enumerateIndirectObjects()) {
        if (obj === stream) {
          context.assign(ref, fresh);
          break;
        }
      }
    }
    for (const k of ownProps) propDict?.delete(PDFName.of(k));
  };

  for (const page of output.getPages()) {
    const pageProps = dictOf(page.node, 'Properties');
    const res = page.node.Resources();
    const resProps = res ? dictOf(res, 'Properties') : undefined;
    const hiddenKeys = new Set([
      ...hiddenPropertyNames(context, pageProps, hiddenNames),
      ...hiddenPropertyNames(context, resProps, hiddenNames),
    ]);

    const contents = page.node.Contents();
    const entries = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    const inArray = contents instanceof PDFArray;
    for (const [index, entry] of entries.entries()) {
      const resolved = entry instanceof PDFRef ? context.lookup(entry) : entry;
        const stream = resolved instanceof PDFStream ? resolved : undefined;
      if (!stream) continue;
      const bytes = streamBytes(stream);
      const spans = stripHiddenLayerSpans(bytes, hiddenKeys, hiddenNames);
      if (spans.length > 0 && bytes) {
        const fresh = replaceStream(stream, bytes, spans);
        installStream(context, page.node, PDFName.of('Contents'), stream, fresh, inArray ? index : -1);
      }
    }

    const xobjects = res ? dictOf(res, 'XObject') : undefined;
    if (xobjects) {
      for (const [, raw] of xobjects.entries()) {
        const resolved = raw instanceof PDFRef ? context.lookup(raw) : raw;
        const xobj = resolved instanceof PDFStream ? resolved : undefined;
        if (xobj) {
          const sub = nameOf(xobj.dict, 'Subtype');
          if (sub?.decodeText() === 'Form') scrubForm(xobj, hiddenKeys);
        }
      }
    }

    for (const k of hiddenKeys) {
      pageProps?.delete(PDFName.of(k));
      resProps?.delete(PDFName.of(k));
    }
  }

  output.catalog.delete(PDFName.of('OCProperties'));
  return hiddenNames.size;
}
