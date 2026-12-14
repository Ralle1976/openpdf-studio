import { useEffect, useRef, useState } from 'react';

import { livePages } from '../core/extract';
import { parseRange } from '../core/range';
import type { RangeParseResult } from '../core/types';
import { useWords } from './locale';
import { fillWords } from './words';
import type { Words } from './words';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

export interface MergeDocument {
  id: string;
  name: string;
  /** The slots of the rail: the numbers a range of this document names. */
  pageCount: number;
  /** The numbers of the slots the user deleted; they are written to no file. */
  deleted?: readonly number[];
}

interface MergeDialogProps {
  docs: MergeDocument[];
  onClose: () => void;
  /** Hands the queue to the workbench: the ranges and the order of the documents. */
  onMerge: (ranges: Record<string, string>, order: string[]) => void;
  /** Opens the files the user picks inside the dialog. */
  onAddFiles: (files: File[]) => void;
}

/** A count of pages, in the words the dialog shows: `1 page`, `3 pages`. */
function pageCount(count: number, t: Words): string {
  return fillWords(t, count === 1 ? '{n} page' : '{n} pages', { n: count });
}

/** Renders resolved pages as `1-3, 7` — the compact order of the output. */
function compact(pages: number[]): string {
  const parts: string[] = [];
  let start: number | null = null;
  let previous: number | null = null;

  const flush = () => {
    if (start === null || previous === null) return;
    parts.push(start === previous ? `${start}` : `${start}-${previous}`);
  };

  for (const page of pages) {
    if (previous !== null && page === previous + 1) {
      previous = page;
      continue;
    }
    flush();
    start = page;
    previous = page;
  }
  flush();

  return parts.join(', ');
}

/** What is wrong with the range of a document, in the words of the other dialogs. */
function messageOf(parsed: RangeParseResult, pageCount: number, t: Words): string | null {
  if (parsed.error === 'range-reversed') return t('The page list must ascend');
  if (parsed.error === 'range-not-a-number') return t('Not a page number');
  // The parser drops every page that the document does not have; a document
  // with no pages gives the same silence.
  if (parsed.pages.length === 0 && pageCount > 0) return t('No page of this document is named');
  return null;
}

/**
 * The merge dialog: every open document contributes a page range.
 *
 * A merge is the one operation that wants a second file, and the dialog used to
 * offer no way to bring one in: the user had to close it, open the file, and
 * open the dialog again. The dialog carries the chooser now.
 */
export function MergeDialog({ docs, onClose, onMerge, onAddFiles }: MergeDialogProps) {
  const t = useWords();
  const [ranges, setRanges] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[]>(() => docs.map((doc) => doc.id));
  const panel = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  // A document opened inside the dialog joins the end of the queue.
  useEffect(() => {
    setOrder((current) => {
      const known = new Set(current);
      const added = docs.map((doc) => doc.id).filter((id) => !known.has(id));
      return added.length > 0 ? [...current, ...added] : current;
    });
  }, [docs]);

  const move = (docId: string, direction: -1 | 1) => {
    setOrder((current) => {
      const at = current.indexOf(docId);
      const to = at + direction;
      if (at < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      next.splice(at, 1);
      next.splice(to, 0, docId);
      return next;
    });
  };

  const resolved = order
    .map((docId) => docs.find((doc) => doc.id === docId))
    .filter((doc): doc is MergeDocument => Boolean(doc))
    .map((doc) => {
      const expression = ranges[doc.id] ?? 'all';
      const parsed = parseRange(expression, doc.pageCount);
      // A slot the user deleted is in no file, so the dialog counts the pages
      // that will be written and names the ones that are gone.
      const live = livePages(parsed.pages, doc.deleted ?? []);
      return {
        doc,
        expression,
        pages: parsed.pages,
        live,
        gone: parsed.pages.length - live.length,
        message: messageOf(parsed, doc.pageCount, t),
      };
    });

  const total = resolved.reduce((sum, entry) => sum + entry.live.length, 0);
  // A range that cannot be read, or that names no page at all, would leave its
  // document out of the file without a word, so the merge waits.
  const invalid = resolved.some((entry) => entry.message !== null);

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Merge documents')}>
      <div className="dialog__panel" ref={panel}>
        <h2 className="dialog__title">{t('Merge documents')}</h2>
        <p className="dialog__lead">
          {t('Every open document adds the pages of its range to one file, in this order.')}
        </p>

        <input
          ref={picker}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="visually-hidden"
          aria-label={t('Add a PDF to the merge')}
          tabIndex={-1}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) onAddFiles(files);
            event.target.value = '';
          }}
        />
        <div className="dialog__actions dialog__actions--split">
          <button
            type="button"
            className="btn"
            aria-label={t('Add a document to the merge')}
            onClick={() => picker.current?.click()}
          >
            {t('Add a document')}
          </button>
        </div>

        <ul className="dialog__list">
          {resolved.map((entry) => (
            <li key={entry.doc.id} className="dialog__row">
              <span className="dialog__name" title={entry.doc.name}>
                {entry.doc.name}
              </span>
              <span className="dialog__meta num">
                {pageCount(entry.live.length, t)}
                {entry.gone > 0 ? ` · ${fillWords(t, '{n} deleted', { n: entry.gone })}` : ''}
              </span>
              <input
                className="input"
                aria-label={fillWords(t, 'Page range of {name}', { name: entry.doc.name })}
                aria-invalid={entry.message !== null}
                aria-describedby={`merge-message-${entry.doc.id}`}
                value={entry.expression}
                onChange={(event) =>
                  setRanges((current) => ({ ...current, [entry.doc.id]: event.target.value }))
                }
              />
              <span className="dialog__queue">
                <button
                  type="button"
                  className="btn btn--icon"
                  aria-label={fillWords(t, 'Move {name} up in the queue', { name: entry.doc.name })}
                  title={fillWords(t, 'Move {name} up in the queue', { name: entry.doc.name })}
                  disabled={order.indexOf(entry.doc.id) === 0}
                  onClick={() => move(entry.doc.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn--icon"
                  aria-label={fillWords(t, 'Move {name} down in the queue', { name: entry.doc.name })}
                  title={fillWords(t, 'Move {name} down in the queue', { name: entry.doc.name })}
                  disabled={order.indexOf(entry.doc.id) === order.length - 1}
                  onClick={() => move(entry.doc.id, 1)}
                >
                  ↓
                </button>
              </span>
              {/* The line is always there, so the row keeps its place when a message comes. */}
              <p id={`merge-message-${entry.doc.id}`} className="dialog__message" role="alert">
                {entry.message}
              </p>
            </li>
          ))}
        </ul>

        <div className="dialog__preview">
          <span className="label">{t('Output')}</span>
          <p className="num" data-testid="merge-preview">
            {pageCount(total, t)}
          </p>
          {/* A merge that would write nothing is refused with a word: the button
           * alone leaves the reader to guess why it is off. */}
          {total === 0 && (
            <p className="dialog__message" role="alert" data-testid="merge-empty">
              {docs.length === 0
                ? t('No document is open — add one to merge.')
                : t('No page of any document is named — nothing would be written.')}
            </p>
          )}
          <p className="num dialog__order">
            {resolved
              .filter((entry) => entry.live.length > 0)
              .map((entry) => `${entry.doc.name}: ${compact(entry.live)}`)
              .join(' · ')}
          </p>
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            aria-label={t('Merge and export')}
            disabled={invalid || total === 0}
            onClick={() => onMerge(ranges, order)}
          >
            {t('Merge & export')}
          </button>
        </div>
      </div>
    </div>
  );
}
