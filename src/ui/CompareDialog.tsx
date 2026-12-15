import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';

import { offerRevisionDiffPair } from '../pdf/templates';
import type { DocumentState } from '../state/types';
import { ComparePixelView } from './ComparePixelView';
import type { PixelViewMode } from './ComparePixelView';
import { useWords } from './locale';
import { TextDiffView } from './TextDiffView';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

export interface CompareDialogProps {
  docs: readonly DocumentState[];
  initialLeftId?: string | null;
  initialRightId?: string | null;
  /** Opens the files the user adds inside the dialog. */
  onAddFiles: (files: File[]) => Promise<unknown>;
  /** Opens the demo pair, two revisions of one offer. */
  onLoadDemoPair: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => Promise<void>;
  onClose: () => void;
}

/**
 * How the dialog compares: the pages as pictures, laid out one of two ways,
 * or as words.
 */
type DiffViewMode = PixelViewMode | 'words';

/**
 * The compare of two open documents.
 *
 * The dialog names the two documents once; the group of the view mode says
 * whether their pages are compared as pictures or as words (§11.4).
 */
export function CompareDialog({
  docs,
  initialLeftId,
  initialRightId,
  onAddFiles,
  onLoadDemoPair,
  onClose,
}: CompareDialogProps): ReactElement {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const [leftId, setLeftId] = useState<string>(() => initialLeftId ?? docs[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(() => initialRightId ?? docs[1]?.id ?? '');
  const [mode, setMode] = useState<DiffViewMode>('side-by-side');
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoFailed, setDemoFailed] = useState(false);

  useEffect(() => {
    if (initialLeftId && docs.some((d) => d.id === initialLeftId)) setLeftId(initialLeftId);
    if (initialRightId && docs.some((d) => d.id === initialRightId)) setRightId(initialRightId);
  }, [initialLeftId, initialRightId, docs]);

  useEffect(() => {
    if (!leftId && docs[0]) setLeftId(docs[0].id);
    if (!rightId && docs.length > 1) setRightId(docs[1]!.id);
  }, [docs, leftId, rightId]);

  const leftDoc = docs.find((d) => d.id === leftId) ?? null;
  const rightDoc = docs.find((d) => d.id === rightId) ?? null;
  const words = mode === 'words';

  const onPickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length === 0) return;
    await onAddFiles(files);
  };

  const loadDemoPair = async (): Promise<void> => {
    setDemoBusy(true);
    setDemoFailed(false);
    try {
      const pair = await offerRevisionDiffPair();
      await onLoadDemoPair(pair.v1Name, pair.v1Bytes, pair.v2Name, pair.v2Bytes);
    } catch {
      setDemoFailed(true);
    } finally {
      setDemoBusy(false);
    }
  };

  // A select without a second document names the empty place instead of
  // showing the one document the other select names.
  const places = docs.length < 2;

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Compare PDFs')}>
      <div className="dialog__panel dialog__panel--xl dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <div className="compare__headrow">
            <div>
              <h2 className="dialog__title">{words ? t('Compare text') : t('Compare PDFs')}</h2>
              <p className="dialog__lead">
                {words
                  ? t('Compares the words of two documents page by page.')
                  : t('Inspect text and pixel differences side by side or in an overlay view.')}
              </p>
            </div>
            <div className="compare__headbtns">
              <input
                ref={uploadInput}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="visually-hidden"
                aria-label={t('Add PDFs to compare')}
                tabIndex={-1}
                onChange={(event) => void onPickFile(event)}
              />
              <button type="button" className="btn" onClick={() => uploadInput.current?.click()}>
                {t('Add PDF file...')}
              </button>
              <button type="button" className="btn" disabled={demoBusy} onClick={() => void loadDemoPair()}>
                {t('Load demo pair')}
              </button>
            </div>
          </div>

          {demoFailed && (
            <p className="dialog__lead" role="alert">{t('The document could not be built.')}</p>
          )}

          <div className="compare__controls">
            <label className="compare__select">
              <span className="label">{t('Base document (v1)')}</span>
              <select
                className="input"
                aria-label={t('Base document (v1)')}
                value={leftId}
                onChange={(event) => setLeftId(event.target.value)}
              >
                {places && <option value="">{t('No document')}</option>}
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="compare__select">
              <span className="label">{t('Revised document (v2)')}</span>
              <select
                className="input"
                aria-label={t('Revised document (v2)')}
                value={rightId}
                onChange={(event) => setRightId(event.target.value)}
              >
                {places && <option value="">{t('No document')}</option>}
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="compare__modegroup" role="group" aria-label={t('Diff view mode')}>
              <button
                type="button"
                className={`btn${mode === 'side-by-side' ? ' btn--primary' : ''}`}
                aria-pressed={mode === 'side-by-side'}
                onClick={() => setMode('side-by-side')}
              >
                {t('Side by side')}
              </button>
              <button
                type="button"
                className={`btn${mode === 'overlay' ? ' btn--primary' : ''}`}
                aria-pressed={mode === 'overlay'}
                onClick={() => setMode('overlay')}
              >
                {t('Pixel overlay')}
              </button>
              <button
                type="button"
                className={`btn${words ? ' btn--primary' : ''}`}
                aria-pressed={words}
                onClick={() => setMode('words')}
              >
                {t('Word by word')}
              </button>
            </div>
          </div>

          {places && <p className="dialog__lead">{t('The compare needs two documents.')}</p>}
        </div>

        {words ? (
          <TextDiffView leftDoc={leftDoc} rightDoc={rightDoc} onClose={onClose} />
        ) : (
          <ComparePixelView leftDoc={leftDoc} rightDoc={rightDoc} mode={mode} onClose={onClose} />
        )}
      </div>
    </div>
  );
}
