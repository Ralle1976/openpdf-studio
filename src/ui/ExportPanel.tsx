import { useState } from 'react';

import type { CompressionId, CompressionPreset } from '../core/compression';
import { COMPRESSION_PRESETS, compressionPreset, hintOf, withMode } from '../core/compression';
import { formatBytes } from '../core/format';
import type { PdfACheckItem, PdfAMode, PdfAPreflightReport } from '../core/pdfa';
import { pdfaLevelLabel } from '../core/pdfa';
import type { ExportPermissions } from '../pdf/exportTypes';
import type { SpaceUsageAudit } from '../pdf/spaceAudit';
import { useWords } from './locale';
import { fillWords } from './words';

export interface ExportPanelProps {
  /** The preset the next export writes with. */
  compression: CompressionPreset;
  onCompression: (preset: CompressionPreset) => void;
  /** The password the next export seals the file with; empty leaves it open. */
  password: string;
  onPassword: (password: string) => void;
  /** Reader permissions embedded when `password` is set. */
  permissions?: ExportPermissions;
  onPermissions?: (patch: Partial<ExportPermissions>) => void;
  /** Whether to sanitize metadata, hidden annotations/layers, scripts, and private keys on export. */
  sanitize?: boolean;
  onSanitize?: (sanitize: boolean) => void;
  /** Read-only source storage audit. */
  audit?: SpaceUsageAudit | null;
  /** Whether the next export burns the translucent ink to black alone. */
  blackInkOnly: boolean;
  onBlackInkOnly: (blackInkOnly: boolean) => void;
  /** Archival PDF/A conformance mode ('off' | 'pdfa-1b' | 'pdfa-2b'). */
  pdfaMode?: PdfAMode;
  onPdfaMode?: (mode: PdfAMode) => void;
  /** Live PDF/A preflight audit report when `pdfaMode !== 'off'`. */
  pdfaReport?: PdfAPreflightReport | null;
  /** Writes every page as a picture (PNG/JPG). */
  onImages: (
    format: 'png' | 'jpeg',
    options?: { dpi?: 150 | 300; scope?: 'all' | 'selected'; zip?: boolean },
  ) => void;
  selectionCount?: number;
  exportRunning?: boolean;
  exportProgress?: { current: number; total: number; label: string } | null;
  onCancelExport?: () => void;
  onExportText?: (format: 'txt' | 'md') => void;
  onOpenHeaderFooter?: () => void;
}

const DEFAULT_PERMISSIONS: ExportPermissions = { printing: true, copying: true, modifying: true };

function pdfaCheckText(check: PdfACheckItem, t: (word: string) => string): string {
  switch (check.id) {
    case 'encryption':
      return check.status === 'fail'
        ? t('Password encryption disabled for PDF/A export')
        : t('No encryption active');
    case 'metadata':
      if (check.detail === 'stripped') return t('Metadata strip blocked by PDF/A (XMP preserved)');
      if (check.detail === 'missing-title') return t('Document title missing (fallback title used)');
      return t('Descriptive title and XMP metadata ready');
    case 'fonts':
      return check.detail
        ? fillWords(t, '{n} source font reference(s) unembedded; Noto Sans embedded for added ink', {
            n: check.detail,
          })
        : t('All fonts embedded');
    case 'transparency':
      if (check.detail === 'source-alpha') {
        return t('Source transparency detected (flattening or PDF/A-2b recommended)');
      }
      if (check.detail) {
        return fillWords(t, '{n} translucent layer(s) forced opaque for PDF/A-1b', {
          n: check.detail,
        });
      }
      return t('Transparency conforms to target');
    case 'annotations':
      return check.detail
        ? fillWords(t, '{n} annotation/form item(s) flattened or stripped on PDF/A export', {
            n: check.detail,
          })
        : t('Annotations and appearances ready');
  }
}

/**
 * What the export writes: storage audit, shrink preset, sanitization,
 * password seal + permissions, and image exports.
 */
export function ExportPanel({
  compression,
  onCompression,
  password,
  onPassword,
  permissions = DEFAULT_PERMISSIONS,
  onPermissions,
  sanitize = false,
  onSanitize,
  audit = null,
  blackInkOnly,
  onBlackInkOnly,
  pdfaMode = 'off',
  onPdfaMode,
  pdfaReport = null,
  onImages,
  selectionCount = 0,
  exportRunning = false,
  exportProgress = null,
  onCancelExport,
  onExportText,
  onOpenHeaderFooter,
}: ExportPanelProps) {
  const t = useWords();
  const [imageDpi, setImageDpi] = useState<150 | 300>(150);
  const [imageScope, setImageScope] = useState<'all' | 'selected'>('all');
  const [imageZip, setImageZip] = useState(false);

  return (
    <div className="exportpanel">
      {exportRunning && (
        <div className="exportpanel__progress" role="status" data-testid="export-progress">
          <span className="num">
            {exportProgress
              ? fillWords(t, 'Exporting {label} ({current} / {total})', {
                  label: exportProgress.label,
                  current: exportProgress.current,
                  total: exportProgress.total,
                })
              : t('Exporting document...')}
          </span>
          {onCancelExport && (
            <button
              type="button"
              className="btn btn--danger"
              aria-label={t('Cancel export')}
              onClick={onCancelExport}
            >
              {t('Cancel export')}
            </button>
          )}
        </div>
      )}
      {audit && (
        <div className="exportpanel__audit" data-testid="space-audit">
          <div className="exportpanel__audithead">
            <span className="label">{t('Space usage audit')}</span>
            <span className="num">{formatBytes(audit.total)}</span>
          </div>
          <dl className="exportpanel__auditlist">
            <div>
              <dt>{fillWords(t, 'Images ({n})', { n: audit.imageCount })}</dt>
              <dd className="num">{formatBytes(audit.images)}</dd>
            </div>
            <div>
              <dt>{fillWords(t, 'Fonts ({n})', { n: audit.fontCount })}</dt>
              <dd className="num">{formatBytes(audit.fonts)}</dd>
            </div>
            <div>
              <dt>{t('Content streams')}</dt>
              <dd className="num">{formatBytes(audit.contentStreams)}</dd>
            </div>
            <div>
              <dt>{t('Other objects')}</dt>
              <dd className="num">{formatBytes(audit.other)}</dd>
            </div>
          </dl>
          {(audit.duplicateStreams > 0 || audit.unusedResources > 0) && (
            <p className="inspector__note">
              {fillWords(
                t,
                '{n} duplicate streams ({size}) and {m} unused resources will be cleaned on export.',
                {
                  n: audit.duplicateStreams,
                  size: formatBytes(audit.duplicateBytes),
                  m: audit.unusedResources,
                },
              )}
            </p>
          )}
        </div>
      )}

      <label className="inspector__field">
        <span className="label">{t('Compression')}</span>
        <select
          className="input"
          aria-label={t('Compression of the export')}
          title={t('Compression of the export')}
          value={compression.id}
          onChange={(event) =>
            onCompression(withMode(compressionPreset(event.target.value as CompressionId), compression.mode))
          }
        >
          {COMPRESSION_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {t(preset.label)}
            </option>
          ))}
        </select>
      </label>
      <p className="inspector__note">{t(hintOf(compression))}</p>

      {compression.id !== 'off' && (
        <>
          <label className="exportpanel__toggle">
            <input
              type="checkbox"
              aria-label={t('Keep the words')}
              title={t('Keep the words')}
              checked={compression.mode === 'images'}
              onChange={(event) =>
                onCompression(withMode(compression, event.target.checked ? 'images' : 'picture'))
              }
            />
            <span>{t('Keep the words')}</span>
          </label>
          {compression.mode === 'images' && audit && audit.imageCount === 0 && (
            <p className="inspector__note">
              {t('This file has no re-compressible images; existing size is kept.')}
            </p>
          )}
        </>
      )}

      {onSanitize && (
        <>
          <label className="exportpanel__toggle">
            <input
              type="checkbox"
              aria-label={t('Sanitize document on export')}
              title={t('Sanitize document on export')}
              checked={sanitize}
              onChange={(event) => onSanitize(event.target.checked)}
            />
            <span>{t('Sanitize document on export')}</span>
          </label>
          <p className="inspector__note">
            {t(
              'Strips metadata, hidden annotations, hidden layers, attachments, scripts and private data while keeping form values.',
            )}
          </p>
        </>
      )}

      <label className="inspector__field">
        <span className="label">{t('Password of the file')}</span>
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          value={password}
          placeholder={t('No password')}
          aria-label={t('Password of the file')}
          aria-describedby="export-password-note"
          onChange={(event) => onPassword(event.target.value)}
        />
      </label>
      <p id="export-password-note" className="inspector__note">
        {t('Seals the export so it opens with this password.')}
      </p>

      {password.length > 0 && onPermissions && (
        <div className="exportpanel__perms">
          <span className="exportpanel__badge">{t('AES-256 (revision 6)')}</span>
          <label className="exportpanel__toggle">
            <input
              type="checkbox"
              aria-label={t('Allow printing')}
              checked={permissions.printing}
              onChange={(event) => onPermissions({ printing: event.target.checked })}
            />
            <span>{t('Allow printing')}</span>
          </label>
          <label className="exportpanel__toggle">
            <input
              type="checkbox"
              aria-label={t('Allow copying text and graphics')}
              checked={permissions.copying}
              onChange={(event) => onPermissions({ copying: event.target.checked })}
            />
            <span>{t('Allow copying text and graphics')}</span>
          </label>
          <label className="exportpanel__toggle">
            <input
              type="checkbox"
              aria-label={t('Allow editing and forms')}
              checked={permissions.modifying}
              onChange={(event) => onPermissions({ modifying: event.target.checked })}
            />
            <span>{t('Allow editing and forms')}</span>
          </label>
        </div>
      )}

      <label className="exportpanel__toggle">
        <input
          type="checkbox"
          aria-label={t('Black ink only')}
          title={t('Black ink only')}
          checked={blackInkOnly}
          onChange={(event) => onBlackInkOnly(event.target.checked)}
        />
        <span>{t('Black ink only')}</span>
      </label>
      <p className="inspector__note">{t('Translucent ink stays translucent')}</p>

      {onPdfaMode && (
        <div className="exportpanel__pdfabox">
          <label className="inspector__field">
            <span className="label">{t('Archival mode (PDF/A)')}</span>
            <select
              className="input"
              aria-label={t('Archival mode (PDF/A)')}
              value={pdfaMode}
              onChange={(event) => onPdfaMode(event.target.value as PdfAMode)}
            >
              <option value="off">{t('Standard PDF')}</option>
              <option value="pdfa-1b">PDF/A-1b (ISO 19005-1)</option>
              <option value="pdfa-2b">PDF/A-2b (ISO 19005-2)</option>
            </select>
          </label>
          {pdfaReport && (
            <div className="exportpanel__pdfa" data-testid="pdfa-preflight">
              <div className="exportpanel__pdfahead">
                <span className="label">
                  {fillWords(t, '{level} preflight', { level: pdfaLevelLabel(pdfaReport.target) })}
                </span>
                <span className={`exportpanel__pdfabadge exportpanel__pdfabadge--${pdfaReport.overall}`}>
                  {pdfaReport.overall === 'pass'
                    ? t('Ready')
                    : pdfaReport.overall === 'warn'
                      ? t('Attention')
                      : t('Blocked')}
                </span>
              </div>
              <ul className="exportpanel__pdfalist">
                {pdfaReport.checks.map((check) => (
                  <li key={check.id} className={`exportpanel__pdfaitem exportpanel__pdfaitem--${check.status}`}>
                    <span className="exportpanel__pdfamark" aria-hidden="true">
                      {check.status === 'pass' ? '✓' : check.status === 'warn' ? '!' : '×'}
                    </span>
                    <span>{pdfaCheckText(check, t)}</span>
                  </li>
                ))}
              </ul>
              <p className="inspector__note">
                {t('PDF/A export embeds Noto Sans fonts, writes XMP metadata, flattens forms and omits password encryption.')}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="inspector__row" style={{ flexWrap: 'wrap', gap: 6 }}>
        <select
          className="input"
          aria-label={t('Image resolution')}
          value={imageDpi}
          onChange={(event) => setImageDpi(Number(event.target.value) === 300 ? 300 : 150)}
        >
          <option value={150}>150 DPI</option>
          <option value={300}>300 DPI</option>
        </select>
        {selectionCount > 0 && (
          <select
            className="input"
            aria-label={t('Image export scope')}
            value={imageScope}
            onChange={(event) => setImageScope(event.target.value === 'selected' ? 'selected' : 'all')}
          >
            <option value="all">{t('All pages')}</option>
            <option value="selected">{t('Selected pages only')}</option>
          </select>
        )}
      </div>
      <label className="exportpanel__toggle">
        <input
          type="checkbox"
          checked={imageZip}
          onChange={(event) => setImageZip(event.target.checked)}
        />
        <span>{t('Bundle images as ZIP')}</span>
      </label>

      <div className="inspector__row">
        <button
          type="button"
          className="btn"
          aria-label={t('Export the pages as PNG')}
          onClick={() => onImages('png', { dpi: imageDpi, scope: imageScope, zip: imageZip })}
        >
          {t('Export as PNG')}
        </button>
        <button
          type="button"
          className="btn"
          aria-label={t('Export the pages as JPG')}
          onClick={() => onImages('jpeg', { dpi: imageDpi, scope: imageScope, zip: imageZip })}
        >
          {t('Export as JPG')}
        </button>
      </div>

      {onExportText && (
        <div className="inspector__row">
          <button
            type="button"
            className="btn"
            aria-label={t('Extract text (.txt)')}
            onClick={() => onExportText('txt')}
          >
            {t('Extract TXT')}
          </button>
          <button
            type="button"
            className="btn"
            aria-label={t('Extract text (.md)')}
            onClick={() => onExportText('md')}
          >
            {t('Extract Markdown')}
          </button>
        </div>
      )}

      {onOpenHeaderFooter && (
        <button
          type="button"
          className="btn"
          aria-label={t('Configure header and footer')}
          onClick={onOpenHeaderFooter}
        >
          {t('Header & Footer')}
        </button>
      )}
    </div>
  );
}
