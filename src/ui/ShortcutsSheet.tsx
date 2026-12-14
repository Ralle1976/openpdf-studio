import { useRef } from 'react';

import { SHORTCUTS, SHORTCUT_GROUPS } from './shortcuts';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

interface ShortcutsSheetProps {
  onClose: () => void;
}

/**
 * The shortcuts sheet.
 *
 * It renders the command registry, so the documentation always shows exactly
 * the bindings the workbench listens to.
 */
export function ShortcutsSheet({ onClose }: ShortcutsSheetProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Help and keyboard shortcuts')}>
      <div className="dialog__panel dialog__panel--wide dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <h2 className="dialog__title">{t('Help & Keyboard Shortcuts')}</h2>
          <p className="dialog__lead">
            {t(
              'Offline user guide, Acrobat-style workflows and command reference. Full repository documentation: Ralle1976/openpdf-studio (docs/wiki/Home.md).',
            )}
          </p>
        </div>

        <div className="dialog__scroll">
          <div className="dialog__columns">
            {SHORTCUT_GROUPS.map((group) => {
              const entries = SHORTCUTS.filter((shortcut) => shortcut.group === group.id);
              if (entries.length === 0) return null;
              return (
                <section key={group.id} className="sheetgroup">
                  <h3 className="label">{t(group.label)}</h3>
                  <dl className="sheetgroup__list">
                    {entries.map((shortcut) => (
                      <div key={shortcut.id} className="sheetgroup__row">
                        <dt>{t(shortcut.label)}</dt>
                        <dd>
                          <kbd>{shortcut.keys}</kbd>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
          </div>

          <section className="sheetgroup sheetgroup--guide">
            <h3 className="label">{t('Quick Feature Guide')}</h3>
            <div className="guide__grid">
              <div className="guide__card">
                <h4 className="guide__title">{t('Inline Text Editing')}</h4>
                <p className="guide__body">
                  {t(
                    'Select Edit Text on the Home tab and click any paragraph or table cell. Adjust font size, bold or italic inline and export crisp vector text with automatic background fill.',
                  )}
                </p>
              </div>
              <div className="guide__card">
                <h4 className="guide__title">{t('Interactive Form Builder')}</h4>
                <p className="guide__body">
                  {t(
                    'Switch to Fill & Sign and drag to place Text fields, Checkboxes, Dropdowns, Radio groups or Signature fields. Edit field names, options and required flags in the Form inspector.',
                  )}
                </p>
              </div>
              <div className="guide__card">
                <h4 className="guide__title">{t('Compare PDFs')}</h4>
                <p className="guide__body">
                  {t(
                    'Open Compare PDFs on Home to inspect two revisions side by side or via pixel overlay, with color-coded additions, removals and clickable change navigation.',
                  )}
                </p>
              </div>
              <div className="guide__card">
                <h4 className="guide__title">{t('Local Offline OCR')}</h4>
                <p className="guide__body">
                  {t(
                    'Use OCR on Home for scanned PDFs. All recognition runs client-side from bundled language packs and exports a searchable PDF without network uploads.',
                  )}
                </p>
              </div>
            </div>
          </section>
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--primary" aria-label={t('Close shortcuts')} onClick={onClose}>
            {t('Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
