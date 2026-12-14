// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EMPTY_METADATA } from '../../src/core/metadata';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { MetadataPanel } from '../../src/ui/MetadataPanel';
import { WatermarkPanel } from '../../src/ui/WatermarkPanel';

afterEach(() => {
  cleanup();
});

describe('the watermark panel', () => {
  it('AT-U120 previews the mark on a page and gives its numbers a unit', () => {
    const { container } = render(
      <WatermarkPanel
        config={{ ...DEFAULT_WATERMARK, text: 'DRAFT', opacity: 0.5, angle: -30 }}
        enabled
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    // The panel asked for a size, an opacity and an angle and showed none of
    // them: the reader had to export a file to see what the numbers did.
    const preview = container.querySelector('.watermarkpanel__preview')!;
    const text = preview.querySelector('text')!;
    expect(text.textContent).toBe('DRAFT');
    expect(text.getAttribute('font-size')).toBe('48');
    expect(text.getAttribute('fill-opacity')).toBe('0.5');
    // The angle of the export counts counter-clockwise on a sheet whose y axis
    // points up; the y axis of an SVG points down.
    expect(text.getAttribute('transform')).toBe('rotate(30 297.5 421)');
    expect(preview.getAttribute('role')).toBe('img');

    // The fields carry their unit.
    expect(container.textContent).toContain('Opacity (0–1)');
    expect(container.textContent).toContain('Angle (°)');
    expect(container.textContent).toContain('Size (pt)');
  });

  it('AT-U22 shows the settings only while the mark is switched on', () => {
    const { rerender } = render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled={false}
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.queryByLabelText('Watermark text')).toBeNull();

    rerender(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.getByLabelText('Watermark text')).toBeTruthy();
  });

  it('AT-U23 hands a change to the caller as a partial configuration', () => {
    const onConfig = vi.fn();
    render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={onConfig}
        onEnabled={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Watermark text'), { target: { value: 'DRAFT' } });
    expect(onConfig).toHaveBeenCalledWith({ text: 'DRAFT' });
  });

  it('AT-U24 offers the page range only for the range scope', () => {
    const { rerender } = render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.queryByLabelText('Watermark page range')).toBeNull();

    rerender(
      <WatermarkPanel
        config={{ ...DEFAULT_WATERMARK, scope: 'range' }}
        enabled
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.getByLabelText('Watermark page range')).toBeTruthy();
  });

  it('AT-U25 switches the mark on and off', () => {
    const onEnabled = vi.fn();
    render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled={false}
        onConfig={() => undefined}
        onEnabled={onEnabled}
      />,
    );

    fireEvent.click(screen.getByLabelText('Watermark the exported pages'));
    expect(onEnabled).toHaveBeenCalledWith(true);
  });

  it('AT-U34 takes a negative angle', () => {
    const onConfig = vi.fn();
    render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={onConfig}
        onEnabled={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Watermark angle'), { target: { value: '-30' } });
    expect(onConfig).toHaveBeenCalledWith({ angle: -30 });
  });

  it('AT-U35 keeps the number when the field is cleared', () => {
    const onConfig = vi.fn();
    render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={onConfig}
        onEnabled={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Watermark size'), { target: { value: '' } });
    expect(onConfig).not.toHaveBeenCalled();
  });

  it('AT-U36 keeps the size inside its bounds', () => {
    const onConfig = vi.fn();
    render(
      <WatermarkPanel
        config={DEFAULT_WATERMARK}
        enabled
        onConfig={onConfig}
        onEnabled={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Watermark size'), { target: { value: '9999' } });
    expect(onConfig).toHaveBeenCalledWith({ fontSize: 200 });
  });

  it('AT-U37 reports a page range that names no page', () => {
    const { rerender } = render(
      <WatermarkPanel
        config={{ ...DEFAULT_WATERMARK, scope: 'range', range: '99' }}
        enabled
        pageCount={10}
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    // A range that names no page would drop the mark silently.
    expect(screen.getByRole('alert').textContent).toContain('names no page');

    rerender(
      <WatermarkPanel
        config={{ ...DEFAULT_WATERMARK, scope: 'range', range: '7-3' }}
        enabled
        pageCount={10}
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('must ascend');

    rerender(
      <WatermarkPanel
        config={{ ...DEFAULT_WATERMARK, scope: 'range', range: '1-3, 5' }}
        enabled
        pageCount={10}
        onConfig={() => undefined}
        onEnabled={() => undefined}
      />,
    );

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/4 pages carry the mark/)).toBeTruthy();
  });
});

describe('the metadata panel', () => {
  it('AT-U26 shows the properties of the document', () => {
    render(
      <MetadataPanel
        metadata={{ ...EMPTY_METADATA, title: 'Annual report', creator: 'Studio' }}
        strip={false}
        onChange={() => undefined}
        onStrip={() => undefined}
        onRestore={() => undefined}
      />,
    );

    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Annual report');
    expect(screen.getByText('Studio')).toBeTruthy();
  });

  it('AT-U27 hands a change to the caller as a patch', () => {
    const onChange = vi.fn();
    render(
      <MetadataPanel
        metadata={EMPTY_METADATA}
        strip={false}
        onChange={onChange}
        onStrip={() => undefined}
        onRestore={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'Ralle' } });
    expect(onChange).toHaveBeenCalledWith({ author: 'Ralle' });
  });

  it('AT-U28 offers to strip the properties and to bring them back', () => {
    const onStrip = vi.fn();
    const onRestore = vi.fn();
    const { rerender } = render(
      <MetadataPanel
        metadata={EMPTY_METADATA}
        strip={false}
        onChange={() => undefined}
        onStrip={onStrip}
        onRestore={onRestore}
      />,
    );

    fireEvent.click(screen.getByLabelText('Strip metadata'));
    expect(onStrip).toHaveBeenCalled();

    rerender(
      <MetadataPanel
        metadata={EMPTY_METADATA}
        strip
        onChange={() => undefined}
        onStrip={onStrip}
        onRestore={onRestore}
      />,
    );

    fireEvent.click(screen.getByLabelText('Restore metadata'));
    expect(onRestore).toHaveBeenCalled();
  });

  it('AT-U92 breaks a value without a boundary anywhere', () => {
    render(
      <MetadataPanel
        metadata={{ ...EMPTY_METADATA, creator: 'X'.repeat(80), producer: 'pdf-lib (https://example.org)' }}
        strip={false}
        onChange={() => undefined}
        onStrip={() => undefined}
        onRestore={() => undefined}
      />,
    );

    // A value that carries no boundary is one long word: the panel would cut it
    // off at its edge unless it may break it anywhere.
    expect(screen.getByText('X'.repeat(80)).className).toContain('metadatapanel__text--long');

    // A value that carries a boundary is broken there and nowhere else.
    expect(screen.getByText('pdf-lib (https://example.org)').className).not.toContain(
      'metadatapanel__text--long',
    );
  });
});
