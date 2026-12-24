import type { JSX } from 'react';

import type { RibbonTab } from './ToolbarProps';
import { RIBBON_TABS } from './ToolbarProps';
import { useWords } from './locale';

interface ToolbarRibbonProps {
  activeTab: RibbonTab;
  onTabChange: (tab: RibbonTab) => void;
  children: JSX.Element | JSX.Element[];
}

export function ToolbarRibbon({
  activeTab,
  onTabChange,
  children,
}: ToolbarRibbonProps): JSX.Element {
  const t = useWords();

  return (
    <div className="toolbar__ribbon">
      <div className="toolbar__tabs" role="tablist" aria-label={t('Ribbon tabs')}>
        {RIBBON_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-label={t(tab.label)}
            aria-selected={activeTab === tab.id}
            className={`toolbar__tab${activeTab === tab.id ? ' toolbar__tab--active' : ''}`}
            onClick={() => onTabChange(tab.id)}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>

      <div
        className="toolbar__ops"
        role="tabpanel"
        aria-label={
          t(RIBBON_TABS.find((tab) => tab.id === activeTab)?.label ?? 'Home')
        }
      >
        {children}
      </div>
    </div>
  );
}
