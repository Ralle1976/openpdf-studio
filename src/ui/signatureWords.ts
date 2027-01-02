/**
 * The words of the inspection of a signature (§11.5).
 *
 * A check ends in one of three words — intact, broken, not checked — and a
 * check that was not made names why. No word says "trusted": the inspection
 * compares bytes and verifies with the keys the file carries.
 *
 * This module is pure: no React, no DOM.
 */
import type { Outcome, Standing, Unchecked } from '../core/signature';
import type { CertificateView } from '../pdf/signatureInspect';
import type { PublicKey } from '../pdf/signatureVerify';
import { fillWords } from './words';
import type { Words } from './words';

export type Status = 'intact' | 'broken' | 'unchecked';

export const statusOf = (outcome: Outcome): Status =>
  outcome.check === 'holds' ? 'intact' : outcome.check === 'fails' ? 'broken' : 'unchecked';

export function statusWord(t: Words, status: Status): string {
  if (status === 'intact') return t('Intact');
  return status === 'broken' ? t('Broken') : t('Not checked');
}

const REASONS: Readonly<Record<Unchecked, string>> = {
  'no webcrypto': 'This browser offers no WebCrypto.',
  'no byte range': 'The signature names no byte range.',
  'byte range outside the file': 'The byte range runs outside the file.',
  unreadable: 'The signature cannot be read.',
  'reference digests': 'The signature names digests by reference, which are not checked.',
  'digest unknown': 'The digest is not known.',
  'digest not offered': 'This browser does not offer the digest.',
  'digest weak': 'The digest is too weak to be checked.',
  'no certificate': 'The signature carries no certificate of its signer.',
  'other content': 'The signature signs something other than the document.',
  'unsupported signature kind': 'This kind of signature is not checked.',
  'unsupported algorithm': 'The algorithm is not checked.',
  'signature does not hold': 'The digest matches, but the signature over it does not hold.',
  'key or curve unsupported': 'This browser does not support the key or its curve.',
  'too many signatures': 'The document carries more signatures than are checked.',
};

/** The sentence of why a check was not made; null where the check was made. */
export const reasonWords = (t: Words, outcome: Outcome): string | null =>
  outcome.why === undefined ? null : t(REASONS[outcome.why]);

/** Where the certificate of a signer stands among the certificates of the signature. */
export function standingWords(t: Words, standing: Standing): string {
  if (standing.kind === 'self-signed') return t('Self-signed. No trust list is asked.');
  const { path, missing } = standing;
  return missing === null
    ? fillWords(t, 'A chain of {n} certificates, ending in a certificate that is its own issuer.', {
        n: path.length,
      })
    : fillWords(t, 'A chain of {n} certificates. The issuer of its last one is not among them: {name}.', {
        n: path.length,
        name: missing,
      });
}

export function outsideWords(
  t: Words,
  outside: { readonly bytes: number; readonly sealedBy: string | null },
): string {
  return outside.sealedBy === null
    ? fillWords(t, '{n} bytes outside the byte range, sealed by no later signature.', {
        n: outside.bytes,
      })
    : fillWords(t, '{n} bytes outside the byte range, sealed by {name}.', {
        n: outside.bytes,
        name: outside.sealedBy,
      });
}

export function validityWord(t: Words, validity: CertificateView['validity']): string {
  switch (validity) {
    case 'in time':
      return t('In time');
    case 'expired':
      return t('Expired');
    case 'not yet valid':
      return t('Not yet valid');
    default:
      return t('Unknown');
  }
}

export function keyWords(t: Words, key: PublicKey): string {
  if (key.kind === 'RSA') return fillWords(t, 'RSA, {n} bits', { n: key.bits ?? 0 });
  if (key.kind === 'EC') return fillWords(t, 'EC, {curve}', { curve: key.namedCurve ?? '' });
  return t('Key not supported');
}

const READ_TIME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):\d{2}$/;
// A PDF date writes its zone as `+02'00'`; the apostrophe is written as an
// escape so the gate of the words reads no phrase into the pattern.
const PDF_TIME = /^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:([Zz+-])(\d{2})?\x27?(\d{2})?\x27?)?$/;

/** A time the way the page shows it (`2026-06-01 12:00 UTC`); the text where it names no time. */
export function timeWords(text: string | null): string | null {
  if (text === null) return null;
  const read = READ_TIME.exec(text);
  if (read) return `${read[1]}-${read[2]}-${read[3]} ${read[4]}:${read[5]} UTC`;
  const pdf = PDF_TIME.exec(text);
  if (!pdf) return text;
  const sign = pdf[7];
  const hours = pdf[8] ?? '00';
  const minutes = pdf[9] ?? '00';
  const zone = sign === undefined ? '' : sign === 'Z' || sign === 'z' ? ' UTC' : ` ${sign}${hours}:${minutes}`;
  return `${pdf[1]}-${pdf[2]}-${pdf[3]} ${pdf[4]}:${pdf[5]}${zone}`;
}
