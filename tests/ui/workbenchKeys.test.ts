// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { makeDocState } from '../state/fixture';
import { SHORTCUTS } from '../../src/ui/shortcuts';
import { workbenchKeys } from '../../src/ui/workbenchKeys';
import type { WorkbenchKeys } from '../../src/ui/workbenchKeys';

/** Fakes for the plain commands, recording what the keys ask of them. */
function commandFakes() {
  return {
    undo: vi.fn(),
    redo: vi.fn(),
    rotate: vi.fn(),
    removePages: vi.fn(),
    removeMarkup: vi.fn(),
    duplicatePages: vi.fn(),
    moveSelected: vi.fn(),
    setTool: vi.fn(),
    togglePanel: vi.fn(),
    setActivePage: vi.fn(),
    setZoom: vi.fn(),
    setError: vi.fn(),
    moveSearch: vi.fn(),
  };
}

/** Fakes for the actions, recording what the keys ask of them. */
function actionFakes() {
  return {
    openFiles: vi.fn().mockResolvedValue(undefined),
    closeDocument: vi.fn(),
    exportWorking: vi.fn().mockResolvedValue(undefined),
    exportSelection: vi.fn().mockResolvedValue(undefined),
    exportSidecar: vi.fn(),
    mergeDocuments: vi.fn().mockResolvedValue(undefined),
    selectEverything: vi.fn(),
    invert: vi.fn(),
    toggleAt: vi.fn(),
    selectBetween: vi.fn(),
    selectOnly: vi.fn(),
  };
}

/** The registry of keys over fakes that record what they are asked of. */
function keys(overrides: Partial<WorkbenchKeys> = {}) {
  const actions = actionFakes();
  const commands = commandFakes();
  const setPosition = vi.fn();
  const registry = workbenchKeys({
    actions: { ...actions, ...(overrides.actions ?? {}) },
    commands: { ...commands, ...(overrides.commands ?? {}) },
    doc: null,
    words: (word) => word,
    setPosition: overrides.setPosition ?? setPosition,
    setZoomMode: vi.fn(),
    step: vi.fn(),
    toggleTwoPages: vi.fn(),
    openDialog: vi.fn(),
    selectedMarkupId: null,
    ...overrides,
  } as WorkbenchKeys);
  return { registry, actions, commands, setPosition };
}

/** The handler of a command, or a failure when the registry lost it. */
function handlerOf(registry: Record<string, () => void>, id: string): () => void {
  const handler = registry[id];
  if (!handler) throw new Error(`the registry holds no ${id}`);
  return handler;
}

describe('the keys of the workbench', () => {
  it('AT-U144 takes the markup the inspector holds before the pages', () => {
    const { registry, commands } = keys({ selectedMarkupId: 'mk-7' });

    handlerOf(registry, 'page.delete')();

    expect(commands.removeMarkup).toHaveBeenCalledExactlyOnceWith('mk-7');
    expect(commands.removePages).not.toHaveBeenCalled();
  });

  it('AT-U144 marks the pages deleted when the inspector holds no markup', () => {
    const { registry, commands } = keys({});

    handlerOf(registry, 'page.delete')();

    expect(commands.removePages).toHaveBeenCalledExactlyOnceWith();
    expect(commands.removeMarkup).not.toHaveBeenCalled();
  });

  it('AT-U145 goes to the page the number names', () => {
    const { registry, setPosition } = keys({ doc: makeDocState() });
    vi.spyOn(window, 'prompt').mockReturnValue('3');

    handlerOf(registry, 'doc.goto')();

    expect(setPosition).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('AT-U145 refuses a goto whose answer is no number', () => {
    const { registry, setPosition } = keys({ doc: makeDocState() });
    vi.spyOn(window, 'prompt').mockReturnValue('page three');

    handlerOf(registry, 'doc.goto')();

    expect(setPosition).not.toHaveBeenCalled();
  });

  it('AT-U145 keeps the page when the goto is cancelled', () => {
    const { registry, setPosition } = keys({ doc: makeDocState() });
    vi.spyOn(window, 'prompt').mockReturnValue(null);

    handlerOf(registry, 'doc.goto')();

    expect(setPosition).not.toHaveBeenCalled();
  });

  it('AT-Y08 changes the way the pages lie with Ctrl+2, and nothing else', () => {
    const toggleTwoPages = vi.fn();
    const { registry, commands } = keys({ doc: makeDocState(), toggleTwoPages });

    handlerOf(registry, 'view.twoPages')();

    expect(toggleTwoPages).toHaveBeenCalledOnce();
    // The way of lying is neither a zoom nor a panel.
    expect(commands.setZoom).not.toHaveBeenCalled();
    expect(commands.togglePanel).not.toHaveBeenCalled();
    // The key is bound once, and to this command.
    expect(SHORTCUTS.filter((shortcut) => shortcut.keys === 'Ctrl+2').map((shortcut) => shortcut.id)).toEqual([
      'view.twoPages',
    ]);
  });

  it('AT-Y08 does nothing without a document', () => {
    const toggleTwoPages = vi.fn();
    const { registry } = keys({ toggleTwoPages });

    handlerOf(registry, 'view.twoPages')();

    expect(toggleTwoPages).not.toHaveBeenCalled();
  });

  it('AT-Y15 steps view.nextPage and view.previousPage over deleted slots', () => {
    const base = makeDocState();
    const withDeleted = {
      ...base,
      active: 0,
      order: base.order.map((entry, index) => (index === 1 ? { ...entry, deleted: true } : entry)),
    };
    const nextRun = keys({ doc: withDeleted });
    handlerOf(nextRun.registry, 'view.nextPage')();
    expect(nextRun.setPosition).toHaveBeenCalledExactlyOnceWith(2);

    const prevRun = keys({ doc: { ...withDeleted, active: 2 } });
    handlerOf(prevRun.registry, 'view.previousPage')();
    expect(prevRun.setPosition).toHaveBeenCalledExactlyOnceWith(0);

    // At the last live slot, view.nextPage does nothing.
    const edgeRun = keys({ doc: { ...withDeleted, active: 2 } });
    handlerOf(edgeRun.registry, 'view.nextPage')();
    expect(edgeRun.setPosition).not.toHaveBeenCalled();
  });
});
