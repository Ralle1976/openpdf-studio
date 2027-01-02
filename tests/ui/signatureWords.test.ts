import { describe, expect, it } from 'vitest';

import { wordsFor } from '../../src/ui/words';
import {
  keyWords,
  outsideWords,
  reasonWords,
  standingWords,
  statusOf,
  statusWord,
  timeWords,
  validityWord,
} from '../../src/ui/signatureWords';

const en = wordsFor('en');

describe('the words of a status', () => {
  it('AT-A06 ends every check in one of three words', () => {
    expect(statusOf({ check: 'holds' })).toBe('intact');
    expect(statusOf({ check: 'fails' })).toBe('broken');
    expect(statusOf({ check: 'not checked', why: 'unreadable' })).toBe('unchecked');
    expect([statusWord(en, 'intact'), statusWord(en, 'broken'), statusWord(en, 'unchecked')]).toEqual([
      'Intact',
      'Broken',
      'Not checked',
    ]);
  });

  it('AT-A06 names why a check was not made, in English and in German', () => {
    const de = wordsFor('de');
    expect(reasonWords(en, { check: 'not checked', why: 'digest weak' })).toBe('The digest is too weak to be checked.');
    expect(reasonWords(de, { check: 'not checked', why: 'digest weak' })).toBe(
      'Das Hash-Verfahren ist zu schwach, um geprüft zu werden.',
    );
    // A check that was made has no reason to give.
    expect(reasonWords(en, { check: 'holds' })).toBeNull();
  });

  it('AT-A06 says of every reason a sentence in German', () => {
    const de = wordsFor('de');
    const reasons = [
      'no webcrypto',
      'no byte range',
      'byte range outside the file',
      'unreadable',
      'reference digests',
      'digest unknown',
      'digest not offered',
      'digest weak',
      'no certificate',
      'other content',
      'unsupported signature kind',
      'unsupported algorithm',
      'key or curve unsupported',
      'too many signatures',
    ] as const;
    for (const why of reasons) {
      const english = reasonWords(en, { check: 'not checked', why })!;
      const german = reasonWords(de, { check: 'not checked', why })!;
      expect(german, why).not.toBe(english);
    }
  });

  it('AT-A06 names where a certificate stands, and the bytes outside a byte range', () => {
    expect(standingWords(en, { kind: 'self-signed' })).toBe('Self-signed. No trust list is asked.');
    expect(
      standingWords(en, { kind: 'chain', path: ['A', 'B'], missing: null }),
    ).toBe('A chain of 2 certificates, ending in a certificate that is its own issuer.');
    expect(standingWords(en, { kind: 'chain', path: ['A', 'B'], missing: 'C' })).toBe(
      'A chain of 2 certificates. The issuer of its last one is not among them: C.',
    );
    expect(outsideWords(en, { bytes: 25, sealedBy: null })).toBe(
      '25 bytes outside the byte range, sealed by no later signature.',
    );
    expect(outsideWords(en, { bytes: 25, sealedBy: 'Signature2' })).toBe(
      '25 bytes outside the byte range, sealed by Signature2.',
    );
  });

  it('AT-A06 names the validity of a certificate and the key it carries', () => {
    expect(
      ['in time', 'expired', 'not yet valid', 'unknown'].map((validity) => validityWord(en, validity as 'in time')),
    ).toEqual(['In time', 'Expired', 'Not yet valid', 'Unknown']);
    expect(keyWords(en, { kind: 'RSA', bits: 2048, namedCurve: null, spki: null })).toBe('RSA, 2048 bits');
    expect(keyWords(en, { kind: 'EC', bits: null, namedCurve: 'P-256', spki: null })).toBe('EC, P-256');
    expect(keyWords(en, { kind: 'unsupported', bits: null, namedCurve: null, spki: null })).toBe('Key not supported');
  });

  it('AT-A06 shows a time as the page reads it, whatever the file wrote', () => {
    expect(timeWords(null)).toBeNull();
    expect(timeWords('2026-06-01 12:00:00')).toBe('2026-06-01 12:00 UTC');
    expect(timeWords('D:20260601120000Z')).toBe('2026-06-01 12:00 UTC');
    expect(timeWords("D:20260601120000+02'00'")).toBe('2026-06-01 12:00 +02:00');
    expect(timeWords('D:20260601120000')).toBe('2026-06-01 12:00');
    // A text that names no time stands as it is.
    expect(timeWords('soon')).toBe('soon');
  });
});
