// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PDFDocument } from '@cantoo/pdf-lib';

import { AA_BODY, contrastRatio } from '../../src/core/contrast';
import type { DocumentState } from '../../src/state/types';
import { LocaleProvider } from '../../src/ui/locale';
import { SignaturesPanel } from '../../src/ui/SignaturesPanel';
import { makeDocState } from '../state/fixture';
import {
  changed,
  identities,
  inPageTree,
  load,
  OIDS,
  signedDocument,
  signedPdf,
  signatureOf,
} from '../signatureFixture';

afterEach(() => {
  cleanup();
});

interface Mount {
  locale?: 'en' | 'de';
  onLocateField?: (name: string, pageIndex: number) => void;
}

const tree = (doc: DocumentState, { locale = 'en', onLocateField }: Mount = {}) => (
  // A language the profile remembers is read only while the keeping is on (#149).
  <LocaleProvider storage={{ getItem: () => locale, setItem: () => undefined }} languages={[]} keeping={() => true}>
    <SignaturesPanel doc={doc} onLocateField={onLocateField} />
  </LocaleProvider>
);

/** A file of bytes: a copy of its own, so the file takes an `ArrayBuffer` and not a view. */
function fileOf(bytes: Uint8Array, name: string): File {
  const own = new Uint8Array(new ArrayBuffer(bytes.length));
  own.set(bytes);
  return new File([own], name, { type: 'application/pdf' });
}

/** Bytes as the workbench holds a document: opened, with the file they came from. */
async function opened(bytes: Uint8Array, source = fileOf(bytes, 'signed.pdf')) {
  return makeDocState({ source, pdf: await load(bytes), pageCount: 1 });
}

/** The group, once the check of the signatures has run. */
async function settled(): Promise<HTMLElement> {
  return (await screen.findByRole('listitem')).closest('section')!;
}

/** Every row of the first card: the name of the row and what it says. */
function rowsOf(group: HTMLElement): (string | null)[][] {
  const card = within(group).getAllByRole('listitem')[0]!;
  return [...card.querySelectorAll('.signatures__row')].map((row) => [
    row.querySelector('dt')?.textContent ?? null,
    row.querySelector('dd')?.textContent ?? null,
  ]);
}

describe('the group of the signatures (AT-A06)', () => {
  it('AT-A06 lists a signature with the word of every check and what its certificate says', async () => {
    const { pdf } = await signedDocument({}, { entries: ' /Name (Ada Lovelace) /Reason (Approved) /Location (London)' });
    render(tree(await opened(pdf.bytes)));
    const group = await settled();
    expect(group.getAttribute('aria-label')).toBe('Signatures');
    expect(within(group).getByText('Signature1')).toBeTruthy();
    // The card names its kind, and the row of the check its name.
    expect(within(group).getAllByText('Signature')).toHaveLength(2);
    expect(rowsOf(group)).toEqual([
      ['Integrity', 'Intact'],
      ['Signature', 'Intact'],
      ['Digest algorithm', 'SHA-256'],
      ['Signer', 'Ada Lovelace'],
      [
        'Certificate',
        'CN=Ada Lovelace, O=Analytical EnginesA chain of 3 certificates, ending in a certificate that is its own issuer.',
      ],
      ['Issued by', 'CN=Harbour Middle, O=Harbour'],
      ['Validity', 'In time2025-01-01 00:00 UTC – 2035-01-01 00:00 UTC'],
      ['Key', 'RSA, 2048 bits'],
      ['Serial number', '2a'],
      ['Certificate signatures', 'Intact'],
      ['Signed at', '2026-06-01 12:00 UTC'],
      ['Reason', 'Approved'],
      ['Location', 'London'],
    ]);
    // The word of the check stands in the colour of its status, which the class names.
    const card = within(group).getByRole('listitem');
    expect(card.className).toContain('signatures__item--ok');
    expect(within(card).getAllByText('Intact')[0]!.className).toBe('signatures__status signatures__status--ok');
    // What the check is — and what it is not.
    expect(
      within(group).getByText(
        'The check compares bytes and verifies signatures with the keys the file carries. No trust list and no revocation list is asked.',
      ),
    ).toBeTruthy();
    expect(within(group).queryByText('Checking the signatures...')).toBeNull();
  });

  it('AT-A06 says Broken where a signed byte changed, and keeps the signature apart from the bytes', async () => {
    const { pdf } = await signedDocument();
    const doc = await opened(pdf.bytes, fileOf(changed(pdf.bytes, inPageTree(pdf)), 'signed.pdf'));
    render(tree(doc));
    const group = await settled();
    expect(rowsOf(group).slice(0, 2)).toEqual([
      ['Integrity', 'Broken'],
      ['Signature', 'Intact'],
    ]);
    const card = within(group).getByRole('listitem');
    expect(card.className).toContain('signatures__item--bad');
    expect(within(card).getAllByText('Broken')[0]!.className).toBe('signatures__status signatures__status--bad');
  });

  it('AT-A06 names why a check was not made, and marks a weak digest', async () => {
    const kind = await signedDocument({}, { subFilter: 'adbe.x509.rsa_sha1' });
    const view = render(tree(await opened(kind.pdf.bytes)));
    let group = await settled();
    expect(rowsOf(group).slice(0, 2)).toEqual([
      ['Integrity', 'Not checked: This kind of signature is not checked.'],
      ['Signature', 'Not checked: This kind of signature is not checked.'],
    ]);
    expect(within(group).getByRole('listitem').className).toContain('signatures__item--warn');
    view.unmount();

    const weak = await signedDocument({ signer: (await identities()).weak, chain: [], digest: OIDS.sha1 });
    render(tree(await opened(weak.pdf.bytes)));
    group = await settled();
    expect(rowsOf(group).slice(0, 3)).toEqual([
      ['Integrity', 'Intact'],
      ['Signature', 'Intact'],
      ['Digest algorithm', 'SHA-1weak digest'],
    ]);
    // A digest that was computed and found weak is said so beside its name.
    expect(within(group).getByText('weak digest').className).toBe('signatures__status signatures__status--warn');
  });

  it('AT-A06 shows no group over a document without a signature', async () => {
    const blank = await PDFDocument.create();
    blank.addPage();
    render(tree(await opened(await blank.save())));
    expect(screen.queryByText('Signatures')).toBeNull();
    expect(screen.queryByText('Checking the signatures...')).toBeNull();
  });

  it('AT-A06 shows the result of a document only while that document is open', async () => {
    const { pdf } = await signedDocument();
    const view = render(tree(await opened(pdf.bytes)));
    await settled();

    // The next document is open before its bytes were read.
    const who = await identities();
    const other = await signedPdf([{ make: signatureOf(who, { signer: who.lone, chain: [] }) }]);
    const slow = fileOf(other.bytes, 'other.pdf') as File & { arrayBuffer: () => Promise<ArrayBuffer> };
    slow.arrayBuffer = () => new Promise(() => undefined);
    view.rerender(tree(await opened(other.bytes, slow)));
    expect(screen.getByText('Checking the signatures...')).toBeTruthy();
    expect(screen.queryByText('CN=Ada Lovelace, O=Analytical Engines')).toBeNull();
  });

  it('AT-A06 names a file it could not read, and gives no status instead', async () => {
    const { pdf } = await signedDocument();
    const gone = fileOf(pdf.bytes, 'signed.pdf') as File & { arrayBuffer: () => Promise<ArrayBuffer> };
    gone.arrayBuffer = () => Promise.reject(new Error('gone'));
    render(tree(await opened(pdf.bytes, gone)));
    expect(await screen.findByText('The file could not be read. The signatures are not checked.')).toBeTruthy();
    expect(screen.queryByText('Intact')).toBeNull();
    expect(screen.queryByText('Not checked')).toBeNull();
  });

  it('AT-A06 brings the field of a signature into view and names the changes the signature does not cover', async () => {
    const { pdf } = await signedDocument();
    const onLocateField = vi.fn();
    render(tree({ ...(await opened(pdf.bytes)), formValues: { note: 'typed after the signing' } }, { onLocateField }));
    fireEvent.click(await screen.findByRole('button', { name: 'Locate Signature1 (p. 1)' }));
    expect(onLocateField).toHaveBeenCalledWith('Signature1', 0);
    expect(
      screen.getByText('The signatures speak for the file as it was opened. The changes in the workbench are not in it.'),
    ).toBeTruthy();
  });

  it('AT-A06 speaks German, and no word of trust', async () => {
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who, { signer: who.lone, chain: [] }) }]);
    render(tree(await opened(pdf.bytes), { locale: 'de' }));
    const group = await settled();
    expect(group.getAttribute('aria-label')).toBe('Signaturen');
    const text = group.textContent ?? '';
    for (const word of [
      'Integrität',
      'Intakt',
      'Zertifikat',
      'Selbstsigniert. Keine Vertrauensliste wird gefragt.',
      'Zertifikatssignaturen',
      'Signiert am',
    ]) {
      expect(text, word).toContain(word);
    }
    expect(text).not.toMatch(/integrity|trusted/i);
    expect(text).not.toMatch(/vertrauenswürdig/i);
  });

  it('AT-A06 writes every status word in a colour that stands AA on the surface of the card', () => {
    const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    const css = read('../../src/styles/panels/signatures.css');
    const theme = read('../../src/styles/theme.css');
    const token = (name: string): string => {
      const found = theme.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
      if (!found) throw new Error(`The theme has no --${name} token.`);
      return found[1]!;
    };
    const card = css.match(/\.signatures__item\s*\{[^}]*background:\s*var\(--([a-z0-9-]+)\)/);
    if (!card) throw new Error('The card names no surface.');
    const surface = token(card[1]!);
    for (const status of ['ok', 'bad', 'warn', 'none']) {
      const rule = css.match(new RegExp(`\\.signatures__status--${status}\\s*\\{[^}]*color:\\s*var\\(--([a-z0-9-]+)\\)`));
      if (!rule) throw new Error(`The status ${status} names no colour.`);
      expect(contrastRatio(token(rule[1]!), surface), status).toBeGreaterThanOrEqual(AA_BODY);
    }
  });
});
