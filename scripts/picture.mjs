/**
 * scripts/picture.mjs — two pictures compared as what they show.
 *
 * The proof writes its pictures byte for byte, and a byte comparison is
 * stricter than the promise the gate makes: that a run writes the pictures of
 * the tree. The browser paints a layer in tiles, and the boundary of a tile
 * rounds the antialiasing of a rounded border a little differently from one
 * run to the next. Two runs of the same tree then differ in a handful of
 * pixels by one or two units of a colour — a difference nobody can see, and a
 * difference a byte comparison calls a failure.
 *
 * So the pictures are compared as pictures: a pixel counts as different when a
 * colour of it differs by more than the eye can tell. A changed word, a moved
 * panel or a missing button differs by much more than that, and is caught.
 *
 * The module is plain JavaScript because the proof runs under plain Node and
 * has to compare the pictures it writes with the ones of the tree.
 */
import { inflateSync } from 'node:zlib';

/** The difference of a colour, of 255, that the eye cannot tell. */
export const VISIBLE = 8;

/**
 * Reads a picture of the browser: 8 bits per colour, no interlacing.
 *
 * The browser writes the pictures of the proof itself, so the reader has to
 * read no more than that — but it has to read it right, because a picture
 * that is read wrong is compared wrong.
 */
export function readPicture(bytes) {
  let offset = 8; // the signature of the format
  let width = 0;
  let height = 0;
  let channels = 0;
  const parts = [];

  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`the picture has ${data[8]} bits per colour`);
      if (data[12] !== 0) throw new Error('the picture is interlaced');
      channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : data[9] === 0 ? 1 : 0;
      if (channels === 0) throw new Error(`the picture has the colour type ${data[9]}`);
    } else if (type === 'IDAT') {
      parts.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  let position = 0;

  for (let row = 0; row < height; row++) {
    const filter = raw[position++];
    const line = raw.subarray(position, position + stride);
    position += stride;
    const current = pixels.subarray(row * stride, row * stride + stride);
    const above = row > 0 ? pixels.subarray((row - 1) * stride, row * stride) : null;

    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? current[i - channels] : 0;
      const up = above ? above[i] : 0;
      const corner = above && i >= channels ? above[i - channels] : 0;
      let value = line[i];

      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const estimate = left + up - corner;
        const dl = Math.abs(estimate - left);
        const du = Math.abs(estimate - up);
        const dc = Math.abs(estimate - corner);
        value += dl <= du && dl <= dc ? left : du <= dc ? up : corner;
      } else if (filter !== 0) {
        throw new Error(`the picture uses the filter ${filter}`);
      }
      current[i] = value & 0xff;
    }
  }

  return { width, height, channels, pixels };
}

/**
 * The pixels in which two pictures differ so far that the eye can tell.
 */
export function differingPixels(one, two) {
  if (one.width !== two.width || one.height !== two.height) {
    return Math.max(one.width * one.height, two.width * two.height);
  }

  let differing = 0;
  for (let i = 0; i < one.pixels.length; i += one.channels) {
    for (let channel = 0; channel < Math.min(one.channels, two.channels); channel++) {
      if (Math.abs(one.pixels[i + channel] - two.pixels[i + channel]) > VISIBLE) {
        differing++;
        break;
      }
    }
  }
  return differing;
}

/**
 * The pixels in which two pictures differ so far that the eye can tell.
 *
 * Two pictures that are the same bytes are the same picture: the quick way
 * out, and the one the proof takes almost every time.
 */
export function visibleDifferences(before, after) {
  if (before.equals(after)) return 0;
  return differingPixels(readPicture(before), readPicture(after));
}
