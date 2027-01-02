import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLDS, notChecked } from '../../src/core/signature';
import { inspectSignatures } from '../../src/pdf/signatureInspect';
import type { SignatureView } from '../../src/pdf/signatureInspect';
import {
  changed,
  concat,
  der,
  identities,
  inPageTree,
  load,
  OIDS,
  signedDocument,
  signedPdf,
  signatureOf,
} from '../signatureFixture';
import type { SignedPdf } from '../signatureFixture';

const inspect = async (pdf: SignedPdf, bytes: Uint8Array = pdf.bytes): Promise<SignatureView[]> => {
  const views = await inspectSignatures(await load(pdf.bytes), bytes);
  expect(views).not.toBeNull();
  return views!;
};

/** The signature with another signing time among its signed attributes, as an editor would leave it. */
function withOtherSigningTime(contents: Uint8Array): Uint8Array {
  const needle = der.oid(OIDS.signingTime);
  const at = contents.findIndex((_, index) => needle.every((byte, offset) => contents[index + offset] === byte));
  const copy = new Uint8Array(contents);
  // The time follows the identifier: the SET, the tag of the time, its length, the year.
  copy[at + needle.length + 4]! ^= 1;
  return copy;
}

/** A SHA-224 digest, which WebCrypto of the platform does not offer. */
const sha224 = (data: Uint8Array): Uint8Array => new Uint8Array(createHash('sha224').update(data).digest());

const APPENDED = new TextEncoder().encode('\n% a note after the signature\n');

describe('the integrity of the signed bytes (AT-A01)', () => {
  it('AT-A01 holds where the signed bytes equal the digest the signature carries', async () => {
    const { pdf } = await signedDocument();
    const [view, ...more] = await inspect(pdf);
    expect(more).toEqual([]);
    expect(view).toMatchObject({
      name: 'Signature1',
      page: 0,
      integrity: HOLDS,
      signature: HOLDS,
      outside: null,
      digest: { name: 'SHA-256', weak: false },
    });
    // The place of the signature itself is not part of the digest.
    const inPlace = changed(pdf.bytes, pdf.places[0]!.end - 10);
    expect((await inspect(pdf, inPlace))[0]).toMatchObject({ integrity: HOLDS, signature: HOLDS });
  });

  it('AT-A01 fails where a byte inside the byte range changed, and says so for the signature too', async () => {
    const { pdf } = await signedDocument();
    const [view] = await inspect(pdf, changed(pdf.bytes, inPageTree(pdf)));
    expect(view!.integrity).toEqual({ check: 'fails' });
    // The signature still signs its attributes; the bytes no longer equal the digest among them.
    expect(view!.signature).toEqual(HOLDS);
  });

  it('AT-A01 names the bytes appended after a signature, which stays intact', async () => {
    const { pdf } = await signedDocument();
    const [view] = await inspect(pdf, concat([pdf.bytes, APPENDED]));
    expect(view!.integrity).toEqual(HOLDS);
    expect(view!.outside).toEqual({ bytes: APPENDED.length, sealedBy: null });
  });

  it('AT-A01 names the later signature that seals the bytes outside the range of an earlier one', async () => {
    const who = await identities();
    const pdf = await signedPdf([
      { make: signatureOf(who), covers: 'next' },
      { make: signatureOf(who, { signer: who.lone, chain: [] }) },
    ]);
    const [first, second] = await inspect(pdf);
    expect(first!.integrity).toEqual(HOLDS);
    expect(first!.outside).toEqual({ bytes: pdf.bytes.length - pdf.widgets[1]!, sealedBy: 'Signature2' });
    expect(second).toMatchObject({ integrity: HOLDS, outside: null, standing: { kind: 'self-signed' } });

    // A later signature that does not hold seals nothing.
    const broken = await signedPdf([
      { make: signatureOf(who), covers: 'next' },
      { make: signatureOf(who, { broken: true }) },
    ]);
    expect((await inspect(broken))[0]!.outside!.sealedBy).toBeNull();
  });

  it('AT-A01 checks nothing where the byte range runs outside the file', async () => {
    const { pdf } = await signedDocument({}, { range: [0, 100, 200, 99999999] });
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('byte range outside the file'));
    // The signature signs its attributes whatever the range says: it holds, and says nothing about the bytes.
    expect(view!.signature).toEqual(HOLDS);
  });
});

describe('the hole of the byte range (AT-A07)', () => {
  /** A document with the place of its signature and its length, signed by nobody. */
  const bare = async (): Promise<SignedPdf> => signedPdf([{ make: async () => new Uint8Array([0]) }]);

  it('AT-A07 leaves the place of the signature out of the bytes outside its range, be it the digits alone or the whole entry', async () => {
    const digitsOnly = (await signedDocument()).pdf;
    expect((await inspect(digitsOnly))[0]!.outside).toBeNull();

    const { pdf } = await signedDocument();
    const brackets = pdf.places[0]!.end;
    const total = pdf.bytes.length;
    const name = new TextDecoder().decode(pdf.bytes).indexOf('/Contents');
    // A signer that signed neither the name of the entry nor its brackets.
    const wholeEntry = await signedPdf([{ make: signatureOf(await identities()), range: [0, name, brackets + 1, total - brackets - 1] }]);
    const [view] = await inspect(wholeEntry);
    expect(view!.integrity).toEqual(HOLDS);
    expect(view!.outside).toBeNull();
  });

  it('AT-A07 names every byte outside a range that signs ten bytes at each end of the file, though the signature holds', async () => {
    const probe = await bare();
    const total = probe.bytes.length;
    const pdf = await signedPdf([{ make: signatureOf(await identities()), range: [0, 10, total - 10, 10] }]);

    const [view] = await inspect(pdf);

    expect(view!.integrity).toEqual(HOLDS);
    expect(view!.signature).toEqual(HOLDS);
    // Everything but the twenty signed bytes and the entry of the signature: its name, its brackets and its digits.
    const entry = probe.places[0]!.end + 1 - new TextDecoder().decode(probe.bytes).indexOf('/Contents');
    expect(view!.outside).toEqual({ bytes: total - 20 - entry, sealedBy: null });
  });

  it('AT-A07 names the bytes of a hole wider than the entry of the signature, on both sides of it', async () => {
    const probe = await bare();
    const { start, end } = probe.places[0]!;
    const total = probe.bytes.length;
    // The hole takes forty bytes around the digits of the signature; its entry is the digits, their brackets and their name.
    const pdf = await signedPdf([{ make: signatureOf(await identities()), range: [0, start - 40, end + 40, total - end - 40] }]);

    const [view] = await inspect(pdf);

    expect(view!.integrity).toEqual(HOLDS);
    expect(view!.outside).toEqual({ bytes: 80 - 12, sealedBy: null });
  });
});

describe('the signature of the signer (AT-A02)', () => {
  it('AT-A02 verifies a signature of an RSA key and one of an ECDSA key over the signed attributes', async () => {
    const who = await identities();
    const rsa = await signedPdf([{ make: signatureOf(who) }]);
    const [first] = await inspect(rsa);
    expect(first).toMatchObject({
      integrity: HOLDS,
      signature: HOLDS,
      chain: HOLDS,
      certificate: {
        subject: 'CN=Ada Lovelace, O=Analytical Engines',
        issuer: 'CN=Harbour Middle, O=Harbour',
        serial: '2a',
        validity: 'in time',
        key: { kind: 'RSA', bits: 2048, namedCurve: null },
      },
      standing: { kind: 'chain', path: ['CN=Ada Lovelace, O=Analytical Engines', 'CN=Harbour Middle, O=Harbour', 'CN=Harbour Root, O=Harbour'], missing: null },
    });

    const ec = await signedPdf([{ make: signatureOf(who, { signer: who.ec, chain: [] }) }]);
    const [second] = await inspect(ec);
    expect(second).toMatchObject({
      integrity: HOLDS,
      signature: HOLDS,
      certificate: { subject: 'CN=Edwards Curve', validity: 'in time', key: { kind: 'EC', bits: null, namedCurve: 'P-256' } },
      standing: { kind: 'self-signed' },
    });
  });

  it('AT-A02 fails where a signed attribute changed after the signature was made', async () => {
    const who = await identities();
    const pdf = await signedPdf([
      { make: async (signed) => withOtherSigningTime(await signatureOf(who)(signed)) },
    ]);
    const [view] = await inspect(pdf);
    // The bytes still equal the digest among the attributes — but a digest that no key signed proves nothing.
    expect(view!.integrity).toEqual(notChecked('signature does not hold'));
    expect(view!.signature).toEqual({ check: 'fails' });
  });

  it('AT-A02 leaves the integrity not checked where the platform digests but refuses to verify', async () => {
    const { pdf } = await signedDocument();
    const doc = await load(pdf.bytes);
    const real = crypto.subtle;
    const platform = {
      digest: real.digest.bind(real),
      verify: () => Promise.reject(new Error('not supported')),
      importKey: real.importKey.bind(real),
    } as unknown as SubtleCrypto;
    const [view] = (await inspectSignatures(doc, pdf.bytes, platform))!;
    expect(view!.integrity).toEqual(notChecked('unsupported algorithm'));
    expect(view!.signature).toEqual(notChecked('unsupported algorithm'));

    // A digest that differs is broken whatever the signature says.
    const [changedView] = (await inspectSignatures(doc, changed(pdf.bytes, inPageTree(pdf)), platform))!;
    expect(changedView!.integrity).toEqual({ check: 'fails' });
  });

  it('AT-A02 verifies a signature that signs the bytes of the document without attributes', async () => {
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who, { attributes: false }) }]);
    expect((await inspect(pdf))[0]).toMatchObject({ integrity: HOLDS, signature: HOLDS });
    const [view] = await inspect(pdf, changed(pdf.bytes, inPageTree(pdf)));
    expect(view!.integrity).toEqual({ check: 'fails' });
  });

  it('AT-A02 names a signature whose certificate the structure does not carry', async () => {
    const who = await identities();
    const pdf = await signedPdf([
      { make: async (signed) => (await signatureOf(who)(signed)).slice(0, 400) },
    ]);
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('unreadable'));
  });
});

describe('the digests and the engine (AT-A04)', () => {
  it('AT-A04 computes a SHA-1 digest and marks it weak', async () => {
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who, { signer: who.weak, chain: [], digest: OIDS.sha1 }) }]);
    expect((await inspect(pdf))[0]).toMatchObject({
      integrity: HOLDS,
      signature: HOLDS,
      digest: { name: 'SHA-1', weak: true },
    });
  });

  it('AT-A04 checks nothing for MD5 and names the digest as weak', async () => {
    const { pdf } = await signedDocument({ digest: OIDS.md5 });
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('digest weak'));
    expect(view!.signature).toEqual(notChecked('digest weak'));
    expect(view!.digest).toEqual({ name: 'MD5', algorithm: null, weak: true });
  });

  it('AT-A04 checks nothing for a digest it does not know', async () => {
    const { pdf } = await signedDocument({ digest: '1.2.3.4.5' });
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('digest unknown'));
    expect(view!.signature).toEqual(notChecked('digest unknown'));
    expect(view!.digest).toBeNull();
  });

  it('AT-A04 checks nothing where the platform does not offer the digest', async () => {
    const who = await identities();
    const pdf = await signedPdf([
      { make: (signed) => signatureOf(who, { digest: OIDS.sha224, messageDigest: sha224(signed) })(signed) },
    ]);
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('digest not offered'));
    // The signature signs its attributes with SHA-256 all the same; only the digest of the bytes is missing.
    expect(view!.signature).toEqual(HOLDS);
    expect(view!.digest).toEqual({ name: 'SHA-224', algorithm: 'SHA-224', weak: false });
  });

  it('AT-A04 checks the signature of nothing where the platform refuses its algorithm', async () => {
    const { pdf } = await signedDocument();
    const doc = await load(pdf.bytes);
    const real = crypto.subtle;
    const platform = {
      digest: () => Promise.reject(new Error('not supported')),
      verify: () => Promise.reject(new Error('not supported')),
      importKey: real.importKey.bind(real),
    } as unknown as SubtleCrypto;
    const [view] = (await inspectSignatures(doc, pdf.bytes, platform))!;
    expect(view!.integrity).toEqual(notChecked('digest not offered'));
    expect(view!.signature).toEqual(notChecked('unsupported algorithm'));
  });

  it('AT-A04 checks nothing without WebCrypto', async () => {
    const { pdf } = await signedDocument();
    const doc = await load(pdf.bytes);
    vi.stubGlobal('crypto', undefined);
    const [view] = (await inspectSignatures(doc, pdf.bytes))!;
    expect(view!.integrity).toEqual(notChecked('no webcrypto'));
    expect(view!.signature).toEqual(notChecked('no webcrypto'));
    expect(view!.chain).toEqual(notChecked('no webcrypto'));
    expect(view!.digest).toEqual({ name: 'SHA-256', algorithm: 'SHA-256', weak: false });
  });

  it('checks nothing for a kind of signature the inspection does not know', async () => {
    const { pdf } = await signedDocument({}, { subFilter: 'adbe.x509.rsa_sha1' });
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual(notChecked('unsupported signature kind'));
    expect(view!.signature).toEqual(notChecked('unsupported signature kind'));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
