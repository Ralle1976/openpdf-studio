import type { JSX } from 'react';

import type { CleanedSignatureImage } from './signatureImageClean';

interface SignatureDialogImageProps {
  t: (key: string) => string;
  uploadedFile: File | null;
  setUploadedFile: (file: File | null) => void;
  removePaperBg: boolean;
  setRemovePaperBg: (v: boolean) => void;
  sensitivity: number;
  setSensitivity: (v: number) => void;
  dragOver: boolean;
  setDragOver: (v: boolean) => void;
  cleanedImage: CleanedSignatureImage | null;
  setCleanedImage: (img: CleanedSignatureImage | null) => void;
  imageBusy: boolean;
  setImageBusy: (v: boolean) => void;
  imageError: string | null;
  setImageError: (msg: string | null) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  sensitivityToThreshold: (sensitivity: number) => number;
}

export function SignatureDialogImage({
  t,
  uploadedFile,
  setUploadedFile,
  removePaperBg,
  setRemovePaperBg,
  sensitivity,
  setSensitivity,
  dragOver,
  setDragOver,
  cleanedImage,
  setCleanedImage,
  imageBusy,
  setImageBusy,
  imageError,
  setImageError,
  fileInputRef,
  sensitivityToThreshold,
}: SignatureDialogImageProps): JSX.Element {
  // `uploadedFile`, `setImageBusy`, and `sensitivityToThreshold` are read in the
  // parent effect, not here; they are passed through for API symmetry.
  void uploadedFile;
  void setImageBusy;
  void sensitivityToThreshold;

  return (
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
    </div>
  );
}
