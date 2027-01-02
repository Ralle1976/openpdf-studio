/**
 * The checks of a time stamp (RFC 3161): the token of a document time stamp
 * and the time stamp a signer left on its signature.
 *
 * A token names the time, its authority and an imprint — the digest of what
 * was stamped. The inspection says whether the imprint is the digest of the
 * bytes and whether the authority signed the token; it does not say whether
 * the authority is worth trusting (§11.5).
 */
import { attestedDigest, digestOf, FAILS, HOLDS, notChecked } from '../core/signature';
import type { Digest, Outcome } from '../core/signature';
import { DER, derBytes, derIs } from './der';
import { SIGNATURE_TIME_STAMP, TIME_STAMP_INFO, readSignedData, readTimeStampInfo } from './cmsRead';
import { checkCms, digestBytes, sameBytes } from './signatureVerify';

export interface TimeStampCheck {
  readonly time: string | null;
  readonly digest: Digest | null;
  readonly authority: string | null;
  /** Whether the imprint of the token is the digest of the stamped bytes; not checked where the token does not hold. */
  readonly imprint: Outcome;
  /** Whether the signature of the time stamping authority over the token holds. */
  readonly stampToken: Outcome;
}

/** Checks a time stamp token against the bytes it stamps; null where the bytes hold no token. */
export async function checkTimeStamp(
  subtle: SubtleCrypto | undefined,
  stampToken: Uint8Array,
  stamped: Uint8Array | null,
): Promise<TimeStampCheck | null> {
  const info = readTimeStampInfo(stampToken);
  if (!info) return null;
  const digest = digestOf(info.imprintOid);
  let imprint: Outcome = notChecked('digest unknown');
  if (digest?.algorithm === null) imprint = notChecked('digest weak');
  else if (digest && stamped && info.imprint) {
    const hash = await digestBytes(subtle, digest.algorithm, stamped);
    imprint = 'bytes' in hash ? (sameBytes(hash.bytes, info.imprint) ? HOLDS : FAILS) : hash;
  }
  // The token carries the information it stamps inside itself. Its signature
  // over the information holds where the signature of the authority holds and
  // the information is the one the authority digested: a token whose
  // information was swapped after the signing attests nothing.
  const content = readSignedData(stampToken, TIME_STAMP_INFO)?.content ?? null;
  const cms = await checkCms(subtle, stampToken, content, TIME_STAMP_INFO);
  const signed = cms.integrity.check === 'fails' ? FAILS : cms.signature;
  // An imprint nobody signed proves nothing: it says what was stamped only where the token holds.
  return { time: info.time, digest, authority: info.authority, imprint: attestedDigest(imprint, signed), stampToken: signed };
}

/** Checks the time stamp a signer left on its signature, which stands among the unsigned attributes. */
export async function checkSignatureStamp(
  subtle: SubtleCrypto | undefined,
  contents: Uint8Array,
): Promise<TimeStampCheck | null> {
  const signer = readSignedData(contents)?.signers[0];
  const stampToken = signer?.unsignedAttrs
    .find((attribute) => attribute.oid === SIGNATURE_TIME_STAMP)
    ?.values.find((value) => derIs(value, DER.octetString));
  // The token stamps the signature value of the signer.
  return stampToken && signer?.signature
    ? checkTimeStamp(subtle, derBytes(contents, stampToken), signer.signature)
    : null;
}
