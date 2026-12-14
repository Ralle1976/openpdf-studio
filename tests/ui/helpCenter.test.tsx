// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EmptyState } from '../../src/ui/EmptyState';
import { HelpCenterModal } from '../../src/ui/HelpCenterModal';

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
    expect(screen.getByText(/Null-Treffer-Schwärzung|Echtzeit-PDF\/A|Seiten-Organisation Pro/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Keyboard shortcuts' }));
    expect(screen.getByText('Open document')).toBeTruthy();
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
});
