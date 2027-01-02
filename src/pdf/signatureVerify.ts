/**
 * The checks of a signature with WebCrypto: the digest of the signed bytes,
 * the signature over the signed attributes and the signatures of the chain
 * of certificates.
 *
 * WebCrypto is the only engine of the browser this module touches, and only
 * through the `SubtleCrypto` it is handed — a page without one checks
 * nothing. Nothing here makes a request: every key comes out of the file.
 */
import { attestedDigest, digestOf, FAILS, HOLDS, notChecked, schemeOf } from '../core/signature';
import type { Digest, Outcome, Scheme } from '../core/signature';
import { DER, derBits, derBytes, derChildren, derIs, derOid, readDer } from './der';
import { ID_DATA, MESSAGE_DIGEST, SIGNED_DATA, readSignedData } from './cmsRead';
import type { Attribute, Certificate, Signer } from './cmsRead';

const RSA = '1.2.840.113549.1.1.1';
const EC_PUBLIC_KEY = '1.2.840.10045.2.1';
const CURVES: Readonly<Record<string, string>> = {
  '1.2.840.10045.3.1.7': 'P-256',
  '1.3.132.0.34': 'P-384',
  '1.3.132.0.35': 'P-521',
};
/** The bytes a coordinate of a curve takes, which is the size of `r` and of `s`. */
const COORDINATES: Readonly<Record<string, number>> = { 'P-256': 32, 'P-384': 48, 'P-521': 66 };
const EMPTY = new Uint8Array(0);

export interface PublicKey {
  readonly kind: 'RSA' | 'EC' | 'unsupported';
  readonly bits: number | null;
  readonly namedCurve: string | null;
  /** The SubjectPublicKeyInfo as it stands in the certificate. */
  readonly spki: Uint8Array | null;
}

export function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

/** Reads the public key a certificate names: RSA with its bits, or EC with its curve. */
export function readPublicKey(spki: Uint8Array): PublicKey {
  const root = readDer(spki);
  const [algorithm, bits] = root ? (derChildren(spki, root) ?? []) : [];
  const [type, parameter] = algorithm ? (derChildren(spki, algorithm) ?? []) : [];
  const oid = derOid(spki, type);
  const unsupported: PublicKey = { kind: 'unsupported', bits: null, namedCurve: null, spki };
  if (oid === null) return unsupported;
  if (oid !== RSA) {
    const namedCurve = parameter ? (CURVES[derOid(spki, parameter) ?? ''] ?? null) : null;
    return oid === EC_PUBLIC_KEY && namedCurve
      ? { kind: 'EC', bits: null, namedCurve, spki }
      : unsupported;
  }
  // The bits hold SEQUENCE { n, e }; the bits of the key are the bits of n.
  const key = derBits(spki, bits);
  const outer = key ? readDer(key) : null;
  const modulus = outer ? (derChildren(key!, outer)?.[0] ?? null) : null;
  if (!key || !modulus) return unsupported;
  const first = [...derBytes(key, modulus)].findIndex((byte) => byte !== 0);
  const significant = derBytes(key, modulus).subarray(Math.max(first, 0));
  const blankBits = 8 - (significant[0]?.toString(2).length ?? 8);
  return { kind: 'RSA', bits: significant.length * 8 - blankBits, namedCurve: null, spki };
}

type OpenedKey = { readonly key: CryptoKey; readonly namedCurve: string | null } | Outcome;

/** Imports the public key of a certificate for the hash a signature names. */
async function openKey(
  subtle: SubtleCrypto | undefined,
  certificate: Certificate,
  hash: string,
): Promise<OpenedKey> {
  if (!subtle) return notChecked('no webcrypto');
  const opened = readPublicKey(certificate.publicKey ?? EMPTY);
  if (opened.kind === 'unsupported' || !opened.spki) return notChecked('key or curve unsupported');
  const algorithm = opened.kind === 'RSA'
    ? { name: 'RSASSA-PKCS1-v1_5', hash }
    : { name: 'ECDSA', namedCurve: opened.namedCurve };
  try {
    const key = await subtle.importKey('spki', opened.spki as BufferSource, algorithm, false, ['verify']);
    return { key, namedCurve: opened.namedCurve };
  } catch {
    return notChecked('key or curve unsupported');
  }
}

/**
 * An ECDSA signature in the form WebCrypto takes: `r` and `s`, each padded to
 * the size of a coordinate of the curve; null where the bytes are no such pair.
 */
function rawSignature(signature: Uint8Array, size: number): Uint8Array | null {
  const outer = readDer(signature);
  const parts = outer ? derChildren(signature, outer) : null;
  if (!parts || parts.length !== 2) return null;
  const raw = new Uint8Array(size * 2);
  for (const [index, part] of parts.entries()) {
    if (!derIs(part, DER.integer)) return null;
    const value = derBytes(signature, part);
    const first = value.findIndex((byte) => byte !== 0);
    const significant = first < 0 ? value.subarray(value.length - 1) : value.subarray(first);
    if (significant.length > size) return null;
    raw.set(significant, index * size + size - significant.length);
  }
  return raw;
}

/** Verifies a signature over data with a key the file carries. */
async function verifySignature(
  subtle: SubtleCrypto,
  opened: Extract<OpenedKey, { key: CryptoKey }>,
  scheme: Extract<Scheme, { kind: 'RSA-PKCS1-v1_5' | 'ECDSA' }>,
  signature: Uint8Array,
  data: Uint8Array,
): Promise<Outcome> {
  const bytes = scheme.kind === 'ECDSA'
    ? rawSignature(signature, COORDINATES[opened.namedCurve ?? ''] ?? 0)
    : signature;
  // Bytes that are no pair of integers are no signature of the curve.
  if (!bytes) return FAILS;
  const algorithm = scheme.kind === 'RSA-PKCS1-v1_5'
    ? { name: 'RSASSA-PKCS1-v1_5', hash: scheme.hash }
    : { name: 'ECDSA', hash: scheme.hash };
  try {
    const holds = await subtle.verify(algorithm, opened.key, bytes as BufferSource, data as BufferSource);
    return holds ? HOLDS : FAILS;
  } catch {
    return notChecked(scheme.hash === 'SHA-224' ? 'digest not offered' : 'unsupported algorithm');
  }
}

/** The digest of data, or the outcome of a check that was not made. */
export async function digestBytes(
  subtle: SubtleCrypto | undefined,
  algorithm: string,
  data: Uint8Array,
): Promise<{ readonly bytes: Uint8Array } | Outcome> {
  if (!subtle) return notChecked('no webcrypto');
  try {
    return { bytes: new Uint8Array(await subtle.digest(algorithm, data as BufferSource)) };
  } catch {
    return notChecked('digest not offered');
  }
}

function signedAttribute(signer: Signer, oid: string): Attribute | undefined {
  return signer.signedAttrs?.attributes.find((attribute) => attribute.oid === oid);
}

function certificateOf(certificates: readonly Certificate[], signer: Signer): Certificate | null {
  return (
    certificates.find((certificate) =>
      signer.keyIdentifier
        ? certificate.keyIdentifier !== null && sameBytes(certificate.keyIdentifier, signer.keyIdentifier)
        : signer.issuer !== null &&
          sameBytes(certificate.issuer, signer.issuer) &&
          certificate.serial === signer.serial,
    ) ?? null
  );
}

/** What the signature of a signer signs: its attributes as a SET — the [0] of their place gives way to its tag — or nothing where it signs the bytes themselves. */
function signedDataOf(contents: Uint8Array, signer: Signer): Uint8Array | null {
  if (!signer.signedAttrs) return null;
  const { element } = signer.signedAttrs;
  const attributes = contents.slice(element.start, element.content + element.length);
  attributes[0] = 0x31;
  return attributes;
}

export interface CmsCheck {
  /** Whether the signed bytes equal the message digest the signer signed. */
  readonly integrity: Outcome;
  /** Whether the signature over the signed attributes holds. */
  readonly signature: Outcome;
  readonly digest: Digest | null;
  /** The certificate of the signer, and every certificate the structure carries. */
  readonly certificate: Certificate | null;
  readonly certificates: readonly Certificate[];
}

const UNREADABLE: CmsCheck = {
  integrity: notChecked('unreadable'),
  signature: notChecked('unreadable'),
  digest: null,
  certificate: null,
  certificates: [],
};

/**
 * Checks a PKCS#7 structure against the bytes it signs (§11.5). The structure
 * signs its signed attributes, and among them stands the message digest of the
 * bytes; a structure without attributes signs the bytes themselves. A time
 * stamp token names another content type and holds a SignedData all the same.
 */
export async function checkCms(
  subtle: SubtleCrypto | undefined,
  contents: Uint8Array,
  signed: Uint8Array | null,
  contentType = SIGNED_DATA,
): Promise<CmsCheck> {
  const data = readSignedData(contents, contentType);
  const signer = data?.signers[0];
  if (!data || !signer) return UNREADABLE;
  const digest = digestOf(signer.digestOid);
  if (!digest || digest.algorithm === null) {
    const why = !digest ? 'digest unknown' : 'digest weak';
    return { ...UNREADABLE, digest, certificates: data.certificates, integrity: notChecked(why), signature: notChecked(why) };
  }
  const certificate = certificateOf(data.certificates, signer);
  const contentTypeAttribute = signedAttribute(signer, ID_DATA);
  // Attributes that do not name the content the structure holds sign something
  // other than it: the document for a signature, the stamped information for a
  // time stamp token.
  if (signer.signedAttrs && (!contentTypeAttribute || derOid(contents, contentTypeAttribute.values[0]) !== data.contentType)) {
    return { ...UNREADABLE, digest, certificate, certificates: data.certificates, integrity: notChecked('other content'), signature: notChecked('other content') };
  }

  let integrity: Outcome = notChecked('unreadable');
  if (signer.signedAttrs) {
    const messageDigest = signedAttribute(signer, MESSAGE_DIGEST)?.values.find((value) => derIs(value, DER.octetString));
    const hash = messageDigest && signed ? await digestBytes(subtle, digest.algorithm, signed) : null;
    if (!hash) integrity = notChecked('unreadable');
    else if ('bytes' in hash) {
      if (messageDigest) integrity = sameBytes(hash.bytes, derBytes(contents, messageDigest)) ? HOLDS : FAILS;
    } else integrity = hash;
  }

  // The signature signs the attributes, or the bytes themselves where the
  // signer names no attributes.
  const signedData = signedDataOf(contents, signer) ?? signed;
  let signature: Outcome = notChecked('unreadable');
  if (signer.signature && signedData) {
    if (!certificate) signature = notChecked('no certificate');
    else {
      const scheme = schemeOf(signer.signatureOid, signer.digestOid);
      if (scheme.kind === 'unsupported') signature = notChecked('unsupported algorithm');
      else {
        const opened = await openKey(subtle, certificate, scheme.hash);
        signature = 'key' in opened
          ? await verifySignature(subtle!, opened, scheme, signer.signature, signedData)
          : opened;
      }
    }
  }
  // A structure without attributes signs the bytes themselves: its signature
  // says whether they are the signed ones.
  if (!signer.signedAttrs && signature.check !== 'not checked') integrity = signature;
  // With attributes, the digest among them proves the bytes only where the signature over them holds.
  else if (signer.signedAttrs) integrity = attestedDigest(integrity, signature);
  return { integrity, signature, digest, certificate, certificates: data.certificates };
}

/**
 * Verifies the signatures of a chain: every certificate by the key of the
 * certificate that issued it, and the last by its own key where it is its
 * own issuer.
 */
export async function checkChain(
  subtle: SubtleCrypto | undefined,
  certificates: readonly Certificate[],
  members: readonly number[],
  selfEnded: boolean,
): Promise<Outcome> {
  for (const [place, member] of members.entries()) {
    const certificate = certificates[member];
    const issuer = members[place + 1] ?? (selfEnded ? member : undefined);
    const signer = issuer === undefined ? undefined : certificates[issuer];
    if (!certificate || !certificate.signature) return notChecked('unreadable');
    if (!signer) break;
    const scheme = schemeOf(certificate.signatureOid, null);
    if (scheme.kind === 'unsupported') return notChecked('unsupported algorithm');
    const opened = await openKey(subtle, signer, scheme.hash);
    if (!('key' in opened)) return opened;
    const holds = await verifySignature(subtle!, opened, scheme, certificate.signature, certificate.tbs);
    if (holds.check !== 'holds') return holds;
  }
  return HOLDS;
}
