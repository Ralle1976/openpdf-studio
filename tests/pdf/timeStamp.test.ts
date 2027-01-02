import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLDS, notChecked } from '../../src/core/signature';
import { inspectSignatures } from '../../src/pdf/signatureInspect';
import type { SignatureView } from '../../src/pdf/signatureInspect';
import { checkSignatureStamp, checkTimeStamp } from '../../src/pdf/timeStamp';
import {
  digestOf,
  identities,
  load,
  OIDS,
  signedPdf,
  signatureOf,
  timeStamp,
} from '../signatureFixture';
import type { SignedPdf } from '../signatureFixture';

const inspect = async (pdf: SignedPdf): Promise<SignatureView[]> => {
  const views = await inspectSignatures(await load(pdf.bytes), pdf.bytes);
  expect(views).not.toBeNull();
  return views!;
};

/** A document time stamp over the signed bytes, the way an authority leaves it. */
const documentStamp =
  (broken = false) =>
  async (signed: Uint8Array) =>
    timeStamp((await identities()).tsa, await digestOf('SHA-256', signed), { broken });

/** A time stamp a signer left on its signature; another imprint where `imprint` names one. */
const signatureStamp =
  (broken = false, imprint?: Uint8Array) =>
  async (signature: Uint8Array) =>
    timeStamp((await identities()).tsa, imprint ?? (await digestOf('SHA-256', signature)), { broken });

describe('a time stamp token (AT-A05)', () => {
  it('AT-A05 holds where its imprint is the digest of the stamped bytes and its authority signed it', async () => {
    const who = await identities();
    const stamped = new Uint8Array(64).fill(7);
    const stampToken = await timeStamp(who.tsa, await digestOf('SHA-256', stamped));
    expect(await checkTimeStamp(crypto.subtle, stampToken, stamped)).toMatchObject({
      time: '2026-06-01 12:00:00',
      authority: 'CN=Time Authority',
      digest: { name: 'SHA-256' },
      imprint: HOLDS,
      stampToken: HOLDS,
    });
  });

  it('AT-A05 fails the imprint where the bytes are not the stamped ones, and the token where nobody signed it', async () => {
    const who = await identities();
    const stampToken = await timeStamp(who.tsa, await digestOf('SHA-256', new Uint8Array(64)));
    const other = await checkTimeStamp(crypto.subtle, stampToken, new Uint8Array(64).fill(1));
    expect(other).toMatchObject({ imprint: { check: 'fails' }, stampToken: HOLDS });

    const forged = await timeStamp(who.tsa, await digestOf('SHA-256', new Uint8Array(64)), { broken: true });
    expect(await checkTimeStamp(crypto.subtle, forged, new Uint8Array(64))).toMatchObject({
      imprint: notChecked('signature does not hold'),
      stampToken: { check: 'fails' },
    });
  });

  it('AT-A05 checks nothing without WebCrypto, and reads no token where the bytes hold none', async () => {
    const who = await identities();
    const real = crypto.subtle;
    const stampToken = await timeStamp(who.tsa, new Uint8Array(32));
    expect(await checkTimeStamp(real, new Uint8Array(8), new Uint8Array(64))).toBeNull();
    vi.stubGlobal('crypto', undefined);
    expect(await checkTimeStamp(undefined, stampToken, new Uint8Array(64))).toMatchObject({
      time: '2026-06-01 12:00:00',
      imprint: notChecked('no webcrypto'),
      stampToken: notChecked('no webcrypto'),
    });
  });
});

describe('a document time stamp in a PDF (AT-A05)', () => {
  it('AT-A05 reads the time and the authority and holds where the imprint is the digest of the document', async () => {
    const pdf = await signedPdf([{ timeStamp: true, make: documentStamp() }]);
    const [view] = await inspect(pdf);
    expect(view).toMatchObject({
      name: 'Signature1',
      page: 0,
      timeStamp: true,
      integrity: HOLDS,
      signature: HOLDS,
      outside: null,
      certificate: null,
    });
    expect(view!.stamp).toMatchObject({
      time: '2026-06-01 12:00:00',
      authority: 'CN=Time Authority',
      digest: { name: 'SHA-256' },
      imprint: HOLDS,
      stampToken: HOLDS,
    });
  });

  it('AT-A05 fails the integrity of a time stamp whose imprint matches nothing in the file', async () => {
    const pdf = await signedPdf([{ timeStamp: true, make: async () => timeStamp((await identities()).tsa, new Uint8Array(32)) }]);
    const [view] = await inspect(pdf);
    expect(view!.integrity).toEqual({ check: 'fails' });
    // The authority signed the token it made: the token speaks of other bytes.
    expect(view!.signature).toEqual(HOLDS);
  });

  it('AT-A05 leaves the integrity of a document time stamp not checked where nobody signed the token', async () => {
    const pdf = await signedPdf([{ timeStamp: true, make: documentStamp(true) }]);
    const [view] = await inspect(pdf);
    // The imprint is the digest of the document, but an imprint nobody signed is no proof of it.
    expect(view!.integrity).toEqual(notChecked('signature does not hold'));
    expect(view!.signature).toEqual({ check: 'fails' });
  });
});

describe('the time stamp a signer left on its signature (AT-A05)', () => {
  it('AT-A05 holds where the imprint is the digest of the signature and the authority signed the token', async () => {
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who, { stamp: signatureStamp() }) }]);
    const [view] = await inspect(pdf);
    expect(view).toMatchObject({
      integrity: HOLDS,
      signature: HOLDS,
      stamp: { time: '2026-06-01 12:00:00', authority: 'CN=Time Authority', imprint: HOLDS, stampToken: HOLDS },
    });
  });

  it('AT-A05 fails the imprint where the token stamps another signature, and the token where nobody signed it', async () => {
    const who = await identities();
    const other = await signedPdf([{ make: signatureOf(who, { stamp: signatureStamp(false, new Uint8Array(32)) }) }]);
    expect((await inspect(other))[0]!.stamp).toMatchObject({ imprint: { check: 'fails' }, stampToken: HOLDS });

    const forged = await signedPdf([{ make: signatureOf(who, { stamp: signatureStamp(true) }) }]);
    expect((await inspect(forged))[0]!.stamp).toMatchObject({ imprint: notChecked('signature does not hold'), stampToken: { check: 'fails' } });
  });

  it('reads no stamp from a signature that carries none', async () => {
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who) }]);
    expect((await inspect(pdf))[0]!.stamp).toBeNull();
    expect(await checkSignatureStamp(crypto.subtle, await signatureOf(who)(pdf.signed[0]!))).toBeNull();
  });
});

describe('a token of the shape RFC 3161 asks for (AT-T73)', () => {
  const stamped = new Uint8Array(64).fill(7);

  it('AT-T73 holds where the authority signed its attributes and their digest is the digest of the stamped information', async () => {
    const who = await identities();
    const stampToken = await timeStamp(who.tsa, await digestOf('SHA-256', stamped), { attributes: true });
    expect(await checkTimeStamp(crypto.subtle, stampToken, stamped)).toMatchObject({
      time: '2026-06-01 12:00:00',
      authority: 'CN=Time Authority',
      imprint: HOLDS,
      stampToken: HOLDS,
    });
  });

  it('AT-T74 fails the token where the information it carries is not the one the authority signed', async () => {
    const who = await identities();
    const stampToken = await timeStamp(who.tsa, await digestOf('SHA-256', stamped), { attributes: true, anotherTime: '20300101000000Z' });
    // The imprint is the digest of the bytes, but the time the token shows is attested by nobody.
    expect(await checkTimeStamp(crypto.subtle, stampToken, stamped)).toMatchObject({
      time: '2030-01-01 00:00:00',
      imprint: notChecked('signature does not hold'),
      stampToken: { check: 'fails' },
    });
  });

  it('AT-T74 checks nothing of a token whose attributes name the content of a document, not a time stamp', async () => {
    const who = await identities();
    const stampToken = await timeStamp(who.tsa, await digestOf('SHA-256', stamped), { attributes: true, contentType: OIDS.idData });
    expect(await checkTimeStamp(crypto.subtle, stampToken, stamped)).toMatchObject({
      imprint: notChecked('other content'),
      stampToken: notChecked('other content'),
    });
  });

  it('AT-T73 holds a document time stamp of that shape in a PDF', async () => {
    const pdf = await signedPdf([
      {
        timeStamp: true,
        make: async (signed) => timeStamp((await identities()).tsa, await digestOf('SHA-256', signed), { attributes: true }),
      },
    ]);
    const [view] = await inspect(pdf);
    expect(view).toMatchObject({ integrity: HOLDS, signature: HOLDS, stamp: { imprint: HOLDS, stampToken: HOLDS } });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
