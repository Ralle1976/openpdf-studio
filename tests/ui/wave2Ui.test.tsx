// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PageViewport } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FormField } from '../../src/core/acroform';
import { compressionPreset } from '../../src/core/compression';
import { pageFormWidgets } from '../../src/core/formLayout';
import type { PageBox } from '../../src/core/frame';
import { NOTE_PRESETS } from '../../src/core/palette';
import { STAMP_PRESETS } from '../../src/core/stamps';
import { BurnList } from '../../src/ui/BurnList';
import { BurnShape } from '../../src/ui/BurnShape';
import { BurnTools } from '../../src/ui/BurnTools';
import { ExportPanel } from '../../src/ui/ExportPanel';
import { ExtractDialog } from '../../src/ui/ExtractDialog';
import { FormPanel } from '../../src/ui/FormPanel';
import { InspectorMarkupTools } from '../../src/ui/InspectorMarkup';
import { PageFormLayer } from '../../src/ui/PageFormLayer';

afterEach(cleanup);

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function viewportAt(scale = 1): PageViewport {
  return {
    scale,
    width: A4.width * scale,
    height: A4.height * scale,
    convertToViewportPoint: (x: number, y: number): number[] => [x * scale, (A4.height - y) * scale],
  } as unknown as PageViewport;
}

const FIELDS: FormField[] = [
  {
    name: 'alpha',
    kind: 'text',
    value: '',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: 12,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 740, width: 180, height: 24 }, annotIndex: 0, hidden: false }],
  },
  {
    name: 'beta',
    kind: 'text',
    value: '',
    options: [],
    readOnly: false,
    required: false,
    multiline: false,
    maxLength: null,
    fontSize: 12,
    widgets: [{ pageIndex: 0, rect: { x: 64, y: 680, width: 180, height: 24 }, annotIndex: 1, hidden: false }],
  },
];

describe('Wave 2 UI controls', () => {
  it('offers sticky note colour presets when note tool is active', () => {
    const onNoteColor = vi.fn();
    render(
      <InspectorMarkupTools
        tool="note"
        color="#c98a2b"
        noteColor={NOTE_PRESETS[0]!.ink.color}
        onTool={vi.fn()}
        onColor={vi.fn()}
        onNoteColor={onNoteColor}
      />,
    );

    const urgentBtn = screen.getByRole('button', { name: 'Urgent note ink' });
    fireEvent.click(urgentBtn);
    expect(onNoteColor).toHaveBeenCalledWith(NOTE_PRESETS[5]!.ink.color);
  });

  it('offers localized stamp presets, today subline button, and double-border stamp SVG', () => {
    const onText = vi.fn();
    const onColor = vi.fn();
    const onSubline = vi.fn();
    render(
      <BurnTools
        tool="stamp"
        text="CONFIDENTIAL"
        subline=""
        fontSize={16}
        color="#1b1f27"
        onTool={vi.fn()}
        onText={onText}
        onSubline={onSubline}
        onFontSize={vi.fn()}
        onColor={onColor}
        onSignature={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'APPROVED' }));
    expect(onText).toHaveBeenCalledWith('APPROVED');
    expect(onColor).toHaveBeenCalledWith(STAMP_PRESETS[0]!.color);
    expect(onSubline).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));

    const { container } = render(
      <svg>
        <BurnShape
          layer={{
            id: 's1',
            kind: 'stamp',
            pageId: 'p0',
            rect: { x: 80, y: 600, width: 160, height: 54 },
            text: 'APPROVED',
            subline: '2026-12-12',
            color: STAMP_PRESETS[0]!.color,
            fontSize: 16,
            opacity: 1,
            angle: 0,
            strokes: [],
            author: 'Studio',
          }}
          box={A4}
          rotation={0}
          scale={1}
          selected={false}
          viewport={viewportAt()}
        />
      </svg>,
    );
    expect(container.querySelectorAll('.burn__frame')).toHaveLength(2);
    expect(container.textContent).toContain('APPROVED');
    expect(container.textContent).toContain('2026-12-12');

    const onUpdate = vi.fn();
    render(
      <BurnList
        entries={[
          {
            position: 0,
            sourceIndex: 0,
            layer: {
              id: 's1',
              kind: 'stamp',
              pageId: 'p0',
              rect: { x: 80, y: 600, width: 160, height: 54 },
              text: 'APPROVED',
              subline: '2026-12-12',
              color: STAMP_PRESETS[0]!.color,
              fontSize: 16,
              opacity: 1,
              angle: 0,
              strokes: [],
              author: 'Studio',
            },
          },
        ]}
        selectedId="s1"
        onSelect={vi.fn()}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('Subline of the stamp'), { target: { value: 'Reviewed' } });
    expect(onUpdate).toHaveBeenCalledWith('s1', { subline: 'Reviewed' });

    // Issue #88 & #90: typing an out-of-range angle or font size clamps into bounds.
    fireEvent.change(screen.getByLabelText('Angle in degrees'), { target: { value: '1e308' } });
    expect(onUpdate).toHaveBeenCalledWith('s1', { angle: 180 });
    fireEvent.change(screen.getByLabelText('Angle in degrees'), { target: { value: '-1e308' } });
    expect(onUpdate).toHaveBeenCalledWith('s1', { angle: -180 });
    const sizeInputs = screen.getAllByLabelText('Font size in points');
    fireEvent.change(sizeInputs[sizeInputs.length - 1]!, { target: { value: '1e308' } });
    expect(onUpdate).toHaveBeenCalledWith('s1', { fontSize: 144 });
  });

  it('pre-fills ExtractDialog when initialExpression is passed', () => {
    render(
      <ExtractDialog
        pageCount={10}
        initialExpression="2-4, 7"
        onClose={vi.fn()}
        onExtract={vi.fn()}
        onSplit={vi.fn()}
      />,
    );
    expect((screen.getByLabelText('Pages') as HTMLInputElement).value).toBe('2-4, 7');
    expect(screen.getByText('One file with 4 pages.')).toBeTruthy();
  });

  it('reorders form tab order in FormPanel and renders 1..N badges on PageFormLayer', () => {
    const onTabOrderChange = vi.fn();
    const onToggleTabOrder = vi.fn();
    render(
      <FormPanel
        fields={FIELDS}
        values={{}}
        changed={[]}
        flatten={false}
        tabOrder={['alpha', 'beta']}
        showTabOrder
        order={[{ id: 'p0', sourceIndex: 0, rotation: 0, deleted: false, markups: [], burns: [] }]}
        pageSizes={[A4]}
        onToggleTabOrder={onToggleTabOrder}
        onTabOrderChange={onTabOrderChange}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onFlatten={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Tab order'));
    fireEvent.click(screen.getByRole('button', { name: 'Move slot 2 earlier in tab order' }));
    expect(onTabOrderChange).toHaveBeenCalledWith(['beta', 'alpha']);

    const widgets = pageFormWidgets(FIELDS, 0, A4, 0, undefined, ['beta', 'alpha']);
    const { container } = render(
      <PageFormLayer
        pageId="p0"
        pageNumber={1}
        widgets={widgets}
        values={{}}
        viewport={viewportAt()}
        scale={1}
        highlight
        showTabOrder
        tabOrder={['beta', 'alpha']}
        activeFieldName={null}
        focusRequest={null}
        disabled={false}
        onChange={vi.fn()}
        onFocusField={vi.fn()}
      />,
    );
    const badges = [...container.querySelectorAll('.sheet__tabbadge')].map((el) => el.textContent);
    expect(badges).toEqual(['1', '2']);
  });

  it('renders PDF/A archival selector and live preflight checklist in ExportPanel', () => {
    const onPdfaMode = vi.fn();
    render(
      <ExportPanel
        compression={compressionPreset('off')}
        onCompression={vi.fn()}
        password=""
        onPassword={vi.fn()}
        blackInkOnly={false}
        onBlackInkOnly={vi.fn()}
        pdfaMode="pdfa-1b"
        onPdfaMode={onPdfaMode}
        pdfaReport={{
          target: 'pdfa-1b',
          overall: 'warn',
          checks: [
            { id: 'encryption', status: 'pass' },
            { id: 'metadata', status: 'warn', detail: 'missing-title' },
            { id: 'fonts', status: 'pass' },
            { id: 'transparency', status: 'pass' },
            { id: 'annotations', status: 'pass' },
          ],
        }}
        onImages={vi.fn()}
      />,
    );

    expect(screen.getByTestId('pdfa-preflight')).toBeTruthy();
    expect(screen.getByText('Attention')).toBeTruthy();
    expect(screen.getByText('Document title missing (fallback title used)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Archival mode (PDF/A)'), { target: { value: 'pdfa-2b' } });
    expect(onPdfaMode).toHaveBeenCalledWith('pdfa-2b');
  });
});
