/**
 * The inspection of many signatures, and of one that cannot be read (§11.5,
 * #170, #171).
 *
 * Every signature of a document is checked against the bytes of the file. The
 * checks run one after the other: a file with many signatures copies and
 * digests its signed bytes once at a time, not all at once. A number of
 * signatures past the cap is listed and not checked. A certificate that
 * carries a name no character has does not cost the inspection its other
 * signatures.
 */
import { describe, expect, it, vi } from 'vitest';

import { HOLDS, notChecked } from '../../src/core/signature';
import { derText, readDer } from '../../src/pdf/der';
import { inspectSignatures, MAX_INSPECTED_SIGNATURES } from '../../src/pdf/signatureInspect';
import type { SignatureView } from '../../src/pdf/signatureInspect';
import { der, identity } from '../derFixture';
import type { Identities } from '../derFixture';
import { cms, digestOf, identities, load, signedPdf, signatureOf } from '../signatureFixture';
import type { Seal, SignedPdf } from '../signatureFixture';

const fault = vi.hoisted(() => ({ next: false }));
// One check of a signature throws the way a reader of bytes can; the other checks see the real one.
vi.mock('../../src/pdf/signatureVerify', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/pdf/signatureVerify')>();
  const checkCms: typeof real.checkCms = (...args) => {
    if (!fault.next) return real.checkCms(...args);
    fault.next = false;
    return Promise.reject(new RangeError('Invalid code point'));
  };
  return { ...real, checkCms };
});

const inspect = async (pdf: SignedPdf, subtle?: SubtleCrypto): Promise<SignatureView[]> => {
  const views = await inspectSignatures(await load(pdf.bytes), pdf.bytes, subtle);
  expect(views).not.toBeNull();
  return views!;
};

/** WebCrypto as the inspection sees it, counting how many of its calls stand open at once. */
function countingSubtle(): { subtle: SubtleCrypto; peak: () => number } {
  const real = crypto.subtle;
  let open = 0;
  let peak = 0;
  const counted = ['digest', 'importKey', 'verify'];
  const subtle = new Proxy(real, {
    get: (target, name: string) => {
      const method = Reflect.get(target, name, target) as (...args: unknown[]) => unknown;
      if (typeof method !== 'function' || !counted.includes(name)) return method;
      return (...args: unknown[]) => {
        open += 1;
        peak = Math.max(peak, open);
        return Promise.resolve(method.apply(target, args)).finally(() => {
          open -= 1;
        });
      };
    },
  }) as unknown as SubtleCrypto;
  return { subtle, peak: () => peak };
}

/** Seals of the signer, each made over the file as it stands then: a seal's byte range stops at the seal after it, the last one runs to the end. */
const sealsOf = (who: Identities, count: number): Seal[] =>
  Array.from({ length: count }, (_, index) => ({ make: signatureOf(who), ...(index < count - 1 ? { covers: 'next' as const } : {}) }));

describe('the inspection of the signatures of a document', () => {
  it('AT-T76 checks the signatures one after the other, so one copy of the signed bytes stands at a time', async () => {
    const { subtle, peak } = countingSubtle();

    const views = await inspect(await signedPdf(sealsOf(await identities(), 12)), subtle);

    expect(views).toHaveLength(12);
    expect(views.every((view) => view.integrity.check === 'holds' && view.signature.check === 'holds')).toBe(true);
    expect(peak()).toBe(1);
  });

  it('AT-T77 lists the signatures past the cap and checks none of them', async () => {
    const CAP = 64;
    expect(MAX_INSPECTED_SIGNATURES).toBe(CAP);
    const seals = sealsOf(await identities(), CAP + 2);

    const views = await inspect(await signedPdf(seals));

    expect(views).toHaveLength(seals.length);
    expect(views.slice(0, CAP).every((view) => view.signature.check === 'holds')).toBe(true);
    for (const view of views.slice(CAP)) {
      expect(view).toMatchObject({
        integrity: notChecked('too many signatures'),
        signature: notChecked('too many signatures'),
        chain: notChecked('too many signatures'),
        digest: null,
        certificate: null,
        outside: null,
        stamp: null,
      });
    }
  });

  it('AT-T78 reads the name of a certificate whose code points no character has, and keeps the other signatures', async () => {
    const who = await identities();
    // A common name as a UniversalString whose only code point lies beyond the format.
    const oddName = der.sequence(der.set(der.sequence(der.oid('2.5.4.3'), der.universalString(Uint8Array.of(0xff, 0xff, 0xff, 0xff)))));
    const odd = await identity({}, { issuer: who.middle, serial: 99, subjectDer: oddName });
    const pdf = await signedPdf([
      {
        make: async (signed) =>
          cms({ signer: odd, chain: [who.middle, who.root], messageDigest: await digestOf('SHA-256', signed), signed }),
        covers: 'next',
      },
      { make: signatureOf(who) },
    ]);

    const views = await inspect(pdf);

    expect(views[0]).toMatchObject({ integrity: HOLDS, signature: HOLDS, chain: HOLDS, certificate: { subject: 'CN=\ufffd' } });
    expect(views[1]).toMatchObject({ integrity: HOLDS, signature: HOLDS });
  });

  it('AT-T79 keeps the other signatures where the check of one throws', async () => {
    const pdf = await signedPdf(sealsOf(await identities(), 2));
    fault.next = true;

    const views = await inspect(pdf);

    expect(views[0]).toMatchObject({
      name: 'Signature1',
      integrity: notChecked('unreadable'),
      signature: notChecked('unreadable'),
      chain: notChecked('unreadable'),
      certificate: null,
    });
    expect(views[1]).toMatchObject({ name: 'Signature2', integrity: HOLDS, signature: HOLDS });
  });
});

describe('the text of a UniversalString (AT-T78)', () => {
  /** The text of a UniversalString that carries the code points given. */
  const textOf = (points: Uint8Array): string => {
    const bytes = der.universalString(points);
    return derText(bytes, readDer(bytes) ?? undefined);
  };

  it('AT-T78 reads a code point no character has as the replacement sign', () => {
    expect(textOf(Uint8Array.of(0xff, 0xff, 0xff, 0xff))).toBe('\ufffd');
    // A surrogate has no character of its own either.
    expect(textOf(Uint8Array.of(0x00, 0x00, 0xd8, 0x00))).toBe('\ufffd');
    expect(textOf(Uint8Array.of(0x00, 0x00, 0x00, 0x41, 0x00, 0x01, 0xf6, 0x00))).toBe('A😀');
  });

  it('AT-T78 reads a name of any length without a limit of its own', () => {
    const wide = textOf(new Uint8Array(4 * 200_000));
    expect(wide).toHaveLength(200_000);
  });
});
