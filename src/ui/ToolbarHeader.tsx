import { useRef, type JSX } from 'react';

import {
  FolderOpenIcon,
  RedoIcon,
  RibbonToolsIcon,
  SidebarLeftIcon,
  SidebarRightIcon,
  ShortcutsIcon,
  TemplatesIcon,
  UndoIcon,
} from './icons';
import { useWords } from './locale';
import type { ToolbarProps } from './ToolbarProps';

interface ToolbarHeaderProps extends Pick<
  ToolbarProps,
  | 'onOpen'
  | 'onTemplates'
  | 'onUndo'
  | 'onRedo'
  | 'canUndo'
  | 'canRedo'
  | 'onTogglePanel'
  | 'railOpen'
  | 'inspectorOpen'
  | 'onToggleRibbon'
  | 'ribbonOpen'
  | 'onShortcuts'
  | 'documentName'
  | 'dirty'
> {
  ready: boolean;
}

export function ToolbarHeader({
  onOpen,
  onTemplates,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onTogglePanel,
  railOpen,
  inspectorOpen,
  onToggleRibbon,
  ribbonOpen,
  onShortcuts,
  documentName,
  dirty,
  ready,
}: ToolbarHeaderProps): JSX.Element {
  const t = useWords();
  const pickerRef = useRef<HTMLInputElement>(null);

  return (
    <div className="toolbar__header">
      <div className="toolbar__brand">
        <span className="toolbar__mark" aria-hidden="true" />
        <span className="toolbar__title">OpenPDF Studio</span>
      </div>

      <div className="toolbar__qa" role="group" aria-label={t('Quick access')}>
        <input
          ref={pickerRef}
          type="file"
          accept="application/pdf,.pdf,.opsession"
          className="visually-hidden"
          aria-label={t('Open a PDF')}
          tabIndex={-1}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) onOpen(files);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Open document')}
          title={t('Open document')}
          onClick={() => pickerRef.current?.click()}
        >
          <FolderOpenIcon />
          <span className="toolbar__btnlabel">{t('Open')}</span>
        </button>
        {onTemplates && (
          <button
            type="button"
            className="btn btn--ghost toolbar__btn"
            aria-label={t('Examples and templates')}
            title={t('Examples and templates')}
            onClick={onTemplates}
          >
            <TemplatesIcon />
            <span className="toolbar__btnlabel">{t('Templates')}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Undo')}
          title={t('Undo')}
          onClick={onUndo}
          disabled={!canUndo}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Redo')}
          title={t('Redo')}
          onClick={onRedo}
          disabled={!canRedo}
        >
          <RedoIcon />
        </button>
        {onTogglePanel && (
          <span className="toolbar__sep" aria-hidden="true" />
        )}
        {onTogglePanel && (
          <>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={t('Toggle thumbnail rail')}
              title={t('Toggle thumbnail rail')}
              aria-pressed={railOpen}
              onClick={() => onTogglePanel('rail')}
            >
              <SidebarLeftIcon />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={t('Toggle inspector')}
              title={t('Toggle inspector')}
              aria-pressed={inspectorOpen}
              disabled={!ready}
              onClick={() => onTogglePanel('inspector')}
            >
              <SidebarRightIcon />
            </button>
            <span className="toolbar__sep" aria-hidden="true" />
          </>
        )}
        {onToggleRibbon && (
          <button
            type="button"
            className="btn btn--ghost toolbar__btn toolbar__ribbontoggle"
            aria-label={t('Tools')}
            title={t('Tools')}
            aria-expanded={ribbonOpen}
            disabled={!ready}
            onClick={onToggleRibbon}
          >
            <RibbonToolsIcon />
            <span className="toolbar__btnlabel">{t('Tools')}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost toolbar__btn"
          aria-label={t('Help')}
          title={t('Help & Keyboard Shortcuts')}
          onClick={onShortcuts}
        >
          <ShortcutsIcon />
          <span className="toolbar__btnlabel">{t('Help')}</span>
        </button>
      </div>

      <div className="toolbar__document">
        <span className="toolbar__name">{documentName ?? t('No document')}</span>
        {dirty && (
          <span className="toolbar__dirty" data-testid="toolbar-dirty">
            {t('Unsaved')}
          </span>
        )}
      </div>
    </div>
  );
}
