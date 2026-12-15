/**
 * The group of the compares, the text recognition and the demo documents.
 *
 * The group stands in two tabs of the ribbon, Home and Organize, with the
 * same buttons; it is written once here.
 */
import type { JSX } from 'react';

import { CompareIcon, OcrIcon, TemplatesIcon } from './icons';
import { useWords } from './locale';

interface ToolbarCompareGroupProps {
  /** A document is open: the recognition needs one, the compare does not. */
  ready: boolean;
  onCompare?: () => void;
  onOcr?: () => void;
  onTemplates?: () => void;
}

export function ToolbarCompareGroup({
  ready,
  onCompare,
  onOcr,
  onTemplates,
}: ToolbarCompareGroupProps): JSX.Element | null {
  const t = useWords();
  if (!onCompare && !onOcr && !onTemplates) return null;

  return (
    <div className="toolbar__group">
      {onCompare && (
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Compare PDFs')}
          title={t('Compare PDFs')}
          onClick={onCompare}
        >
          <CompareIcon />
          <span className="toolbar__btnlabel">{t('Compare')}</span>
        </button>
      )}
      {onOcr && (
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Recognize text (OCR)')}
          title={t('Recognize text (OCR)')}
          disabled={!ready}
          onClick={onOcr}
        >
          <OcrIcon />
          <span className="toolbar__btnlabel">{t('OCR')}</span>
        </button>
      )}
      {onTemplates && (
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Examples & Demo Documents')}
          title={t('Examples & Demo Documents')}
          onClick={onTemplates}
        >
          <TemplatesIcon />
          <span className="toolbar__btnlabel">{t('Demo PDFs')}</span>
        </button>
      )}
    </div>
  );
}
