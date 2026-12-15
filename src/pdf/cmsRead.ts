/**
 * The reader of what a signature of a PDF carries: X.509 certificates, a
 * PKCS#7 structure (CMS SignedData) and the time stamp of a time stamping
 * authority.
 *
 * The reader walks the elements the schemas name and gives null where the
 * bytes do not hold the structure: bytes that do not parse are not a
 * signature that holds, and never one that fails — they are not checked.
 *
 * This module is pure: no React, no DOM, no engine of the browser.
 */
import {
  DER,
  derBits,
  derBytes,
  derChildren,
  derIs,
  derLatin,
  derOid,
  derTagged,
  derText,
  derTime,
  derWhole,
  readDer,
} from './der';
import type { DerElement } from './der';

/** An X.509 certificate, as far as the inspection reads it. */
export interface Certificate {
  /** The part the issuer signed. */
  readonly tbs: Uint8Array;
  readonly subject: Uint8Array;
  readonly issuer: Uint8Array;
  readonly subjectText: string;
  readonly issuerText: string;
  /** The serial number in hex, two characters a byte. */
  readonly serial: string;
  readonly signatureOid: string | null;
  /** The bits the issuer signed the certificate with. */
  readonly signature: Uint8Array | null;
  /** The public key the certificate names (SubjectPublicKeyInfo). */
  readonly publicKey: Uint8Array | null;
  readonly notBefore: string | null;
  readonly notAfter: string | null;
  /** The identifier of the key, where an extension names one. */
  readonly keyIdentifier: Uint8Array | null;
}

export interface Attribute {
  readonly oid: string | null;
  readonly values: readonly DerElement[];
}

export interface Signer {
  readonly digestOid: string | null;
  /** The signed attributes as they stand in the structure — their tag is [0], not SET — and what they hold. */
  readonly signedAttrs: { readonly element: DerElement; readonly attributes: readonly Attribute[] } | null;
  readonly signatureOid: string | null;
  readonly signature: Uint8Array | null;
  readonly unsignedAttrs: readonly Attribute[];
  /** The issuer and the serial the signer names, or the identifier of its key. */
  readonly issuer: Uint8Array | null;
  readonly serial: string | null;
  readonly keyIdentifier: Uint8Array | null;
}

export interface SignedData {
  readonly contentType: string | null;
  /** The content the structure carries inside itself; null where the content stands outside it (detached). */
  readonly content: Uint8Array | null;
  readonly certificates: readonly Certificate[];
  readonly signers: readonly Signer[];
}

/** The information a time stamping authority signs (RFC 3161). */
export interface TimeStampInfo {
  readonly time: string | null;
  readonly authority: string | null;
  readonly imprintOid: string | null;
  readonly imprint: Uint8Array | null;
}

export const SIGNED_DATA = '1.2.840.113549.1.7.2';
export const ID_DATA = '1.2.840.113549.1.9.3';
export const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
export const SIGNATURE_TIME_STAMP = '1.2.840.113549.1.9.16.2.14';
export const TIME_STAMP_INFO = '1.2.840.113549.1.9.16.1.4';
const SUBJECT_KEY_IDENTIFIER = '2.5.29.14';

const SHORT_NAMES: Readonly<Record<string, string>> = {
  '2.5.4.3': 'CN',
  '2.5.4.4': 'SN',
  '2.5.4.5': 'serialNumber',
  '2.5.4.6': 'C',
  '2.5.4.7': 'L',
  '2.5.4.8': 'ST',
  '2.5.4.10': 'O',
  '2.5.4.11': 'OU',
  '2.5.4.42': 'GN',
  '1.2.840.113549.1.9.1': 'emailAddress',
  '0.9.2342.19200300.100.1.1': 'UID',
  '0.9.2342.19200300.100.1.25': 'DC',
};

/** The children of an element; none where the element is missing or holds none. */
function kids(bytes: Uint8Array, element: DerElement | null | undefined): DerElement[] {
  return element ? (derChildren(bytes, element) ?? []) : [];
}

/** The universal children of an element: what a schema names without a tag. */
function fields(bytes: Uint8Array, element: DerElement | null | undefined): DerElement[] {
  return kids(bytes, element).filter((child) => child.tagClass === 0);
}

function hex(bytes: Uint8Array): string {
  const digits = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return digits.replace(/^0+(?=..)/, '') || '00';
}

/** The object identifier an AlgorithmIdentifier names. */
function algorithmOf(bytes: Uint8Array, element: DerElement | undefined): string | null {
  return derOid(bytes, fields(bytes, element)[0]);
}

/** The attribute values that carry an object identifier. */
function attributes(bytes: Uint8Array, element: DerElement | undefined): Attribute[] {
  return kids(bytes, element).flatMap((attribute) => {
    const [type, values] = kids(bytes, attribute);
    return values ? [{ oid: derOid(bytes, type), values: kids(bytes, values) }] : [];
  });
}

/** The text of a name: `CN=Ada Lovelace, O=Analytical Engines, C=GB`. */
export function nameText(bytes: Uint8Array, element: DerElement | undefined): string {
  return kids(bytes, element)
    .map((rdn) =>
      kids(bytes, rdn)
        .flatMap((value) => {
          const [type, data] = kids(bytes, value);
          const oid = derOid(bytes, type);
          const text = derText(bytes, data);
          if (oid === null || !text) return [];
          return [`${Object.hasOwn(SHORT_NAMES, oid) ? SHORT_NAMES[oid] : oid}=${text}`];
        })
        .join(' + '),
    )
    .filter(Boolean)
    .join(', ');
}

function readCertificate(bytes: Uint8Array, element: DerElement): Certificate | null {
  const [tbs, algorithm, signature] = fields(bytes, element);
  if (!derIs(tbs, DER.sequence) || !derIs(algorithm, DER.sequence)) return null;
  const body = kids(bytes, tbs);
  // The version and the extensions of a certificate stand in tagged elements;
  // the universal fields begin with the serial number.
  const [serial, signedWith, issuer, validity, subject, publicKey] = fields(bytes, tbs);
  if (!serial || !issuer || !validity || !subject || !publicKey) return null;
  const [notBefore, notAfter] = kids(bytes, validity);
  let keyIdentifier: Uint8Array | null = null;
  const extensions = kids(bytes, derTagged(body, 3))[0];
  for (const extension of kids(bytes, extensions)) {
    const [oid, critical, value] = kids(bytes, extension);
    const data = derIs(value, DER.octetString) ? value : derIs(critical, DER.octetString) ? critical : undefined;
    const inner = data && derOid(bytes, oid) === SUBJECT_KEY_IDENTIFIER ? readDer(derBytes(bytes, data)) : null;
    if (inner && derIs(inner, DER.octetString)) keyIdentifier = derBytes(bytes, inner);
  }
  return {
    tbs: derWhole(bytes, tbs),
    subject: derBytes(bytes, subject),
    issuer: derBytes(bytes, issuer),
    subjectText: nameText(bytes, subject),
    issuerText: nameText(bytes, issuer),
    serial: hex(derBytes(bytes, serial)),
    signatureOid: algorithmOf(bytes, algorithm) ?? algorithmOf(bytes, signedWith),
    signature: derBits(bytes, signature),
    publicKey: derWhole(bytes, publicKey),
    notBefore: derTime(bytes, notBefore),
    notAfter: derTime(bytes, notAfter),
    keyIdentifier,
  };
}

function readSigner(bytes: Uint8Array, element: DerElement): Signer | null {
  const children = kids(bytes, element);
  // Every call of the reader makes its own elements: the place of a field is
  // looked up in the list it came from.
  const [, sid, digest] = children.filter((child) => child.tagClass === 0);
  if (!sid || !digest) return null;
  let signedAttrs: Signer['signedAttrs'] = null;
  let signatureOid: string | null = null;
  let signature: Uint8Array | null = null;
  let unsignedAttrs: Attribute[] = [];
  for (const part of children.slice(children.indexOf(digest) + 1)) {
    if (part.tagClass === 2 && part.tag === 0) signedAttrs = { element: part, attributes: attributes(bytes, part) };
    else if (part.tagClass === 2 && part.tag === 1) unsignedAttrs = attributes(bytes, part);
    else if (derIs(part, DER.sequence) && signatureOid === null) signatureOid = algorithmOf(bytes, part);
    else if (derIs(part, DER.octetString)) signature = derBytes(bytes, part);
  }
  // A signer is named by its issuer and its serial number, or by the
  // identifier of its key.
  const named = derIs(sid, DER.sequence) ? kids(bytes, sid) : [];
  return {
    digestOid: algorithmOf(bytes, digest),
    signedAttrs,
    signatureOid,
    signature,
    unsignedAttrs,
    issuer: named[0] ? derBytes(bytes, named[0]) : null,
    serial: named[1] ? hex(derBytes(bytes, named[1])) : null,
    keyIdentifier: named.length === 0 && sid.tagClass === 2 && sid.tag === 0 ? derBytes(bytes, sid) : null,
  };
}

/**
 * Reads a ContentInfo that holds a SignedData structure; null where the bytes
 * hold none. A signature names `id-signedData`; a time stamp token (RFC 3161)
 * names `id-ct-TSTInfo` and holds a SignedData all the same.
 */
export function readSignedData(bytes: Uint8Array, contentType = SIGNED_DATA): SignedData | null {
  const root = readDer(bytes);
  if (!root || !derIs(root, DER.sequence)) return null;
  const [type, content] = kids(bytes, root);
  if (derOid(bytes, type) !== contentType || !content) return null;
  const [signedData] = kids(bytes, content);
  if (!signedData) return null;
  const children = kids(bytes, signedData);
  const [, , encapsulated] = children.filter((child) => child.tagClass === 0);
  const certificates: Certificate[] = [];
  const signers: Signer[] = [];
  const after = encapsulated ? children.indexOf(encapsulated) + 1 : children.length;
  for (const part of children.slice(after)) {
    // The certificates stand in [0] (implicit), the signers in a SET.
    const read = part.tagClass === 2 && part.tag === 0 ? readCertificate : derIs(part, DER.set) ? readSigner : null;
    if (!read) continue;
    for (const element of kids(bytes, part)) {
      const value = read(bytes, element);
      if (value) (read === readCertificate ? certificates : signers).push(value as never);
    }
  }
  const inner = kids(bytes, derTagged(kids(bytes, encapsulated), 0))[0];
  return {
    contentType: algorithmOf(bytes, encapsulated),
    content: derIs(inner, DER.octetString) ? derBytes(bytes, inner) : null,
    certificates,
    signers,
  };
}

/** Reads the information a time stamp token carries; null where the bytes hold none. */
export function readTimeStampInfo(stampToken: Uint8Array): TimeStampInfo | null {
  const signed = readSignedData(stampToken, TIME_STAMP_INFO);
  if (!signed || signed.contentType !== TIME_STAMP_INFO || !signed.content) return null;
  const content = signed.content;
  const info = readDer(content);
  const [, , imprint, , time] = fields(content, info);
  if (!info || !imprint || !time) return null;
  const [algorithm, digest] = fields(content, imprint);
  // The authority is a general name: a directory name holds a name of its
  // own, a mail address, a host name or an address holds text.
  const [name] = kids(content, derTagged(kids(content, info), 0));
  const isText = name !== undefined && [1, 2, 6].includes(name.tag) && name.tagClass === 2;
  const isName = name !== undefined && name.tagClass === 2 && name.tag === 4;
  return {
    time: derTime(content, time),
    authority: isName ? nameText(content, kids(content, name)[0]) : isText ? derLatin(derBytes(content, name)) : null,
    imprintOid: algorithmOf(content, algorithm),
    imprint: derIs(digest, DER.octetString) ? derBytes(content, digest) : null,
  };
}
