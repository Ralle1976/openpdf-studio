import { describe, expect, it } from 'vitest';
import { formatBytes } from '../../src/core/format';

describe('formatBytes', () => {
  it('shows zero bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
  });

  it('shows byte counts below one kilobyte as whole numbers', () => {
    expect(formatBytes(1)).toBe('1 B');
    expect(formatBytes(999)).toBe('999 B');
  });

  it('shows one decimal for kilobytes', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('shows one decimal for megabytes', () => {
    expect(formatBytes(1048576)).toBe('1.0 MB');
    expect(formatBytes(2500000)).toBe('2.5 MB');
  });

  it('shows one decimal for gigabytes', () => {
    expect(formatBytes(3_400_000_000)).toBe('3.4 GB');
  });

  it('keeps the sign of a negative size', () => {
    expect(formatBytes(-2048)).toBe('-2.0 KB');
  });

  it('falls back to zero for a size that is not a number', () => {
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });
});
