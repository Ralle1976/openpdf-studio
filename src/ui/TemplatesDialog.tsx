import { useRef, useState } from 'react';

import {
  acceptanceFormTemplate,
  offerRevisionDiffPair,
  projectContractTemplate,
  scannedInvoiceOcrTemplate,
} from '../pdf/templates';
import type { TemplateId } from '../pdf/templates';
import { CompareIcon, OcrIcon, SampleDocIcon, SigFieldIcon } from './icons';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

export interface TemplatesDialogProps {
  onClose: () => void;
  onLoadSingle: (name: string, bytes: Uint8Array) => Promise<void>;
  onLoadComparePair: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => Promise<void>;
  onOpenOcrAfterLoad?: () => void;
  onError: (message: string) => void;
}

interface TemplateCard {
  id: TemplateId;
  title: string;
  badge: string;
  description: string;
  actionLabel: string;
}

const TEMPLATES: readonly TemplateCard[] = [
  {
    id: 'contract-4p',
    title: 'Project Contract (4 pages)',
    badge: 'Edit Text · Split · Sign',
    description:
      'Multi-page turnkey agreement with parties table, milestone pricing, SLA matrix and signature block for inline editing and organization.',
    actionLabel: 'Open contract',
  },
  {
    id: 'acceptance-form-2p',
    title: 'Acceptance Form (2 pages)',
    badge: 'Fill & Form Builder',
    description:
      'Fillable AcroForm certificate featuring text boxes, dropdowns, radio buttons, checklist checkboxes and punch-list notes.',
    actionLabel: 'Open form',
  },
  {
    id: 'offer-diff-pair',
    title: 'Offer Revision v1 vs. v2',
    badge: 'Compare PDFs',
    description:
      'Two commercial offer revisions with price, quantity, discount and SLA differences that open directly in visual PDF compare.',
    actionLabel: 'Compare revisions',
  },
  {
    id: 'scanned-invoice-ocr',
    title: 'Scanned Invoice (2 pages)',
    badge: 'Local OCR',
    description:
      'High-contrast rasterized invoice pages with zero selectable text, prepared for offline client-side OCR and searchable PDF export.',
    actionLabel: 'Load for OCR',
  },
];

function cardIcon(id: TemplateId) {
  switch (id) {
    case 'contract-4p':
      return <SampleDocIcon />;
    case 'acceptance-form-2p':
      return <SigFieldIcon />;
    case 'offer-diff-pair':
      return <CompareIcon />;
    case 'scanned-invoice-ocr':
      return <OcrIcon />;
  }
}

/**
 * Gallery of professional multi-page demo PDFs that load in one click without
 * pre-filling a clean empty workbench on launch.
 */
export function TemplatesDialog({
  onClose,
  onLoadSingle,
  onLoadComparePair,
  onOpenOcrAfterLoad,
  onError,
}: TemplatesDialogProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  const [loadingId, setLoadingId] = useState<TemplateId | null>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const launch = async (id: TemplateId) => {
    setLoadingId(id);
    try {
      if (id === 'contract-4p') {
        await onLoadSingle('project-contract-4p.pdf', await projectContractTemplate());
        onClose();
      } else if (id === 'acceptance-form-2p') {
        await onLoadSingle('acceptance-form-2p.pdf', await acceptanceFormTemplate());
        onClose();
      } else if (id === 'offer-diff-pair') {
        const pair = await offerRevisionDiffPair();
        await onLoadComparePair(pair.v1Name, pair.v1Bytes, pair.v2Name, pair.v2Bytes);
      } else {
        await onLoadSingle('scanned-invoice-ocr.pdf', await scannedInvoiceOcrTemplate());
        onClose();
        onOpenOcrAfterLoad?.();
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : t('The document could not be built.'));
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label={t('Examples and templates')}
    >
      <div className="dialog__panel dialog__panel--wide dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <h2 className="dialog__title">{t('Examples & Demo Documents')}</h2>
          <p className="dialog__lead">
            {t(
              'Load a multi-page sample document at any time to test inline editing, form building, PDF comparison or local OCR.',
            )}
          </p>
        </div>

        <div className="dialog__scroll">
          <div className="templates__grid">
            {TEMPLATES.map((card) => (
              <article key={card.id} className="templates__card">
                <div className="templates__cardhead">
                  <span className="templates__icon">{cardIcon(card.id)}</span>
                  <div className="templates__titles">
                    <h3 className="templates__name">{t(card.title)}</h3>
                    <span className="templates__badge">{t(card.badge)}</span>
                  </div>
                </div>
                <p className="templates__desc">{t(card.description)}</p>
                <div className="templates__cardactions">
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={loadingId !== null}
                    onClick={() => void launch(card.id)}
                  >
                    {loadingId === card.id ? t('Loading template...') : t(card.actionLabel)}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn" onClick={onClose}>
            {t('Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
