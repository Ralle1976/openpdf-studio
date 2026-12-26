import type { JSX } from 'react';

import {
  BatesIcon,
  ExportSaveIcon,
  FileTextIcon,
  HeaderFooterIcon,
  InfoTabIcon,
  RedactIcon,
  WatermarkIcon,
} from './icons';
import { fillWords } from './words';
import { useWords } from './locale';

interface ToolbarProtectOpsProps {
  onRedactAllHits?: () => void;
  onOpenSection?: (heading: string) => void;
  onExportImages?: (format: 'png' | 'jpeg') => void;
  onExportText?: (format: 'txt' | 'md') => void;
  onOpenHeaderFooter?: () => void;
  searchMatchesCount?: number;
  ready: boolean;
}

export function ToolbarProtectOps({
  onRedactAllHits,
  onOpenSection,
  onExportImages,
  onExportText,
  onOpenHeaderFooter,
  searchMatchesCount,
  ready,
}: ToolbarProtectOpsProps): JSX.Element {
  const t = useWords();

  return (
    <>
      <div className="toolbar__group">
        {onRedactAllHits && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Redact all search hits')}
            title={t('Redact all search hits')}
            disabled={!ready || searchMatchesCount === 0}
            onClick={onRedactAllHits}
          >
            <RedactIcon />
            <span className="toolbar__btnlabel">
              {searchMatchesCount !== undefined && searchMatchesCount > 0
                ? fillWords(t, 'Redact all ({n})', { n: searchMatchesCount })
                : t('Redact all hits')}
            </span>
          </button>
        )}
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Sanitize and security')}
          disabled={!ready || !onOpenSection}
          onClick={() => onOpenSection?.('Export')}
        >
          <span>{t('Sanitize and security')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Watermark on export')}
          disabled={!ready || !onOpenSection}
          onClick={() => onOpenSection?.('Watermark on export')}
        >
          <WatermarkIcon />
          <span className="toolbar__btnlabel">{t('Watermark on export')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Bates numbering')}
          disabled={!ready || !onOpenSection}
          onClick={() => onOpenSection?.('Bates numbering')}
        >
          <BatesIcon />
          <span className="toolbar__btnlabel">{t('Bates numbering')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Properties')}
          disabled={!ready || !onOpenSection}
          onClick={() => onOpenSection?.('Properties')}
        >
          <InfoTabIcon />
          <span className="toolbar__btnlabel">{t('Properties')}</span>
        </button>
      </div>
      <div className="toolbar__group">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Export the pages as PNG')}
          title={t('Export the pages as PNG')}
          disabled={!ready || !onExportImages}
          onClick={() => onExportImages?.('png')}
        >
          <ExportSaveIcon />
          <span className="toolbar__formatbadge" aria-hidden="true">PNG</span>
          <span className="toolbar__btnlabel">{t('Export as PNG')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Export the pages as JPG')}
          title={t('Export the pages as JPG')}
          disabled={!ready || !onExportImages}
          onClick={() => onExportImages?.('jpeg')}
        >
          <ExportSaveIcon />
          <span className="toolbar__formatbadge" aria-hidden="true">JPG</span>
          <span className="toolbar__btnlabel">{t('Export as JPG')}</span>
        </button>
        {onOpenHeaderFooter && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Header and footer')}
            title={t('Header and footer')}
            disabled={!ready}
            onClick={onOpenHeaderFooter}
          >
            <HeaderFooterIcon />
            <span className="toolbar__formatbadge" aria-hidden="true">H/F</span>
            <span className="toolbar__btnlabel">{t('Header & Footer')}</span>
          </button>
        )}
        {onExportText && (
          <>
            <button
              type="button"
              className="btn toolbar__btn"
              aria-label={t('Extract text (.txt)')}
              title={t('Extract text (.txt)')}
              disabled={!ready}
              onClick={() => onExportText('txt')}
            >
              <FileTextIcon />
              <span className="toolbar__formatbadge" aria-hidden="true">TXT</span>
              <span className="toolbar__btnlabel">{t('Extract TXT')}</span>
            </button>
            <button
              type="button"
              className="btn toolbar__btn"
              aria-label={t('Extract text (.md)')}
              title={t('Extract text (.md)')}
              disabled={!ready}
              onClick={() => onExportText('md')}
            >
              <FileTextIcon />
              <span className="toolbar__formatbadge" aria-hidden="true">MD</span>
              <span className="toolbar__btnlabel">{t('Extract Markdown')}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
