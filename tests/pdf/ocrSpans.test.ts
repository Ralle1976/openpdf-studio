import { describe, expect, it } from 'vitest';

import { searchDocument, searchPage } from '../../src/core/search';
import { spansOfWords } from '../../src/pdf/ocr/spans';

const words = [
  { text: 'hello', confidence: 95, left: 10, top: 20, width: 20, height: 10 },
  { text: 'world', confidence: 95, left: 35, top: 20, width: 20, height: 10 },
];

describe('the scan-search seam', () => {
  it('PL-S01 feeds multi-word OCR output to the existing search unchanged', () => {
    const spans = spansOfWords(words, 1, { x: 0, y: 0, width: 200, height: 300 });

    expect(searchPage(spans, 'hello world')).toHaveLength(1);
    expect(searchDocument([spans], 'hello world')).toHaveLength(1);
  });

  it('PL-S01 converts crop-relative top-down pixels into rotated PDF user space', () => {
    const [span] = spansOfWords(
      [words[0]!],
      1,
      { x: 0, y: 0, width: 200, height: 300 },
      90,
      { x: 0, y: 0 },
    );

    expect(span).toMatchObject({ x: 20, y: 10, width: 10, height: 20 });
  });
});
