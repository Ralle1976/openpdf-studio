/**
 * What the inspection of a signature says — and what it does not say (§11.5).
 *
 * The statuses here are a closed set of words, and none of them is "trusted":
 * the inspection compares bytes and verifies signatures with the keys the file
 * carries. Whether a signer is worth trusting is left to the user — the
 * workbench asks no trust list and no revocation list (§8).
 *
 * This module is pure: no React, no DOM, no engine of the browser.
 */

/** The outcome of a check: it holds, it fails, or it was not made. */
export type Check = 'holds' | 'fails' | 'not checked';

/** Why a check was not made. */
export type Unchecked =
  | 'no webcrypto'
  | 'no byte range'
  | 'byte range outside the file'
  | 'unreadable'
  | 'reference digests'
  | 'digest unknown'
  | 'digest not offered'
  | 'digest weak'
  | 'no certificate'
  | 'other content'
  | 'unsupported signature kind'
  | 'unsupported algorithm'
  | 'signature does not hold'
  | 'key or curve unsupported';

export interface Outcome {
  readonly check: Check;
  readonly why?: Unchecked;
}

/** The outcome of a check that was not made, with its reason. */
export const notChecked = (why: Unchecked): Outcome => ({ check: 'not checked', why });

export const HOLDS: Outcome = Object.freeze({ check: 'holds' });
export const FAILS: Outcome = Object.freeze({ check: 'fails' });

/**
 * What a digest among signed data says once the signature over that data is
 * known: a digest that matches proves the bytes only where the signature
 * holds. A digest that differs is broken come what may, and a check that was
 * not made keeps its reason.
 */
export function attestedDigest(digest: Outcome, signature: Outcome): Outcome {
  if (digest.check !== 'holds' || signature.check === 'holds') return digest;
  return signature.check === 'fails' ? notChecked('signature does not hold') : signature;
}

/** A digest the signatures name, by its object identifier. */
export interface Digest {
  readonly name: string;
  /** What WebCrypto names the digest; null where the inspection refuses it. */
  readonly algorithm: string | null;
  readonly weak: boolean;
}

const DIGESTS: Readonly<Record<string, Digest>> = {
  '2.16.840.1.101.3.4.2.1': { name: 'SHA-256', algorithm: 'SHA-256', weak: false },
  '2.16.840.1.101.3.4.2.2': { name: 'SHA-384', algorithm: 'SHA-384', weak: false },
  '2.16.840.1.101.3.4.2.3': { name: 'SHA-512', algorithm: 'SHA-512', weak: false },
  '2.16.840.1.101.3.4.2.4': { name: 'SHA-224', algorithm: 'SHA-224', weak: false },
  '1.3.14.3.2.26': { name: 'SHA-1', algorithm: 'SHA-1', weak: true },
  '1.2.840.113549.1.1.4': { name: 'MD5', algorithm: null, weak: true },
};

/** The digest an object identifier names; null where the inspection does not know it. */
export function digestOf(oid: string | null): Digest | null {
  return oid !== null && Object.hasOwn(DIGESTS, oid) ? (DIGESTS[oid] ?? null) : null;
}

/** How a signature is made: an RSA or an ECDSA signature over a digest, or one the inspection does not verify. */
export type Scheme =
  | { readonly kind: 'RSA-PKCS1-v1_5' | 'ECDSA'; readonly hash: string }
  | { readonly kind: 'unsupported' };

const UNSUPPORTED: Scheme = Object.freeze({ kind: 'unsupported' }) as Scheme;

const SCHEMES: Readonly<Record<string, { kind: 'RSA-PKCS1-v1_5' | 'ECDSA'; hash: string }>> = {
  '1.2.840.113549.1.1.5': { kind: 'RSA-PKCS1-v1_5', hash: 'SHA-1' },
  '1.2.840.113549.1.1.11': { kind: 'RSA-PKCS1-v1_5', hash: 'SHA-256' },
  '1.2.840.113549.1.1.12': { kind: 'RSA-PKCS1-v1_5', hash: 'SHA-384' },
  '1.2.840.113549.1.1.13': { kind: 'RSA-PKCS1-v1_5', hash: 'SHA-512' },
  '1.2.840.113549.1.1.14': { kind: 'RSA-PKCS1-v1_5', hash: 'SHA-224' },
  '1.2.840.10045.4.1': { kind: 'ECDSA', hash: 'SHA-1' },
  '1.2.840.10045.4.3.2': { kind: 'ECDSA', hash: 'SHA-256' },
  '1.2.840.10045.4.3.3': { kind: 'ECDSA', hash: 'SHA-384' },
  '1.2.840.10045.4.3.4': { kind: 'ECDSA', hash: 'SHA-512' },
};

/**
 * The scheme of a signature. `rsaEncryption` names no digest of its own: the
 * digest is the one the signer names beside it.
 */
export function schemeOf(signatureOid: string | null, digestOid: string | null): Scheme {
  if (signatureOid === '1.2.840.113549.1.1.1') {
    const digest = digestOf(digestOid);
    return digest?.algorithm ? { kind: 'RSA-PKCS1-v1_5', hash: digest.name } : UNSUPPORTED;
  }
  return signatureOid !== null && Object.hasOwn(SCHEMES, signatureOid)
    ? (SCHEMES[signatureOid] ?? UNSUPPORTED)
    : UNSUPPORTED;
}

/** The name of a certificate, the way the inspection compares it. */
export interface CertificateName {
  /** The bytes of the subject and of the issuer, for the comparison. */
  readonly subject: Uint8Array;
  readonly issuer: Uint8Array;
  /** The subject as text. */
  readonly label: string;
  /** The issuer as text. */
  readonly issuerLabel: string;
}

/**
 * Where the certificate of a signer stands among the certificates the
 * signature carries: on its own, in a chain, or with an issuer that is not
 * among them. The chain names its members from the signer up.
 */
export type Standing =
  | { readonly kind: 'self-signed' }
  | {
      readonly kind: 'chain';
      readonly path: readonly string[];
      /** The issuer the chain names last and does not carry; null where the chain ends in a certificate that is its own issuer. */
      readonly missing: string | null;
    };

const MAX_HOPS = 8;

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

export interface Chain {
  /** The places of the certificates from the signer up. */
  readonly members: readonly number[];
  /** The issuer the chain names last and does not carry; null where the chain ends in a certificate that is its own issuer. */
  readonly missing: string | null;
}

/** The chain of a certificate among the certificates a signature carries, compared by their bytes. */
export function chainOf(certificates: readonly CertificateName[], signer: number): Chain {
  const members: number[] = [];
  const start = certificates[signer];
  if (!start) return { members, missing: null };
  let current = start;
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    members.push(certificates.indexOf(current));
    if (sameBytes(current.subject, current.issuer)) return { members, missing: null };
    const named = current;
    // A certificate that is already in the chain would walk in a circle.
    const issuer = certificates.find(
      (candidate) => !members.includes(certificates.indexOf(candidate)) && sameBytes(candidate.subject, named.issuer),
    );
    if (!issuer) return { members, missing: named.issuerLabel };
    current = issuer;
  }
  return { members, missing: current.issuerLabel };
}

/** The names of the members of a chain, from the signer up. */
export const chainNames = (certificates: readonly CertificateName[], chain: Chain): string[] =>
  chain.members.map((member) => certificates[member]?.label ?? '');

export function standingOf(certificates: readonly CertificateName[], signer: number): Standing {
  const chain = chainOf(certificates, signer);
  const path = chainNames(certificates, chain);
  if (chain.members.length === 1 && chain.missing === null) return { kind: 'self-signed' };
  return { kind: 'chain', path, missing: chain.missing };
}

/** A part of a file: where it starts and how long it is. */
export interface Span {
  readonly start: number;
  readonly length: number;
}

/**
 * The parts of a file a byte range names, sorted and without overlaps; null
 * where the range is not even, names a negative place or runs past the file.
 */
export function spansOf(byteRange: readonly number[], size: number): Span[] | null {
  if (byteRange.length === 0 || byteRange.length % 2 !== 0) return null;
  const spans: Span[] = [];
  for (let index = 0; index < byteRange.length; index += 2) {
    const start = byteRange[index]!;
    const length = byteRange[index + 1]!;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length)) return null;
    if (start < 0 || length < 0 || start + length > size) return null;
    spans.push({ start, length });
  }
  const sorted = spans.sort((left, right) => left.start - right.start);
  const merged: Span[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    // A span that touches or overlaps the one before it is one part.
    if (last && span.start <= last.start + last.length) {
      const reach = Math.max(last.start + last.length, span.start + span.length);
      merged[merged.length - 1] = { start: last.start, length: reach - last.start };
    } else merged.push(span);
  }
  return merged;
}

/**
 * The parts of the file that no span names and that the exempt place does
 * not cover.
 *
 * A byte range leaves out the place of the signature itself, since no
 * signature can seal its own bytes. That place is `exempt`: the `/Contents`
 * entry of the signature dictionary, found in the file where the slot is
 * inspected. Only those bytes are left out. A hole wider than the entry
 * leaves bytes outside, and a range that signs ten bytes at each end of the
 * file leaves a file outside.
 */
export function outsideOf(spans: readonly Span[], size: number, exempt: Span | null): Span[] {
  const gaps: Span[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) gaps.push({ start: at, length: span.start - at });
    at = span.start + span.length;
  }
  if (at < size) gaps.push({ start: at, length: size - at });
  if (!exempt) return gaps;
  const from = exempt.start;
  const to = exempt.start + exempt.length;
  return gaps.flatMap((gap) => {
    const end = gap.start + gap.length;
    const kept: Span[] = [];
    if (from > gap.start) kept.push({ start: gap.start, length: Math.min(from, end) - gap.start });
    if (to < end) kept.push({ start: Math.max(to, gap.start), length: end - Math.max(to, gap.start) });
    return kept;
  });
}

/** A signature that could seal the bytes a second signature leaves outside its range. */
export interface Sealing {
  readonly spans: readonly Span[];
  /** The place the signature leaves out for itself: its `/Contents` entry. */
  readonly exempt: Span | null;
  /** Whether the bytes the signature names are intact and its signature holds. */
  readonly holds: boolean;
}

/**
 * Whether the signature names every byte of the parts. The place it leaves
 * out for itself counts as covered: no signature can seal itself. A part may
 * lie across a span and that place, so the bytes are walked from its start.
 */
function coversAll(sealing: Sealing, parts: readonly Span[]): boolean {
  const whole: Span[] = [...sealing.spans];
  if (sealing.exempt) whole.push(sealing.exempt);
  whole.sort((left, right) => left.start - right.start);
  return parts.every((part) => {
    const end = part.start + part.length;
    let at = part.start;
    for (const span of whole) {
      if (span.start > at) break;
      at = Math.max(at, span.start + span.length);
      if (at >= end) return true;
    }
    return false;
  });
}

/**
 * The first of the later signatures that seals every part a signature leaves
 * outside its range, or null where none does.
 */
export function sealingOf(later: readonly Sealing[], outside: readonly Span[]): number | null {
  if (outside.length === 0) return null;
  const found = later.findIndex((candidate) => candidate.holds && coversAll(candidate, outside));
  return found < 0 ? null : found;
}

/** Whether a certificate stands in its validity at a time; unknown where the time does not read. */
export function validityAt(
  notBefore: string | null,
  notAfter: string | null,
  now: number,
): 'in time' | 'expired' | 'not yet valid' | 'unknown' {
  const before = timeOf(notBefore);
  const after = timeOf(notAfter);
  if (before === null || after === null) return 'unknown';
  if (now < before) return 'not yet valid';
  return now > after ? 'expired' : 'in time';
}

/** The moment of a time as the reader gives it (`YYYY-MM-DD HH:MM:SS`, UTC); null where it does not read. */
export function timeOf(text: string | null): number | null {
  const match = text === null ? null : /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]));
  return Number.isNaN(time) ? null : time;
}
