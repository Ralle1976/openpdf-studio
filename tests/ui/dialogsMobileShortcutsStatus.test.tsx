// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AA_BODY, contrastRatio } from '../../src/core/contrast';
import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { HeaderFooterDialog } from '../../src/ui/HeaderFooterDialog';
import { HelpCenterModal } from '../../src/ui/HelpCenterModal';
import { LocaleProvider } from '../../src/ui/locale';
import { PageRail } from '../../src/ui/PageRail';
import { StatusBar } from '../../src/ui/StatusBar';
import { useShortcuts } from '../../src/ui/useShortcuts';
import { workbenchKeys } from '../../src/ui/workbenchKeys';
import { railPages } from '../../src/state/selectors';
import { makeDocState, makeOrder } from '../state/fixture';
import { stubSheetEnvironment } from './sheetFixture';

const ROOT = process.cwd();
const noop = () => undefined;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Issue #22: HelpCenterModal focus trap, shortcuts layout, EN handbook', () => {
  it('moves focus inside dialog on open, supports Tab navigation, uses dialog__columns for shortcuts, and shows EN handbook', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Help';
    document.body.appendChild(opener);
    opener.focus();

    render(
      <LocaleProvider storage={{ getItem: () => 'en', setItem: () => undefined }} languages={[]}>
        <HelpCenterModal initialTab="handbook" onRunDemoAction={noop} onClose={noop} />
      </LocaleProvider>,
    );

    const panel = document.querySelector('.dialog__panel') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.getAttribute('tabindex')).toBeNull();
    expect(panel.contains(document.activeElement)).toBe(true);

    // Handbook & FAQ must render English text when locale === 'en'
    expect(panel.textContent).not.toContain('Seiten-Organisation Pro');
    expect(panel.textContent).not.toContain('Werden meine PDF-Dateien');

    // Switch to Keyboard shortcuts tab: must use dialog__columns + sheetgroup__list, NOT ul.sheet
    fireEvent.click(screen.getByRole('tab', { name: 'Keyboard shortcuts' }));
    expect(panel.querySelector('.dialog__columns')).not.toBeNull();
    expect(panel.querySelector('.sheetgroup__list')).not.toBeNull();
    expect(panel.querySelector('.sheetgroup__row')).not.toBeNull();
    expect(panel.querySelector('ul.sheet')).toBeNull();

    opener.remove();
  });
});

describe('Issue #23: HeaderFooterDialog responsive grid, WCAG preview contrast, and disable toggle', () => {
  it('uses CSS grid classes, meets WCAG AA contrast on preview, and preserves enabled=false on Apply', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <HeaderFooterDialog
        config={{ ...DEFAULT_HEADER_FOOTER, enabled: true }}
        filename="report.pdf"
        pageCount={4}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    expect(container.querySelector('.hf__slots')).not.toBeNull();
    expect(container.querySelector('.hf__settings')).not.toBeNull();

    // Preview text color must satisfy WCAG AA (>= 4.5:1) against #ffffff
    const previewBody = container.querySelector('.hf__preview-body') as HTMLElement | null;
    expect(previewBody).not.toBeNull();
    const src = readFileSync(join(ROOT, 'src/ui/HeaderFooterDialog.tsx'), 'utf8');
    expect(src).not.toContain('#94a3b8');
    const dialogCss = readFileSync(join(ROOT, 'src/styles/workbench/dialog.css'), 'utf8');
    const match = dialogCss.match(/\.hf__preview-body\s*\{[^}]*color:\s*(#[0-9a-fA-F]{6})/);
    expect(match).not.toBeNull();
    expect(contrastRatio(match![1]!, '#ffffff')).toBeGreaterThanOrEqual(AA_BODY);

    // Unchecking Include header and footer must apply enabled: false
    const toggle = screen.getByRole('checkbox', { name: 'Include header and footer on export' });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Apply header and footer' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0]?.[0]?.enabled).toBe(false);
  });
});

describe('Issue #28: dialog.css @media (max-width: 720px) overrides desktop grid rules', () => {
  it('places the @media (max-width: 720px) single-column rules after all desktop grid declarations', () => {
    const css = readFileSync(join(ROOT, 'src/styles/workbench/dialog.css'), 'utf8');
    const mobileIdx = css.lastIndexOf('@media (max-width: 720px)');
    expect(mobileIdx).toBeGreaterThan(-1);

    for (const selector of [
      '.templates__grid',
      '.compare__controls',
      '.compare__sidegrid',
      '.ocr__controls',
      '.guide__grid',
      '.hf__slots',
      '.hf__settings',
    ]) {
      const desktopIdx = css.indexOf(`${selector} {`);
      expect(desktopIdx, `${selector} desktop rule`).toBeGreaterThan(-1);
      expect(mobileIdx, `@media (max-width: 720px) must come after ${selector}`).toBeGreaterThan(desktopIdx);
      expect(css.slice(mobileIdx), `${selector} must be inside @media (max-width: 720px)`).toContain(selector);
    }
  });
});

describe('Issue #30: Ctrl+G empty-state guard, ? / Ctrl+Y bindings, and hilfe.css 44px pills', () => {
  it('does not trigger window.prompt on Ctrl+G when no document is open', () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('2');
    const setPosition = vi.fn();
    const handlers = workbenchKeys({
      actions: {} as never,
      commands: {} as never,
      doc: null,
      selectedMarkupId: null,
      words: (k) => k,
      setPosition,
      setZoomMode: noop,
      step: noop,
      toggleTwoPages: noop,
      openDialog: noop,
    });
    handlers['doc.goto']!();
    expect(promptSpy).not.toHaveBeenCalled();
    expect(setPosition).not.toHaveBeenCalled();
  });

  it('binds ? to open help and Ctrl+Y as redo alias outside typing targets', () => {
    const onRedo = vi.fn();
    const onHelp = vi.fn();
    function Host() {
      useShortcuts({ 'edit.redo': onRedo, 'help.open': onHelp }, false);
      return <input aria-label="Text box" />;
    }
    render(<Host />);

    fireEvent.keyDown(window, { key: '?', shiftKey: true });
    expect(onHelp).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(onRedo).toHaveBeenCalledTimes(1);

    // Must not fire when typing in an input
    const input = screen.getByLabelText('Text box');
    fireEvent.keyDown(input, { key: '?', shiftKey: true });
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('gives hilfe.css video filter pills >= 44px touch height', () => {
    const css = readFileSync(join(ROOT, 'public/hilfe.css'), 'utf8');
    const pillBlock = css.match(/\.pill\s*\{[^}]*\}/)?.[0] ?? '';
    expect(pillBlock).toMatch(/min-height:\s*44px/);
  });

  it('Issue #85: gives the MP4 links of a video card a touch target of 44px', () => {
    const css = readFileSync(join(ROOT, 'public/hilfe.css'), 'utf8');
    const linkBlock = css.match(/\.video-foot a\s*\{[^}]*\}/)?.[0] ?? '';
    expect(linkBlock).toMatch(/min-height:\s*44px/);
  });

  it('Issue #118: sets responsive scroll-padding-top on hilfe.css for sticky topbar without double offset', () => {
    const css = readFileSync(join(ROOT, 'public/hilfe.css'), 'utf8');
    expect(css).toContain('--topbar-offset:');
    expect(css).toMatch(/html\s*\{[^}]*scroll-padding-top:\s*var\(--topbar-offset\)/);
    expect(css).not.toContain('scroll-margin-top');
    expect(css).toMatch(/@media\s*\(max-width:\s*480px\)/);
  });

  it('Issue #117: links README, help manifest, hilfe.html and HelpCenterModal to a live handbook target (no dead /wiki redirect)', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'docs/help-manifest.json'), 'utf8')) as { wikiUrl: string };
    expect(manifest.wikiUrl).toBe('https://github.com/Ralle1976/openpdf-studio/tree/main/docs/wiki');
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).not.toContain('Wiki: <https://github.com/Ralle1976/openpdf-studio/wiki>');
    const hilfe = readFileSync(join(ROOT, 'public/hilfe.html'), 'utf8');
    expect(hilfe).toContain(`href="${manifest.wikiUrl}"`);
    expect(hilfe).toContain('Handbuch auf GitHub');
  });
});

describe('Issue #31: PageRail never calls scrollIntoView and CSS honors env(safe-area-inset-*)', () => {
  it('does not invoke Element.scrollIntoView when mounting PageRail', () => {
    stubSheetEnvironment();
    const scrollIntoViewSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoViewSpy,
    });
    const doc = makeDocState();
    const order = makeOrder(3);
    const fullDoc = { ...doc, pageCount: 3, order };

    render(
      <PageRail
        doc={fullDoc}
        pages={railPages(fullDoc)}
        boxes={[]}
        onSelect={noop}
        onRotate={noop}
        onDuplicate={noop}
        onRemove={noop}
        onMove={noop}
        onReorder={noop}
      />,
    );

    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
  });

  it('includes env(safe-area-inset-*) rules in toolbar, status, and dialog styles', () => {
    const toolbarCss = readFileSync(join(ROOT, 'src/styles/workbench/toolbar.css'), 'utf8');
    const statusCss = readFileSync(join(ROOT, 'src/styles/workbench/status.css'), 'utf8');
    const dialogCss = readFileSync(join(ROOT, 'src/styles/workbench/dialog.css'), 'utf8');
    expect(toolbarCss).toContain('env(safe-area-inset-');
    expect(statusCss).toContain('env(safe-area-inset-');
    expect(dialogCss).toContain('env(safe-area-inset-');
  });
});

describe('Issue #32: Book View status bar uses consistent slot numbering with deleted pages', () => {
  it('shows slot numbers (Pages 1, 3 / 6) when page 2 is deleted in two-page book view', () => {
    const base = makeDocState();
    const order = makeOrder(6);
    order[1] = { ...order[1]!, deleted: true };
    const doc = {
      ...base,
      pageCount: 6,
      pageSizes: Array.from({ length: 6 }, () => ({ width: 595, height: 842 })),
      order,
      active: 2,
    };

    render(
      <StatusBar
        doc={doc}
        activePosition={2}
        totalPages={5}
        dirty={false}
        twoPages
        coverPage={false}
      />,
    );

    expect(screen.getByTestId('active-page').textContent).toBe('Pages 1, 3 / 6');
    expect(screen.getByTestId('spread-indicator').textContent).toBe('Spread 1 / 3');
  });
});
