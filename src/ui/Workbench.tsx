import { useCallback, useEffect, useMemo, useState } from 'react';

import type { BurnLayer, MarkupKind, Quad, Rect } from '../core/types';
import { useActions } from '../state/actions';
import { useCommands } from '../state/commands';
import { useSession } from '../state/context';
import { hasExportCounts } from '../state/exportCounter';
import type { ClearOutcome } from '../state/keeper';
import { isKept, keepWarning, keptNotice, needsLeaveGuard } from '../state/keepRecord';
import { signatureVaultStore, useSignatureVault } from '../state/signatureVaultStore';
import { positionOfSource } from '../state/selectors';
import {
  activeDocument,
  canRedo,
  canUndo,
  deletedPages,
  isDirty,
  railPages,
} from '../state/selectors';
import { EmptyState } from './EmptyState';
import { ErrorBanner } from './ErrorBanner';
import { ExportWarning } from './ExportWarning';
import { EmptyRail } from './PageRail';
import type { HelpCenterTab } from './HelpCenterModal';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';
import { useKeepWords, useWords } from './locale';
import { useFileDrop } from './useFileDrop';
import { runHelpDemoAction, useHelpDeepLink } from './useHelpDeepLink';
import { usePageBoxes } from './usePageBoxes';
import { usePageNavigation } from './usePageNavigation';
import { useUnsavedWarning } from './useUnsavedWarning';
import { useViewport } from './useViewport';
import { useWorkbenchKeys } from './useWorkbenchKeys';
import { WorkbenchDialogs } from './WorkbenchDialogs';
import type { Dialog } from './WorkbenchDialogs';
import { WorkbenchInspector } from './WorkbenchInspector';
import { WorkbenchNotice } from './WorkbenchNotice';
import { WorkbenchPages } from './WorkbenchPages';

const COMPACT_LANDSCAPE_QUERY =
  '(max-width: 960px) and (max-height: 500px) and (orientation: landscape)';

function matchesCompactLandscape(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(COMPACT_LANDSCAPE_QUERY).matches
    : false;
}

/**
 * The workbench: three columns, a toolbar and a status bar.
 *
 * The shell holds the state of the session and lays the columns out; the
 * columns, the viewport and the keyboard live in modules of their own.
 */
export function Workbench() {
  const t = useWords();
  const keepWords = useKeepWords();
  const { state, dispatch } = useSession();
  const actions = useActions();
  const commands = useCommands();

  const [dialog, setDialog] = useState<Dialog>(null);
  const [signatureKind, setSignatureKind] = useState<'signature' | 'initials'>('signature');
  const [helpTab, setHelpTab] = useState<HelpCenterTab>('quickstart');
  const [comparePair, setComparePair] = useState<{ leftId: string; rightId: string } | null>(null);
  const [selectedMarkup, setSelectedMarkup] = useState<string | null>(null);
  const [selectedBurn, setSelectedBurn] = useState<string | null>(null);
  const [highlightFields, setHighlightFields] = useState(true);
  const [activeFieldName, setActiveFieldName] = useState<string | null>(null);
  const [focusFieldRequest, setFocusFieldRequest] = useState<{ name: string; seq: number } | null>(null);
  const [focusSection, setFocusSection] = useState<{ heading: string; seq: number } | null>(null);
  // The word that says everything of the session was thrown away: it stands
  // under the box of the first screen until a document is opened again. It
  // carries whether the copy in the vault was the one that stayed behind.
  const [cleared, setCleared] = useState<{ outcome: ClearOutcome; vault: boolean } | null>(null);
  const [ribbonOpen, setRibbonOpen] = useState(() => !matchesCompactLandscape());
  const vault = useSignatureVault();

  const doc = activeDocument(state);
  const pages = useMemo(() => (doc ? railPages(doc) : []), [doc]);
  const liveTotalPages = useMemo(() => pages.filter((page) => !page.deleted).length, [pages]);
  const deletedCount = useMemo(() => pages.filter((page) => page.deleted).length, [pages]);
  const dirty = isDirty(doc);
  const notice = keptNotice(state);

  // The copy in the vault that could not be discarded: the browser holds it
  // until the tab comes back into view and throws it away.
  const vaultPending = signatureVaultStore.getPersistError() !== null;
  const clearedOutcome = cleared?.outcome ?? null;
  const clearFailed = clearedOutcome === 'held-by-other-tab' || clearedOutcome === 'sweep-failed';
  // The word of a failed clearing is stale once the copy in the vault is gone.
  const clearedWord = clearFailed && cleared?.vault === true && !vaultPending ? null : clearedOutcome;
  // The word of a clearing stands only while nothing is open: a document that
  // is opened again takes it away.
  useEffect(() => {
    if (doc) setCleared(null);
  }, [doc]);

  useEffect(() => {
    setActiveFieldName(null);
    setFocusFieldRequest(null);
  }, [doc?.id]);

  // Collapse side panels cleanly on initial open in compact phone landscape, and
  // keep the ribbon toggled behind a compact header button while height <= 500px.
  useEffect(() => {
    if (matchesCompactLandscape()) {
      if (state.railOpen) commands.togglePanel('rail');
      if (state.inspectorOpen) commands.togglePanel('inspector');
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(COMPACT_LANDSCAPE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setRibbonOpen(!event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
    // Run once on mount: only initial open collapses side panels; ribbon stays synced via listener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A tab that carries unwritten work away is lost work — unless the browser
  // keeps that work, which is what the keeper is for.
  useUnsavedWarning(needsLeaveGuard(state));

  const boxes = usePageBoxes(doc);

  const viewport = useViewport(doc, state.zoom, state.zoomMode, state.twoPages, state.coverPage);
  const navigation = usePageNavigation(doc, state.search);

  // A markup that the inspector holds is taken away where it is held: the
  // removal clears the hold, so the next Delete marks pages deleted again.
  const removeMarkup = useCallback(
    (id: string) => {
      commands.removeMarkup(id);
      setSelectedMarkup((current) => (current === id ? null : current));
    },
    [commands],
  );

  const addBurn = useCallback(
    (layer: BurnLayer) => {
      actions.addBurn(layer);
      setSelectedBurn(layer.id);
      if (state.tool === 'signature') {
        commands.setTool(null);
      }
    },
    [actions, commands, state.tool],
  );

  // A note joins the page with its editor standing open: the inspector takes
  // the note in hand the moment it is drawn, so the user lands inside it
  // instead of hunting for it in the list (§4.7).
  const addMarkup = useCallback(
    (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[]) => {
      const markup = actions.addMarkup(pageId, kind, rect, quads);
      if (markup.kind === 'note') setSelectedMarkup(markup.id);
    },
    [actions],
  );

  const openHelpCenter = useCallback((tab: HelpCenterTab = 'quickstart') => {
    setHelpTab(tab);
    setDialog('shortcuts');
  }, []);

  useWorkbenchKeys(
    {
      actions: {
        ...actions,
        openFiles: async (files: File[]) => {
          await actions.openFiles(files);
        },
      },
      commands,
      doc,
      selectedMarkupId: selectedMarkup,
      words: t,
      setPosition: navigation.goTo,
      setZoomMode: viewport.fit,
      step: viewport.step,
      toggleTwoPages: viewport.toggleTwoPages,
      // Every dialog works on the open document; a key pressed in the empty
      // state opens nothing.
      openDialog: (next: Dialog) => {
        if (doc) {
          if (next === 'signature') setSignatureKind('signature');
          setDialog(next);
        }
      },
    },
    dialog !== null,
    () => openHelpCenter('quickstart'),
  );

  // The window itself is the drop area, on the first screen and on the open workbench alike.
  const drop = useFileDrop((files) => void actions.openFiles(files), dialog !== null);

  // One click out of everything: the documents close, the keeping is emptied,
  // and the word of it stands on the first screen only once the sweep settles.
  const clearEverything = useCallback(() => {
    void actions
      .clearAll()
      .then((outcome) => {
        if (outcome) setCleared({ outcome, vault: signatureVaultStore.getPersistError() !== null });
      })
      .catch(() => {
        setCleared({ outcome: 'sweep-failed', vault: signatureVaultStore.getPersistError() !== null });
      });
  }, [actions]);

  const locateField = useCallback(
    (name: string, pageIndex: number) => {
      if (!doc) return;
      const position = positionOfSource(doc, pageIndex);
      if (position >= 0) navigation.goTo(position);
      setActiveFieldName(name);
      setFocusFieldRequest((current) => ({ name, seq: (current?.seq ?? 0) + 1 }));
    },
    [doc, navigation],
  );

  const loadGeneratedSingle = useCallback(
    async (name: string, bytes: Uint8Array) => {
      await actions.openFiles([
        new File([bytes as unknown as BlobPart], name, { type: 'application/pdf' }),
      ]);
    },
    [actions],
  );

  const loadCompareDemoPair = useCallback(
    async (v1Name: string, v1Bytes: Uint8Array, v2Name: string, v2Bytes: Uint8Array) => {
      const ids = await actions.openFiles([
        new File([v1Bytes as unknown as BlobPart], v1Name, { type: 'application/pdf' }),
        new File([v2Bytes as unknown as BlobPart], v2Name, { type: 'application/pdf' }),
      ]);
      if (ids.length >= 2) {
        setComparePair({ leftId: ids[0]!, rightId: ids[1]! });
      }
      setDialog('compare');
    },
    [actions],
  );

  const openFilesForDialog = useCallback(
    async (files: File[]): Promise<string[]> => actions.openFiles(files),
    [actions],
  );

  const handleHelpDemoAction = useCallback(
    (action: Parameters<typeof runHelpDemoAction>[0]) => {
      void runHelpDemoAction(action, {
        onOpenSingle: loadGeneratedSingle,
        onOpenCompareDemo: loadCompareDemoPair,
        onOpenOcrDemo: (name, bytes) => {
          void loadGeneratedSingle(name, bytes).then(() => setDialog('ocr'));
        },
        onOpenHelp: openHelpCenter,
        onError: commands.setError,
      });
    },
    [commands.setError, loadCompareDemoPair, loadGeneratedSingle, openHelpCenter],
  );

  useHelpDeepLink({
    onOpenHelp: openHelpCenter,
    onRunAction: handleHelpDemoAction,
  });

  return (
    <div
      {...drop}
      className={[
        'workbench',
        state.railOpen ? '' : 'workbench--no-rail',
        state.inspectorOpen ? '' : 'workbench--no-inspector',
        doc ? '' : 'workbench--empty',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Toolbar
        documentName={doc?.name ?? null}
        dirty={dirty}
        zoom={state.zoom}
        zoomMode={state.zoomMode}
        twoPages={state.twoPages}
        coverPage={state.coverPage}
        canUndo={canUndo(doc)}
        canRedo={canRedo(doc)}
        onOpen={(files) => void actions.openFiles(files)}
        onUndo={commands.undo}
        onRedo={commands.redo}
        onZoomIn={() => viewport.step(1)}
        onZoomOut={() => viewport.step(-1)}
        onFitWidth={() => viewport.fit('fit-width')}
        onFitPage={() => viewport.fit('fit-page')}
        onToggleTwoPages={viewport.toggleTwoPages}
        onToggleCoverPage={viewport.toggleCoverPage}
        onSplit={() => setDialog('split')}
        onExtract={() => setDialog('extract')}
        onMerge={() => setDialog('merge')}
        onExport={() => void actions.exportWorking()}
        onPrint={() => void actions.printWorking()}
        onShortcuts={() => openHelpCenter('quickstart')}
        onTemplates={() => setDialog('templates')}
        onCompare={() => {
          setComparePair(null);
          setDialog('compare');
        }}
        onOcr={() => setDialog('ocr')}
        clearAll={
          doc !== null ||
          notice !== null ||
          state.waiting.length > 0 ||
          state.keep.status !== 'off' ||
          vault.items.length > 0 ||
          hasExportCounts() ||
          vaultPending ||
          clearFailed
        }
        onClearAll={clearEverything}
        activePage={doc?.active ?? 0}
        totalPages={doc?.order.length ?? 0}
        deletedPages={deletedPages(doc)}
        onGoToPage={navigation.goTo}
        onSetZoom={(nextZoom) => commands.setZoom(nextZoom, 'fixed')}
        onRotate={commands.rotate}
        onDuplicate={commands.duplicatePages}
        onRemovePages={commands.removePages}
        onRestorePages={commands.restorePages}
        deletedCount={deletedCount}
        tool={state.tool}
        onTool={commands.setTool}
        color={state.color}
        onColor={commands.setColor}
        noteColor={state.noteColor}
        onNoteColor={commands.setNoteColor}
        onSelectStampPreset={(text, color, subline) => {
          commands.setBurnText(text);
          commands.setBurnColor(color);
          commands.setBurnSubline(subline);
          commands.setTool('stamp');
        }}
        onSignature={() => {
          setSignatureKind('signature');
          setDialog('signature');
        }}
        onInitials={() => {
          setSignatureKind('initials');
          setDialog('signature');
        }}
        onPlaceSavedSignature={(draft) => {
          commands.armSignature(draft);
        }}
        searchQuery={state.search.query}
        searchMatchesCount={state.search.matches.length}
        searchCursor={state.search.cursor}
        onSearch={(query) => void actions.runSearch(query)}
        onMoveSearch={commands.moveSearch}
        railOpen={state.railOpen}
        inspectorOpen={state.inspectorOpen}
        onTogglePanel={commands.togglePanel}
        onExportImages={(format) => void actions.exportPageImages(format)}
        onOpenSection={(heading) => {
          if (!state.inspectorOpen) commands.togglePanel('inspector');
          setFocusSection((current) => ({ heading, seq: (current?.seq ?? 0) + 1 }));
        }}
        selectionCount={doc?.selection.length ?? 0}
        onSelectAll={actions.selectEverything}
        onInvertSelection={actions.invert}
        onMoveSelected={commands.moveSelected}
        onExportSelection={() => void actions.exportSelection()}
        onRedactAllHits={() => {
          actions.redactAllSearchHits();
        }}
        highlightFields={highlightFields}
        onHighlightFields={setHighlightFields}
        showFormTabOrder={state.showFormTabOrder}
        onToggleFormTabOrder={commands.setShowFormTabOrder}
        ribbonOpen={ribbonOpen}
        onToggleRibbon={() => setRibbonOpen((open) => !open)}
        drawStrokeWidth={state.drawStrokeWidth}
        onDrawStrokeWidth={commands.setDrawStrokeWidth}
        measureUnit={state.measureUnit}
        measureScaleRatio={state.measureScaleRatio}
        onMeasureConfig={(unit, ratio) => commands.setMeasureConfig(unit, ratio)}
        insertPagePreset={state.insertPagePreset}
        onInsertPagePreset={commands.setInsertPagePreset}
        onInsertBlankPage={(where) => void actions.insertBlankPage(where)}
        onInsertImages={(files, where) => void actions.insertImages(files, where)}
        onReplacePageFromPdf={(file, pageNum) => void actions.replaceActivePageFromPdf(file, pageNum)}
        onReversePages={commands.reversePages}
        onOpenHeaderFooter={() => setDialog('header-footer')}
        onExportText={(format) => void actions.exportTextDocument(format)}
      />

      {doc ? (
        <>
          <WorkbenchPages
            state={state}
            doc={doc}
            pages={pages}
            boxes={boxes}
            selectedBurnId={selectedBurn}
            onSelectBurn={setSelectedBurn}
            onAddBurn={addBurn}
            onAddMarkup={addMarkup}
            onSelect={navigation.select}
            onGoToPage={navigation.goTo}
            onOpenOutline={navigation.openOutline}
            onSize={viewport.reportSize}
            highlightFields={highlightFields}
            activeFieldName={activeFieldName}
            focusFieldRequest={focusFieldRequest}
            onFocusField={setActiveFieldName}
          />
          {state.inspectorOpen && (
            <WorkbenchInspector
              state={state}
              doc={doc}
              selectedMarkupId={selectedMarkup}
              selectedBurnId={selectedBurn}
              onSelectMarkup={setSelectedMarkup}
              onSelectBurn={setSelectedBurn}
              onRemoveMarkup={removeMarkup}
              onOpenOutline={navigation.openOutline}
              onSignature={() => {
                setSignatureKind('signature');
                setDialog('signature');
              }}
              highlightFields={highlightFields}
              onHighlightFields={setHighlightFields}
              activeFieldName={activeFieldName}
              onFocusField={setActiveFieldName}
              onLocateField={locateField}
              focusSection={focusSection}
              onOpenHeaderFooter={() => setDialog('header-footer')}
            />
          )}
        </>
      ) : (
        <>
          {state.railOpen && <EmptyRail />}
          <EmptyState
            onOpen={(files) => void actions.openFiles(files)}
            // A document the studio built itself goes the way a file from disk
            // goes: the same limit, the same words when it fails, the same keeping.
            onDocument={(name, bytes) => void loadGeneratedSingle(name, bytes)}
            onLoadCompareDemo={(v1Name, v1Bytes, v2Name, v2Bytes) =>
              void loadCompareDemoPair(v1Name, v1Bytes, v2Name, v2Bytes)
            }
            onLoadOcrDemo={(name, bytes) => {
              void loadGeneratedSingle(name, bytes).then(() => setDialog('ocr'));
            }}
            onError={commands.setError}
            off={state.keep.status === 'off'}
            onKeeping={actions.setKeepingOff}
            cleared={clearedWord}
            onOpenHelp={openHelpCenter}
            onSaveSession={state.waiting.length > 0 ? () => void actions.saveSession() : undefined}
            notice={<WorkbenchNotice />}
          />
        </>
      )}

      <StatusBar
        doc={doc}
        activePosition={doc?.active ?? 0}
        totalPages={liveTotalPages}
        dirty={dirty}
        kept={isKept(state)}
        warning={keepWarning(state, keepWords)}
        zoom={doc ? state.zoom : undefined}
        twoPages={state.twoPages}
        coverPage={state.coverPage}
        exportRunning={state.exportRunning}
        exportProgress={state.exportProgress}
        onCancelExport={() => void actions.cancelExport()}
        hint={
          state.tool === 'crop'
            ? t('Drag on the page to keep the part the file carries')
            : state.tool === 'edit-text'
              ? t('Click any text on the page to edit inline')
              : state.tool === 'measure-distance'
                ? t('Drag two points to measure distance')
                : state.tool === 'signature'
                  ? t('Click on the page to place signature')
                  : state.tool?.startsWith('mark-')
                    ? t('Click on the page to place mark')
                    : state.tool
                      ? t('Drag on the page to mark')
                      : null
        }
      />

      {state.error && (
        <ErrorBanner message={state.error} onDismiss={() => commands.setError(null)} />
      )}

      {/* While a document is open the notice stands over the page. */}
      {doc && <WorkbenchNotice />}

      {(state.exportWarning || state.exportMetrics) && (
        <ExportWarning
          losses={state.exportWarning ?? []}
          metrics={state.exportMetrics ?? undefined}
          onDismiss={() => {
            dispatch({ type: 'exportWarning/set', losses: null });
            dispatch({ type: 'exportMetrics/set', metrics: null });
          }}
        />
      )}

      <WorkbenchDialogs
        dialog={dialog}
        state={state}
        pageCount={doc?.order.length ?? 0}
        deletedPages={deletedPages(doc)}
        comparePair={comparePair}
        helpInitialTab={helpTab}
        signatureInitialKind={signatureKind}
        onRunHelpAction={handleHelpDemoAction}
        onClose={() => {
          setDialog(null);
          setComparePair(null);
        }}
        onMerge={(ranges, order) => {
          setDialog(null);
          void actions.mergeDocuments(ranges, order);
        }}
        onAddFiles={openFilesForDialog}
        onLoadSingleTemplate={loadGeneratedSingle}
        onLoadCompareDemo={loadCompareDemoPair}
        onOpenOcr={() => setDialog('ocr')}
        onError={commands.setError}
        onPasswordSubmit={(password) => void actions.submitPassword(password)}
        onPasswordCancel={() => actions.cancelPassword()}
        onSplit={(separator) => {
          setDialog(null);
          void actions.splitDocument(separator);
        }}
        onSplitEqualChunks={(pagesPerChunk, asZip) => {
          setDialog(null);
          void actions.splitEqualChunks(pagesPerChunk, asZip);
        }}
        onExtract={(expression) => {
          setDialog(null);
          void actions.extractPages(expression);
        }}
        onSplitRanges={(expression) => {
          setDialog(null);
          void actions.splitRanges(expression);
        }}
        onSignature={(draft) => {
          commands.setSignature(draft);
          commands.setTool('signature');
        }}
        onApplyHeaderFooter={(cfg) => commands.setHeaderFooter(cfg)}
      />
    </div>
  );
}
