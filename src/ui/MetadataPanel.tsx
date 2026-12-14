import type { JSX } from 'react';

import type { PdfMetadata } from '../core/metadata';
import { useWords } from './locale';

export interface MetadataPanelProps {
  metadata: PdfMetadata;
  strip: boolean;
  onChange: (patch: Partial<PdfMetadata>) => void;
  onStrip: () => void;
  onRestore: () => void;
}

/** The class of a value: one without a boundary may be broken anywhere. */
function valueClass(value: string): string {
  if (!value) return 'metadatapanel__text metadatapanel__empty';
  return /[\s/\\-]/.test(value)
    ? 'metadatapanel__text'
    : 'metadatapanel__text metadatapanel__text--long';
}

/**
 * The properties of the document.
 *
 * The four fields the user may edit sit above the two programs that touched
 * the file; the latter are read, because they are not the author's to write.
 */
export function MetadataPanel({
  metadata,
  strip,
  onChange,
  onStrip,
  onRestore,
}: MetadataPanelProps): JSX.Element {
  const t = useWords();
  return (
    <section className="metadatapanel" aria-label={t('Document properties')}>
      <label className="metadatapanel__field">
        <span className="label">{t('Title')}</span>
        <input
          className="input"
          aria-label={t('Title')}
          title={t('Title')}
          value={metadata.title}
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </label>

      <label className="metadatapanel__field">
        <span className="label">{t('Author')}</span>
        <input
          className="input"
          aria-label={t('Author')}
          title={t('Author')}
          value={metadata.author}
          onChange={(event) => onChange({ author: event.target.value })}
        />
      </label>

      <label className="metadatapanel__field">
        <span className="label">{t('Subject')}</span>
        <input
          className="input"
          aria-label={t('Subject')}
          title={t('Subject')}
          value={metadata.subject}
          onChange={(event) => onChange({ subject: event.target.value })}
        />
      </label>

      <label className="metadatapanel__field">
        <span className="label">{t('Keywords')}</span>
        <input
          className="input"
          aria-label={t('Keywords')}
          title={t('Keywords')}
          value={metadata.keywords}
          onChange={(event) => onChange({ keywords: event.target.value })}
        />
      </label>

      <p className="metadatapanel__value num">
        <span className="label">{t('Creator')}</span>
        <span className={valueClass(metadata.creator)} title={metadata.creator || undefined}>
          {metadata.creator || t('not set')}
        </span>
      </p>

      <p className="metadatapanel__value num">
        <span className="label">{t('Producer')}</span>
        <span className={valueClass(metadata.producer)} title={metadata.producer || undefined}>
          {metadata.producer || t('not set')}
        </span>
      </p>

      <div className="inspector__row">
        {strip ? (
          <button
            type="button"
            className="btn"
            aria-label={t('Restore metadata')}
            onClick={onRestore}
          >
            {t('Restore metadata')}
          </button>
        ) : (
          <button type="button" className="btn" aria-label={t('Strip metadata')} onClick={onStrip}>
            {t('Strip metadata')}
          </button>
        )}
      </div>

      <p className="metadatapanel__note">
        {strip
          ? t('The exported file carries no properties at all — not even the ones of the source.')
          : t('The properties above are written into the exported file.')}
      </p>
    </section>
  );
}
