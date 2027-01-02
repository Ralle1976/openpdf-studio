import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PDFDocument } from '@cantoo/pdf-lib';

import { EMPTY_METADATA } from '../../src/core/metadata';
import type { PageEntry } from '../../src/core/types';
import type { DocumentState, Snapshot } from '../../src/state/types';

/** A viewer that answers with an empty page — enough for the chrome. */
export function fakeViewer(pageCount = 3): PDFDocumentProxy {
  return {
    numPages: pageCount,
    getPage: async () => ({
      view: [0, 0, 595, 842],
      getViewport: () => ({
        width: 595,
        height: 842,
        scale: 1,
        rotation: 0,
        convertToViewportPoint: (x: number, y: number) => [x, y],
        convertToPdfPoint: (x: number, y: number) => [x, y],
      }),
      render: () => ({ promise: Promise.resolve() }),
      getTextContent: async () => ({ items: [] }),
    }),
  } as unknown as PDFDocumentProxy;
}

/**
 * The page slots of a document with blank A4 pages.
 */
export function makeOrder(pageCount = 3, sourceIndexes?: readonly number[]): PageEntry[] {
  const indexes = sourceIndexes ?? Array.from({ length: pageCount }, (_value, index) => index);
  return indexes.map((sourceIndex) => ({
    id: `page-${sourceIndex}`,
    sourceIndex,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
  }));
}

/** A document state with three blank A4 pages. */
export function makeDocState(overrides: Partial<DocumentState> = {}): DocumentState {
  const pageCount = 3;
  const order = makeOrder(pageCount);
  // A document carries the properties it was opened with, so the state it was
  // opened in holds the same ones.
  const metadata = overrides.metadata ?? { ...EMPTY_METADATA };
  const initial: Snapshot = {
    order: makeOrder(pageCount),
    selection: [],
    formValues: {},
    metadata: { ...metadata },
    stripMetadata: false,
  };

  return {
    id: 'doc-1',
    name: 'sample.pdf',
    sizeBytes: 2048,
    pageCount,
    source: new File(['%PDF-1.7 sample'], 'sample.pdf', { type: 'application/pdf' }),
    pdf: {} as PDFDocument,
    viewer: fakeViewer(pageCount),
    pageSizes: Array.from({ length: pageCount }, () => ({ width: 595, height: 842 })),
    order,
    selection: [],
    anchor: null,
    active: 0,
    formFields: [],
    formUnread: 0,
    formValues: {},
    metadata: { ...EMPTY_METADATA },
    stripMetadata: false,
    outline: [],
    initial,
    past: [],
    future: [],
    ...overrides,
  };
}
