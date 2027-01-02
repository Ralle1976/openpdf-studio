/**
 * DER, encoded, and the keys and certificates of the fixtures.
 *
 * The signatures of a PDF carry X.509 certificates and PKCS#7 structures in
 * DER. These helpers write that encoding for the tests of the inspection:
 * the tags and lengths by hand, the keys and signatures by WebCrypto.
 */
export const OIDS = {
  signedData: '1.2.840.113549.1.7.2',
  idData: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingTime: '1.2.840.113549.1.9.5',
  signatureTimeStamp: '1.2.840.113549.1.9.16.2.14',
  timeStampInfo: '1.2.840.113549.1.9.16.1.4',
  rsaEncryption: '1.2.840.113549.1.1.1',
  sha256WithRsa: '1.2.840.113549.1.1.11',
  sha1WithRsa: '1.2.840.113549.1.1.5',
  ecdsaWithSha256: '1.2.840.10045.4.3.2',
  ecdsaWithSha1: '1.2.840.10045.4.1',
  sha256: '2.16.840.1.101.3.4.2.1',
  sha224: '2.16.840.1.101.3.4.2.4',
  sha1: '1.3.14.3.2.26',
  md5: '1.2.840.113549.1.1.4',
  subjectKeyIdentifier: '2.5.29.14',
} as const;

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

function tlv(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  const length: number[] = [];
  for (let value = body.length; value > 0; value = Math.trunc(value / 256)) length.unshift(value % 256);
  // Up to 127 bytes take one byte of length; more take the count of their digits first.
  const head = body.length < 128 ? [body.length] : [0x80 | length.length, ...length];
  return concat([new Uint8Array([tag, ...head]), body]);
}

const ascii = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));
export const bytesOf = (buffer: ArrayBuffer): Uint8Array => new Uint8Array(buffer);

export const der = {
  integer: (value: number | bigint): Uint8Array => {
    let hex = value.toString(16);
    if (hex.length % 2) hex = `0${hex}`;
    const bytes = hex.length ? Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16)) : new Uint8Array();
    // A positive integer whose top bit is set carries a zero in front.
    return tlv(0x02, bytes[0]! >= 0x80 ? concat([new Uint8Array([0]), bytes]) : bytes);
  },
  oid: (dotted: string): Uint8Array => {
    const [first = 0, second = 0, ...rest] = dotted.split('.').map(Number);
    const body: number[] = [];
    for (const arc of [first * 40 + second, ...rest]) {
      const group = [arc % 128];
      for (let value = Math.trunc(arc / 128); value > 0; value = Math.trunc(value / 128)) {
        group.unshift((value % 128) | 0x80);
      }
      body.push(...group);
    }
    return tlv(0x06, new Uint8Array(body));
  },
  sequence: (...parts: Uint8Array[]): Uint8Array => tlv(0x30, ...parts),
  set: (...parts: Uint8Array[]): Uint8Array => tlv(0x31, ...parts),
  octetString: (bytes: Uint8Array): Uint8Array => tlv(0x04, bytes),
  bitString: (bytes: Uint8Array): Uint8Array => tlv(0x03, new Uint8Array([0]), bytes),
  null: (): Uint8Array => new Uint8Array([0x05, 0x00]),
  utf8: (text: string): Uint8Array => tlv(0x0c, new TextEncoder().encode(text)),
  utcTime: (text: string): Uint8Array => tlv(0x17, ascii(text)),
  generalizedTime: (text: string): Uint8Array => tlv(0x18, ascii(text)),
  /** `[n] EXPLICIT`: the tagged element holds one element of its own. */
  explicit: (tag: number, ...parts: Uint8Array[]): Uint8Array => tlv(0xa0 | tag, ...parts),
  /** `[n] IMPLICIT` over a SET: the tag of the SET gives way to the number. */
  implicitSet: (tag: number, ...parts: Uint8Array[]): Uint8Array => tlv(0xa0 | tag, ...parts),
  /** `[n]` over an octet string: the identifier of a key. */
  implicitOctet: (tag: number, bytes: Uint8Array): Uint8Array => tlv(0x80 | tag, bytes),
  /** `[4]` a directory name, as a general name of a time stamping authority. */
  directoryName: (name: Uint8Array): Uint8Array => tlv(0xa4, name),
  /** A UniversalString: four bytes for every code point. */
  universalString: (bytes: Uint8Array): Uint8Array => tlv(0x1c, bytes),
};

/** The algorithm of a signature: the scheme and the digest it names. */
export const algorithm = {
  rsaSha256: (): Uint8Array => der.sequence(der.oid(OIDS.sha256WithRsa), der.null()),
  rsaSha1: (): Uint8Array => der.sequence(der.oid(OIDS.sha1WithRsa), der.null()),
  ecdsaSha256: (): Uint8Array => der.sequence(der.oid(OIDS.ecdsaWithSha256)),
  ecdsaSha1: (): Uint8Array => der.sequence(der.oid(OIDS.ecdsaWithSha1)),
  digest: (oid: string): Uint8Array => der.sequence(der.oid(oid), der.null()),
};

const NAME_OIDS: Record<string, string> = { CN: '2.5.4.3', O: '2.5.4.10', OU: '2.5.4.11', C: '2.5.4.6' };

/** A name of a directory: `CN=Ada Lovelace, O=Analytical Engines`. */
export function name(parts: Record<string, string>): { readonly der: Uint8Array; readonly label: string } {
  const entries = Object.entries(parts);
  return {
    der: der.sequence(
      ...entries.map(([short, value]) => der.set(der.sequence(der.oid(NAME_OIDS[short] ?? short), der.utf8(value)))),
    ),
    label: entries.map(([short, value]) => `${short}=${value}`).join(', '),
  };
}

export interface Identity {
  readonly name: Uint8Array;
  /** The name of the certificate that issued this one, which a signer names beside its serial number. */
  readonly issuerName: Uint8Array;
  readonly label: string;
  readonly spki: Uint8Array;
  readonly privateKey: CryptoKey;
  readonly certificate: Uint8Array;
  readonly kind: 'RSA' | 'EC';
  readonly serial: number;
}

export async function digestOf(algorithm: string, data: Uint8Array): Promise<Uint8Array> {
  return bytesOf(await crypto.subtle.digest(algorithm, data as BufferSource));
}

/**
 * An ECDSA signature of WebCrypto is `r` beside `s`; a signature in a PKCS#7
 * structure is the pair as two integers.
 */
function pairOf(raw: Uint8Array): Uint8Array {
  const half = raw.length / 2;
  const integer = (part: Uint8Array): Uint8Array => {
    const first = part.findIndex((byte) => byte !== 0);
    const significant = part.subarray(first < 0 ? part.length - 1 : first);
    const value = significant.reduce((sum, byte) => sum * 256n + BigInt(byte), 0n);
    return der.integer(value);
  };
  return der.sequence(integer(raw.subarray(0, half)), integer(raw.subarray(half)));
}

export async function sign(
  key: CryptoKey,
  kind: Identity['kind'],
  hash: string,
  data: Uint8Array,
): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign(
    kind === 'RSA' ? { name: 'RSASSA-PKCS1-v1_5', hash } : { name: 'ECDSA', hash },
    key,
    data as BufferSource,
  );
  return kind === 'RSA' ? bytesOf(signature) : pairOf(bytesOf(signature));
}

export interface IdentityOptions {
  /** The certificate that issues this one; none makes the certificate its own issuer. */
  readonly issuer?: Identity;
  readonly kind?: 'RSA' | 'EC';
  readonly serial?: number;
  readonly hash?: 'SHA-256' | 'SHA-1';
  /** Gives the certificate the extension that names its key. */
  readonly keyIdentifier?: boolean;
  /** The name of the subject as DER, in an encoding of the fixture's choice; `subject` where none. */
  readonly subjectDer?: Uint8Array;
}

export async function identity(
  subject: Record<string, string>,
  { issuer, kind = 'RSA', serial = 1, hash = 'SHA-256', keyIdentifier = false, subjectDer }: IdentityOptions = {},
): Promise<Identity> {
  const pair = (await crypto.subtle.generateKey(
    kind === 'RSA'
      ? { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash }
      : { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as unknown as CryptoKeyPair;
  const spki = bytesOf(await crypto.subtle.exportKey('spki', pair.publicKey));
  const own = subjectDer === undefined ? name(subject) : { der: subjectDer, label: '' };
  const issuerName = issuer?.name ?? own.der;
  const issuerKind = issuer?.kind ?? kind;
  const signedWith =
    issuerKind === 'RSA'
      ? hash === 'SHA-1' ? algorithm.rsaSha1() : algorithm.rsaSha256()
      : hash === 'SHA-1' ? algorithm.ecdsaSha1() : algorithm.ecdsaSha256();
  const extension = der.sequence(
    der.oid(OIDS.subjectKeyIdentifier),
    der.octetString(der.octetString(await digestOf('SHA-256', spki))),
  );
  const tbs = der.sequence(
    der.explicit(0, der.integer(2)),
    der.integer(serial),
    signedWith,
    issuerName,
    der.sequence(der.utcTime('250101000000Z'), der.utcTime('350101000000Z')),
    own.der,
    spki,
    der.explicit(3, der.sequence(...(keyIdentifier ? [extension] : []))),
  );
  const signature = await sign(issuer?.privateKey ?? pair.privateKey, issuerKind, hash, tbs);
  const { privateKey } = pair;
  const certificate = der.sequence(tbs, signedWith, der.bitString(signature));
  return { name: own.der, issuerName, label: own.label, spki, privateKey, certificate, kind, serial };
}

/** A root, an intermediate it issued, a signer the intermediate issued, a signer on its own, an EC signer, an authority of time stamps and a signer with a key of SHA-1. */
export interface Identities {
  readonly root: Identity;
  readonly middle: Identity;
  readonly signer: Identity;
  readonly lone: Identity;
  readonly ec: Identity;
  readonly tsa: Identity;
  readonly weak: Identity;
}

let made: Promise<Identities> | null = null;

/** The identities every test of the signatures shares; the keys are made once. */
export function identities(): Promise<Identities> {
  made ??= (async () => {
    const root = await identity({ CN: 'Harbour Root', O: 'Harbour' }, { serial: 7 });
    const middle = await identity({ CN: 'Harbour Middle', O: 'Harbour' }, { issuer: root, serial: 8 });
    return {
      root,
      middle,
      signer: await identity({ CN: 'Ada Lovelace', O: 'Analytical Engines' }, { issuer: middle, serial: 42 }),
      lone: await identity({ CN: 'Grace Hopper' }, { serial: 3 }),
      ec: await identity({ CN: 'Edwards Curve' }, { kind: 'EC', serial: 5 }),
      tsa: await identity({ CN: 'Time Authority', O: 'Harbour' }, { serial: 9 }),
      // WebCrypto binds an RSA key to the hash it was made for: a signature
      // of SHA-1 takes a key of SHA-1.
      weak: await identity({ CN: 'Weak Hash' }, { serial: 11, hash: 'SHA-1' }),
    };
  })();
  return made;
}
