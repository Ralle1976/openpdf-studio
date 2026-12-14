// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PDFDocument } from '@cantoo/pdf-lib';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import { compressionPreset } from '../../src/core/compression';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { samplePdf } from '../../src/pdf/startDocuments';
import { reducer, initialState } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { ExportPanel } from '../../src/ui/ExportPanel';
import { FindPanel } from '../../src/ui/FindPanel';
import { FormPanel } from '../../src/ui/FormPanel';
import { german } from '../../src/ui/germanWords';
import { StartActions } from '../../src/ui/StartActions';
import { makeDocState, makeOrder } from '../state/fixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Acrobat-Pro workflow controls and state reductions', () => {
  it('offers Redact all in FindPanel and deduplicates repeated search redaction batches in one undo step', () => {
    const onRedactAll = vi.fn();
    render(
      <FindPanel
        query="secret"
        matches={[
          { pageIndex: 0, rect: { x: 40, y: 100, width: 80, height: 14 }, text: 'secret' },
          { pageIndex: 0, rect: { x: 40, y: 200, width: 80, height: 14 }, text: 'secret' },
        ]}
        cursor={0}
        onSearch={vi.fn()}
        onMove={vi.fn()}
        onRedactAll={onRedactAll}
      />,
    );

    const redactBtn = screen.getByRole('button', { name: 'Redact all search hits' });
    expect(redactBtn.textContent).toBe('Redact all (2)');
    fireEvent.click(redactBtn);
    expect(onRedactAll).toHaveBeenCalledTimes(1);

    const doc = makeDocState({ order: makeOrder(1) });
    let state: SessionState = { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
    state = reducer(state, {
      type: 'doc/burn/addBatch',
      layers: [
        {
          id: 'b1',
          pageId: doc.order[0]!.id,
          kind: 'redaction',
          rect: { x: 40, y: 100, width: 80, height: 14 },
          text: '',
          color: '#000000',
          fontSize: 12,
          angle: 0,
          opacity: 1,
          strokes: [],
          author: '',
        },
        {
          id: 'b2',
          pageId: doc.order[0]!.id,
          kind: 'redaction',
          rect: { x: 40, y: 200, width: 80, height: 14 },
          text: '',
          color: '#000000',
          fontSize: 12,
          angle: 0,
          opacity: 1,
          strokes: [],
          author: '',
        },
      ],
    });
    expect(state.docs[doc.id]!.order[0]!.burns).toHaveLength(2);
    state = reducer(state, { type: 'doc/undo' });
    expect(state.docs[doc.id]!.order[0]!.burns).toHaveLength(0);
  });

  it('resets all modified AcroForm fields in FormPanel and reducer', () => {
    const onResetAll = vi.fn();
    render(
      <FormPanel
        fields={[
          {
            name: 'FullName',
            kind: 'text',
            value: 'Original',
            readOnly: false,
            required: false,
            options: [],
            multiline: false,
            maxLength: null,
            fontSize: 12,
            widgets: [{ pageIndex: 0, annotIndex: 0, rect: { x: 10, y: 10, width: 100, height: 20 }, hidden: false }],
          },
        ]}
        values={{ FullName: 'Updated' }}
        changed={['FullName']}
        flatten={false}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onResetAll={onResetAll}
        onFlatten={vi.fn()}
      />,
    );

    const resetAllBtn = screen.getByRole('button', { name: 'Reset all fields' }) as HTMLButtonElement;
    expect(resetAllBtn.disabled).toBe(false);
    fireEvent.click(resetAllBtn);
    expect(onResetAll).toHaveBeenCalledTimes(1);

    const doc = makeDocState({ order: makeOrder(1), formValues: { FullName: 'Updated' }, metadata: EMPTY_METADATA });
    let state: SessionState = { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
    state = reducer(state, { type: 'doc/form/resetAll' });
    expect(state.docs[doc.id]!.formValues).toEqual({});
  });

  it('shows Space Usage Audit, Sanitize toggle, and configurable PDF permissions in ExportPanel', () => {
    const onSanitize = vi.fn();
    const onPermissions = vi.fn();
    render(
      <ExportPanel
        compression={compressionPreset('off')}
        onCompression={vi.fn()}
        password="secret"
        onPassword={vi.fn()}
        permissions={{ printing: true, copying: false, modifying: true }}
        onPermissions={onPermissions}
        sanitize={true}
        onSanitize={onSanitize}
        audit={{
          images: 2048,
          fonts: 1024,
          contentStreams: 512,
          other: 256,
          total: 3840,
          imageCount: 2,
          fontCount: 1,
          duplicateStreams: 1,
          duplicateBytes: 512,
          unusedResources: 1,
        }}
        blackInkOnly={false}
        onBlackInkOnly={vi.fn()}
        onImages={vi.fn()}
      />,
    );

    expect(screen.getByTestId('space-audit').textContent).toContain('Images (2)');
    expect(screen.getByText('AES-256 (revision 6)')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Sanitize document on export'));
    expect(onSanitize).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText('Allow copying text and graphics'));
    expect(onPermissions).toHaveBeenCalledWith({ copying: true });
  });

  it('matches start screen sample subtitle to the actual 2-page sample PDF and declares viewport-fit=cover', async () => {
    const bytes = await samplePdf();
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);

    render(<StartActions onDocument={vi.fn()} onError={vi.fn()} />);
    expect(screen.getByText('2-page A4 sample report')).toBeTruthy();
    expect(german['2-page A4 sample report']).toBe('2-seitiger A4-Musterbericht');

    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
  });

  it('auto-collapses ribbon, thumbnail rail and inspector in phone landscape while allowing Tools toggle', () => {
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query.includes('max-height: 500px') && query.includes('orientation: landscape'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
    try {
      render(<App />);
      const railBtn = screen.getByRole('button', { name: 'Toggle thumbnail rail' });
      const inspBtn = screen.getByRole('button', { name: 'Toggle inspector' });
      const toolsBtn = screen.getByRole('button', { name: 'Tools' });
      expect(railBtn.getAttribute('aria-pressed')).toBe('false');
      expect(inspBtn.getAttribute('aria-pressed')).toBe('false');
      expect(toolsBtn.getAttribute('aria-expanded')).toBe('false');
      expect(document.querySelector('.toolbar__ribbon')).toBeNull();
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: origMatchMedia,
      });
    }
  });
});
