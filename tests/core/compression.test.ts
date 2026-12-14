/**
 * The modes of the presets of compression: the modes the presets carry and
 * the helpers the panel and the export read.
 */
import { describe, expect, it } from 'vitest';

import {
  COMPRESSION_PRESETS,
  compressionPreset,
  hintOf,
  shrinksImages,
  withMode,
  writesPictures,
} from '../../src/core/compression';

describe('the presets carry the mode of pictures', () => {
  it('gives every preset the mode of pictures, never a default of images', () => {
    for (const preset of COMPRESSION_PRESETS) {
      expect(preset.mode).toBe('picture');
    }
  });

  it('changes only the mode when the mode is changed', () => {
    const preset = compressionPreset('medium');
    const images = withMode(preset, 'images');
    expect(images).toEqual({ ...preset, mode: 'images' });
    expect(images.id).toBe('medium');
  });

  it('keeps the mode when only the strength is changed', () => {
    const images = withMode(compressionPreset('medium'), 'images');
    const stronger = withMode(compressionPreset('high'), images.mode);
    expect(stronger.mode).toBe('images');
    expect(stronger.id).toBe('high');
  });
});

describe('the gates of the export read the mode', () => {
  it('counts nothing when there is no preset', () => {
    expect(writesPictures(null)).toBe(false);
    expect(shrinksImages(null)).toBe(false);
    expect(writesPictures(undefined)).toBe(false);
    expect(shrinksImages(undefined)).toBe(false);
  });

  it('counts the mode of pictures as the writing of pages', () => {
    const preset = compressionPreset('medium');
    expect(writesPictures(preset)).toBe(true);
    expect(shrinksImages(preset)).toBe(false);
  });

  it('counts the mode of images as the shrinking of pictures', () => {
    const preset = withMode(compressionPreset('medium'), 'images');
    expect(writesPictures(preset)).toBe(false);
    expect(shrinksImages(preset)).toBe(true);
  });
});

describe('the hint of the panel reads the mode', () => {
  it('speaks the hint of the preset when the pages become pictures', () => {
    expect(hintOf(compressionPreset('medium'))).toBe(
      '120 dpi: a good trade between the size of the file and the sharpness.',
    );
  });

  it('speaks the words of the pictures when they shrink', () => {
    expect(hintOf(withMode(compressionPreset('low'), 'images'))).toBe(
      '72 dpi: the pictures of the pages shrink, the words stay words.',
    );
    expect(hintOf(withMode(compressionPreset('high'), 'images'))).toBe(
      '180 dpi: the pictures of the pages shrink, the words stay words.',
    );
  });

  it('speaks the hint of off in either mode', () => {
    expect(hintOf(withMode(compressionPreset('off'), 'images'))).toBe(
      'The pages stay as they are: the text of the file stays text.',
    );
  });
});
