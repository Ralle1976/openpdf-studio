// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import manifest from '../../docs/help-manifest.json';
import pkg from '../../package.json';
import { EmptyState } from '../../src/ui/EmptyState';
import { HelpCenterModal } from '../../src/ui/HelpCenterModal';
import { LocaleProvider } from '../../src/ui/locale';

afterEach(cleanup);

describe('HelpCenterModal & start help surface', () => {
  it('switches tabs between quickstart, video academy, handbook, and shortcuts cleanly', () => {
    const onRunDemoAction = vi.fn();
    const onClose = vi.fn();
    render(
      <HelpCenterModal
        initialTab="quickstart"
        onRunDemoAction={onRunDemoAction}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('link', { name: 'Open standalone online help' }).getAttribute('href')).toBe(
      './hilfe.html',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Video academy' }));
    const videos = document.querySelectorAll('video');
    expect(videos).toHaveLength(6);
    for (const v of videos) {
      expect(v.getAttribute('preload')).toBe('none');
    }

    fireEvent.click(screen.getAllByRole('button', { name: 'Launch workflow demo' })[0]!);
    expect(onClose).toHaveBeenCalled();
    expect(onRunDemoAction).toHaveBeenCalledWith('open-sample');

    fireEvent.click(screen.getByRole('tab', { name: 'Handbook & FAQ' }));
    expect(screen.getByText('Organize Pages Pro & PDF Merging')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Keyboard shortcuts' }));
    expect(screen.getByText('Open document')).toBeTruthy();
  });

  it('AT-U162 names the source and the author of the workbench in links of their own', () => {
    render(<HelpCenterModal initialTab="quickstart" onRunDemoAction={vi.fn()} onClose={vi.fn()} />);

    const source = screen.getByRole('link', { name: 'Source repository' });
    const author = screen.getByRole('link', { name: 'Author on GitHub' });
    expect(source.getAttribute('href')).toBe(manifest.repoUrl);
    expect(author.getAttribute('href')).toBe(manifest.authorUrl);
    expect(manifest.authorUrl).toBe(`https://github.com/${pkg.author}`);
    for (const link of [source, author]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('closes cleanly with Escape', () => {
    const onClose = vi.fn();
    render(<HelpCenterModal initialTab="videos" onRunDemoAction={vi.fn()} onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('exposes the start-screen help & video guides strip with same-origin link', () => {
    const onOpenHelp = vi.fn();
    render(
      <EmptyState
        onOpen={() => undefined}
        onDocument={() => undefined}
        onError={() => undefined}
        off={false}
        onKeeping={() => undefined}
        onOpenHelp={onOpenHelp}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Watch video guides' }));
    expect(onOpenHelp).toHaveBeenCalledWith('videos');
    expect(screen.getByRole('link', { name: 'Online help' }).getAttribute('href')).toBe('./hilfe.html');
  });

  it('names the videos in the language of the session, and says in English that the narration is German', () => {
    const first = manifest.videos[0]!;
    const open = () => <HelpCenterModal initialTab="videos" onRunDemoAction={vi.fn()} onClose={vi.fn()} />;
    const words = () => document.querySelector('.helpcenter__videocard')!.textContent;

    // The session speaks English when the browser names no German.
    render(open());
    expect(screen.getByRole('button', { name: first.categoryLabelEn })).toBeTruthy();
    expect(words()).toContain(first.titleEn);
    expect(words()).toContain(first.categoryLabelEn);
    expect(words()).toContain(first.durationLabelEn);
    expect(words()).toContain(first.summaryEn);
    expect(words()).not.toContain(first.summaryDe);
    // The videos are voiced in German alone; every card of the English page says so.
    expect(screen.getAllByText('The narration is in German.')).toHaveLength(manifest.videos.length);
    cleanup();

    render(<LocaleProvider storage={null} languages={['de']}>{open()}</LocaleProvider>);
    expect(screen.getByRole('button', { name: first.categoryLabelDe })).toBeTruthy();
    expect(words()).toContain(first.summaryDe);
    expect(words()).not.toContain(first.summaryEn);
    expect(screen.queryByText('The narration is in German.')).toBeNull();
  });
});
