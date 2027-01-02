/**
 * The inspection of the signatures of a document (§11.5).
 *
 * The inspection reads every signature the document carries and checks it
 * against the bytes of the file: whether the signed bytes are intact, whether
 * the signature holds, where the certificate of the signer stands and what a
 * time stamp says. It reports what the bytes and the certificates say and
 * nothing beyond — no outcome of it is "trusted".
 */
import type { PDFDocument } from '@cantoo/pdf-lib';
import { chainOf, notChecked, outsideOf, sealingOf, spansOf, standingOf, validityAt } from '../core/signature';
import type { Digest, Outcome, Span, Standing, Unchecked } from '../core/signature';
import { checkCms, checkChain, readPublicKey } from './signatureVerify';
import type { PublicKey } from './signatureVerify';
import { signatureSlots } from './signatureRead';
import type { SignatureSlot } from './signatureRead';
import { checkSignatureStamp, checkTimeStamp } from './timeStamp';
import type { TimeStampCheck } from './timeStamp';

/** The kinds the inspection checks: a PKCS#7 structure that stands detached from the document, signed or stamped. */
const CMS_KINDS = new Set(['adbe.pkcs7.detached', 'adbe.pkcs7.sha1', 'etsi.cades.detached', 'etsi.rfc3161']);

const NO_BYTES = new Uint8Array(0);

export interface CertificateView {
  readonly subject: string;
  readonly issuer: string;
  readonly serial: string;
  readonly notBefore: string | null;
  readonly notAfter: string | null;
  readonly validity: 'in time' | 'expired' | 'not yet valid' | 'unknown';
  readonly key: PublicKey;
}

export interface SignatureView {
  readonly name: string;
  readonly page: number | null;
  readonly signer: string | null;
  /** A document time stamp, not a signature of a signer. */
  readonly timeStamp: boolean;
  /** Whether the signed bytes equal the digest the signature carries; not checked where that signature does not hold. */
  readonly integrity: Outcome;
  /** The bytes outside the byte range, and the name of the later signature that seals them. */
  readonly outside: { readonly bytes: number; readonly sealedBy: string | null } | null;
  /** Whether the signature of the signer holds. */
  readonly signature: Outcome;
  readonly digest: Digest | null;
  readonly certificate: CertificateView | null;
  /** Where the certificate of the signer stands among the certificates of the signature. */
  readonly standing: Standing | null;
  /** Whether the signatures of the chain of certificates hold. */
  readonly chain: Outcome;
  /** The time the signer wrote into the signature. */
  readonly claimedTime: string | null;
  readonly reason: string | null;
  readonly location: string | null;
  /** The time stamp: the token a document time stamp is made of, or the one a signer left on its signature. */
  readonly stamp: TimeStampCheck | null;
}

interface Checked {
  readonly view: SignatureView;
  readonly spans: readonly Span[] | null;
  readonly outside: readonly Span[];
  /** Whether the signed bytes are intact and the signature holds. */
  readonly holds: boolean;
}

/** The bytes a byte range names, one after the other. */
function signedBytes(bytes: Uint8Array, spans: readonly Span[]): Uint8Array {
  if (spans.length === 1) return bytes.subarray(spans[0]!.start, spans[0]!.start + spans[0]!.length);
  const signed = new Uint8Array(spans.reduce((sum, span) => sum + span.length, 0));
  let at = 0;
  for (const span of spans) {
    signed.set(bytes.subarray(span.start, span.start + span.length), at);
    at += span.length;
  }
  return signed;
}

function viewOf(
  certificate: { readonly subjectText: string; readonly issuerText: string; readonly serial: string; readonly notBefore: string | null; readonly notAfter: string | null; readonly publicKey: Uint8Array | null } | null,
  now: number,
): CertificateView | null {
  if (!certificate) return null;
  return {
    subject: certificate.subjectText,
    issuer: certificate.issuerText,
    serial: certificate.serial,
    notBefore: certificate.notBefore,
    notAfter: certificate.notAfter,
    validity: validityAt(certificate.notBefore, certificate.notAfter, now),
    key: readPublicKey(certificate.publicKey ?? NO_BYTES),
  };
}

/** Why the bytes of a signature cannot be checked, where the file says so. */
function unreadableOf(slot: SignatureSlot, spans: readonly Span[] | null): Unchecked | null {
  if (slot.references) return 'reference digests';
  if (spans) return null;
  return slot.byteRange.length === 0 ? 'no byte range' : 'byte range outside the file';
}

/** How many signatures of a document are checked; the ones past it are listed and not checked. */
export const MAX_INSPECTED_SIGNATURES = 64;

/** The signature as it is listed where its check is not made: what the file says of it, and the reason. */
function unchecked(slot: SignatureSlot, why: Unchecked): Checked {
  return {
    view: {
      name: slot.name,
      page: slot.page,
      signer: slot.signer,
      timeStamp: slot.timeStamp,
      integrity: notChecked(why),
      outside: null,
      signature: notChecked(why),
      digest: null,
      certificate: null,
      standing: null,
      chain: notChecked(why),
      claimedTime: slot.claimedTime,
      reason: slot.reason,
      location: slot.location,
      stamp: null,
    },
    spans: null,
    outside: [],
    holds: false,
  };
}

async function inspectSlot(
  slot: SignatureSlot,
  bytes: Uint8Array,
  subtle: SubtleCrypto | undefined,
  now: number,
): Promise<Checked> {
  const spans = spansOf(slot.byteRange, bytes.length);
  const signed = spans ? signedBytes(bytes, spans) : null;
  const outside = spans ? outsideOf(spans, bytes.length) : [];
  const contents = slot.contents;
  const unreadable = unreadableOf(slot, spans);
  const cms = contents && !slot.timeStamp ? await checkCms(subtle, contents, signed) : null;
  const stamp = contents
    ? slot.timeStamp
      ? await checkTimeStamp(subtle, contents, signed)
      : await checkSignatureStamp(subtle, contents)
    : null;
  const notACms = slot.subFilter === null || !CMS_KINDS.has(slot.subFilter.toLowerCase());

  const integrity: Outcome = unreadable
    ? notChecked(unreadable)
    : notACms
      ? notChecked('unsupported signature kind')
      : slot.timeStamp
        ? (stamp?.imprint ?? notChecked('unreadable'))
        : (cms?.integrity ?? notChecked('unreadable'));
  const signature: Outcome = notACms
    ? notChecked('unsupported signature kind')
    : slot.timeStamp
      ? (stamp?.stampToken ?? notChecked('unreadable'))
      : (cms?.signature ?? notChecked('unreadable'));

  // The certificate of the signer and the certificates issued around it.
  const certificates = slot.timeStamp ? null : cms?.certificates;
  const certificate = slot.timeStamp ? null : cms?.certificate;
  const names = certificates?.map((member) => ({
    subject: member.subject,
    issuer: member.issuer,
    label: member.subjectText,
    issuerLabel: member.issuerText,
  }));
  const index = certificates && certificate ? certificates.indexOf(certificate) : -1;
  const chain = index >= 0 && names ? chainOf(names, index) : null;
  const chainCheck = certificates && chain
    ? await checkChain(subtle, certificates, chain.members, chain.missing === null)
    : notChecked('no certificate');
  const outsideBytes = outside.reduce((sum, part) => sum + part.length, 0);

  return {
    view: {
      name: slot.name,
      page: slot.page,
      signer: slot.signer,
      timeStamp: slot.timeStamp,
      integrity,
      outside: outsideBytes > 0 ? { bytes: outsideBytes, sealedBy: null } : null,
      signature,
      digest: slot.timeStamp ? (stamp?.digest ?? null) : (cms?.digest ?? null),
      certificate: viewOf(certificate ?? null, now),
      standing: names && index >= 0 ? standingOf(names, index) : null,
      chain: chainCheck,
      claimedTime: slot.claimedTime,
      reason: slot.reason,
      location: slot.location,
      stamp,
    },
    spans,
    outside,
    holds: integrity.check === 'holds' && signature.check === 'holds',
  };
}

/**
 * Inspects the signatures of a document against the bytes of the file. Null
 * where the form of the document cannot be walked; an empty list where the
 * document carries no signature.
 */
export async function inspectSignatures(
  doc: PDFDocument,
  bytes: Uint8Array,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
  now = Date.now(),
): Promise<SignatureView[] | null> {
  const slots = signatureSlots(doc);
  if (!slots) return null;
  const checked: Checked[] = [];
  // The signatures are checked one after the other: one copy of the signed
  // bytes stands at a time, whatever the document carries.
  for (const [index, slot] of slots.entries()) {
    try {
      checked.push(index < MAX_INSPECTED_SIGNATURES ? await inspectSlot(slot, bytes, subtle, now) : unchecked(slot, 'too many signatures'));
    } catch {
      // A check that throws - a name no character has, bytes no reader follows - costs this signature its check, not the others.
      checked.push(unchecked(slot, 'unreadable'));
    }
  }
  // The bytes a signature leaves outside its range are sealed by the first
  // later signature that covers them and holds.
  return checked.map(({ view, outside }, index) => {
    if (!view.outside) return view;
    const later = checked.slice(index + 1).filter((sealer) => !sealer.view.timeStamp && sealer.spans);
    const found = sealingOf(
      later.map((sealer) => ({ spans: sealer.spans ?? [], holds: sealer.holds })),
      outside,
    );
    return { ...view, outside: { ...view.outside, sealedBy: found === null ? null : later[found]!.view.name } };
  });
}
