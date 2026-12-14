/**
 * The pictures of the pages shrink, the words stay words.
 *
 * The mode of images takes the road the mode of pictures does not: the page
 * stays a page, and only the pictures it carries are written again, smaller.
 * A picture that a page draws at the size of the sheet needs no more pixels
 * than the sheet asks for at the resolution of the preset, and the words it
 * sits beside stay findable, copyable and readable out loud (AT-X81).
 *
 * The walk reads the pictures out of the resources of the copied pages — and
 * out of the form boxes a page draws, which carry resources of their own —
 * swaps every picture that gets smaller for the picture the codec wrote, and
 * leaves every other one as it is: a picture with a mask of its own, a picture
 * whose decoding is spoken in the file, a picture the browser cannot read, a
 * stamp. The pages that the export made anew carry the pictures of the
 * workbench itself and are not part of the walk.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFObject, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib';

/** The picture a codec wrote, in the shape the export embeds. */
export interface ShrunkPicture {
  /** The written picture: a JPEG. */
  bytes: Uint8Array;
  /** The width of the written picture, in pixels. */
  width: number;
  /** The height of the written picture, in pixels. */
  height: number;
}

/**
 * The writer of the pictures: the bytes of one picture in, the same picture
 * smaller out. The workbench runs it on the canvas of the browser; the suite
 * hands a double in, the way it does for the pictures of the pages.
 */
export type PictureOfImage = (
  bytes: Uint8Array,
  mime: string,
  width: number,
  height: number,
  targetWidth: number,
  targetHeight: number,
  quality: number,
) => Promise<ShrunkPicture | null>;

/** What the export needs to shrink the pictures of the pages. */
export interface CompressImages {
  /** The resolution a picture of a full sheet needs, in dots per inch. */
  dpi: number;
  /** The quality of the written picture, 0..1. */
  quality: number;
  /** The writer of the pictures. */
  pictureOfImage: PictureOfImage;
}

/** A picture smaller than this many pixels on both sides is a stamp: it stays. */
const ICON_PIXELS = 128;

/** The spaces of colour the walk can hand to the codec, without their slash. */
const SPACES = new Set(['DeviceGray', 'DeviceRGB']);

/** One picture the walk found: where the file names it, and how it is drawn. */
interface Found {
  /** The dictionary that names the picture. */
  dict: PDFDict;
  /** The name the dictionary carries it under. */
  key: PDFName;
  /** The stream of the picture. */
  stream: PDFRawStream;
  /** The sheet the picture is drawn on, in points. */
  sheet: { width: number; height: number };
}

/**
 * Writes the pictures of the copied pages again, smaller, and returns what
 * became of them: how many were written anew, how many stayed as they were.
 */
export async function compressPageImages(
  output: PDFDocument,
  pages: readonly PDFPage[],
  job: CompressImages,
): Promise<{ shrunk: number; kept: number }> {
  const found = picturesOf(pages);
  let shrunk = 0;
  let kept = 0;

  for (const [stream, places] of found) {
    const picture = await shrinkOf(stream, places, job);
    if (!picture) {
      kept += 1;
      continue;
    }
    // The written picture joins the file under a reference of its own, and
    // every page that names the picture names the written one from now on.
    // A stream that nothing names any more is taken out of the file by the
    // sweep that runs before the file is saved.
    const image = await output.embedJpg(picture.bytes);
    for (const place of places) place.dict.set(place.key, image.ref);
    shrunk += 1;
  }
  return { shrunk, kept };
}

/**
 * The pictures of the pages, by their stream: a picture that several pages
 * name is in the file once, and every place that names it is kept beside it,
 * so all of them are pointed at the one written picture.
 */
function picturesOf(pages: readonly PDFPage[]): Map<PDFRawStream, Found[]> {
  const found = new Map<PDFRawStream, Found[]>();
  const visited = new Set<PDFObject>();
  for (const page of pages) {
    const box = page.getCropBox();
    collectOf(page.node.Resources(), { width: box.width, height: box.height }, found, visited);
  }
  return found;
}

/**
 * Collects the pictures one table of resources names, and follows the form
 * boxes it draws, which carry tables of their own. A box that leads back to
 * itself is followed once.
 */
function collectOf(
  resources: PDFDict | undefined,
  sheet: { width: number; height: number },
  found: Map<PDFRawStream, Found[]>,
  visited: Set<PDFObject>,
): void {
  const xobjects = valueIn(resources, 'XObject');
  if (!(xobjects instanceof PDFDict)) return;
  for (const key of xobjects.keys()) {
    const stream = valueIn(xobjects, key);
    if (!(stream instanceof PDFStream) || visited.has(stream)) continue;
    visited.add(stream);
    const raw = stream instanceof PDFRawStream ? stream : null;
    const kind = nameIn(stream.dict, 'Subtype');
    if (kind === 'Image' && raw) {
      const places = found.get(raw) ?? [];
      places.push({ dict: xobjects, key, stream: raw, sheet });
      found.set(raw, places);
    } else if (kind === 'Form') {
      collectOf(valueIn(stream.dict, 'Resources') as PDFDict | undefined, sheet, found, visited);
    }
  }
}

/**
 * The written picture of one picture of the file — or null when it stays as
 * it is: a stamp, a masked picture, a decoding the file speaks, a picture the
 * codec cannot make smaller.
 */
async function shrinkOf(
  stream: PDFRawStream,
  places: readonly Found[],
  job: CompressImages,
): Promise<ShrunkPicture | null> {
  const dict = stream.dict;
  const width = numberIn(dict, 'Width');
  const height = numberIn(dict, 'Height');
  if (!width || !height) return null;
  if (width <= ICON_PIXELS && height <= ICON_PIXELS) return null;
  if (dict.has(PDFName.of('SMask')) || dict.has(PDFName.of('Mask'))) return null;
  if (dict.has(PDFName.of('Decode'))) return null;
  const space = nameIn(dict, 'ColorSpace');
  if (!space || !SPACES.has(space)) return null;
  if (numberIn(dict, 'BitsPerComponent') !== 8) return null;

  const target = targetOf(width, height, places, job.dpi);
  if (!target) return null;

  const filter = filterOf(dict);
  if (filter === 'DCTDecode') {
    return shrinkEncoded(stream.getContents(), 'image/jpeg', width, height, target, job, stream.contents.length);
  }
  if (filter === 'FlateDecode' && !predicts(dict)) {
    // The samples of a picture without a mask are laid out plainly: a grey
    // pixel is one byte, a coloured one is three, and the codec reads them
    // as the colours they are.
    const samples = decodePDFRawStream(stream).decode();
    const rgba = rgbaOf(samples, space, width, height);
    if (!rgba) return null;
    // Compare against the actual stored Flate stream length so re-encoding never grows the PDF.
    return shrinkEncoded(rgba, 'image/raw', width, height, target, job, stream.contents.length);
  }
  return null;
}

/**
 * The size the written picture takes: no wider or higher than the sheet asks
 * for at the resolution of the preset, on the page that draws the picture the
 * largest — and never more pixels than the picture carries now.
 */
function targetOf(
  width: number,
  height: number,
  places: readonly Found[],
  dpi: number,
): { width: number; height: number } | null {
  const scale = dpi / 72;
  let capWidth = 0;
  let capHeight = 0;
  for (const place of places) {
    capWidth = Math.max(capWidth, Math.ceil(place.sheet.width * scale));
    capHeight = Math.max(capHeight, Math.ceil(place.sheet.height * scale));
  }
  if (capWidth <= 0 || capHeight <= 0) return null;
  const fit = Math.min(1, capWidth / width, capHeight / height);
  const target = { width: Math.round(width * fit), height: Math.round(height * fit) };
  if (target.width < 1 || target.height < 1) return null;
  return target;
}

/**
 * The picture written again — or null when it is not smaller. A picture that
 * the codec cannot write, or one whose written form weighs as much as the
 * file's own, stays as it is: the file must not grow by the writing of it.
 */
async function shrinkEncoded(
  bytes: Uint8Array,
  mime: string,
  width: number,
  height: number,
  target: { width: number; height: number },
  job: CompressImages,
  maxBytes: number,
): Promise<ShrunkPicture | null> {
  const picture = await job.pictureOfImage(
    bytes,
    mime,
    width,
    height,
    target.width,
    target.height,
    job.quality,
  );
  if (!picture || picture.bytes.length >= maxBytes) return null;
  return picture;
}

/**
 * The colours of a picture without a mask, as the canvas reads them: a grey
 * pixel spread over three channels, a coloured one as it stands, and every
 * pixel fully opaque — the mask a picture carries is a reason to leave it as
 * it is, so none of the colours here is transparent.
 */
function rgbaOf(samples: Uint8Array, space: string, width: number, height: number): Uint8Array | null {
  const stride = space === 'DeviceGray' ? 1 : 3;
  const pixels = width * height;
  if (samples.length < pixels * stride) return null;
  const rgba = new Uint8Array(pixels * 4);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const at = pixel * stride;
    const blue = space === 'DeviceGray' ? samples[at]! : samples[at + 2]!;
    rgba[pixel * 4] = samples[at]!;
    rgba[pixel * 4 + 1] = space === 'DeviceGray' ? samples[at]! : samples[at + 1]!;
    rgba[pixel * 4 + 2] = blue;
    rgba[pixel * 4 + 3] = 255;
  }
  return rgba;
}

/** The object a dictionary carries under a name, resolved through the
 * reference it may stand behind. The lookup of the library refuses a value of
 * the wrong kind instead of leaving it be, so the walk reads what stands under
 * the name and takes only the kinds it can use. */
function valueIn(dict: PDFDict | undefined, name: PDFName | string): PDFObject | undefined {
  if (!dict) return undefined;
  const value = dict.get(typeof name === 'string' ? PDFName.of(name) : name);
  if (value instanceof PDFRef) {
    return dict.context.lookupMaybe(value, PDFObject as unknown as typeof PDFDict) as PDFObject | undefined;
  }
  return value;
}

/** The one filter a picture is carried by — an array of filters names none. */
function filterOf(dict: PDFDict): string | null {
  const value = valueIn(dict, 'Filter');
  if (value instanceof PDFName) return nameOf(value);
  if (value instanceof PDFArray) {
    if (value.size() !== 1) return null;
    const only = dict.context.lookupMaybe(value.get(0), PDFObject as unknown as typeof PDFDict) as PDFObject | undefined;
    return only instanceof PDFName ? nameOf(only) : null;
  }
  return null;
}

/**
 * Whether the samples of a picture are laid out with a predictor. A stream
 * whose bytes are the differences of their neighbours does not read as the
 * colours of the picture, so it is not rewritten.
 */
function predicts(dict: PDFDict): boolean {
  const value = valueIn(dict, 'DecodeParms');
  if (value instanceof PDFDict) return (numberIn(value, 'Predictor') ?? 1) > 1;
  if (value instanceof PDFArray) {
    for (let index = 0; index < value.size(); index += 1) {
      const one = dict.context.lookupMaybe(value.get(index), PDFObject as unknown as typeof PDFDict) as PDFObject | undefined;
      if (one instanceof PDFDict && (numberIn(one, 'Predictor') ?? 1) > 1) return true;
    }
  }
  return false;
}

/** The number a dictionary carries under a name. */
function numberIn(dict: PDFDict, name: string): number | undefined {
  const value = valueIn(dict, name);
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

/** The name a dictionary carries under a name, without its slash. */
function nameIn(dict: PDFDict, name: string): string | undefined {
  const value = valueIn(dict, name);
  return value instanceof PDFName ? nameOf(value) : undefined;
}

/** The word a name speaks, without its slash. */
function nameOf(name: PDFName): string {
  return name.asString().replace(/^\//, '');
}
