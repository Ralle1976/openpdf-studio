/**
 * The presets that make an exported file smaller.
 *
 * A scanned page is a picture in the file, and a picture of a full sheet at
 * 300 dpi weighs more than the words it carries. A preset writes every page as
 * a picture of a lower resolution, and the file shrinks with it.
 *
 * The trade is a real one: a page that is written as a picture has no words
 * left. It cannot be found in, copied out of or read out loud, and its links
 * are pixels. A preset is therefore a choice of the user and never a default.
 *
 * The mode of pictures is that trade. The mode of images takes the other road:
 * the page stays a page, and only the pictures it carries are written again,
 * smaller. The words of the file stay words, and the file shrinks with the
 * pictures (AT-X81).
 */

/** Which preset an export uses. */
export type CompressionId = 'off' | 'low' | 'medium' | 'high';

/** Whether a preset writes the pages as pictures, or shrinks their pictures. */
export type CompressionMode = 'picture' | 'images';

/** One way of writing the pages of an export smaller. */
export interface CompressionPreset {
  /** The handle of the preset. */
  id: CompressionId;
  /** The name the user reads. */
  label: string;
  /** The sentence that says what the preset costs. */
  hint: string;
  /** The resolution of the written page, in dots per inch. 0 keeps the page as it is. */
  dpi: number;
  /** The quality of the picture, 0..1. */
  quality: number;
  /** The pages become pictures, or the pictures of the pages shrink. */
  mode: CompressionMode;
}

/**
 * The presets, from the one that changes nothing to the one that keeps the
 * most of the picture.
 */
export const COMPRESSION_PRESETS: readonly CompressionPreset[] = [
  {
    id: 'off',
    label: 'Off',
    hint: 'The pages stay as they are: the text of the file stays text.',
    dpi: 0,
    quality: 0,
    mode: 'picture',
  },
  {
    id: 'low',
    label: 'Low',
    hint: '72 dpi: a small file and soft pictures.',
    dpi: 72,
    quality: 0.4,
    mode: 'picture',
  },
  {
    id: 'medium',
    label: 'Medium',
    hint: '120 dpi: a good trade between the size of the file and the sharpness.',
    dpi: 120,
    quality: 0.65,
    mode: 'picture',
  },
  {
    id: 'high',
    label: 'High',
    hint: '180 dpi: sharp pictures and a bigger file.',
    dpi: 180,
    quality: 0.85,
    mode: 'picture',
  },
];

/** What the mode of images costs at a resolution, in the words of the panel. */
const IMAGES_HINTS: Partial<Record<CompressionId, string>> = {
  low: '72 dpi: the pictures of the pages shrink, the words stay words.',
  medium: '120 dpi: the pictures of the pages shrink, the words stay words.',
  high: '180 dpi: the pictures of the pages shrink, the words stay words.',
};

/** The preset of an id; the one that changes nothing for an unknown id. */
export function compressionPreset(id: CompressionId): CompressionPreset {
  return COMPRESSION_PRESETS.find((preset) => preset.id === id) ?? COMPRESSION_PRESETS[0]!;
}

/** Whether the preset writes the pages as pictures. */
export function compresses(preset: CompressionPreset | null | undefined): boolean {
  return Boolean(preset && preset.dpi > 0);
}

/** Whether the preset writes the pages themselves as pictures. */
export function writesPictures(preset: CompressionPreset | null | undefined): boolean {
  return compresses(preset) && preset!.mode !== 'images';
}

/** Whether the preset shrinks the pictures the pages carry and keeps the words. */
export function shrinksImages(preset: CompressionPreset | null | undefined): boolean {
  return compresses(preset) && preset!.mode === 'images';
}

/** The preset at a mode of its own; the rest of it stays as it is. */
export function withMode(preset: CompressionPreset, mode: CompressionMode): CompressionPreset {
  return { ...preset, mode };
}

/** The sentence the panel shows for a preset, in the mode the preset runs at. */
export function hintOf(preset: CompressionPreset): string {
  if (!compresses(preset) || preset.mode !== 'images') return preset.hint;
  return IMAGES_HINTS[preset.id] ?? preset.hint;
}
