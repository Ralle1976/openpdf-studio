import { describe, expect, it } from 'vitest';

import { buildZipArchive, sanitizeZipEntryName } from '../../src/core/zipStore';

/** Reads entry names from the local file headers of a STORE ZIP buffer. */
function zipEntryNames(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const decoder = new TextDecoder();
  const names: string[] = [];
  let offset = 0;
  while (offset + 30 <= zip.byteLength && view.getUint32(offset, true) === 0x04034b50) {
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const dataLen = view.getUint32(offset + 18, true);
    names.push(decoder.decode(zip.subarray(offset + 30, offset + 30 + nameLen)));
    offset += 30 + nameLen + extraLen + dataLen;
  }
  return names;
}

describe('Issue #55: buildZipArchive entry name sanitization (zip slip defense)', () => {
  it('strips .. traversal segments, backslashes, drive letters, and control characters', () => {
    expect(sanitizeZipEntryName('../../escape-001-150dpi.png')).toBe('escape-001-150dpi.png');
    expect(sanitizeZipEntryName('..\\..\\evil\\out.png')).toBe('evil/out.png');
    expect(sanitizeZipEntryName('C:\\Windows\\..\\secret.png')).toBe('Windows/secret.png');
    expect(sanitizeZipEntryName('/C:/Windows/secret.png')).toBe('Windows/secret.png');
    expect(sanitizeZipEntryName('C:C:/escape.png')).toBe('escape.png');
    expect(sanitizeZipEntryName('C:../escape.png')).toBe('escape.png');
    expect(sanitizeZipEntryName('/etc/passwd')).toBe('etc/passwd');
    expect(sanitizeZipEntryName('a\u0000b\nc.png')).toBe('abc.png');
    expect(sanitizeZipEntryName('../../../')).toBe('file.bin');
  });

  it('writes only traversal-free entry names into the ZIP archive', () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const zip = buildZipArchive([
      { name: '../../escape-001-150dpi.png', bytes },
      { name: 'D:\\sub\\..\\page-002.png', bytes },
      { name: 'normal-003.png', bytes },
    ]);
    const names = zipEntryNames(zip);
    expect(names).toEqual(['escape-001-150dpi.png', 'sub/page-002.png', 'normal-003.png']);
    for (const name of names) {
      expect(name).not.toContain('..');
      expect(name).not.toContain('\\');
      expect(name).not.toMatch(/^[A-Za-z]:/);
      expect(name.startsWith('/')).toBe(false);
    }
  });
});
