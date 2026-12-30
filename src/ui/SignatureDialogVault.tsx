import type { JSX } from 'react';

import { savedSignatureToPayload } from '../core/signatureVault';
import type { SignatureDraft } from '../state/types';
import { type SignatureVaultStore } from '../state/signatureVaultStore';
import { fillWords } from './words';
import { VaultPreview } from './SignatureDialogVaultPreview';
import { ErrorBanner } from './ErrorBanner';

interface SignatureDialogVaultProps {
  vaultStore: SignatureVaultStore;
  vault: ReturnType<SignatureVaultStore['getState']>;
  saveToVault: boolean;
  setSaveToVault: (v: boolean) => void;
  vaultLabel: string;
  setVaultLabel: (v: string) => void;
  editingId: string | null;
  editingName: string;
  setEditingId: (id: string | null) => void;
  setEditingName: (name: string) => void;
  onPlace: (draft: SignatureDraft) => void;
  t: (key: string) => string;
}

export function SignatureDialogVault({
  vaultStore,
  vault,
  saveToVault,
  setSaveToVault,
  vaultLabel,
  setVaultLabel,
  editingId,
  editingName,
  setEditingId,
  setEditingName,
  onPlace,
  t,
}: SignatureDialogVaultProps): JSX.Element {
  // `setSaveToVault` is wired in the parent handler; declared here for API symmetry.
  void setSaveToVault;
  const persistError = vaultStore.getPersistError();

  return (
    <>
      {persistError && (
        <ErrorBanner
          message={persistError}
          onDismiss={() => {
            // ErrorBanner is dismiss-only; the underlying store keeps reporting
            // until a later write succeeds, which is the intended fail-closed
            // behavior. We only hide the banner here.
          }}
        />
      )}

      <div className="sigdialog__save">
        <label className="dialog__radio">
          <input
            type="checkbox"
            checked={saveToVault}
            onChange={(event) => setSaveToVault(event.target.checked)}
          />
          <span>{t('Save to vault')}</span>
        </label>
        {saveToVault && (
          <input
            className="input sigdialog__labelinput"
            aria-label={t('Signature label')}
            placeholder={t('Vault label')}
            value={vaultLabel}
            onChange={(event) => setVaultLabel(event.target.value)}
          />
        )}
      </div>

      {vault.items.length > 0 && (
        <section className="sigvault" aria-label={t('Saved signatures')}>
          <span className="label">{t('Saved signatures')}</span>
          <ul className="sigvault__list">
            {vault.items.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <li key={item.id} className="sigvault__row">
                  <button
                    type="button"
                    className="sigvault__use"
                    aria-label={fillWords(t, 'Use {name}', { name: item.name })}
                    onClick={() => onPlace(savedSignatureToPayload(item))}
                  >
                    <span className="sigvault__thumb">
                      <VaultPreview item={item} />
                    </span>
                    <span className="sigvault__info">
                      <span className="sigvault__name">{item.name}</span>
                      <span className="sigvault__badges">
                        <span className="sigvault__badge">
                          {t(item.kind === 'initials' ? 'Initials' : 'Signature')}
                        </span>
                        {item.isDefault && (
                          <span className="sigvault__badge sigvault__badge--default">
                            {t('Default')}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>

                  {isEditing ? (
                    <div className="sigvault__rename">
                      <input
                        className="input"
                        aria-label={fillWords(t, 'New name for {name}', { name: item.name })}
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                      />
                      <button
                        type="button"
                        className="btn"
                        aria-label={t('Save name')}
                        onClick={() => {
                          vaultStore.rename(item.id, editingName);
                          setEditingId(null);
                        }}
                      >
                        {t('Save')}
                      </button>
                    </div>
                  ) : (
                    <div className="sigvault__actions">
                      <button
                        type="button"
                        className="btn"
                        aria-label={fillWords(t, 'Set {name} as default', { name: item.name })}
                        aria-pressed={item.isDefault}
                        onClick={() => vaultStore.setDefault(item.id)}
                      >
                        {t('Default')}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        aria-label={fillWords(t, 'Rename {name}', { name: item.name })}
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingName(item.name);
                        }}
                      >
                        {t('Rename')}
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger"
                        aria-label={fillWords(t, 'Delete {name}', { name: item.name })}
                        onClick={() => vaultStore.remove(item.id)}
                      >
                        {t('Delete')}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
