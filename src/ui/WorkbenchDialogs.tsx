import { formatPageRange } from '../core/extract';
import type { SessionState, SignatureDraft } from '../state/types';
import { activeDocument, deletedPages as deletedSlots, exportSettings } from '../state/selectors';
import { CompareDialog } from './CompareDialog';
import { ExtractDialog } from './ExtractDialog';
import { HeaderFooterDialog } from './HeaderFooterDialog';
import { HelpCenterModal, type HelpCenterTab } from './HelpCenterModal';
import { MergeDialog } from './MergeDialog';
import type { MergeDocument } from './MergeDialog';
import { OcrDialog } from './OcrDialog';
import { PasswordDialog } from './PasswordDialog';
import { SignatureDialog } from './SignatureDialog';
import type { VideoTargetAction } from './VideoGuidesTab';
import { SplitDialog } from './SplitDialog';
import { TemplatesDialog } from './TemplatesDialog';
import type { HeaderFooterConfig } from '../core/headerFooter';

export type Dialog =
  | 'merge'
  | 'split'
  | 'extract'
  | 'shortcuts'
  | 'signature'
  | 'templates'
  | 'compare'
  | 'ocr'
  | 'header-footer'
  | null;

interface WorkbenchDialogsProps {
  dialog: Dialog;
  state: SessionState;
  /** The number of pages of the active document. */
  pageCount: number;
  /** The numbers of the pages the user deleted. */
  deletedPages: number[];
  comparePair?: { leftId: string; rightId: string } | null;
  helpInitialTab?: HelpCenterTab;
  signatureInitialKind?: 'signature' | 'initials';
  onRunHelpAction?: (action: VideoTargetAction) => void;
  onClose: () => void;
  onMerge: (ranges: Record<string, string>, order: string[]) => void;
  /** Opens the files the user adds inside the merge or compare dialog. */
  onAddFiles: (files: File[]) => Promise<string[]>;
  onLoadSingleTemplate: (name: string, bytes: Uint8Array) => Promise<void>;
  onLoadCompareDemo: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => Promise<void>;
  onOpenOcr?: () => void;
  onError?: (message: string) => void;
  onSplit: (separator: string) => void;
  onSplitEqualChunks?: (pagesPerChunk: number, asZip: boolean) => void;
  onExtract: (expression: string) => void;
  onSplitRanges: (expression: string) => void;
  onSignature: (draft: SignatureDraft) => void;
  onApplyHeaderFooter?: (config: HeaderFooterConfig) => void;
  /** Answers the question of a sealed file: opens it or leaves it closed. */
  onPasswordSubmit: (password: string) => void;
  onPasswordCancel: () => void;
}

/**
 * The dialogs of the workbench.
 *
 * Only one of them is open at a time, and each one owns its own small form.
 */
export function WorkbenchDialogs({
  dialog,
  state,
  pageCount,
  deletedPages,
  comparePair,
  helpInitialTab = 'quickstart',
  signatureInitialKind = 'signature',
  onRunHelpAction,
  onClose,
  onMerge,
  onAddFiles,
  onLoadSingleTemplate,
  onLoadCompareDemo,
  onOpenOcr,
  onError,
  onSplit,
  onSplitEqualChunks,
  onExtract,
  onSplitRanges,
  onSignature,
  onApplyHeaderFooter,
  onPasswordSubmit,
  onPasswordCancel,
}: WorkbenchDialogsProps) {
  // A file that asks for its password asks before any dialog of the workbench
  // does: the question of the file is the one the user must answer first.
  if (state.passwordRequest) {
    return (
      <PasswordDialog
        // The question of another file is another question: the word of the
        // last one does not stand in its field.
        key={`${state.passwordRequest.file.name}:${state.passwordRequest.file.size}:${
          state.passwordRequest.kept?.kept.file ?? 'drop'
        }`}
        name={state.passwordRequest.file.name}
        wrong={state.passwordRequest.wrong}
        kept={state.passwordRequest.kept !== undefined}
        onClose={onPasswordCancel}
        onSubmit={onPasswordSubmit}
      />
    );
  }

  if (dialog === 'merge') {
    const docs: MergeDocument[] = state.order
      .map((id) => state.docs[id])
      .filter((entry) => Boolean(entry))
      .map((entry) => ({
        id: entry!.id,
        name: entry!.name,
        // A range of a document names the slots of its rail, the way extract
        // and split count them.
        pageCount: entry!.order.length,
        deleted: deletedSlots(entry!),
      }));

    return <MergeDialog docs={docs} onClose={onClose} onMerge={onMerge} onAddFiles={onAddFiles} />;
  }

  if (dialog === 'split') {
    return (
      <SplitDialog
        pageCount={pageCount}
        deleted={deletedPages}
        onClose={onClose}
        onSplit={onSplit}
        onSplitEqualChunks={onSplitEqualChunks}
      />
    );
  }

  if (dialog === 'header-footer' && onApplyHeaderFooter) {
    const active = activeDocument(state);
    return (
      <HeaderFooterDialog
        config={state.headerFooter}
        filename={active?.name ?? 'document.pdf'}
        pageCount={pageCount}
        onApply={onApplyHeaderFooter}
        onClose={onClose}
      />
    );
  }

  if (dialog === 'extract') {
    const active = activeDocument(state);
    const initialExpression = active
      ? formatPageRange(active.selection.map((position) => position + 1))
      : '';
    return (
      <ExtractDialog
        pageCount={pageCount}
        deleted={deletedPages}
        initialExpression={initialExpression}
        onClose={onClose}
        onExtract={onExtract}
        onSplit={onSplitRanges}
      />
    );
  }

  if (dialog === 'signature') {
    return (
      <SignatureDialog
        initialKind={signatureInitialKind}
        onClose={onClose}
        onPlace={(draft) => {
          onSignature(draft);
          onClose();
        }}
      />
    );
  }

  if (dialog === 'shortcuts') {
    return (
      <HelpCenterModal
        initialTab={helpInitialTab}
        onRunDemoAction={(action) => onRunHelpAction?.(action)}
        onClose={onClose}
      />
    );
  }

  if (dialog === 'templates') {
    return (
      <TemplatesDialog
        onClose={onClose}
        onLoadSingle={onLoadSingleTemplate}
        onLoadComparePair={onLoadCompareDemo}
        onOpenOcrAfterLoad={onOpenOcr}
        onError={(message) => onError?.(message)}
      />
    );
  }

  if (dialog === 'compare') {
    const openDocs = state.order.map((id) => state.docs[id]).filter((d): d is NonNullable<typeof d> => Boolean(d));
    return (
      <CompareDialog
        docs={openDocs}
        initialLeftId={comparePair?.leftId}
        initialRightId={comparePair?.rightId}
        onAddFiles={async (files) => {
          await onAddFiles(files);
        }}
        onLoadDemoPair={onLoadCompareDemo}
        onClose={onClose}
      />
    );
  }

  if (dialog === 'ocr') {
    const active = activeDocument(state);
    if (!active) return null;
    return (
      <OcrDialog
        doc={active}
        settings={exportSettings(state)}
        onOpenSearchable={onLoadSingleTemplate}
        onClose={onClose}
      />
    );
  }

  return null;
}
