import { useEffect, useMemo, useState } from 'react';
import type { JSX, ReactNode } from 'react';

import type { Outcome } from '../core/signature';
import { inspectSignatures } from '../pdf/signatureInspect';
import type { CertificateView, SignatureView } from '../pdf/signatureInspect';
import { signatureSlots } from '../pdf/signatureRead';
import { isDirty } from '../state/selectors';
import type { DocumentState } from '../state/types';
import { useWords } from './locale';
import { InspectorGroup } from './InspectorGroup';
import {
  keyWords,
  outsideWords,
  reasonWords,
  standingWords,
  statusOf,
  statusWord,
  timeWords,
  validityWord,
} from './signatureWords';
import type { Status } from './signatureWords';
import { fillWords } from './words';

export interface SignaturesPanelProps {
  doc: DocumentState;
  onLocateField?: (name: string, pageIndex: number) => void;
}

type Tone = 'ok' | 'bad' | 'warn' | 'none';

const TONE_OF: Readonly<Record<Status, Tone>> = { intact: 'ok', broken: 'bad', unchecked: 'warn' };
const TONE_OF_VALIDITY: Readonly<Record<CertificateView['validity'], Tone>> = {
  'in time': 'ok',
  expired: 'bad',
  'not yet valid': 'warn',
  unknown: 'none',
};

/** Broken where a check fails; intact where every check holds and no byte stands outside unsealed; a warning otherwise. */
function toneOf(view: SignatureView): Tone {
  const statuses = [view.integrity, view.signature].map(statusOf);
  if (statuses.includes('broken')) return 'bad';
  const unsealed = view.outside !== null && view.outside.sealedBy === null;
  return !unsealed && statuses.every((status) => status === 'intact') ? 'ok' : 'warn';
}

function Row({ name, children }: { name: string; children: ReactNode }): JSX.Element {
  return (
    <div className="signatures__row">
      <dt className="signatures__name">{name}</dt>
      <dd className="signatures__value">{children}</dd>
    </div>
  );
}

/** The outcome of one check: its word in the colour of its status, and why it was not made. */
function Check({ name, outcome }: { name: string; outcome: Outcome }): JSX.Element {
  const t = useWords();
  const status = statusOf(outcome);
  const reason = reasonWords(t, outcome);
  return (
    <Row name={name}>
      <b className={`signatures__status signatures__status--${TONE_OF[status]}`}>{statusWord(t, status)}</b>
      {reason && <span className="signatures__why">: {reason}</span>}
    </Row>
  );
}

function DigestRow({ digest }: { digest: NonNullable<SignatureView['digest']> }): JSX.Element {
  const t = useWords();
  return (
    <Row name={t('Digest algorithm')}>
      <span className="signatures__mono">{digest.name}</span>
      {digest.weak && <span className="signatures__status signatures__status--warn">{t('weak digest')}</span>}
    </Row>
  );
}

function SignatureCard({ view, onLocateField }: { view: SignatureView; onLocateField?: SignaturesPanelProps['onLocateField'] }): JSX.Element {
  const t = useWords();
  const { certificate, stamp } = view;
  const validFrom = timeWords(certificate?.notBefore ?? null);
  const validTo = timeWords(certificate?.notAfter ?? null);
  return (
    <li className={`signatures__item signatures__item--${toneOf(view)}`}>
      <div className="signatures__head">
        <span className="signatures__kind">{view.timeStamp ? t('Time stamp') : t('Signature')}</span>
        <span className="signatures__field">{view.name}</span>
        {view.page !== null && onLocateField && (
          <button
            type="button"
            className="btn btn--ghost signatures__locate"
            aria-label={fillWords(t, 'Locate {name} (p. {n})', { name: view.name, n: view.page + 1 })}
            onClick={() => onLocateField(view.name, view.page!)}
          >
            {t('Locate')}
          </button>
        )}
      </div>
      <dl className="signatures__rows">
        <Check name={t('Integrity')} outcome={view.integrity} />
        {view.outside && (
          <Row name={t('Signed bytes')}>
            <span className="signatures__why">{outsideWords(t, view.outside)}</span>
          </Row>
        )}
        <Check name={view.timeStamp ? t('Token') : t('Signature')} outcome={view.signature} />
        {view.digest && <DigestRow digest={view.digest} />}
        {view.signer && (
          <Row name={t('Signer')}>
            <span className="signatures__mono">{view.signer}</span>
          </Row>
        )}
        {certificate && (
          <>
            <Row name={t('Certificate')}>
              <span className="signatures__mono">{certificate.subject}</span>
              {view.standing && <span className="signatures__why">{standingWords(t, view.standing)}</span>}
            </Row>
            <Row name={t('Issued by')}>
              <span className="signatures__mono">{certificate.issuer}</span>
            </Row>
            <Row name={t('Validity')}>
              <b className={`signatures__status signatures__status--${TONE_OF_VALIDITY[certificate.validity]}`}>
                {validityWord(t, certificate.validity)}
              </b>
              {validFrom && validTo && (
                <span className="signatures__why">{fillWords(t, '{from} – {to}', { from: validFrom, to: validTo })}</span>
              )}
            </Row>
            <Row name={t('Key')}>
              <span className="signatures__mono">{keyWords(t, certificate.key)}</span>
            </Row>
            <Row name={t('Serial number')}>
              <span className="signatures__mono">{certificate.serial}</span>
            </Row>
            <Check name={t('Certificate signatures')} outcome={view.chain} />
          </>
        )}
        {view.claimedTime && (
          <Row name={t('Signed at')}>
            <span className="signatures__mono">{timeWords(view.claimedTime)}</span>
          </Row>
        )}
        {view.reason && (
          <Row name={t('Reason')}>
            <span className="signatures__why">{view.reason}</span>
          </Row>
        )}
        {view.location && (
          <Row name={t('Location')}>
            <span className="signatures__why">{view.location}</span>
          </Row>
        )}
        {stamp && !view.timeStamp && (
          <>
            <Row name={t('Time stamp')}>
              <span className="signatures__mono">{timeWords(stamp.time)}</span>
              {stamp.authority && <span className="signatures__why">{stamp.authority}</span>}
            </Row>
            <Check name={t('Stamped digest')} outcome={stamp.imprint} />
            <Check name={t('Token')} outcome={stamp.stampToken} />
          </>
        )}
      </dl>
    </li>
  );
}

type Checked = { readonly source: File; readonly views: readonly SignatureView[] | null };

/**
 * The signatures of a document and what the inspection found (§11.5).
 *
 * The group stands for a document that carries a signature or a document time
 * stamp only. It shows what is intact, what is broken and what was not checked,
 * each with its reason — and never a verdict of trust: the check compares
 * bytes and verifies with the keys the file carries.
 */
export function SignaturesPanel({ doc, onLocateField }: SignaturesPanelProps): JSX.Element | null {
  const t = useWords();
  const slots = useMemo(() => signatureSlots(doc.pdf) ?? [], [doc.pdf]);
  const [checked, setChecked] = useState<Checked | null>(null);

  useEffect(() => {
    if (slots.length === 0) return;
    let current = true;
    doc.source
      .arrayBuffer()
      .then((buffer) => inspectSignatures(doc.pdf, new Uint8Array(buffer)))
      .then((views) => {
        if (current) setChecked({ source: doc.source, views });
      })
      .catch(() => {
        if (current) setChecked({ source: doc.source, views: null });
      });
    return () => {
      current = false;
    };
  }, [doc.pdf, doc.source, slots.length]);

  if (slots.length === 0) return null;
  // The result belongs to the file it was made of: none of another document shows here.
  const views = checked?.source === doc.source ? checked.views : undefined;

  return (
    <InspectorGroup label="Signatures" open>
      <section className="signatures" aria-label={t('Signatures')}>
        {views === undefined && <p className="signatures__note">{t('Checking the signatures...')}</p>}
        {views === null && (
          <p className="signatures__note">{t('The file could not be read. The signatures are not checked.')}</p>
        )}
        {views && (
          <ul className="signatures__list">
            {views.map((view) => (
              <SignatureCard key={`${view.page}:${view.name}`} view={view} onLocateField={onLocateField} />
            ))}
          </ul>
        )}
        <p className="signatures__note">
          {t(
            'The check compares bytes and verifies signatures with the keys the file carries. No trust list and no revocation list is asked.',
          )}
        </p>
        {isDirty(doc) && (
          <p className="signatures__note">
            {t('The signatures speak for the file as it was opened. The changes in the workbench are not in it.')}
          </p>
        )}
      </section>
    </InspectorGroup>
  );
}
