import type { Point, Rect } from '../core/types';
import { decodeBase64ImageDataUrl } from '../core/imageDataUrl';
import type { BakeRegion, BakeRequest } from './bakePlan';
import { BLACK_INK_ALPHA_FLOOR } from './burnImage';
import {
  BAKE_SAMPLE_STEP_PT,
  BAKE_TOLERANCE_EXACT,
  BAKE_TOLERANCE_JPEG,
  STROKE_MAX_CHANNEL,
  STROKE_SAMPLE_STRIDE,
} from './ocr/constants';
import { openViewer, pageViewport } from './render';
import { rasterizePage } from './raster';
import { PdfError } from './document';

export interface RasterPixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Renders the written file back and measures the ink, not the export's intent (O7). */
export async function verifyWrittenBake(request: BakeRequest): Promise<void> {
  throwIfAborted(request.signal);
  const viewer = await openViewer(request.bytes, request.password ?? undefined);
  try {
    for (const region of request.regions) {
      throwIfAborted(request.signal);
      for (const dataUrl of region.pictures ?? []) {
        const picture = decodeBase64ImageDataUrl(dataUrl);
        if (!picture) {
          throw new PdfError(
            'unsupported',
            `The picture of a signature in the black-ink-only bake on page ${region.page + 1} cannot be read back.`,
          );
        }
        sampleBakePicture(await rgbaOf(picture.bytes), region.page);
      }
      const page = await viewer.getPage(region.page + 1);
      const rotation = page.rotate;
      const raster = await rasterizePage(viewer, region.page, rotation, [], { signal: request.signal });
      const pixels = await rgbaOf(raster.bytes);
      const viewport = pageViewport(page, raster.scale ?? 1, rotation);
      sampleBakeRegion(pixels, region, (point) => {
        const [x = 0, y = 0] = viewport.convertToViewportPoint(point.x, point.y);
        return { x, y };
      });
    }
  } finally {
    await viewer.loadingTask.destroy();
  }
}

/** Samples one rendered page region. Kept pure so the failure cases are deterministic. */
export function sampleBakeRegion(
  image: RasterPixels,
  region: BakeRegion,
  toPixel: (point: Point) => Point,
): void {
  if (region.unverifiable?.length) {
    throw new PdfError(
      'unsupported',
      `The black-ink-only bake on page ${region.page + 1} cannot be verified: ${region.unverifiable.join(', ')} has no measurable interior.`,
    );
  }
  const tolerance = region.tolerant ? BAKE_TOLERANCE_JPEG : BAKE_TOLERANCE_EXACT;
  for (const rect of region.rects) {
    for (const y of axisSamples(rect.y, rect.height)) {
      for (const x of axisSamples(rect.x, rect.width)) {
        const point = toPixel({ x, y });
        assertChannel(image, point, tolerance, region.page, rect);
      }
    }
  }
  for (const stroke of region.strokes) {
    for (let index = 0; index < stroke.length; index += STROKE_SAMPLE_STRIDE) {
      const point = stroke[index]!;
      assertChannel(image, toPixel(point), STROKE_MAX_CHANNEL, region.page, null, 'stroke');
    }
  }
}

function axisSamples(start: number, length: number): number[] {
  if (length <= BAKE_SAMPLE_STEP_PT) return [start + length / 2];
  const samples: number[] = [];
  for (let at = BAKE_SAMPLE_STEP_PT / 2; at < length; at += BAKE_SAMPLE_STEP_PT) samples.push(start + at);
  return samples;
}

/**
 * Reads a signature picture of the bake back: under the black ink every pixel
 * the picture shows is black, whatever its transparency. Kept pure so the
 * failure cases are deterministic.
 *
 * The picture is read from the bytes the file carries of it and not from the
 * render of the page: a picture with transparency takes the colour of the page
 * under it, and a render could not tell the ink of the picture from the page.
 */
export function sampleBakePicture(picture: RasterPixels, page: number): void {
  for (let at = 0; at < picture.data.length; at += 4) {
    const alpha = picture.data[at + 3] ?? 0;
    // A pixel the picture barely shows was left as it was, and the paper the
    // conversion made transparent kept its light colour: neither is ink.
    if (alpha <= BLACK_INK_ALPHA_FLOOR) continue;
    const rgb = [picture.data[at]!, picture.data[at + 1]!, picture.data[at + 2]!];
    if (rgb.some((channel) => channel > BAKE_TOLERANCE_EXACT)) {
      const pixel = at / 4;
      throw new PdfError(
        'unsupported',
        `The picture of a signature in the black-ink-only bake on page ${page + 1} is not black: rgb(${rgb.join(', ')}) at pixel (${pixel % picture.width}, ${Math.floor(pixel / picture.width)}).`,
      );
    }
  }
}

function assertChannel(
  image: RasterPixels,
  point: Point,
  maximum: number,
  page: number,
  rect: Rect | null,
  kind = 'interior',
): void {
  const x = Math.round(point.x);
  const y = Math.round(point.y);
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) {
    throw new PdfError('unsupported', `The black-ink-only bake on page ${page + 1} left the written pixels.`);
  }
  const at = (y * image.width + x) * 4;
  const rgb = [image.data[at]!, image.data[at + 1]!, image.data[at + 2]!];
  if (rgb.some((channel) => channel > maximum)) {
    const where = rect ? ` in (${rect.x}, ${rect.y}, ${rect.width}, ${rect.height})` : '';
    throw new PdfError(
      'unsupported',
      `The ${kind} of the black-ink-only bake on page ${page + 1} is not black: rgb(${rgb.join(', ')})${where}.`,
    );
  }
}

async function rgbaOf(bytes: Uint8Array): Promise<RasterPixels> {
  const bitmap = await createImageBitmap(new Blob([bytes as unknown as BlobPart]));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The written page could not be read back.');
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { data: image.data, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');
}
