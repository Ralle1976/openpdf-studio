// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSignatureVaultStore } from '../../src/state/signatureVaultStore';
import type { VaultStorage } from '../../src/state/signatureVaultStore';
import { LocaleProvider } from '../../src/ui/locale';
import { Toolbar } from '../../src/ui/Toolbar';

afterEach(cleanup);

function memoryStorage(): VaultStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const noop = (): void => undefined;

function baseProps() {
  return {
    documentName: 'contract.pdf',
    dirty: false,
    zoom: 100,
    zoomMode: 'fit-width' as const,
    canUndo: false,
    canRedo: false,
    onOpen: noop,
    onUndo: noop,
    onRedo: noop,
    onZoomIn: noop,
    onZoomOut: noop,
    onFitWidth: noop,
    onFitPage: noop,
    onToggleTwoPages: noop,
    onToggleCoverPage: noop,
    onSplit: noop,
    onExtract: noop,
    onMerge: noop,
    onExport: noop,
    onPrint: noop,
    onShortcuts: noop,
    clearAll: false,
    onClearAll: noop,
    tool: null,
    onTool: vi.fn(),
    onSignature: vi.fn(),
    onInitials: vi.fn(),
    onPlaceSavedSignature: vi.fn(),
  };
}

describe('Fill & Sign ribbon vault and quick marks', () => {
  it('renders Quick Marks, Initials, and empty Saved Signatures popover', () => {
    const store = createSignatureVaultStore(memoryStorage());
    const props = baseProps();
    render(<Toolbar {...props} ribbonTab="sign" vaultStore={store} />);

    // Quick marks
    for (const [label, expectedTool] of [
      ['Checkmark', 'mark-check'],
      ['Cross', 'mark-cross'],
      ['Dot', 'mark-dot'],
      ['Circle mark', 'mark-circle'],
      ['Date stamp', 'mark-date'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(props.onTool).toHaveBeenCalledWith(expectedTool);
    }

    // Initials creator shortcut
    fireEvent.click(screen.getByRole('button', { name: 'Create initials' }));
    expect(props.onInitials).toHaveBeenCalledTimes(1);

    // Saved signatures popover empty state + Escape close
    const vaultBtn = screen.getByRole('button', { name: 'Saved signatures' });
    fireEvent.click(vaultBtn);
    expect(screen.getByText('No saved signatures yet.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Create signature' }));
    expect(props.onSignature).toHaveBeenCalledTimes(1);

    fireEvent.click(vaultBtn);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('No saved signatures yet.')).toBeNull();
  });

  it('shows saved signatures strip & dropdown with 1-click placement and accessible delete', () => {
    const store = createSignatureVaultStore(memoryStorage());
    store.save({
      id: 'sig-ada',
      name: 'Ada Lovelace',
      kind: 'signature',
      mode: 'type',
      text: 'Ada Lovelace',
      inkColor: '#1a3e7a',
      fontPreset: 'fine-nib',
      aspectRatio: 3.4,
      isDefault: true,
    });

    const props = baseProps();
    render(<Toolbar {...props} ribbonTab="sign" vaultStore={store} />);

    // Inline strip 1-click select
    fireEvent.click(screen.getByRole('button', { name: 'Place saved Ada Lovelace' }));
    expect(props.onPlaceSavedSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Ada Lovelace',
        inkColor: '#1a3e7a',
        fontPreset: 'fine-nib',
        aspectRatio: 3.4,
        vaultId: 'sig-ada',
      }),
    );

    // Open dropdown and delete entry
    fireEvent.click(screen.getByRole('button', { name: 'Saved signatures' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete saved Ada Lovelace' }));
    expect(store.getState().items).toHaveLength(0);
  });

  it('localizes Fill & Sign controls into German', () => {
    const store = createSignatureVaultStore(memoryStorage());
    const props = baseProps();
    render(
      <LocaleProvider storage={null} languages={['de']}>
        <Toolbar {...props} ribbonTab="sign" vaultStore={store} />
      </LocaleProvider>,
    );

    expect(screen.getByRole('button', { name: 'Häkchen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Datumsstempel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Initialen erstellen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gespeicherte Signaturen' })).toBeTruthy();
  });
});
