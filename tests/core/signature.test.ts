import { describe, expect, it } from 'vitest';
import {
  chainOf,
  digestOf,
  outsideOf,
  sealingOf,
  schemeOf,
  spansOf,
  standingOf,
  timeOf,
  validityAt,
} from '../../src/core/signature';
import type { CertificateName, Span } from '../../src/core/signature';

const named = (label: string, issuer = label): CertificateName => ({
  subject: new TextEncoder().encode(label),
  issuer: new TextEncoder().encode(issuer),
  label,
  issuerLabel: issuer,
});

describe('the standing of a certificate among the certificates of a signature', () => {
  it('AT-A03 says self-signed where the certificate is its own issuer', () => {
    expect(standingOf([named('Harbour Root')], 0)).toEqual({ kind: 'self-signed' });
  });

  it('AT-A03 names a chain of two certificates from the signer up', () => {
    const chain = standingOf([named('Ada Lovelace', 'Harbour Root'), named('Harbour Root')], 0);
    expect(chain).toEqual({ kind: 'chain', path: ['Ada Lovelace', 'Harbour Root'], missing: null });
  });

  it('AT-A03 says which issuer is not among the certificates, without reading the chain as verified', () => {
    expect(standingOf([named('Ada Lovelace', 'Harbour Root')], 0)).toEqual({
      kind: 'chain',
      path: ['Ada Lovelace'],
      missing: 'Harbour Root',
    });
    // A chain that issues itself in a circle ends at the member it cannot leave.
    const circle = [named('Left', 'Right'), named('Right', 'Left')];
    expect(chainOf(circle, 0)).toEqual({ members: [0, 1], missing: 'Left' });
  });

  it('AT-A03 never calls a signer trusted', () => {
    const standings = [
      standingOf([named('Harbour Root')], 0),
      standingOf([named('Ada Lovelace', 'Harbour Root'), named('Harbour Root')], 0),
      standingOf([named('Ada Lovelace', 'Harbour Root')], 0),
    ];
    expect(JSON.stringify(standings)).not.toMatch(/trust/i);
    expect(standings.map((standing) => standing.kind)).toEqual(['self-signed', 'chain', 'chain']);
  });

  it('AT-A03 compares the certificates by their bytes, not by the text of their names', () => {
    const root = named('Harbour Root');
    // The text reads the same; the bytes name another certificate.
    const other = { ...root, subject: new TextEncoder().encode('Harbour Root ') };
    expect(standingOf([named('Ada Lovelace', 'Harbour Root'), other], 0)).toEqual({
      kind: 'chain',
      path: ['Ada Lovelace'],
      missing: 'Harbour Root',
    });
  });
});

describe('the byte range of a signature', () => {
  it('gives the parts sorted and merged, and null where the range is not one', () => {
    expect(spansOf([20, 30, 0, 10], 60)).toEqual([
      { start: 0, length: 10 },
      { start: 20, length: 30 },
    ]);
    expect(spansOf([0, 10, 10, 5], 60)).toEqual([{ start: 0, length: 15 }]);
    expect(spansOf([0, 10, 20], 60)).toBeNull();
    expect(spansOf([0, 61], 60)).toBeNull();
    expect(spansOf([0, -1], 60)).toBeNull();
    expect(spansOf([0, 10.5], 60)).toBeNull();
    expect(spansOf([], 60)).toBeNull();
  });

  it('leaves the hole between the first two parts out of the bytes outside the range', () => {
    const outside = outsideOf(
      [
        { start: 0, length: 10 },
        { start: 20, length: 30 },
      ],
      60,
    );
    expect(outside).toEqual([{ start: 50, length: 10 }]);
  });

  it('names the first later signature that holds and covers the bytes outside the range', () => {
    const whole: Span[] = [
      { start: 0, length: 10 },
      { start: 20, length: 40 },
    ];
    const appended: Span[] = [{ start: 50, length: 10 }];
    // The place of the later signature lies among the appended bytes: it seals them all the same.
    expect(sealingOf([{ spans: whole, holds: true }], appended)).toBe(0);
    expect(sealingOf([{ spans: whole, holds: false }, { spans: whole, holds: true }], appended)).toBe(1);
    expect(sealingOf([{ spans: whole, holds: false }], appended)).toBeNull();
    expect(sealingOf([{ spans: whole, holds: true }], [])).toBeNull();
  });
});

describe('the digests and schemes a signature names', () => {
  it('knows the digests and marks the weak ones', () => {
    expect(digestOf('2.16.840.1.101.3.4.2.1')).toEqual({ name: 'SHA-256', algorithm: 'SHA-256', weak: false });
    expect(digestOf('1.3.14.3.2.26')).toEqual({ name: 'SHA-1', algorithm: 'SHA-1', weak: true });
    expect(digestOf('1.2.840.113549.1.1.4')).toEqual({ name: 'MD5', algorithm: null, weak: true });
    expect(digestOf('1.2.3.4.5')).toBeNull();
    expect(digestOf(null)).toBeNull();
  });

  it('reads the digest beside an RSA signature, and refuses what it does not know', () => {
    expect(schemeOf('1.2.840.113549.1.1.1', '2.16.840.1.101.3.4.2.3')).toEqual({ kind: 'RSA-PKCS1-v1_5', hash: 'SHA-512' });
    expect(schemeOf('1.2.840.113549.1.1.1', '1.2.840.113549.1.1.4')).toEqual({ kind: 'unsupported' });
    expect(schemeOf('1.2.840.10045.4.3.2', null)).toEqual({ kind: 'ECDSA', hash: 'SHA-256' });
    expect(schemeOf('1.2.3.4.5', null)).toEqual({ kind: 'unsupported' });
    expect(schemeOf(null, null)).toEqual({ kind: 'unsupported' });
  });

  it('reads the time of a certificate and says where it stands', () => {
    expect(timeOf('2025-01-01 00:00:00')).toBe(Date.UTC(2025, 0, 1));
    expect(timeOf('yesterday')).toBeNull();
    const inTime = Date.UTC(2026, 5, 15);
    expect(validityAt('2025-01-01 00:00:00', '2035-01-01 00:00:00', inTime)).toBe('in time');
    expect(validityAt('2025-01-01 00:00:00', '2026-01-01 00:00:00', inTime)).toBe('expired');
    expect(validityAt('2027-01-01 00:00:00', '2035-01-01 00:00:00', inTime)).toBe('not yet valid');
    expect(validityAt(null, '2035-01-01 00:00:00', inTime)).toBe('unknown');
  });
});
