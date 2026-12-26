import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { formatBytes } from '../core/format';
import { displayedSize, type PageBox } from '../core/frame';
import type { OutlineEntry } from '../core/outline';
import { paperName } from '../core/paper';
import type { RailPage } from '../state/selectors';
import type { DocumentState } from '../state/types';
import { BookmarksTabIcon, InfoTabIcon, ThumbnailsTabIcon } from './icons';
import { useWords } from './locale';
import { OutlinePanel } from './OutlinePanel';
import {
  DeleteIcon,
  DuplicateIcon,
  MoveDownIcon,
  MoveUpIcon,
  RotateBackIcon,
  RotateForwardIcon,
} from './railIcons';
import { railKey } from './railKeys';
import { Thumbnail } from './Thumbnail';
import { fillWords } from './words';
import type { Words } from './words';

export type SelectMode = 'replace' | 'toggle' | 'range';
type RailTab = 'thumbnails' | 'bookmarks' | 'info';

/** A screen reader should not hear "1 markups". */
function inkLabel(page: RailPage, t: Words): string {
  const noun = (count: number, one: string, many: string) =>
    fillWords(t, count === 1 ? one : many, { n: count });
  return `${noun(page.markupCount, '{n} markup', '{n} markups')} ${t('and')} ${noun(
    page.burnCount,
    '{n} burned layer',
    '{n} burned layers',
  )}`;
}

/** The shape of a frame before its page is painted: the page as a reader sees it. */
function frameShape(box: PageBox | undefined, page: RailPage): CSSProperties | undefined {
  const shape = box && !page.deleted ? displayedSize(box, page.rotation) : null;
  return shape ? { aspectRatio: `${shape.width} / ${shape.height}` } : undefined;
}

interface PageRailProps {
  doc: DocumentState;
  pages: RailPage[];
  /** The crop box of every page of the source document. */
  boxes: PageBox[];
  onSelect: (position: number, mode: SelectMode) => void;
  onRotate: (delta: 90 | -90) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMove: (direction: 'up' | 'down') => void;
  onReorder: (from: number, to: number, positions?: number[]) => void;
  onOpenOutline?: (entry: OutlineEntry) => void;
}

/**
 * The left navigation sidebar: Thumbnails, Bookmarks, and Document Info.
 */
export function PageRail({
  doc,
  pages,
  boxes,
  onSelect,
  onRotate,
  onDuplicate,
  onRemove,
  onMove,
  onReorder,
  onOpenOutline,
}: PageRailProps) {
  const t = useWords();
  const viewer: PDFDocumentProxy = doc.viewer;
  const dragging = useRef<{ from: number; positions: number[] } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const prefix = useId();
  const [tab, setTab] = useState<RailTab>('thumbnails');
  const [dropAt, setDropAt] = useState<{ position: number; after: boolean } | null>(null);
  /** The page the keys walked to while the canvas stayed where it was. */
  const [walked, setWalked] = useState<number | null>(null);

  const endDrag = () => {
    dragging.current = null;
    setDropAt(null);
  };

  const active = pages.find((page) => page.active)?.position;

  // The walk ends when the canvas shows another page or another document
  // comes up: the keys start again from the page that is shown.
  useEffect(() => {
    setWalked(null);
  }, [active, doc.id]);

  // The keys stand on the page they walked to, or on the page that is shown.
  const at = walked ?? active ?? pages[0]?.position;

  // The rail follows the page on the canvas and the page the keys stand on:
  // scroll only the rail's own list container — never Element.scrollIntoView,
  // which would also scroll the outer .workbench viewport on stacked phone and
  // tablet portrait layouts and push the toolbar header off-screen.
  useEffect(() => {
    if (tab !== 'thumbnails') return;
    const container = list.current;
    const item = container?.querySelector<HTMLElement>('.rail__item--at');
    if (!container || !item) return;

    const cRect = container.getBoundingClientRect();
    const iRect = item.getBoundingClientRect();
    if (cRect.width === 0 && cRect.height === 0) return;

    let nextTop = container.scrollTop;
    let nextLeft = container.scrollLeft;

    if (iRect.top < cRect.top) {
      nextTop += iRect.top - cRect.top;
    } else if (iRect.bottom > cRect.bottom) {
      nextTop += iRect.bottom - cRect.bottom;
    }
    if (iRect.left < cRect.left) {
      nextLeft += iRect.left - cRect.left;
    } else if (iRect.right > cRect.right) {
      nextLeft += iRect.right - cRect.right;
    }

    if (nextTop !== container.scrollTop || nextLeft !== container.scrollLeft) {
      if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top: nextTop, left: nextLeft, behavior: 'smooth' });
      } else {
        container.scrollTop = nextTop;
        container.scrollLeft = nextLeft;
      }
    }
  }, [at, tab]);

  const walk = (event: KeyboardEvent<HTMLUListElement>) => {
    const key = railKey(event);
    if (!key || at === undefined) return;
    event.preventDefault();

    if (key === 'replace' || key === 'toggle') {
      onSelect(at, key);
      return;
    }

    const index = pages.findIndex((page) => page.position === at);
    const step = key === 'next' ? 1 : key === 'previous' ? -1 : 0;
    const target = key === 'first' ? 0 : key === 'last' ? pages.length - 1 : index + step;
    const page = pages[Math.min(Math.max(target, 0), pages.length - 1)];
    // At either end of the list the key has nowhere to go: the selection stays.
    if (!page || page.position === at) return;

    setWalked(page.position);
    onSelect(page.position, event.shiftKey ? 'range' : 'replace');
  };

  const activeEntry = doc.order[doc.active];
  const activeSize = activeEntry ? doc.pageSizes[activeEntry.sourceIndex] : undefined;
  const activeFormat = activeSize ? paperName(activeSize.width, activeSize.height) : null;
  const liveCount = pages.filter((page) => !page.deleted).length;

  return (
    <aside className="rail" aria-label={t('Page thumbnails')}>
      <div className="rail__tabs" role="tablist" aria-label={t('Navigation panels')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'thumbnails'}
          aria-label={t('Thumbnails')}
          title={t('Thumbnails')}
          className={`rail__tab${tab === 'thumbnails' ? ' rail__tab--active' : ''}`}
          onClick={() => setTab('thumbnails')}
        >
          <ThumbnailsTabIcon />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bookmarks'}
          aria-label={t('Bookmarks')}
          title={t('Bookmarks')}
          className={`rail__tab${tab === 'bookmarks' ? ' rail__tab--active' : ''}`}
          onClick={() => setTab('bookmarks')}
        >
          <BookmarksTabIcon />
          {doc.outline.length > 0 && <span className="rail__tabcount num">{doc.outline.length}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'info'}
          aria-label={t('Document info')}
          title={t('Document info')}
          className={`rail__tab${tab === 'info' ? ' rail__tab--active' : ''}`}
          onClick={() => setTab('info')}
        >
          <InfoTabIcon />
        </button>
      </div>

      {tab === 'thumbnails' && (
        <div className="rail__pane">
          <div className="rail__ops" role="group" aria-label={t('Page operations')}>
            <span className="rail__group">
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Rotate page counter-clockwise')}
                title={t('Rotate page counter-clockwise')}
                onClick={() => onRotate(-90)}
              >
                <RotateBackIcon />
              </button>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Rotate page clockwise')}
                title={t('Rotate page clockwise')}
                onClick={() => onRotate(90)}
              >
                <RotateForwardIcon />
              </button>
            </span>
            <span className="rail__group">
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Duplicate page')}
                title={t('Duplicate page')}
                onClick={onDuplicate}
              >
                <DuplicateIcon />
              </button>
              <button
                type="button"
                className="btn btn--icon btn--danger"
                aria-label={t('Delete page')}
                title={t('Delete page')}
                onClick={onRemove}
              >
                <DeleteIcon />
              </button>
            </span>
            <span className="rail__group">
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Move page up')}
                title={t('Move page up')}
                onClick={() => onMove('up')}
              >
                <MoveUpIcon />
              </button>
              <button
                type="button"
                className="btn btn--icon"
                aria-label={t('Move page down')}
                title={t('Move page down')}
                onClick={() => onMove('down')}
              >
                <MoveDownIcon />
              </button>
            </span>
          </div>

          <ul
            className="rail__list"
            role="listbox"
            aria-label={t('Pages')}
            aria-multiselectable="true"
            aria-activedescendant={at === undefined ? undefined : `${prefix}${at}`}
            tabIndex={0}
            ref={list}
            onKeyDown={walk}
          >
            {pages.map((page) => (
              <li
                key={page.position}
                id={`${prefix}${page.position}`}
                role="option"
                aria-selected={page.selected}
                aria-current={page.active}
                aria-label={fillWords(t, page.deleted ? 'Page {n}, deleted' : 'Page {n}', { n: page.number })}
                draggable
                className={[
                  'rail__item',
                  page.selected ? 'rail__item--selected' : '',
                  page.active ? 'rail__item--active' : '',
                  page.position === at ? 'rail__item--at' : '',
                  page.deleted ? 'rail__item--deleted' : '',
                  dropAt?.position === page.position && dropAt.after ? 'rail__item--drop-after' : '',
                  dropAt?.position === page.position && !dropAt.after ? 'rail__item--drop-before' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={(event) => {
                  const mode: SelectMode = event.ctrlKey || event.metaKey
                    ? 'toggle'
                    : event.shiftKey
                      ? 'range'
                      : 'replace';
                  onSelect(page.position, mode);
                }}
                onDragStart={(event) => {
                  const positions =
                    doc.selection.includes(page.position) && doc.selection.length > 1
                      ? [...doc.selection]
                      : [page.position];
                  dragging.current = { from: page.position, positions };
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(page.position));
                }}
                onDragOver={(event) => {
                  if (dragging.current === null) return;
                  event.preventDefault();
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const after = event.clientY > bounds.top + bounds.height / 2;
                  setDropAt({ position: page.position, after });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const drag = dragging.current;
                  endDrag();
                  if (!drag) return;
                  const { from, positions } = drag;
                  if (positions.length === 1 && from === page.position) return;
                  if (positions.length > 1 && positions.includes(page.position)) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const after = event.clientY > bounds.top + bounds.height / 2;
                  onReorder(from, after ? page.position + 1 : page.position, positions);
                }}
                onDragEnd={endDrag}
              >
                <span className="rail__spine" aria-hidden="true" />
                {/* The frame keeps the shape of its page before the page is painted:
                    a list that grows under its scroll bar cannot be scrolled to its end. */}
                <span className="rail__frame" style={frameShape(boxes[page.sourceIndex], page)}>
                  {page.deleted ? (
                    // The cross fills the frame whatever shape the page has.
                    <span className="rail__placeholder" aria-hidden="true">
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                        <path d="M0 0 100 100 M100 0 0 100" vectorEffect="non-scaling-stroke" />
                      </svg>
                    </span>
                  ) : (
                    <Thumbnail viewer={viewer} pageIndex={page.sourceIndex} rotation={page.rotation} />
                  )}
                  {page.inkCount > 0 && (
                    <span className="rail__ink num" aria-label={inkLabel(page, t)}>
                      {page.inkCount}
                    </span>
                  )}
                  {page.cropped && (
                    <span className="rail__crop" role="img" aria-label={t('Cropped page')}>
                      ⌗
                    </span>
                  )}
                </span>
                <span className="rail__meta">
                  <span className="rail__number num">{page.number}</span>
                  {page.rotation !== 0 && <span className="rail__rotation num">{page.rotation}°</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'bookmarks' && (
        <div className="rail__pane rail__pane--padded">
          <OutlinePanel
            entries={doc.outline}
            onOpen={(entry) => onOpenOutline?.(entry)}
          />
        </div>
      )}

      {tab === 'info' && (
        <div className="rail__pane rail__pane--padded">
          <dl className="rail__info">
            <div className="rail__inforow">
              <dt className="label">{t('File name')}</dt>
              <dd>{doc.name}</dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('Page count')}</dt>
              <dd className="num">{liveCount}</dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('Page size')}</dt>
              <dd className="num">
                {activeSize ? `${Math.round(activeSize.width)} × ${Math.round(activeSize.height)} pt` : t('unknown size')}
                {activeFormat ? ` · ${activeFormat}` : ''}
              </dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('File size')}</dt>
              <dd className="num">{formatBytes(doc.sizeBytes)}</dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('Title')}</dt>
              <dd>{doc.metadata.title || t('not set')}</dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('Author')}</dt>
              <dd>{doc.metadata.author || t('not set')}</dd>
            </div>
            <div className="rail__inforow">
              <dt className="label">{t('Producer')}</dt>
              <dd>{doc.metadata.producer || t('not set')}</dd>
            </div>
          </dl>
        </div>
      )}
    </aside>
  );
}

/**
 * Workspace sidebar shown inside the desktop frame before a document is opened.
 */
export function EmptyRail() {
  const t = useWords();

  return (
    <aside className="rail rail--empty" aria-label={t('Workspace')}>
      <div className="rail__tabs">
        <span className="rail__tab rail__tab--active" aria-hidden="true">
          <ThumbnailsTabIcon />
        </span>
        <span className="rail__tab" aria-hidden="true">
          <BookmarksTabIcon />
        </span>
        <span className="rail__tab" aria-hidden="true">
          <InfoTabIcon />
        </span>
      </div>
      <div className="rail__pane rail__pane--padded">
        <p className="label">{t('Workspace')}</p>
        <p className="rail__emptynote">{t('No document loaded')}</p>
        <p className="rail__emptyhint">
          {t(
            'Open a PDF file or start from a template on the right to inspect pages, bookmarks and properties.',
          )}
        </p>
      </div>
    </aside>
  );
}
