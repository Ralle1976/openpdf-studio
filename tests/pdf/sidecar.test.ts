import { describe, expect, it } from 'vitest';

import { buildSidecar, serializeSidecar } from '../../src/pdf/sidecar';
import { makeMarkup } from './support';

describe('the markup sidecar', () => {
  it('AT-X12 writes a sidecar that names the document and its version', () => {
    const sidecar = buildSidecar('sample.pdf', []);
    expect(sidecar.document).toBe('sample.pdf');
    expect(sidecar.version).toBe(1);
  });

  it('AT-X12 lists every markup of every page', () => {
    const sidecar = buildSidecar('sample.pdf', [
      { page: 1, markups: [makeMarkup({ id: 'a', kind: 'highlight' })] },
      { page: 3, markups: [makeMarkup({ id: 'b', kind: 'note', text: 'check this' })] },
    ]);

    expect(sidecar.pages).toHaveLength(2);
    expect(sidecar.pages[0]?.markups[0]?.id).toBe('a');
    expect(sidecar.pages[1]?.markups[0]?.kind).toBe('note');
  });

  it('AT-X12 produces JSON that parses back into the same sidecar', () => {
    const sidecar = buildSidecar('sample.pdf', [
      { page: 1, markups: [makeMarkup({ id: 'a', kind: 'underline' })] },
    ]);

    const parsed = JSON.parse(serializeSidecar(sidecar));
    expect(parsed.version).toBe(1);
    expect(parsed.document).toBe('sample.pdf');
    expect(parsed.pages[0].page).toBe(1);
    expect(parsed.pages[0].markups[0].kind).toBe('underline');
  });
});
