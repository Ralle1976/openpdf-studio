import type { Tool } from '../core/types';
import { adjacentLivePosition } from '../state/selectors';
import type { DocumentState } from '../state/types';
import type { Dialog } from './WorkbenchDialogs';
import type { Words } from './words';

export interface WorkbenchKeys {
  /** Opens a document, exports it and changes the selection. */
  actions: {
    openFiles: (files: File[]) => Promise<void>;
    closeDocument: (id: string) => void;
    exportWorking: () => Promise<void>;
    exportSelection: () => Promise<void>;
    exportSidecar: () => void;
    printWorking: () => Promise<void>;
    mergeDocuments: (ranges: Record<string, string>) => Promise<void>;
    selectEverything: () => void;
    invert: () => void;
    toggleAt: (position: number) => void;
    selectBetween: (position: number) => void;
    selectOnly: (position: number) => void;
  };
  /** The plain commands of the workbench. */
  commands: {
    undo: () => void;
    redo: () => void;
    rotate: (delta: 90 | -90) => void;
    removePages: () => void;
    /** Removes one markup by its id, as the inspector and the Delete key do. */
    removeMarkup: (id: string) => void;
    duplicatePages: () => void;
    moveSelected: (direction: 'up' | 'down') => void;
    setTool: (tool: Tool | null) => void;
    togglePanel: (panel: 'rail' | 'inspector') => void;
    setActivePage: (position: number) => void;
    setZoom: (zoom: number, mode: 'fixed' | 'fit-width' | 'fit-page') => void;
    setError: (message: string | null) => void;
    moveSearch: (delta: 1 | -1) => void;
  };
  doc: DocumentState | null;
  /** The markup the inspector holds; Delete takes it before the pages (§4.7). */
  selectedMarkupId: string | null;
  /** The words of the session, for the one question the keys ask in prose. */
  words: Words;
  setPosition: (position: number) => void;
  setZoomMode: (mode: 'fit-width' | 'fit-page') => void;
  step: (direction: 1 | -1) => void;
  /** Changes the way the pages lie, together with the zoom that fits it (§12). */
  toggleTwoPages: () => void;
  openDialog: (dialog: Dialog) => void;
}

/**
 * The keyboard bindings of the workbench.
 *
 * Every command of the registry is listed here exactly once, so the shortcuts
 * sheet and the keys cannot drift apart.
 */
export function workbenchKeys(deps: WorkbenchKeys): Record<string, () => void> {
  const { actions, commands, doc, selectedMarkupId, words, setPosition, setZoomMode, step, toggleTwoPages, openDialog } =
    deps;

  return {
    'doc.open': () => document.querySelector<HTMLInputElement>('input[type="file"]')?.click(),
    // The question of a changed document is asked where every way of closing ends.
    'doc.close': () => {
      if (doc) actions.closeDocument(doc.id);
    },
    'doc.goto': () => {
      if (!doc) return;
      const value = window.prompt(words('Page number'));
      // A word is not a page: the entry that carries no number is dropped,
      // the number that is out of range is clamped where it is shown.
      const position = Number.parseInt(value ?? '', 10);
      if (Number.isNaN(position)) return;
      setPosition(position - 1);
    },
    'view.nextPage': () => {
      if (!doc) return;
      const next = adjacentLivePosition(doc.order, doc.active, 1);
      if (next !== null) setPosition(next);
    },
    'view.previousPage': () => {
      if (!doc) return;
      const prev = adjacentLivePosition(doc.order, doc.active, -1);
      if (prev !== null) setPosition(prev);
    },
    'view.zoomIn': () => step(1),
    'view.zoomOut': () => step(-1),
    'view.fitWidth': () => setZoomMode('fit-width'),
    'view.fitPage': () => setZoomMode('fit-page'),
    'view.twoPages': () => {
      // Without a document there is nothing to lay out.
      if (doc) toggleTwoPages();
    },
    'view.rail': () => commands.togglePanel('rail'),
    'view.inspector': () => commands.togglePanel('inspector'),
    'select.all': () => actions.selectEverything(),
    'select.invert': () => actions.invert(),
    'page.up': () => commands.moveSelected('up'),
    'page.down': () => commands.moveSelected('down'),
    'page.rotate': () => commands.rotate(90),
    'page.rotateBack': () => commands.rotate(-90),
    'page.delete': () => {
      // The markup the inspector holds goes first (§4.7); without one, the
      // key marks the selected pages deleted.
      if (selectedMarkupId) {
        commands.removeMarkup(selectedMarkupId);
        return;
      }
      commands.removePages();
    },
    'page.duplicate': () => commands.duplicatePages(),
    'page.crop': () => commands.setTool('crop'),
    'markup.highlight': () => commands.setTool('highlight'),
    'markup.underline': () => commands.setTool('underline'),
    'markup.strikeout': () => commands.setTool('strikeout'),
    'markup.box': () => commands.setTool('box'),
    'markup.note': () => commands.setTool('note'),
    'markup.cancel': () => commands.setTool(null),
    'burn.text': () => commands.setTool('text'),
    'burn.stamp': () => commands.setTool('stamp'),
    'burn.watermark': () => commands.setTool('watermark'),
    'burn.redaction': () => commands.setTool('redaction'),
    'burn.signature': () => openDialog('signature'),
    'find.next': () => commands.moveSearch(1),
    'find.previous': () => commands.moveSearch(-1),
    'edit.undo': () => commands.undo(),
    'edit.redo': () => commands.redo(),
    'export.split': () => openDialog('split'),
    'export.extract': () => openDialog('extract'),
    'export.merge': () => openDialog('merge'),
    'export.document': () => void actions.exportWorking(),
    'export.selection': () => void actions.exportSelection(),
    'export.sidecar': () => actions.exportSidecar(),
    'export.print': () => void actions.printWorking(),
  };
}
