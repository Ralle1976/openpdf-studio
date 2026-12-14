import { useEffect, useState } from 'react';
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

import { uid } from '../core/ids';
import type { TextEdit } from '../core/types';
import { readEditableTextBlocks, sampleBlockColors } from '../pdf/textBlocks';
import type { EditableTextBlock } from '../pdf/textBlocks';
import { useWords } from './locale';
import { familyStack } from './measure';
import { viewportBox } from './overlayGeometry';

interface PageTextEditLayerProps {
  pageId: string;
  active: boolean;
  painted: boolean;
  edits: readonly TextEdit[];
  proxy: React.RefObject<PDFPageProxy | null>;
  canvas: React.RefObject<HTMLCanvasElement | null>;
  viewport: React.RefObject<PageViewport | null>;
  scale: number;
  onAddTextEdit: (pageId: string, edit: TextEdit) => void;
  onUpdateTextEdit: (id: string, patch: Partial<TextEdit>) => void;
  onRemoveTextEdit: (id: string) => void;
}

/**
 * Interactive overlay for clicking existing PDF text blocks directly on the
 * canvas and editing their text, font size, family, style, and ink colour inline.
 */
export function PageTextEditLayer({
  pageId,
  active,
  painted,
  edits,
  proxy,
  canvas,
  viewport,
  scale,
  onAddTextEdit,
  onUpdateTextEdit,
  onRemoveTextEdit,
}: PageTextEditLayerProps) {
  const t = useWords();
  const [blocks, setBlocks] = useState<EditableTextBlock[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const pageProxy = proxy.current;
    if (!active || !pageProxy) {
      setBlocks([]);
      return;
    }
    let cancelled = false;
    void readEditableTextBlocks(pageProxy).then((next) => {
      if (!cancelled) setBlocks(next);
    });
    return () => {
      cancelled = true;
    };
  }, [active, painted, proxy]);

  useEffect(() => {
    if (!active && editingId) setEditingId(null);
  }, [active, editingId]);

  const view = viewport.current;
  if (!view) return null;

  const editing = editingId ? edits.find((e) => e.id === editingId) ?? null : null;

  const openBlock = (block: EditableTextBlock) => {
    const existing = edits.find(
      (edit) =>
        Math.abs(edit.sourceRect.x - block.sourceRect.x) < 4 &&
        Math.abs(edit.sourceRect.y - block.sourceRect.y) < 4,
    );
    if (existing) {
      setEditingId(existing.id);
      return;
    }
    const colors = sampleBlockColors(canvas.current, view, block.rect);
    const created: TextEdit = {
      id: uid('textedit'),
      pageId,
      rect: { ...block.rect },
      sourceRect: { ...block.sourceRect },
      anchor: { ...block.anchor },
      text: block.text,
      originalText: block.text,
      fontSize: block.fontSize,
      color: colors.color,
      bgColor: colors.bgColor,
      fontFamily: block.fontFamily,
      bold: block.bold,
      italic: block.italic,
      angle: block.angle,
    };
    onAddTextEdit(pageId, created);
    setEditingId(created.id);
  };

  if (!active && edits.length === 0) return null;

  return (
    <div
      className={`sheet__textedits${active ? ' sheet__textedits--active' : ''}`}
      role="group"
      aria-label={t('Editable text blocks')}
    >
      {active &&
        blocks.map((block) => {
          const box = viewportBox(view, block.rect);
          if (box.width < 2 || box.height < 2) return null;
          return (
            <div
              key={block.key}
              role="button"
              tabIndex={0}
              className="sheet__textblock"
              style={{
                left: `${box.left}px`,
                top: `${box.top}px`,
                width: `${box.width}px`,
                height: `${box.height}px`,
              }}
              aria-label={block.text}
              onClick={(event) => {
                event.stopPropagation();
                openBlock(block);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.stopPropagation();
                  openBlock(block);
                }
              }}
            />
          );
        })}

      {edits.map((edit) => {
        if (edit.id === editingId) return null;
        const box = viewportBox(view, edit.rect);
        return (
          <div
            key={edit.id}
            role="button"
            tabIndex={0}
            className="sheet__textedit-badge"
            style={{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${Math.max(16, box.width)}px`,
              height: `${Math.max(16, box.height)}px`,
            }}
            aria-label={t('Edit modified text block')}
            onClick={(event) => {
              if (!active) return;
              event.stopPropagation();
              setEditingId(edit.id);
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              setEditingId(edit.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                setEditingId(edit.id);
              }
            }}
          />
        );
      })}

      {editing && (() => {
        const box = viewportBox(view, editing.rect);
        const editorWidth = Math.max(140, box.width + 48);
        const editorHeight = Math.max(32, box.height + 10);
        const toolbarTop = Math.max(4, box.top - 52);

        return (
          <div className="sheet__textedit-wrap" style={{ left: `${box.left}px`, top: `${box.top}px` }}>
            <div
              className="sheet__textedit-bar"
              style={{ top: `${toolbarTop - box.top}px` }}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="btn sheet__textedit-btn"
                aria-label={t('Decrease font size')}
                onClick={() =>
                  onUpdateTextEdit(editing.id, {
                    fontSize: Math.max(6, Math.round((editing.fontSize - 1) * 10) / 10),
                  })
                }
              >
                A-
              </button>
              <button
                type="button"
                className="btn sheet__textedit-btn"
                aria-label={t('Increase font size')}
                onClick={() =>
                  onUpdateTextEdit(editing.id, {
                    fontSize: Math.min(72, Math.round((editing.fontSize + 1) * 10) / 10),
                  })
                }
              >
                A+
              </button>
              <button
                type="button"
                className="btn sheet__textedit-btn"
                aria-label={t('Bold')}
                aria-pressed={editing.bold}
                onClick={() => onUpdateTextEdit(editing.id, { bold: !editing.bold })}
              >
                <strong>B</strong>
              </button>
              <button
                type="button"
                className="btn sheet__textedit-btn"
                aria-label={t('Italic')}
                aria-pressed={editing.italic}
                onClick={() => onUpdateTextEdit(editing.id, { italic: !editing.italic })}
              >
                <em>I</em>
              </button>
              <button
                type="button"
                className="btn sheet__textedit-btn"
                aria-label={t('Reset text edit')}
                onClick={() => {
                  onRemoveTextEdit(editing.id);
                  setEditingId(null);
                }}
              >
                {t('Revert')}
              </button>
              <button
                type="button"
                className="btn btn--primary sheet__textedit-btn"
                aria-label={t('Apply text edit')}
                onClick={() => setEditingId(null)}
              >
                {t('Done')}
              </button>
            </div>

            <textarea
              className="sheet__textedit-input"
              aria-label={t('Inline text editor')}
              autoFocus
              style={{
                width: `${editorWidth}px`,
                minHeight: `${editorHeight}px`,
                fontSize: `${Math.max(9, editing.fontSize * scale)}px`,
                fontFamily: familyStack(editing.fontFamily),
                fontWeight: editing.bold ? 700 : 400,
                fontStyle: editing.italic ? 'italic' : 'normal',
                color: editing.color,
                backgroundColor: editing.bgColor,
              }}
              value={editing.text}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) =>
                onUpdateTextEdit(editing.id, { text: event.target.value })
              }
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setEditingId(null);
                }
              }}
            />
          </div>
        );
      })()}
    </div>
  );
}
