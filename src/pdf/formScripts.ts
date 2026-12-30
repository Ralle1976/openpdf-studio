/**
 * Reading the scripts a form carries (§11).
 *
 * pdf-lib owns the format; this module turns the additional actions of a field
 * into the text the sandbox runs. A script stands as a string in the file or
 * as a stream — a long script is written as a stream, often compressed — and
 * both are read the same way.
 */
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
} from '@cantoo/pdf-lib';
import type { PDFAcroForm, PDFField, PDFObject } from '@cantoo/pdf-lib';

import type { FormScripts } from '../core/acroform';
import { MAX_SCRIPT_LENGTH } from '../core/formScriptLex';

const MAX_SCRIPT_BYTES = MAX_SCRIPT_LENGTH * 4;
/** Headroom above the byte cap for filter readBlock lookahead (e.g. LZW / ASCIIHex). */
const DECODE_HEADROOM_BYTES = 8 * 1024;
/** Maximum number of chained filters allowed on a /JS stream. */
const MAX_FILTER_CHAIN = 8;

class StreamLimitError extends Error {
  constructor() {
    super('stream exceeds decoded size limit');
  }
}

/**
 * Caps a pdf-lib DecodeStream instance before `readBlock()` can run so even a
 * single-block FlateDecode stream cannot allocate or inflate beyond the cap.
 */
function attachStreamCap(stream: object, maxAllocatedBytes: number): void {
  const candidate = stream as {
    buffer?: Uint8Array;
    ensureBuffer?: (requested: number) => Uint8Array;
    readBlock?: () => void;
  };
  if (typeof candidate.ensureBuffer === 'function') {
    candidate.ensureBuffer = function boundedEnsureBuffer(requested: number): Uint8Array {
      const current = this.buffer;
      if (current && requested <= current.byteLength) return current;
      if (requested > maxAllocatedBytes) {
        throw new StreamLimitError();
      }
      let size = 512;
      while (size < requested && size < maxAllocatedBytes) {
        size *= 2;
      }
      if (size > maxAllocatedBytes) size = maxAllocatedBytes;
      const next = new Uint8Array(size);
      if (current) next.set(current);
      this.buffer = next;
      return next;
    };
  }
  if (typeof candidate.readBlock === 'function') {
    const origReadBlock = candidate.readBlock;
    let blocks = 0;
    candidate.readBlock = function boundedReadBlock(): void {
      blocks += 1;
      if (blocks > maxAllocatedBytes) {
        throw new StreamLimitError();
      }
      origReadBlock.call(this);
    };
  }
}

function decodeBoundedStage(
  stageStream: PDFRawStream,
  stageLimit: number,
): Uint8Array {
  const decoded = decodePDFRawStream(stageStream);
  attachStreamCap(decoded, stageLimit + DECODE_HEADROOM_BYTES);
  const bytes = decoded.getBytes(stageLimit + 1);
  if (bytes.length > stageLimit) {
    throw new StreamLimitError();
  }
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

/**
 * Decodes a raw /JS stream one filter stage at a time under a hard byte cap.
 *
 * Running each filter stage separately guarantees that chained filters (such
 * as `[/FlateDecode /FlateDecode]`) cannot inflate an inner bomb inside the
 * outer filter's constructor before the byte cap is attached.
 */
function decodeRawStreamBounded(entry: PDFRawStream, maxBytes: number): Uint8Array {
  const filterEntry = entry.dict.lookup(PDFName.of('Filter'));
  const parmsEntry = entry.dict.lookup(PDFName.of('DecodeParms'));
  const stages: Array<{ filter: PDFName; parms?: PDFDict }> = [];

  if (filterEntry instanceof PDFName) {
    stages.push({
      filter: filterEntry,
      parms: parmsEntry instanceof PDFDict ? parmsEntry : undefined,
    });
  } else if (filterEntry instanceof PDFArray) {
    if (filterEntry.size() > MAX_FILTER_CHAIN) {
      throw new StreamLimitError();
    }
    const parmsArray = parmsEntry instanceof PDFArray ? parmsEntry : undefined;
    for (let i = 0; i < filterEntry.size(); i += 1) {
      const filter = filterEntry.lookup(i, PDFName);
      const parms = parmsArray
        ? parmsArray.lookupMaybe(i, PDFDict)
        : i === 0 && parmsEntry instanceof PDFDict
          ? parmsEntry
          : undefined;
      stages.push({ filter, parms });
    }
  } else if (filterEntry !== undefined) {
    throw new Error('Unexpected /Filter type on /JS stream');
  }

  let currentBytes = entry.contents;
  if (entry.transform) {
    const plainDict = PDFDict.withContext(entry.dict.context);
    const plainStream = PDFRawStream.of(plainDict, currentBytes, entry.transform);
    const decryptLimit = stages.length === 0 ? maxBytes : Math.max(currentBytes.length, maxBytes);
    currentBytes = decodeBoundedStage(plainStream, decryptLimit);
  } else if (stages.length === 0) {
    if (currentBytes.length > maxBytes) {
      throw new StreamLimitError();
    }
    return currentBytes;
  }

  for (let i = 0; i < stages.length; i += 1) {
    const stage = stages[i]!;
    const stageDict = PDFDict.withContext(entry.dict.context);
    stageDict.set(PDFName.of('Filter'), stage.filter);
    if (stage.parms) stageDict.set(PDFName.of('DecodeParms'), stage.parms);
    const stageLimit = i === stages.length - 1 ? maxBytes : maxBytes * 2;
    currentBytes = decodeBoundedStage(PDFRawStream.of(stageDict, currentBytes), stageLimit);
  }

  return currentBytes;
}

/**
 * What a dictionary carries under a name, with a reference followed.
 *
 * The `lookupMaybe` of pdf-lib throws where the entry is of another type than
 * the one asked for. A file may carry anything under a key: an entry of the
 * wrong sort names nothing here, and never keeps the document from opening.
 */
function entryOf(dict: PDFDict, name: string): PDFObject | undefined {
  const entry = dict.get(PDFName.of(name));
  return entry instanceof PDFRef ? dict.context.lookup(entry) : entry;
}

/** The entry of a dictionary as a dictionary; undefined where it carries none, or something else. */
function dictOf(dict: PDFDict, name: string): PDFDict | undefined {
  const entry = entryOf(dict, name);
  return entry instanceof PDFDict ? entry : undefined;
}

/**
 * The places of the fields in the calculation order the form names.
 *
 * `/CO` lists the fields whose calculation runs after the others, in the order
 * the author of the form wanted them calculated. It names the fields by their
 * dictionaries, so the places are keyed by the object number of the field.
 */
export function calculationOrderOf(acroForm: PDFAcroForm): Map<number, number> {
  const named = entryOf(acroForm.dict, 'CO');
  if (!(named instanceof PDFArray)) return new Map();
  const places = new Map<number, number>();
  for (let index = 0; index < named.size(); index += 1) {
    const entry = named.get(index);
    if (entry instanceof PDFRef) places.set(entry.objectNumber, index);
  }
  return places;
}

/**
 * The scripts of a field; undefined when the file carries none for it.
 *
 * The additional actions stand on the field or — where the field and its one
 * widget are two dictionaries — on the widget, and the widget is asked only
 * where the field says nothing. A script the file cannot hand over as text
 * names nothing: the field keeps the other scripts it carries.
 */
export function scriptsOf(
  field: PDFField,
  order: ReadonlyMap<number, number>,
): FormScripts | undefined {
  const fieldActions = dictOf(field.acroField.dict, 'AA');
  const widgetActions = field.acroField
    .getWidgets()
    .map((widget) => dictOf(widget.dict, 'AA'))
    .find((actions) => actions !== undefined);
  const actions = fieldActions ?? widgetActions;
  if (!actions) return undefined;

  const scripts: FormScripts = {};
  const calculate = scriptOf(actions, 'C');
  if (calculate !== undefined) scripts.calculate = calculate;
  const validate = scriptOf(actions, 'V');
  if (validate !== undefined) scripts.validate = validate;
  const format = scriptOf(actions, 'F');
  if (format !== undefined) scripts.format = format;
  const keystroke = scriptOf(actions, 'K');
  if (keystroke !== undefined) scripts.keystroke = keystroke;

  const place = order.get(field.ref.objectNumber);
  if (place !== undefined) scripts.order = place;
  return Object.keys(scripts).length > 0 ? scripts : undefined;
}

/** The text of one action of the field, by the letter it stands under. */
function scriptOf(actions: PDFDict, key: string): string | undefined {
  const action = dictOf(actions, key);
  if (!action) return undefined;
  const entry = action.lookup(PDFName.of('JS'));
  if (!(entry instanceof PDFString) && !(entry instanceof PDFStream)) return undefined;
  return textOfJavaScript(entry);
}

/**
 * The words of the `/JS` entry of an action.
 *
 * A string is taken as it is decoded. A stream is the script itself: an
 * uncompressed one is decoded by the flate of pdf-lib, a raw one carries its
 * bytes as they are. A stream that names a file of its own is not read — the
 * workbench opens no file but the one the user chose — and one whose filter
 * pdf-lib does not decode, or whose bytes are broken, names no script.
 */
function textOfJavaScript(entry: PDFString | PDFStream): string | undefined {
  if (entry instanceof PDFString) return entry.decodeText();
  if (entry.dict.has(PDFName.of('F'))) return undefined;
  try {
    const bytes =
      entry instanceof PDFRawStream
        ? decodeRawStreamBounded(entry, MAX_SCRIPT_BYTES)
        : entry.getContents();
    if (bytes.length > MAX_SCRIPT_BYTES) {
      return 'x'.repeat(MAX_SCRIPT_LENGTH + 1);
    }
    return new TextDecoder().decode(bytes);
  } catch (error) {
    if (error instanceof StreamLimitError) {
      return 'x'.repeat(MAX_SCRIPT_LENGTH + 1);
    }
    return undefined;
  }
}
