import { useEffect, useRef, useState } from 'react';

import {
  DEFAULT_FONT_PRESET,
  DEFAULT_SIGNATURE_INK,
  SIGNATURE_INK_SWATCHES,
  savedSignatureToPayload,
  strokesToSvgPath,
  trimStrokesBoundingBox,
} from '../core/signatureVault';
import type {
  SavedSignature,
  SignatureCreateMode,
  SignatureFontPreset,
  SignatureKind,
  SignaturePayload,
} from '../core/signatureVault';
import type { Point } from '../core/types';
import { signatureVaultStore, useSignatureVault } from '../state/signatureVaultStore';
import type { SignatureVaultStore } from '../state/signatureVaultStore';
import type { SignatureDraft } from '../state/types';
import { useWords } from './locale';
import {
  cleanSignatureImageFile,
  rasterizeStrokesToPng,
  rasterizeTypedSignatureToPng,
  SignatureImageError,
} from './signatureImageClean';
import type { CleanedSignatureImage, SignatureImageErrorCode } from './signatureImageClean';
import { SignaturePad } from './SignaturePad';
import { SignatureTypePreview } from './SignatureTypePreview';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';
import { fillWords } from './words';

interface SignatureDialogProps {
  onClose: () => void;
  /** Hands the signature to the workbench, which places it on the page. */
  onPlace: (draft: SignatureDraft) => void;
  /** Optional vault store override (primarily for isolated tests). */
  vaultStore?: SignatureVaultStore;
  /** Optional initial entry kind (`signature` or `initials`). */
  initialKind?: SignatureKind;
}

const PEN_THICKNESS_OPTIONS = [
  { id: 'fine', label: 'Fine', width: 1.5 },
  { id: 'medium', label: 'Medium', width: 2.2 },
  { id: 'bold', label: 'Bold', width: 3.8 },
] as const;

function sensitivityToThreshold(sensitivity: number): number {
  const clamped = Math.min(100, Math.max(0, sensitivity));
  return Math.round(246 - (clamped / 100) * 116);
}

function errorTextForCode(t: (key: string) => string, code: SignatureImageErrorCode): string {
  switch (code) {
    case 'unsupported-type':
      return t('Only PNG, JPG, WebP or SVG images are supported.');
    case 'file-too-large':
      return t('Image file is too large (max 10 MB).');
    case 'no-ink-detected':
      return t('No signature ink was detected after cleaning the background.');
    default:
      return t('The image could not be read.');
  }
}

function VaultPreview({ item }: { item: SavedSignature }) {
  if (item.imageDataUrl) {
    return <img className="sigvault__thumbimg" src={item.imageDataUrl} alt="" />;
  }
  if (item.svgPath || item.strokes.length > 0) {
    const path = item.svgPath ?? strokesToSvgPath(item.strokes);
    return (
      <svg className="sigvault__thumbsvg" viewBox="0 0 520 180" aria-hidden="true">
        <path
          d={path}
          fill="none"
          stroke={item.inkColor}
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <span className="sigvault__thumbtext" style={{ color: item.inkColor }}>
      {item.text || item.name}
    </span>
  );
}

/**
 * The signature & initials dialog.
 *
 * Supports smooth Bézier drawing, calligraphic typed presets, uploaded image
 * paper-background transparency cleanup, and a persistent multi-entry vault.
 */
export function SignatureDialog({
  onClose,
  onPlace,
  vaultStore = signatureVaultStore,
  initialKind = 'signature',
}: SignatureDialogProps) {
  const t = useWords();
  const vault = useSignatureVault(vaultStore);
  const [mode, setMode] = useState<SignatureCreateMode>('draw');
  const [kind, setKind] = useState<SignatureKind>(initialKind);
  const [inkColor, setInkColor] = useState<string>(DEFAULT_SIGNATURE_INK);
  const [strokeWidth, setStrokeWidth] = useState<number>(2.2);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [text, setText] = useState('');
  const [fontPreset, setFontPreset] = useState<SignatureFontPreset>(DEFAULT_FONT_PRESET);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [removePaperBg, setRemovePaperBg] = useState(true);
  const [sensitivity, setSensitivity] = useState(38);
  const [dragOver, setDragOver] = useState(false);
  const [cleanedImage, setCleanedImage] = useState<CleanedSignatureImage | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const [saveToVault, setSaveToVault] = useState(() => vaultStore.canPersist());
  const [vaultLabel, setVaultLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const panel = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  useEffect(() => {
    if (!uploadedFile) return;
    let cancelled = false;
    setImageBusy(true);
    setImageError(null);
    void cleanSignatureImageFile(uploadedFile, {
      removeBackground: removePaperBg,
      threshold: sensitivityToThreshold(sensitivity),
    })
      .then((cleaned) => {
        if (cancelled) return;
        setCleanedImage(cleaned);
        setImageBusy(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const code: SignatureImageErrorCode =
          err instanceof SignatureImageError ? err.code : 'image-unreadable';
        setCleanedImage(null);
        setImageError(errorTextForCode(t, code));
        setImageBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uploadedFile, removePaperBg, sensitivity, t]);

  const ready =
    mode === 'draw'
      ? strokes.length > 0
      : mode === 'type'
        ? text.trim().length > 0
        : cleanedImage !== null && !imageBusy;

  const buildPayload = (): SignaturePayload => {
    if (mode === 'draw') {
      const trimmed = trimStrokesBoundingBox(strokes);
      const svgPath = strokesToSvgPath(strokes);
      const raster = rasterizeStrokesToPng(strokes, inkColor, 520, 180, 2, strokeWidth);
      return {
        strokes,
        text: '',
        kind,
        mode: 'draw',
        inkColor,
        strokeWidth,
        svgPath,
        ...(raster ? { imageDataUrl: raster.dataUrl } : {}),
        aspectRatio: trimmed.aspectRatio,
      };
    }

    if (mode === 'type') {
      const cleanText = text.trim();
      const raster = rasterizeTypedSignatureToPng(cleanText, fontPreset, inkColor);
      return {
        strokes: [],
        text: cleanText,
        kind,
        mode: 'type',
        inkColor,
        fontPreset,
        ...(raster
          ? { imageDataUrl: raster.dataUrl, aspectRatio: raster.aspectRatio }
          : { aspectRatio: Math.min(6, Math.max(1.4, cleanText.length * 0.52)) }),
      };
    }

    return {
      strokes: [],
      text: '',
      kind,
      mode: 'image',
      inkColor,
      ...(cleanedImage ? { imageDataUrl: cleanedImage.dataUrl, aspectRatio: cleanedImage.aspectRatio } : {}),
    };
  };

  const handlePlace = () => {
    if (!ready) return;
    const payload = buildPayload();
    if (saveToVault) {
      const fallbackName =
        mode === 'type'
          ? text.trim()
          : mode === 'image'
            ? uploadedFile?.name.replace(/\.[^.]+$/, '') || t(kind === 'initials' ? 'Initials' : 'Signature')
            : t(kind === 'initials' ? 'Initials' : 'Signature');
      const saved = vaultStore.save({
        name: vaultLabel.trim() || fallbackName,
        kind,
        mode,
        inkColor,
        strokeWidth: payload.strokeWidth,
        strokes: payload.strokes,
        svgPath: payload.svgPath,
        text: payload.text,
        fontPreset: payload.fontPreset,
        imageDataUrl: payload.imageDataUrl,
        aspectRatio: payload.aspectRatio,
      });
      if (saved.strokes.length > 0 || saved.text.length > 0 || Boolean(saved.imageDataUrl)) {
        payload.vaultId = saved.id;
      }
    }
    onPlace(payload);
  };

  return (
    <div className="dialog sigdialog" role="dialog" aria-modal="true" aria-label={t('Signature')}>
      <div className="dialog__panel dialog__panel--wide" ref={panel}>
        <h2 className="dialog__title">{t('Signature')}</h2>

        <div className="dialog__tabs" role="group" aria-label={t('Signature kind')}>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === 'draw'}
            onClick={() => setMode('draw')}
          >
            {t('Draw')}
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === 'type'}
            onClick={() => setMode('type')}
          >
            {t('Type')}
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === 'image'}
            onClick={() => setMode('image')}
          >
            {t('Image')}
          </button>
        </div>

        <div className="sigdialog__meta">
          <div className="sigdialog__kinds" role="group" aria-label={t('Entry type')}>
            <button
              type="button"
              className="btn"
              aria-pressed={kind === 'signature'}
              onClick={() => setKind('signature')}
            >
              {t('Signature')}
            </button>
            <button
              type="button"
              className="btn"
              aria-pressed={kind === 'initials'}
              onClick={() => setKind('initials')}
            >
              {t('Initials')}
            </button>
          </div>

          {mode !== 'image' && (
            <div className="sigdialog__inks" role="group" aria-label={t('Signature ink')}>
              {SIGNATURE_INK_SWATCHES.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  className="sigdialog__swatch"
                  style={{ '--swatch': swatch.hex } as React.CSSProperties}
                  aria-label={t(swatch.label)}
                  aria-pressed={inkColor === swatch.hex}
                  onClick={() => setInkColor(swatch.hex)}
                />
              ))}
            </div>
          )}
        </div>

        {mode === 'draw' && (
          <div className="sigdialog__body">
            <SignaturePad
              strokes={strokes}
              onChange={setStrokes}
              inkColor={inkColor}
              strokeWidth={strokeWidth}
            />
            <div className="sigdialog__drawbar">
              <div className="sigdialog__thickness" role="group" aria-label={t('Pen thickness')}>
                {PEN_THICKNESS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="btn"
                    aria-pressed={strokeWidth === opt.width}
                    onClick={() => setStrokeWidth(opt.width)}
                  >
                    {t(opt.label)}
                  </button>
                ))}
              </div>
              <div className="sigdialog__drawactions">
                <button
                  type="button"
                  className="btn"
                  aria-label={t('Undo last stroke')}
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                >
                  {t('Undo')}
                </button>
                {/* Nothing is drawn, so there is nothing to clear: a button that is
                 * on beside an empty pad reads as the equal of the pad. */}
                <button
                  type="button"
                  className="btn"
                  aria-label={t('Clear signature')}
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes([])}
                >
                  {t('Clear')}
                </button>
              </div>
            </div>
          </div>
        )}

        {mode === 'type' && (
          <div className="sigdialog__body">
            <label className="inspector__field">
              <span className="label">{t('Name')}</span>
              <input
                className="input"
                aria-label={t('Typed signature')}
                value={text}
                placeholder="A. Signature"
                onChange={(event) => setText(event.target.value)}
              />
            </label>
            <SignatureTypePreview
              text={text}
              preset={fontPreset}
              inkColor={inkColor}
              onSelect={setFontPreset}
            />
          </div>
        )}

        {mode === 'image' && (
          <div className="sigdialog__body">
            <div
              className={`sigupload__dropzone${dragOver ? ' sigupload__dropzone--active' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const file = event.dataTransfer?.files?.[0] ?? null;
                if (file) setUploadedFile(file);
              }}
            >
              <p className="sigupload__droptext">{t('Drop an image here or choose a file')}</p>
              <div className="sigupload">
                <label className="sigupload__picker">
                  <span className="btn">{t('Choose PNG, JPG, WebP or SVG')}</span>
                  <input
                    ref={fileInputRef}
                    className="sigupload__file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                    aria-label={t('Upload signature image')}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setUploadedFile(file);
                      if (!file) {
                        setCleanedImage(null);
                        setImageError(null);
                      }
                    }}
                  />
                </label>

                <label className="dialog__radio">
                  <input
                    type="checkbox"
                    checked={removePaperBg}
                    onChange={(event) => setRemovePaperBg(event.target.checked)}
                  />
                  <span>{t('Remove paper background')}</span>
                </label>
              </div>

              {removePaperBg && (
                <label className="sigupload__sliderrow">
                  <span className="label">{t('Paper sensitivity')}</span>
                  <input
                    type="range"
                    className="sigupload__slider"
                    aria-label={t('Paper sensitivity')}
                    min={0}
                    max={100}
                    value={sensitivity}
                    onChange={(event) => setSensitivity(Number(event.target.value))}
                  />
                  <span className="num sigupload__sliderval">{sensitivity}%</span>
                </label>
              )}
            </div>

            {imageBusy && <p className="dialog__hint">{t('Processing image...')}</p>}

            {cleanedImage && (
              <div className="sigupload__previewwrap">
                <div className="sigupload__compare">
                  {cleanedImage.originalDataUrl && (
                    <figure className="sigupload__pane">
                      <figcaption className="label">{t('Original')}</figcaption>
                      <div className="sigupload__paper">
                        <img
                          className="sigupload__img"
                          src={cleanedImage.originalDataUrl}
                          alt={t('Original signature preview')}
                        />
                      </div>
                    </figure>
                  )}
                  <figure className="sigupload__pane">
                    <figcaption className="label">{t('Cleaned')}</figcaption>
                    <div className="sigupload__checker">
                      <img
                        className="sigupload__img"
                        src={cleanedImage.dataUrl}
                        alt={t('Cleaned signature preview')}
                      />
                    </div>
                  </figure>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setUploadedFile(null);
                    setCleanedImage(null);
                    setImageError(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                >
                  {t('Clear image')}
                </button>
              </div>
            )}

            <p className="dialog__message" role="alert">
              {imageError ?? ''}
            </p>
          </div>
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

        <p className="inspector__note">
          {t('The signature is placed on the page with the next click, and it is burned into the file.')}
        </p>

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            aria-label={t('Place the signature')}
            disabled={!ready}
            onClick={handlePlace}
          >
            {t('Place signature')}
          </button>
        </div>
      </div>
    </div>
  );
}
