import type { PDFDocument } from '@cantoo/pdf-lib';

import { fakeViewer, makeDocState, makeOrder } from '../state/fixture';
import { kept, makeSlot, session } from '../state/keepHarness';
import type { KeepSlot, Storage } from '../state/keepHarness';
import { KEEP_SETTING_KEY } from '../../src/state/keepSetting';

/** The copy is only read where the keeping was turned on: a fixture that
 * carries a kept record stands for a browser where the user did. */
function keepingOn(): void {
  window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
}

/** A slot with a kept document in it, ready to be brought back. */
export function slotWithKept(name = 'kept.pdf'): Storage {
  keepingOn();
  const one = kept(name);
  const storage = makeSlot(session([one.document]));
  storage.files.set(one.document.file, one.blob);
  return storage;
}

/** A slot with a kept document of five pages, ready to be brought back. */
export function slotWithFive(): KeepSlot {
  keepingOn();
  const five = kept('kept.pdf', { order: makeOrder(5) });
  const storage = makeSlot(session([five.document]));
  storage.files.set(five.document.file, five.blob);
  return storage.slot;
}

/** Opens the kept file with its five pages, without a PDF engine. */
export const openFive = (id: string, file: File) => {
  const opened = makeDocState();
  const order = makeOrder(5);
  return Promise.resolve({
    doc: {
      ...opened,
      id,
      name: file.name,
      sizeBytes: file.size,
      pageCount: 5,
      order,
      pageSizes: Array.from({ length: 5 }, () => ({ width: 595, height: 842 })),
      viewer: fakeViewer(5),
      initial: { ...opened.initial, order },
      pdf: { getPages: () => [] } as unknown as PDFDocument,
    },
    outline: [],
  });
};

/** Opens a stored file for the workbench without a PDF engine. */
export const openForWorkbench = (id: string, file: File) =>
  Promise.resolve({
    doc: makeDocState({
      id,
      name: file.name,
      sizeBytes: file.size,
      pdf: { getPages: () => [] } as unknown as PDFDocument,
    }),
    outline: [],
  });
