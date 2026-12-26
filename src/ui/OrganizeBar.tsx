/**
 * Organize Pages Pro toolbar group: insert blank pages, insert images,
 * replace page from another local PDF, reverse order, and header/footer setup (Wave P4).
 */
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import type { PageSizePreset } from '../core/pageOps';
import {
  HeaderFooterIcon,
  InsertAfterIcon,
  InsertBeforeIcon,
  InsertImageIcon,
  ReplacePageIcon,
  ReverseOrderIcon,
} from './icons';
import { useWords } from './locale';

export interface OrganizeBarProps {
  ready: boolean;
  preset: PageSizePreset;
  onPresetChange: (preset: PageSizePreset) => void;
  onInsertBlank: (where: 'before' | 'after') => void;
  onInsertImages: (files: File[], where: 'after') => void;
  onReplacePageFromPdf: (file: File, pageNumber1Based: number) => void;
  onReverseOrder: () => void;
  onOpenHeaderFooter: () => void;
}

export function OrganizeBar({
  ready,
  preset,
  onPresetChange,
  onInsertBlank,
  onInsertImages,
  onReplacePageFromPdf,
  onReverseOrder,
  onOpenHeaderFooter,
}: OrganizeBarProps) {
  const t = useWords();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacePage, setReplacePage] = useState(1);

  const onPickImages = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > 0) onInsertImages(files, 'after');
  };

  const onPickReplacePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onReplacePageFromPdf(file, Math.max(1, replacePage));
  };

  return (
    <div className="toolbar__group organize-pro" role="group" aria-label={t('Organize pages tools')}>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        multiple
        style={{ display: 'none' }}
        aria-hidden="true"
        onChange={onPickImages}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="application/pdf,.pdf"
        style={{ display: 'none' }}
        aria-hidden="true"
        onChange={onPickReplacePdf}
      />
      <select
        className="input toolbar__select"
        aria-label={t('Blank page size')}
        title={t('Blank page size')}
        disabled={!ready}
        value={preset}
        onChange={(event) => onPresetChange(event.target.value as PageSizePreset)}
      >
        <option value="match">{t('Match active page')}</option>
        <option value="a4">{t('A4 portrait')}</option>
        <option value="letter">{t('US Letter')}</option>
      </select>
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Insert blank before')}
        title={t('Insert blank before')}
        disabled={!ready}
        onClick={() => onInsertBlank('before')}
      >
        <InsertBeforeIcon />
        <span className="toolbar__btnlabel">{t('Insert blank before')}</span>
      </button>
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Insert blank after')}
        title={t('Insert blank after')}
        disabled={!ready}
        onClick={() => onInsertBlank('after')}
      >
        <InsertAfterIcon />
        <span className="toolbar__btnlabel">{t('Insert blank after')}</span>
      </button>
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Insert images as pages')}
        title={t('Insert images as pages')}
        disabled={!ready}
        onClick={() => imageInputRef.current?.click()}
      >
        <InsertImageIcon />
        <span className="toolbar__btnlabel">{t('Insert images')}</span>
      </button>
      <span className="toolbar__pagetotal num" aria-hidden="true">
        {t('Source page')}
      </span>
      <input
        type="number"
        min={1}
        className="input toolbar__page-input num"
        style={{ width: 52 }}
        aria-label={t('Source page number')}
        title={t('Source page number')}
        disabled={!ready}
        value={replacePage}
        onChange={(event) => setReplacePage(Math.max(1, Number(event.target.value) || 1))}
      />
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Replace page from PDF')}
        title={t('Replace page from PDF')}
        disabled={!ready}
        onClick={() => replaceInputRef.current?.click()}
      >
        <ReplacePageIcon />
        <span className="toolbar__btnlabel">{t('Replace page')}</span>
      </button>
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Reverse page order')}
        title={t('Reverse page order')}
        disabled={!ready}
        onClick={onReverseOrder}
      >
        <ReverseOrderIcon />
        <span className="toolbar__btnlabel">{t('Reverse order')}</span>
      </button>
      <button
        type="button"
        className="btn toolbar__btn"
        aria-label={t('Header and footer')}
        title={t('Header and footer')}
        disabled={!ready}
        onClick={onOpenHeaderFooter}
      >
        <HeaderFooterIcon />
        <span className="toolbar__btnlabel">{t('Header & Footer')}</span>
      </button>
    </div>
  );
}
