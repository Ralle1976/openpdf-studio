import { useRef, useState } from 'react';

import manifest from '../../docs/help-manifest.json';
import { useLocale, useWords } from './locale';
import { SHORTCUTS, SHORTCUT_GROUPS } from './shortcuts';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';
import { VideoGuidesTab, type VideoTargetAction } from './VideoGuidesTab';

export type HelpCenterTab = 'quickstart' | 'videos' | 'handbook' | 'shortcuts';

interface HelpCenterModalProps {
  initialTab?: HelpCenterTab;
  onRunDemoAction: (action: VideoTargetAction) => void;
  onClose: () => void;
}

export function HelpCenterModal({
  initialTab = 'quickstart',
  onRunDemoAction,
  onClose,
}: HelpCenterModalProps) {
  const t = useWords();
  const locale = useLocale();
  const [tab, setTab] = useState<HelpCenterTab>(initialTab);
  const panel = useRef<HTMLDivElement>(null);

  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const tabs: readonly { id: HelpCenterTab; label: string }[] = [
    { id: 'quickstart', label: t('Quickstart') },
    { id: 'videos', label: t('Video academy') },
    { id: 'handbook', label: t('Handbook & FAQ') },
    { id: 'shortcuts', label: t('Keyboard shortcuts') },
  ];

  return (
    <div
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label={t('Help & Video Academy')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="dialog__panel dialog__panel--sheet helpcenter__panel"
        ref={panel}
      >
        <div className="dialog__head">
          <div className="helpcenter__head">
            <div>
              <h2 className="dialog__title">{t('Help & Video Academy')}</h2>
              <p className="helpcenter__subtitle">
                {locale === 'de'
                  ? manifest.taglineDe
                  : t('Browse interactive quickstart cards, studio-voiced Orus walkthroughs, handbook topics and keyboard shortcuts.')}
              </p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={onClose}
              aria-label={t('Close help center')}
            >
              {t('Close')}
            </button>
          </div>
        </div>

        <div className="helpcenter__tabs" role="tablist" aria-label={t('Help sections')}>
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={`helpcenter__tab ${tab === entry.id ? 'helpcenter__tab--active' : ''}`}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div className="dialog__scroll">
          <div className="helpcenter__links">
            <a
              className="helpcenter__linkbtn"
              href="./hilfe.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('Open standalone online help')}
            </a>
            <a
              className="helpcenter__linkbtn"
              href={manifest.wikiUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t(
                manifest.wikiUrl.replace(/\/+$/, '') === `${manifest.repoUrl.replace(/\/+$/, '')}/wiki`
                  ? 'Open GitHub Wiki'
                  : 'Handbook on GitHub',
              )}
            </a>
            <a
              className="helpcenter__linkbtn"
              href={manifest.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('Source repository')}
            </a>
            <a className="helpcenter__linkbtn" href={manifest.authorUrl} target="_blank" rel="noopener noreferrer">
              {t('Author on GitHub')}
            </a>
          </div>

          {tab === 'quickstart' && (
            <div>
              <div className="helpcenter__cards">
                {manifest.quickstart.map((item, idx) => (
                  <article key={idx} className="helpcenter__card">
                    <h3 className="helpcenter__cardtitle">
                      {idx + 1}. {locale === 'de' ? item.titleDe : item.titleEn}
                    </h3>
                    <p className="helpcenter__cardbody">
                      {locale === 'de' ? item.bodyDe : item.bodyEn}
                    </p>
                  </article>
                ))}
              </div>
              <div className="helpcenter__faqlist">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => setTab('videos')}
                >
                  {t('Watch Orus video walkthroughs')}
                </button>
              </div>
            </div>
          )}

          {tab === 'videos' && (
            <VideoGuidesTab
              onRunAction={(action) => {
                onClose();
                onRunDemoAction(action);
              }}
            />
          )}

          {tab === 'handbook' && (
            <div>
              <div className="helpcenter__cards">
                {manifest.handbook.map((topic, idx) => {
                  const title = locale === 'de' ? topic.titleDe : topic.titleEn;
                  const summary = locale === 'de' ? topic.summaryDe : topic.summaryEn;
                  const steps = locale === 'de' ? topic.stepsDe : topic.stepsEn;
                  return (
                    <article key={idx} className="helpcenter__card">
                      <h3 className="helpcenter__cardtitle">{title}</h3>
                      <p className="helpcenter__cardbody">{summary}</p>
                      <ul className="helpcenter__steplist">
                        {steps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
              <div className="helpcenter__faqlist">
                {manifest.faqs.map((faq, idx) => (
                  <details key={idx} className="helpcenter__faqitem">
                    <summary>{locale === 'de' ? faq.questionDe : faq.questionEn}</summary>
                    <p className="helpcenter__cardbody">{locale === 'de' ? faq.answerDe : faq.answerEn}</p>
                  </details>
                ))}
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="dialog__columns">
              {SHORTCUT_GROUPS.map((group) => {
                const items = SHORTCUTS.filter((entry) => entry.group === group.id);
                if (items.length === 0) return null;
                return (
                  <section key={group.id} className="sheetgroup">
                    <h3 className="label">{t(group.label)}</h3>
                    <dl className="sheetgroup__list">
                      {items.map((shortcut) => (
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
          )}
        </div>
      </div>
    </div>
  );
}
