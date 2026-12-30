// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';
import {
  clearExportCounts,
  EXPORT_COUNT_STORAGE_KEY,
  nextExportCount,
} from '../../src/state/exportCounter';
import {
  createSignatureVaultStore,
  isKeepingEnabled,
  SIGNATURE_VAULT_STORAGE_KEY,
} from '../../src/state/signatureVaultStore';
import { SignatureDialog } from '../../src/ui/SignatureDialog';

describe('Issue #27: Tier-2 privacy for signature vault and export counter', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearExportCounts();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    clearExportCounts();
  });

  it('does not persist signatures to localStorage while Keeping is OFF and discards stale vault entries on startup', () => {
    // Stale entry left from an earlier session while Keeping is now OFF
    window.localStorage.setItem(
      SIGNATURE_VAULT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'sig-stale',
            name: 'Dr. Alice Confidential',
            kind: 'signature',
            mode: 'type',
            inkColor: '#111111',
            strokes: [],
            text: 'Dr. Alice Confidential',
            createdAt: 1,
            updatedAt: 1,
            isDefault: true,
          },
        ],
      }),
    );

    const store = createSignatureVaultStore(window.localStorage, {
      canPersist: isKeepingEnabled,
    });
    // Stale data must be discarded when Keeping is OFF
    expect(store.getState().items).toHaveLength(0);
    expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();

    // Saving in the current session stays in RAM only (no localStorage write)
    store.save({
      name: 'RAM Only Signature',
      kind: 'signature',
      mode: 'type',
      text: 'RAM Only',
      inkColor: '#111111',
    });
    expect(store.getState().items).toHaveLength(1);
    expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).toBeNull();

    // Turning Keeping ON allows persistence
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    store.save({
      name: 'Kept Signature',
      kind: 'signature',
      mode: 'type',
      text: 'Kept',
      inkColor: '#111111',
    });
    expect(window.localStorage.getItem(SIGNATURE_VAULT_STORAGE_KEY)).not.toBeNull();
  });

  it('defaults Save to vault checkbox to OFF in SignatureDialog when Keeping is OFF', () => {
    const store = createSignatureVaultStore(window.localStorage, {
      canPersist: isKeepingEnabled,
    });
    render(
      <SignatureDialog
        onClose={() => undefined}
        onPlace={() => undefined}
        vaultStore={store}
      />,
    );
    const checkbox = screen.getByRole('checkbox', { name: 'Save to vault' }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
  });

  it('does not persist document filenames in export counter when Keeping is OFF and clears them on clearExportCounts', () => {
    expect(nextExportCount('confidential-medical-2026.pdf')).toBe(1);
    expect(nextExportCount('confidential-medical-2026.pdf')).toBe(2);
    expect(window.localStorage.getItem(EXPORT_COUNT_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    expect(nextExportCount('kept-file.pdf')).toBe(1);
    expect(window.localStorage.getItem(EXPORT_COUNT_STORAGE_KEY)).toContain('kept-file');

    clearExportCounts();
    expect(window.localStorage.getItem(EXPORT_COUNT_STORAGE_KEY)).toBeNull();
  });

  it('Issue #55: handles Object.prototype filenames like constructor.pdf and toString.pdf without returning NaN', () => {
    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    expect(nextExportCount('constructor.pdf')).toBe(1);
    expect(nextExportCount('constructor.pdf')).toBe(2);
    expect(nextExportCount('toString.pdf')).toBe(1);
    expect(nextExportCount('__proto__.pdf')).toBe(1);
    expect(nextExportCount('hasOwnProperty.pdf')).toBe(1);
  });

  it('Issue #96: hasExportCounts() does not read or parse localStorage while keeping is OFF', async () => {
    const { hasExportCounts } = await import('../../src/state/exportCounter');
    window.localStorage.setItem(EXPORT_COUNT_STORAGE_KEY, JSON.stringify({ 'secret-doc': 3 }));
    const getSpy = vi.spyOn(Storage.prototype, 'getItem');

    expect(hasExportCounts()).toBe(false);
    expect(getSpy).not.toHaveBeenCalledWith(EXPORT_COUNT_STORAGE_KEY);

    window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
    expect(hasExportCounts()).toBe(true);
    expect(getSpy).toHaveBeenCalledWith(EXPORT_COUNT_STORAGE_KEY);
    getSpy.mockRestore();
  });
});
