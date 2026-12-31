import { describe, expect, it } from 'vitest';

import {
  cleanPaperBackground,
  computeStrokeWidths,
  createEmptyVault,
  cropRgbaBuffer,
  deleteSignature,
  findInkBoundingBox,
  getDefaultSignature,
  parseSignatureVault,
  renameSignature,
  serializeSignatureVault,
  setDefaultSignature,
  SIGNATURE_VAULT_CAP,
  strokesToSvgPath,
  trimStrokesBoundingBox,
  upsertSignature,
} from '../../src/core/signatureVault';

function makeRgbaCanvas(
  width: number,
  height: number,
  fill: [number, number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    buf[i * 4] = fill[0];
    buf[i * 4 + 1] = fill[1];
    buf[i * 4 + 2] = fill[2];
    buf[i * 4 + 3] = fill[3];
  }
  return buf;
}

function setPixel(
  buf: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  rgba: [number, number, number, number],
): void {
  const idx = (y * width + x) * 4;
  buf[idx] = rgba[0];
  buf[idx + 1] = rgba[1];
  buf[idx + 2] = rgba[2];
  buf[idx + 3] = rgba[3];
}

describe('signatureVault Bézier & stroke geometry', () => {
  it('generates smooth quadratic Bézier SVG paths from normalized strokes', () => {
    expect(strokesToSvgPath([])).toBe('');

    const dot = strokesToSvgPath([[{ x: 0.5, y: 0.5 }]], 100, 50);
    expect(dot).toContain('M 50.00 25.00');

    const curve = strokesToSvgPath(
      [
        [
          { x: 0.1, y: 0.2 },
          { x: 0.3, y: 0.8 },
          { x: 0.6, y: 0.4 },
          { x: 0.9, y: 0.6 },
        ],
      ],
      520,
      180,
    );
    expect(curve).toMatch(/^M 52\.00 36\.00 Q 156\.00 144\.00 234\.00 108\.00 Q /);
    expect(curve).toContain('L 468.00 108.00');
  });

  it('modulates stroke widths by pointer pressure and velocity', () => {
    const pressureWidths = computeStrokeWidths(
      [
        { x: 0.1, y: 0.5, pressure: 0.1 },
        { x: 0.2, y: 0.5, pressure: 0.95 },
      ],
      2.4,
    );
    expect(pressureWidths).toHaveLength(2);
    expect(pressureWidths[1]!).toBeGreaterThan(pressureWidths[0]!);

    const slowWidths = computeStrokeWidths(
      [
        { x: 0.1, y: 0.5, t: 0 },
        { x: 0.11, y: 0.5, t: 100 },
      ],
      2.4,
    );
    const fastWidths = computeStrokeWidths(
      [
        { x: 0.1, y: 0.5, t: 0 },
        { x: 0.9, y: 0.5, t: 8 },
      ],
      2.4,
    );
    expect(slowWidths[1]!).toBeGreaterThan(fastWidths[1]!);
  });

  it('computes tight ink bounding box and aspect ratio for drawn strokes', () => {
    const result = trimStrokesBoundingBox(
      [
        [
          { x: 0.2, y: 0.25 },
          { x: 0.8, y: 0.75 },
        ],
      ],
      0,
    );
    expect(result.bounds.x).toBeCloseTo(0.2, 5);
    expect(result.bounds.y).toBeCloseTo(0.25, 5);
    expect(result.bounds.width).toBeCloseTo(0.6, 5);
    expect(result.bounds.height).toBeCloseTo(0.5, 5);
    expect(result.strokes[0]![0]).toEqual({ x: 0, y: 0 });
    expect(result.strokes[0]![1]).toEqual({ x: 1, y: 1 });
    expect(result.aspectRatio).toBeGreaterThan(3);
  });
});

describe('paper-background alpha cleanup and trim bounding box', () => {
  it('converts gray/off-white scanner paper to alpha=0 and trims tightly to black ink', () => {
    // 20x12 scanner gray paper (#dcdedc) with black ink block at x=6..13, y=4..7
    const buf = makeRgbaCanvas(20, 12, [220, 222, 220, 255]);
    for (let y = 4; y <= 7; y += 1) {
      for (let x = 6; x <= 13; x += 1) {
        setPixel(buf, 20, x, y, [18, 22, 28, 255]);
      }
    }

    const cleaned = cleanPaperBackground(buf, 20, 12, { trimPadding: 1 });
    expect(cleaned.trimBox).toEqual({ x: 5, y: 3, width: 10, height: 6 });
    expect(cleaned.width).toBe(10);
    expect(cleaned.height).toBe(6);
    expect(cleaned.removedRatio).toBeGreaterThan(0.75);

    // Padding pixel at (0,0) of cropped buffer was paper -> alpha 0
    expect(cleaned.data[3]).toBe(0);
    // Ink pixel inside cropped buffer (offset 1,1) -> opaque dark ink
    const inkIdx = (1 * cleaned.width + 1) * 4;
    expect(cleaned.data[inkIdx + 3]).toBe(255);
    expect(cleaned.data[inkIdx]).toBeLessThan(30);
  });

  it('preserves colored blue ballpoint ink while removing white paper', () => {
    const buf = makeRgbaCanvas(12, 10, [246, 246, 244, 255]);
    // Blue pen stroke at (4,4)..(7,5) with medium-high luminance but high chroma
    for (let y = 4; y <= 5; y += 1) {
      for (let x = 4; x <= 7; x += 1) {
        setPixel(buf, 12, x, y, [35, 90, 210, 255]);
      }
    }

    const cleaned = cleanPaperBackground(buf, 12, 10, { trimPadding: 0 });
    expect(cleaned.trimBox).toEqual({ x: 4, y: 4, width: 4, height: 2 });
    expect(cleaned.data[3]).toBeGreaterThan(220);
    expect(cleaned.data[2]).toBeGreaterThan(cleaned.data[0]!);
  });

  it('supports optional tintHex recoloring and returns null trimBox on blank paper', () => {
    const blank = makeRgbaCanvas(10, 10, [250, 250, 250, 255]);
    const blankResult = cleanPaperBackground(blank, 10, 10);
    expect(blankResult.trimBox).toBeNull();
    expect(blankResult.width).toBe(0);

    const ink = makeRgbaCanvas(10, 10, [255, 255, 255, 255]);
    setPixel(ink, 10, 5, 5, [30, 30, 30, 255]);
    const tinted = cleanPaperBackground(ink, 10, 10, { trimPadding: 0, tintHex: '#1a3e7a' });
    expect(tinted.trimBox).toEqual({ x: 5, y: 5, width: 1, height: 1 });
    expect(tinted.data[0]).toBe(0x1a);
    expect(tinted.data[1]).toBe(0x3e);
    expect(tinted.data[2]).toBe(0x7a);
  });

  it('findInkBoundingBox and cropRgbaBuffer handle arbitrary padding bounds', () => {
    const buf = makeRgbaCanvas(6, 6, [0, 0, 0, 0]);
    setPixel(buf, 6, 0, 0, [0, 0, 0, 255]);
    setPixel(buf, 6, 3, 2, [0, 0, 0, 200]);

    const box = findInkBoundingBox(buf, 6, 6, 8, 2);
    expect(box).toEqual({ x: 0, y: 0, width: 6, height: 5 });
    const cropped = cropRgbaBuffer(buf, 6, box!);
    expect(cropped.length).toBe(6 * 5 * 4);
  });
});

describe('signatureVault persistence, migration, and cap rules', () => {
  it('guards against corrupt JSON and migrates legacy array payloads', () => {
    expect(parseSignatureVault(null)).toEqual(createEmptyVault());
    expect(parseSignatureVault('{corrupt')).toEqual(createEmptyVault());
    expect(parseSignatureVault('{"version":1,"items":"bad"}')).toEqual(createEmptyVault());

    const legacyPayload = JSON.stringify([
      {
        id: 'legacy-1',
        name: 'Alice',
        text: 'Alice',
        isDefault: true,
      },
      {
        id: 'legacy-2',
        name: 'Alice Alt',
        text: 'Alice Alt',
        isDefault: true,
      },
      {
        id: 'invalid-empty',
        strokes: [],
        text: '',
      },
    ]);

    const migrated = parseSignatureVault(legacyPayload);
    expect(migrated.items).toHaveLength(2);
    expect(migrated.items[0]!.kind).toBe('signature');
    expect(migrated.items[0]!.mode).toBe('type');
    expect(migrated.items[0]!.isDefault).toBe(true);
    // Duplicate default in same kind is cleared during normalization
    expect(migrated.items[1]!.isDefault).toBe(false);
  });

  it('supports save, rename, independent kind defaults, and delete promotion', () => {
    let vault = createEmptyVault();

    const s1 = upsertSignature(
      vault,
      { name: 'Full Name', kind: 'signature', mode: 'type', text: 'Ada Lovelace' },
      100,
    );
    vault = s1.vault;
    expect(s1.saved.isDefault).toBe(true);

    const i1 = upsertSignature(
      vault,
      { name: 'Init', kind: 'initials', mode: 'type', text: 'A.L.' },
      200,
    );
    vault = i1.vault;
    // Initials default is independent of signature default
    expect(getDefaultSignature(vault, 'signature')?.id).toBe(s1.saved.id);
    expect(getDefaultSignature(vault, 'initials')?.id).toBe(i1.saved.id);

    const s2 = upsertSignature(
      vault,
      {
        name: 'Drawn Sig',
        kind: 'signature',
        mode: 'draw',
        strokes: [[{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }]],
        isDefault: true,
      },
      300,
    );
    vault = s2.vault;
    expect(getDefaultSignature(vault, 'signature')?.id).toBe(s2.saved.id);
    expect(vault.items.find((x) => x.id === s1.saved.id)?.isDefault).toBe(false);

    vault = renameSignature(vault, s1.saved.id, 'Formal Signature', 350);
    expect(vault.items.find((x) => x.id === s1.saved.id)?.name).toBe('Formal Signature');
    // Blank rename is ignored
    vault = renameSignature(vault, s1.saved.id, '   ', 360);
    expect(vault.items.find((x) => x.id === s1.saved.id)?.name).toBe('Formal Signature');

    // Deleting current default promotes remaining item of the same kind
    vault = deleteSignature(vault, s2.saved.id);
    expect(getDefaultSignature(vault, 'signature')?.id).toBe(s1.saved.id);

    vault = setDefaultSignature(vault, i1.saved.id, 400);
    const roundtrip = parseSignatureVault(serializeSignatureVault(vault));
    expect(roundtrip.items).toHaveLength(2);
  });

  it('enforces SIGNATURE_VAULT_CAP while keeping default signatures safe', () => {
    let vault = createEmptyVault();
    for (let i = 0; i < SIGNATURE_VAULT_CAP + 5; i += 1) {
      vault = upsertSignature(
        vault,
        {
          id: `sig-${i}`,
          name: `Sig ${i}`,
          kind: 'signature',
          mode: 'type',
          text: `Signer ${i}`,
          isDefault: i === 0,
        },
        1000 + i,
      ).vault;
    }

    expect(vault.items).toHaveLength(SIGNATURE_VAULT_CAP);
    expect(vault.items.some((item) => item.id === 'sig-0' && item.isDefault)).toBe(true);
  });

  it('rejects SVG data URLs, control characters, and oversized imageDataUrl or svgPath payloads', () => {
    const { MAX_IMAGE_DATA_URL_LENGTH, MAX_SVG_PATH_LENGTH } = {
      MAX_IMAGE_DATA_URL_LENGTH: 5_000_000,
      MAX_SVG_PATH_LENGTH: 500_000,
    };

    const parsed = parseSignatureVault(
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'svg-xss',
            name: 'SVG XSS',
            kind: 'signature',
            mode: 'image',
            strokes: [],
            text: '',
            imageDataUrl: 'data:image/svg+xml,<svg onload=alert(1)>',
          },
          {
            id: 'ctrl-img',
            name: 'Ctrl Char Image',
            kind: 'signature',
            mode: 'image',
            strokes: [],
            text: '',
            imageDataUrl: 'data:image/png;base64,AAA\nBBB',
          },
          {
            id: 'huge-img',
            name: 'Huge Image',
            kind: 'signature',
            mode: 'image',
            strokes: [],
            text: '',
            imageDataUrl: `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`,
          },
          {
            id: 'huge-svg-path',
            name: 'Huge SVG Path',
            kind: 'signature',
            mode: 'type',
            strokes: [],
            text: 'Alice',
            svgPath: `M 0 0 ${'L 1 1 '.repeat(Math.ceil(MAX_SVG_PATH_LENGTH / 6))}`,
          },
          {
            id: 'valid-png',
            name: 'Valid PNG',
            kind: 'signature',
            mode: 'image',
            strokes: [],
            text: '',
            imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          },
        ],
      }),
    );

    expect(parsed.items.map((item) => item.id)).toEqual(['huge-svg-path', 'valid-png']);
    expect(parsed.items[0]?.svgPath).toBeUndefined();
    expect(parsed.items[1]?.imageDataUrl).toBe('data:image/png;base64,iVBORw0KGgo=');

    const upserted = upsertSignature(createEmptyVault(), {
      id: 'upsert-svg',
      name: 'SVG Upload',
      kind: 'signature',
      mode: 'image',
      imageDataUrl: 'data:image/svg+xml;utf8,<svg onload=alert(1)/>',
      svgPath: 'M 0 0\u0000L 10 10',
    });
    expect(upserted.saved.imageDataUrl).toBeUndefined();
    expect(upserted.saved.svgPath).toBeUndefined();
    expect(upserted.vault.items).toEqual([]);
  });

  it('Issue #109: does not insert an empty zombie item or demote an existing default when rejecting invalid imageDataUrl', () => {
    const initial = upsertSignature(
      createEmptyVault(),
      {
        id: 'valid-1',
        name: 'Primary',
        kind: 'signature',
        mode: 'type',
        text: 'Ada Lovelace',
        isDefault: true,
      },
      100,
    );
    expect(initial.vault.items).toHaveLength(1);
    expect(getDefaultSignature(initial.vault, 'signature')?.id).toBe('valid-1');

    const rejected = upsertSignature(
      initial.vault,
      {
        id: 'bad-svg',
        name: 'Bad SVG',
        kind: 'signature',
        mode: 'image',
        imageDataUrl: 'data:image/svg+xml,<svg onload=alert(1)>',
        isDefault: true,
      },
      200,
    );

    expect(rejected.vault).toBe(initial.vault);
    expect(rejected.vault.items.some((item) => item.id === 'bad-svg')).toBe(false);
    expect(rejected.vault.items).toHaveLength(1);
    expect(rejected.vault.items[0]?.isDefault).toBe(true);
    expect(rejected.saved.isDefault).toBe(false);

    const roundtrip = parseSignatureVault(serializeSignatureVault(rejected.vault));
    expect(roundtrip.items).toHaveLength(1);
    expect(getDefaultSignature(roundtrip, 'signature')?.id).toBe('valid-1');
  });

  it('Issue #109: enforces inkColor, strokeWidth, fontPreset, strokes, and text bounds in both upsertSignature and parseSignatureVault', () => {
    const manyStrokes = Array.from({ length: 1_500 }, () => [
      { x: 0.1, y: 0.2 },
      { x: 0.8, y: 0.8 },
    ]);
    const oversizedText = 'A'.repeat(100_000);

    const upserted = upsertSignature(
      createEmptyVault(),
      {
        id: 'bounded-1',
        name: 'Bounded',
        kind: 'signature',
        mode: 'draw',
        inkColor: 'red; background-image: url(https://evil.example/leak)',
        strokeWidth: -999,
        fontPreset: 'evil-font' as unknown as 'classic-script',
        aspectRatio: Number.NaN,
        strokes: manyStrokes,
        text: oversizedText,
      },
      500,
    );

    expect(upserted.saved.inkColor).toBe('#14171d');
    expect(upserted.saved.strokeWidth).toBeUndefined();
    expect(upserted.saved.fontPreset).toBeUndefined();
    expect(upserted.saved.aspectRatio).toBe(3);
    expect(upserted.saved.strokes.length).toBe(1_000);
    expect(upserted.saved.text.length).toBe(65_536);

    const parsed = parseSignatureVault(
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'bounded-2',
            name: 'Parsed Bounded',
            kind: 'signature',
            mode: 'draw',
            inkColor: 'red; background-image: url(https://evil.example/leak)',
            strokeWidth: -999,
            fontPreset: 'evil-font',
            strokes: manyStrokes,
            text: oversizedText,
          },
        ],
      }),
    );

    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]!.inkColor).toBe('#14171d');
    expect(parsed.items[0]!.strokeWidth).toBeUndefined();
    expect(parsed.items[0]!.fontPreset).toBeUndefined();
    expect(parsed.items[0]!.strokes.length).toBe(1_000);
    expect(parsed.items[0]!.text.length).toBe(65_536);
  });
});
