import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { blankPdf, imagesToPdf, readImageFile, samplePdf } from '../pdf/startDocuments';
import type { ImageFile } from '../pdf/startDocuments';
import {
  acceptanceFormTemplate,
  offerRevisionDiffPair,
  projectContractTemplate,
  scannedInvoiceOcrTemplate,
} from '../pdf/templates';
import { BlankDocIcon, CompareIcon, ImagesDocIcon, OcrIcon, SampleDocIcon, SigFieldIcon } from './icons';
import { useWords } from './locale';

export interface StartActionsProps {
  /** The studio made a document itself and hands it over. */
  onDocument: (name: string, bytes: Uint8Array) => void;
  /** Opens the offer revision pair directly in PDF Compare. */
  onLoadCompareDemo?: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => void;
  /** Opens a scanned invoice and prompts OCR right away. */
  onLoadOcrDemo?: (name: string, bytes: Uint8Array) => void;
  /** Something went wrong; the words of the workbench, not of a library. */
  onError: (message: string) => void;
}

/**
 * The three ways into the workbench that need no file of the user.
 *
 * The buttons are off while their work runs: building a document is a promise,
 * and a promise that is asked for twice builds two files where one was wanted.
 */
export function StartActions({
  onDocument,
  onLoadCompareDemo,
  onLoadOcrDemo,
  onError,
}: StartActionsProps) {
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const t = useWords();

  /** Builds a document and hands it over, or says why there is none. */
  const handOver = async (name: string, build: () => Promise<Uint8Array>): Promise<void> => {
    setBusy(true);
    try {
      onDocument(name, await build());
    } catch (error) {
      onError(wordsOf(error, t('The document could not be built.')));
    } finally {
      setBusy(false);
    }
  };

  /** Builds a compare demo pair and opens PDF Compare directly. */
  const handOverCompare = async (): Promise<void> => {
    setBusy(true);
    try {
      const pair = await offerRevisionDiffPair();
      if (onLoadCompareDemo) {
        onLoadCompareDemo(pair.v1Name, pair.v1Bytes, pair.v2Name, pair.v2Bytes);
      } else {
        onDocument(pair.v2Name, pair.v2Bytes);
      }
    } catch (error) {
      onError(wordsOf(error, t('The document could not be built.')));
    } finally {
      setBusy(false);
    }
  };

  /** Builds the scanned invoice and triggers OCR readiness. */
  const handOverOcr = async (): Promise<void> => {
    setBusy(true);
    try {
      const bytes = await scannedInvoiceOcrTemplate();
      if (onLoadOcrDemo) {
        onLoadOcrDemo('scanned-invoice-ocr.pdf', bytes);
      } else {
        onDocument('scanned-invoice-ocr.pdf', bytes);
      }
    } catch (error) {
      onError(wordsOf(error, t('The document could not be built.')));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Turns the picked images into one document.
   *
   * A file that is no image is reported and left out; the other files of the
   * same pick still become a document.
   */
  const onPick = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = [...(event.target.files ?? [])];
    // The value is cleared so that the same file can be picked twice.
    event.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    try {
      const images: ImageFile[] = [];
      for (const file of files) {
        try {
          images.push(await readImageFile(file));
        } catch (error) {
          onError(wordsOf(error, t('The file could not be read.')));
        }
      }
      if (images.length === 0) return;
      onDocument('images.pdf', await imagesToPdf(images));
    } catch (error) {
      onError(wordsOf(error, t('The images could not be turned into a document.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="startactions__wrap">
    <div className="startactions">
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        className="startactions__picker"
        aria-label={t('Choose images')}
        tabIndex={-1}
        onChange={(event) => void onPick(event)}
      />
      <button
        type="button"
        className="startactions__button"
        aria-label={t('Load sample PDF')}
        disabled={busy}
        onClick={() => void handOver('sample.pdf', samplePdf)}
      >
        <span className="startactions__icon">
          <SampleDocIcon />
        </span>
        <span className="startactions__copy">
          <span className="startactions__title">{t('Load sample PDF')}</span>
          <span className="startactions__sub">{t('2-page A4 sample report')}</span>
        </span>
      </button>
      <button
        type="button"
        className="startactions__button"
        aria-label={t('Create blank PDF')}
        disabled={busy}
        onClick={() => void handOver('blank.pdf', blankPdf)}
      >
        <span className="startactions__icon">
          <BlankDocIcon />
        </span>
        <span className="startactions__copy">
          <span className="startactions__title">{t('Create blank PDF')}</span>
          <span className="startactions__sub">{t('Empty A4 document')}</span>
        </span>
      </button>
      <button
        type="button"
        className="startactions__button"
        aria-label={t('Images to PDF (PNG/JPG)')}
        disabled={busy}
        onClick={() => picker.current?.click()}
      >
        <span className="startactions__icon">
          <ImagesDocIcon />
        </span>
        <span className="startactions__copy">
          <span className="startactions__title">{t('Images to PDF (PNG/JPG)')}</span>
          <span className="startactions__sub">{t('Combine PNG or JPG files')}</span>
        </span>
      </button>
    </div>

    <div className="startdemos" aria-label={t('Examples & Demo Documents')}>
      <span className="startdemos__heading label">{t('Examples & Demo Documents')}</span>
      <div className="startdemos__grid">
        <button
          type="button"
          className="startdemos__tile"
          disabled={busy}
          onClick={() => void handOver('project-contract-4p.pdf', projectContractTemplate)}
        >
          <SampleDocIcon />
          <span className="startactions__copy">
            <span className="startactions__title">{t('Project Contract (4 pages)')}</span>
            <span className="startactions__sub">{t('Edit Text · Split · Sign')}</span>
          </span>
        </button>
        <button
          type="button"
          className="startdemos__tile"
          disabled={busy}
          onClick={() => void handOver('acceptance-form-2p.pdf', acceptanceFormTemplate)}
        >
          <SigFieldIcon />
          <span className="startactions__copy">
            <span className="startactions__title">{t('Acceptance Form (2 pages)')}</span>
            <span className="startactions__sub">{t('Fill & Form Builder')}</span>
          </span>
        </button>
        <button
          type="button"
          className="startdemos__tile"
          disabled={busy}
          onClick={() => void handOverCompare()}
        >
          <CompareIcon />
          <span className="startactions__copy">
            <span className="startactions__title">{t('Offer Revision v1 vs. v2')}</span>
            <span className="startactions__sub">{t('Compare PDFs')}</span>
          </span>
        </button>
        <button
          type="button"
          className="startdemos__tile"
          disabled={busy}
          onClick={() => void handOverOcr()}
        >
          <OcrIcon />
          <span className="startactions__copy">
            <span className="startactions__title">{t('Scanned Invoice (2 pages)')}</span>
            <span className="startactions__sub">{t('Local OCR')}</span>
          </span>
        </button>
      </div>
    </div>
    </div>
  );
}

/**
 * The words of a failure: the message of the error, never a stack of a library.
 */
function wordsOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
