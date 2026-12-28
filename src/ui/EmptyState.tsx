import { useRef, useState, type ReactNode } from 'react';

import { BUILD_LABEL } from '../core/buildInfo';
import type { ClearOutcome } from '../state/keeper';
import type { HelpCenterTab } from './HelpCenterModal';
import { DropPdfIcon, ShieldLocalIcon } from './icons';
import { KeepSwitch } from './KeepSwitch';
import { useWords } from './locale';
import { shortcutById } from './shortcuts';
import { StartActions } from './StartActions';
import { carriesFiles } from './useFileDrop';

interface EmptyStateProps {
  onOpen: (files: File[]) => void;
  /** The studio built a document itself and hands it over. */
  onDocument: (name: string, bytes: Uint8Array) => void;
  /** Opens a pair of demo PDFs directly in Compare PDFs. */
  onLoadCompareDemo?: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => void;
  /** Opens the scanned demo invoice directly with OCR ready. */
  onLoadOcrDemo?: (name: string, bytes: Uint8Array) => void;
  /** Something went wrong; the words of the workbench, not of a library. */
  onError: (message: string) => void;
  /** The keeping is turned off; the switch of the keeping stands under the box. */
  off: boolean;
  onKeeping: (off: boolean) => void;
  /** Result of clearing the session, or false/null when nothing was cleared yet. */
  cleared?: ClearOutcome | boolean | null;
  /** Work kept on a sealed file waits for its password: the session file is the way it leaves this browser. */
  onSaveSession?: () => void;
  /** Opens the Help & Orus Video Academy dialog directly on the requested tab. */
  onOpenHelp?: (tab?: HelpCenterTab) => void;
  /** The notice of the kept work. It stands in this row: the first screen has no page it could stand over. */
  notice?: ReactNode;
}

/**
 * The empty state inside the desktop workbench frame: structured Start Sheet,
 * drop target, studio generators, and opt-in browser persistence switch.
 */
export function EmptyState({
  onOpen,
  onDocument,
  onLoadCompareDemo,
  onLoadOcrDemo,
  onError,
  off,
  onKeeping,
  cleared = null,
  onSaveSession,
  onOpenHelp,
  notice,
}: EmptyStateProps) {
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const t = useWords();

  return (
    <div
      className={`stage ${over ? 'stage--over' : ''}`}
      data-testid="empty-state"
      onDragOver={(event) => {
        if (carriesFiles(event)) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={() => setOver(false)}
    >
      <input
        ref={picker}
        type="file"
        accept="application/pdf,.pdf,.opsession"
        className="visually-hidden"
        aria-label={t('Choose a file')}
        tabIndex={-1}
        onChange={(event) => {
          onOpen([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      <div className="stage__stack">
        <div className="stage__sheet">
          <div className="stage__sheethead">
            <div className="stage__sheettitle">
              <span className="toolbar__mark" aria-hidden="true" />
              <span>{t('Local PDF Workbench')}</span>
              <span className="stage__version num" data-testid="app-version">
                {BUILD_LABEL}
              </span>
            </div>
            <span className="stage__badge">
              <ShieldLocalIcon />
              <span>{t('Zero uploads · Browser-only')}</span>
            </span>
          </div>

          <button
            type="button"
            className="stage__target"
            aria-label={t('Drop a PDF here or choose a file')}
            aria-describedby="drop-hint"
            onClick={() => picker.current?.click()}
          >
            <span className="stage__dropicon" aria-hidden="true">
              <DropPdfIcon />
            </span>
            <span className="stage__headline">{t('Drop a PDF here or choose a file')}</span>
            <span className="stage__hint" id="drop-hint">
              {t(
                'The file never leaves this machine — every page is read, edited and written in the browser. Nothing is stored in this browser unless you turn the keeping on below.',
              )}
            </span>
            <span className="stage__keys">
              {t('Press')} <kbd>{shortcutById('doc.open').keys}</kbd>
              {t('to open a document')}
            </span>
          </button>

          {cleared && (
            <p role="status" className="stage__cleared">
              {cleared === true || cleared === 'cleared'
                ? t('All documents were closed. Nothing is kept in this browser.')
                : cleared === 'held-by-other-tab'
                  ? t(
                      'All documents were closed, but another tab holds the browser storage slot. The kept copy stays until that tab closes and this tab comes back into view.',
                    )
                  : cleared === 'unsupported'
                    ? t(
                        'All documents were closed, but this browser cannot lock the storage slot to clear it. Clear this site data in your browser settings if a kept copy remains.',
                      )
                    : t(
                        'All documents were closed, but the kept copy in this browser could not be discarded right now. It will be discarded when this tab comes back into view.',
                      )}
            </p>
          )}

          <StartActions
            onDocument={onDocument}
            onLoadCompareDemo={onLoadCompareDemo}
            onLoadOcrDemo={onLoadOcrDemo}
            onError={onError}
          />

          <div className="stage__keep">
            <KeepSwitch off={off} onChange={onKeeping} />
          </div>

          <div className="stage__help" data-testid="start-help-strip">
            <div className="stage__helpcopy">
              <span className="stage__helptitle">{t('Help & Orus Video Academy')}</span>
              <span className="stage__helpsub">
                {t('Interactive online guide, German wiki and 6 studio-voiced video walkthroughs.')}
              </span>
            </div>
            <div className="stage__helpactions">
              <button
                type="button"
                className="btn"
                onClick={() => onOpenHelp?.('videos')}
              >
                {t('Watch video guides')}
              </button>
              <a
                className="btn btn--ghost"
                href="./hilfe.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('Online help')}
              </a>
            </div>
          </div>
        </div>

        {notice}

        {onSaveSession && (
          <div className="stage__session">
            <button type="button" className="btn" onClick={onSaveSession}>
              {t('Save the session')}
            </button>
            <p className="stage__session-note">
              {t('Writes the work that waits for its password into one file, to carry it to another machine.')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
