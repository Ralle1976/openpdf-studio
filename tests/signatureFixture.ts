/**
 * Fixtures of the signatures, generated in code (§11.5).
 *
 * A signed PDF is written by hand around a signature that WebCrypto makes:
 * the PKCS#7 structures and the time stamp tokens are encoded in DER here.
 * No binary blob stands in the repository, and every case the inspection
 * tells apart — a changed byte, a byte range outside the file, a weak digest
 * — is one option of the fixture away.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { algorithm, concat, der, digestOf, identities, name, OIDS, sign } from './derFixture';
import type { Identity, Identities } from './derFixture';

export { concat, der, digestOf, identities, OIDS } from './derFixture';
export type { Identity, Identities } from './derFixture';

/* ------------------------------------------------------------------ *
 * PKCS#7 structures and time stamp tokens.                            *
 * ------------------------------------------------------------------ */

export interface CmsOptions {
  readonly signer: Identity;
  /** The object identifier of the digest the signer names; SHA-256 where none. */
  readonly digest?: string;
  /** The certificates the structure carries beside the one of the signer. */
  readonly chain?: readonly Identity[];
  /** Whether the signer signs its attributes, the usual way; without them it signs the bytes of the document. */
  readonly attributes?: boolean;
  /** What stands in the place of the content type among the attributes. */
  readonly contentType?: string;
  /** The digest the signer names among its attributes; the digest of the signed bytes where none. */
  readonly messageDigest?: Uint8Array;
  /** The bytes of the document; named where the signer signs no attributes. */
  readonly signed?: Uint8Array;
  /** Makes the token of a time stamp over the signature, once it is made. */
  readonly stamp?: (signature: Uint8Array) => Promise<Uint8Array>;
  /** Flips the last byte of the signature after it was made. */
  readonly broken?: boolean;
}

const HASHES: Readonly<Record<string, string>> = { [OIDS.sha256]: 'SHA-256', [OIDS.sha1]: 'SHA-1' };
const EMPTY = new Uint8Array(0);

const attribute = (oid: string, ...values: Uint8Array[]): Uint8Array =>
  der.sequence(der.oid(oid), der.set(...values));

/** What a signer names for its signature: the scheme and the digest. */
function signedWith(kind: Identity['kind'], hash: string): Uint8Array {
  return kind === 'RSA'
    ? hash === 'SHA-1' ? algorithm.rsaSha1() : algorithm.rsaSha256()
    : hash === 'SHA-1' ? algorithm.ecdsaSha1() : algorithm.ecdsaSha256();
}

/** A SignerInfo: the signature of a signer over its attributes, or over the data where it names none. */
async function signerInfo(
  options: Pick<CmsOptions, 'signer' | 'digest' | 'broken' | 'stamp'>,
  data: Uint8Array,
  attributes: readonly Uint8Array[] | null,
): Promise<Uint8Array> {
  const { signer } = options;
  const digest = options.digest ?? OIDS.sha256;
  const hash = HASHES[digest] ?? 'SHA-256';
  const signature = await sign(signer.privateKey, signer.kind, hash, attributes ? der.set(...attributes) : data);
  if (options.broken) signature[signature.length - 1]! ^= 0xff;
  const stamp = options.stamp ? await options.stamp(signature) : null;
  return der.sequence(
    der.integer(1),
    der.sequence(signer.issuerName, der.integer(signer.serial)),
    algorithm.digest(digest),
    ...(attributes ? [der.implicitSet(0, ...attributes)] : []),
    signedWith(signer.kind, hash),
    der.octetString(signature),
    ...(stamp ? [der.implicitSet(1, attribute(OIDS.signatureTimeStamp, der.octetString(stamp)))] : []),
  );
}

/** Wraps a structure in the ContentInfo every reader looks for. */
const contentInfo = (contentType: string, content: Uint8Array): Uint8Array =>
  der.sequence(der.oid(contentType), der.explicit(0, content));

/** A PKCS#7 structure (CMS SignedData) that stands detached from the document. */
export async function cms(options: CmsOptions): Promise<Uint8Array> {
  const attributes =
    options.attributes === false
      ? null
      : [
          attribute(OIDS.idData, der.oid(options.contentType ?? OIDS.idData)),
          attribute(OIDS.messageDigest, der.octetString(options.messageDigest ?? EMPTY)),
          attribute(OIDS.signingTime, der.utcTime('260101000000Z')),
        ];
  const certificates = [options.signer, ...(options.chain ?? [])].map((member) => member.certificate);
  return contentInfo(
    OIDS.signedData,
    der.sequence(
      der.integer(1),
      der.set(),
      der.sequence(der.oid(OIDS.idData)),
      der.implicitSet(0, ...certificates),
      der.set(await signerInfo(options, options.signed ?? EMPTY, attributes)),
    ),
  );
}

export interface TimeStampOptions {
  readonly time?: string;
  readonly named?: string;
  readonly broken?: boolean;
  /**
   * The authority names what it signs in its attributes, the shape RFC 3161
   * asks for: the content type and the digest of the stamped information.
   * Without them it signs the information itself.
   */
  readonly attributes?: boolean;
  /** What the content type attribute names; the stamped information where none. */
  readonly contentType?: string;
  /** The time the token carries where it is not the time the authority signed. */
  readonly anotherTime?: string;
}

/** The information a time stamp stamps: its version, policy, imprint, serial, time and authority. */
const stampedInfo = (time: string, named: string, imprint: Uint8Array): Uint8Array =>
  der.sequence(
    der.integer(1),
    der.oid('1.3.6.1.4.1.99900.1'),
    der.sequence(algorithm.digest(OIDS.sha256), der.octetString(imprint)),
    der.integer(77),
    der.generalizedTime(time),
    der.explicit(0, der.directoryName(name({ CN: named }).der)),
  );

/** A time stamp token (RFC 3161): the authority signs the time and the imprint of what it stamps. */
export async function timeStamp(
  authority: Identity,
  imprint: Uint8Array,
  {
    time = '20260601120000Z',
    named = 'Time Authority',
    broken = false,
    attributes = false,
    contentType = OIDS.timeStampInfo,
    anotherTime,
  }: TimeStampOptions = {},
): Promise<Uint8Array> {
  const info = stampedInfo(time, named, imprint);
  const signedAttributes = attributes
    ? [
        attribute(OIDS.idData, der.oid(contentType)),
        attribute(OIDS.messageDigest, der.octetString(await digestOf('SHA-256', info))),
      ]
    : null;
  return contentInfo(
    OIDS.timeStampInfo,
    der.sequence(
      der.integer(1),
      der.set(),
      der.sequence(der.oid(OIDS.timeStampInfo), der.explicit(0, der.octetString(anotherTime ? stampedInfo(anotherTime, named, imprint) : info))),
      der.implicitSet(0, authority.certificate),
      der.set(await signerInfo({ signer: authority, broken }, info, signedAttributes)),
    ),
  );
}

/* ------------------------------------------------------------------ *
 * A PDF around the signatures.                                        *
 * ------------------------------------------------------------------ */

/** The width every number of a byte range takes, so that filling it moves nothing. */
const NUMBER = 13;
/** The place of a signature, in hex characters. */
const PLACE = 16384;
const num = (value: number): string => String(value).padStart(NUMBER, ' ');
const HEX = [...Array(16).keys()].map((digit) => digit.toString(16));

export interface Seal {
  /** Makes the signature over the signed bytes of the seal. */
  readonly make: (signed: Uint8Array) => Promise<Uint8Array>;
  /**
   * How far the byte range reaches behind the signature: to the end of the
   * file where undefined, a number of bytes, or to the widget of the next
   * signature — the bytes a later signature appends lie outside then.
   */
  readonly covers?: number | 'next';
  /** The byte range as the file names it, where it is not the truth. */
  readonly range?: readonly [number, number, number, number];
  /** A document time stamp (ETSI.RFC3161) instead of a signature of a signer. */
  readonly timeStamp?: boolean;
  readonly subFilter?: string;
  /** Further entries of the value dictionary of the signature. */
  readonly entries?: string;
}

export interface SignedPdf {
  readonly bytes: Uint8Array;
  /** The signed bytes of every seal, in the order of the seals. */
  readonly signed: Uint8Array[];
  /** Where the contents of every signature stand. */
  readonly places: { readonly start: number; readonly end: number }[];
  /** The place where the object of every signature begins. */
  readonly widgets: number[];
}

/**
 * A PDF of one page that carries a signature field for every seal. Its
 * cross-reference table and trailer are written by hand, so that the numbers
 * of a byte range can stand in the file before anything is digested.
 */
function draft(seals: readonly Seal[]): Omit<SignedPdf, 'signed'> {
  const fields = seals.map((_, index) => `${5 + index} 0 R`).join(' ');
  const widgets = seals.map((seal, index) => {
    const subFilter = seal.timeStamp ? 'ETSI.RFC3161' : (seal.subFilter ?? 'adbe.pkcs7.detached');
    return (
      `${5 + index} 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature${index + 1}) /Rect [0 0 0 0] /P 2 0 R ` +
      `/V << /Type /${seal.timeStamp ? 'DocTimeStamp' : 'Sig'} /Filter /Adobe.PPKLite /SubFilter /${subFilter} /M (D:20260601120000Z) ` +
      `/ByteRange [${num(0).repeat(4)}] /Contents <${'0'.repeat(PLACE)}>${seal.entries ?? ''} >> >>\nendobj\n`
    );
  });
  const body =
    '%PDF-1.7\n' +
    '1 0 obj\n<< /Type /Catalog /Pages 3 0 R /AcroForm 4 0 R >>\nendobj\n' +
    `2 0 obj\n<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] /Annots [${fields}] >>\nendobj\n` +
    '3 0 obj\n<< /Type /Pages /Kids [2 0 R] /Count 1 >>\nendobj\n' +
    `4 0 obj\n<< /Fields [${fields}] /SigFlags 3 >>\nendobj\n` +
    widgets.join('');
  const starts = [1, 2, 3, 4, ...seals.map((_, index) => 5 + index)].map((number) => body.indexOf(`\n${number} 0 obj\n`) + 1);
  // Every entry of the table takes twenty bytes, and the trailer names where it begins.
  const table = `xref\n0 ${5 + seals.length}\n0000000000 65535 f \n${starts.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  const trailer = `trailer\n<< /Size ${5 + seals.length} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
  return {
    places: starts.slice(4).map((widget) => {
      const start = body.indexOf('/Contents <', widget) + '/Contents <'.length;
      return { start, end: start + PLACE };
    }),
    widgets: starts.slice(4),
    bytes: new TextEncoder().encode(body + table + trailer),
  };
}

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => HEX[byte >> 4]! + HEX[byte & 15]).join('');

/** A document with a signature for every seal, each made over the file as it stands then. */
export async function signedPdf(seals: readonly Seal[]): Promise<SignedPdf> {
  const bare = draft(seals);
  const total = bare.bytes.length;
  let text = new TextDecoder().decode(bare.bytes);
  const ranges = seals.map((seal, index) => {
    const { start, end } = bare.places[index]!;
    const behind = seal.covers === 'next' ? bare.widgets[index + 1]! - end : total - end - (seal.covers ?? 0);
    // The numbers of every byte range stand first: they lie in the signed bytes.
    const at = text.indexOf('/ByteRange [', bare.widgets[index]) + '/ByteRange ['.length;
    const range = seal.range ?? [0, start, end, behind];
    text = text.slice(0, at) + range.map(num).join('') + text.slice(at + NUMBER * 4);
    return range;
  });
  // A later signature covers the contents of the earlier ones: every seal is
  // made over the file as it stands after the seals before it.
  const signed: Uint8Array[] = [];
  for (const [index, seal] of seals.entries()) {
    const [first, firstLength, second, secondLength] = ranges[index]!;
    const bytes = new TextEncoder().encode(text);
    const whole = concat([bytes.subarray(first, first + firstLength), bytes.subarray(second, second + secondLength)]);
    const contents = hex(await seal.make(whole)).padEnd(PLACE, '0');
    const { start } = bare.places[index]!;
    text = text.slice(0, start) + contents + text.slice(start + PLACE);
    signed.push(whole);
  }
  return { bytes: new TextEncoder().encode(text), signed, places: bare.places, widgets: bare.widgets };
}

/** A signature of the signer of the fixtures over the signed bytes, with the digest of these bytes. */
export const signatureOf =
  (who: Identities, options: Partial<CmsOptions> = {}) =>
  async (signed: Uint8Array): Promise<Uint8Array> =>
    cms({
      signer: who.signer,
      chain: [who.middle, who.root],
      ...options,
      messageDigest: options.messageDigest ?? (await digestOf(HASHES[options.digest ?? OIDS.sha256] ?? 'SHA-256', signed)),
      signed,
    });

/** A document with one signature in one step; the options shape the signature, the seal its place. */
export async function signedDocument(
  options: Partial<CmsOptions> = {},
  seal: Omit<Seal, 'make'> = {},
): Promise<{ readonly pdf: SignedPdf; readonly who: Identities }> {
  const who = await identities();
  return { who, pdf: await signedPdf([{ ...seal, make: signatureOf(who, options) }]) };
}

/** The bytes of a document with one byte changed. */
export function changed(bytes: Uint8Array, at: number): Uint8Array {
  const copy = new Uint8Array(bytes);
  copy[at] = (copy[at]! + 1) % 256;
  return copy;
}

/** A place in the page tree of the fixture, which every signature covers. */
export const inPageTree = (pdf: SignedPdf): number =>
  new TextDecoder().decode(pdf.bytes).indexOf('/Count 1') + '/Count '.length;

export const load = (bytes: Uint8Array): Promise<PDFDocument> => PDFDocument.load(bytes, { ignoreEncryption: true });
