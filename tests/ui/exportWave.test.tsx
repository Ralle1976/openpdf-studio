// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { compressionPreset } from '../../src/core/compression';
import { ExportPanel } from '../../src/ui/ExportPanel';
import { ExportWarning } from '../../src/ui/ExportWarning';
import { LocaleProvider } from '../../src/ui/locale';

afterEach(cleanup);

describe('the Wave 19 export surface', () => {
  it('AT-L02 offers black-only with the translucent exception named in the panel', () => {
    const onBlackInkOnly = vi.fn();
    render(
      <ExportPanel
        compression={compressionPreset('off')}
        onCompression={() => undefined}
        password=""
        onPassword={() => undefined}
        onImages={() => undefined}
        blackInkOnly={false}
        onBlackInkOnly={onBlackInkOnly}
      />,
    );

    fireEvent.click(screen.getByLabelText('Black ink only'));
    expect(onBlackInkOnly).toHaveBeenCalledWith(true);
    expect(screen.getByText(/Translucent ink stays translucent/i)).toBeTruthy();
  });

  it('AT-V07 / AT-G01 keeps proof, hidden and translucent measurements in one reachable status line', () => {
    render(
      <ExportWarning
        losses={[]}
        metrics={{ proofs: [{ page: 0, scale: 0.5 }], hiddenAnnotations: 3, translucentInk: 1 }}
        onDismiss={() => undefined}
      />,
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('page 1');
    expect(status.textContent).toContain('0.5');
    expect(status.textContent).toContain('3 hidden annotations');
    expect(status.textContent).toContain('1 translucent ink');
    expect(status.getAttribute('tabindex')).toBeNull();
  });

  it('AT-G01 names one hidden annotation in the singular', () => {
    const warning = (
      <ExportWarning
        losses={[]}
        metrics={{ proofs: [], hiddenAnnotations: 1, translucentInk: 0 }}
        onDismiss={() => undefined}
      />
    );

    const english = render(warning);
    const status = english.getByRole('status').textContent;
    expect(status).toContain('1 hidden annotation');
    expect(status).not.toContain('1 hidden annotations');
    english.unmount();

    render(<LocaleProvider storage={null} languages={['de']}>{warning}</LocaleProvider>);
    expect(screen.getByRole('status').textContent).toContain('1 versteckte Anmerkung');
  });

  it('AT-G01 names the file of every proven page when an export wrote several files', () => {
    render(
      <ExportWarning
        losses={[]}
        metrics={{
          proofs: [
            { file: 'sample-part-1.pdf', page: 0, scale: 0.5 },
            { file: 'sample-part-2.pdf', page: 0, scale: 0.5 },
          ],
          hiddenAnnotations: 0,
          translucentInk: 0,
        }}
        onDismiss={() => undefined}
      />,
    );

    expect(screen.getByRole('status').textContent).toContain(
      'sample-part-1.pdf: page 1 at 0.5, sample-part-2.pdf: page 1 at 0.5',
    );
  });
});
