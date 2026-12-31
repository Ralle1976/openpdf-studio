import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';

import { pageLinks, sanitizeLinkUrl } from '../../src/pdf/links';

function fakeViewport(): PageViewport {
  return {
    convertToViewportPoint: (x: number, y: number) => [x, y] as [number, number],
  } as unknown as PageViewport;
}

function fakeViewer(pageIndex = 2): PDFDocumentProxy {
  return {
    getDestination: async () => [{ num: 1, gen: 0 }],
    getPageIndex: async () => pageIndex,
  } as unknown as PDFDocumentProxy;
}

function fakePage(annotations: unknown[]): PDFPageProxy {
  return {
    getAnnotations: async () => annotations,
  } as unknown as PDFPageProxy;
}

describe('pageLinks scheme allowlist', () => {
  it('allows http, https, and mailto URLs and drops unsafe or disguised schemes', async () => {
    const page = fakePage([
      { subtype: 'Link', rect: [0, 0, 100, 20], url: 'https://example.org/docs' },
      { subtype: 'Link', rect: [0, 25, 100, 45], url: 'http://example.org/plain' },
      { subtype: 'Link', rect: [0, 50, 100, 70], url: 'mailto:support@example.org' },
      { subtype: 'Link', rect: [0, 75, 100, 95], url: 'javascript:alert(1)' },
      { subtype: 'Link', rect: [0, 100, 100, 120], url: 'data:text/html,<script>alert(1)</script>' },
      { subtype: 'Link', rect: [0, 125, 100, 145], url: 'vbscript:msgbox(1)' },
      { subtype: 'Link', rect: [0, 150, 100, 170], url: 'file:///etc/passwd' },
      { subtype: 'Link', rect: [0, 175, 100, 195], url: 'java\tscript:alert(1)' },
      { subtype: 'Link', rect: [0, 200, 100, 220], url: 'https%3A//example.org/encoded' },
      { subtype: 'Link', rect: [0, 225, 100, 245], url: 'javascript:alert(2)', dest: 'NamedTarget' },
      { subtype: 'Link', rect: [0, 250, 100, 270], dest: 'NamedTarget' },
    ]);

    const links = await pageLinks(page, fakeViewport(), fakeViewer(3));

    expect(links.map((l) => l.url)).toEqual([
      'https://example.org/docs',
      'http://example.org/plain',
      'mailto:support@example.org',
      null,
    ]);
    expect(links[3]?.page).toBe(3);
  });

  it('sanitizeLinkUrl rejects control chars, relative paths, and non-allowlisted schemes', () => {
    expect(sanitizeLinkUrl('https://example.org')).toBe('https://example.org');
    expect(sanitizeLinkUrl('  mailto:a@example.org  ')).toBe('mailto:a@example.org');
    expect(sanitizeLinkUrl('javascript:void(0)')).toBeNull();
    expect(sanitizeLinkUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(sanitizeLinkUrl('vbscript:1')).toBeNull();
    expect(sanitizeLinkUrl('ftp://example.org/file')).toBeNull();
    expect(sanitizeLinkUrl('/relative/path')).toBeNull();
    expect(sanitizeLinkUrl('https://example.org/\nfoo')).toBeNull();
  });
});
