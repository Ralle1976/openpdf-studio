import { useState } from 'react';
import type { PageViewport } from 'pdfjs-dist';

import {
  isInteractiveBurn,
  nudgeBurnLayer,
  resizeBurnLayer,
  translateBurnLayer,
} from '../core/burnTransform';
import type { ResizeHandle } from '../core/burnTransform';
import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { BurnLayer, Point } from '../core/types';
import { useWords } from './locale';
import { viewportBox } from './overlayGeometry';
import { fillWords } from './words';

export interface PageBurnEditLayerProps {
  burns: readonly BurnLayer[];
  box: PageBox;
  rotation: number;
  viewport: PageViewport | null;
  scale: number;
  disabled?: boolean;
  selectedBurnId: string | null;
  onSelectBurn: (id: string | null) => void;
  onUpdateBurn: (id: string, patch: Partial<BurnLayer>) => void;
  onRemoveBurn: (id: string) => void;
}

interface ActiveDrag {
  id: string;
  mode: 'move' | ResizeHandle;
  startScreen: Point;
  currentScreen: Point;
  origin: BurnLayer;
}

const HANDLES: readonly { id: ResizeHandle; labelKey: string }[] = [
  { id: 'nw', labelKey: 'Resize top-left corner' },
  { id: 'ne', labelKey: 'Resize top-right corner' },
  { id: 'sw', labelKey: 'Resize bottom-left corner' },
  { id: 'se', labelKey: 'Resize bottom-right corner' },
];

function labelForLayer(layer: BurnLayer, t: (key: string) => string): string {
  if (layer.kind === 'signature') {
    if (layer.quickMark) return t('Placed mark');
    return layer.text.trim() ? fillWords(t, 'Signature {name}', { name: layer.text.trim() }) : t('Placed signature');
  }
  if (layer.kind === 'stamp') {
    return layer.text.trim() ? fillWords(t, 'Stamp {label}', { label: layer.text.trim() }) : t('Stamp');
  }
  return layer.text.trim() ? fillWords(t, 'Text {name}', { name: layer.text.trim() }) : t('Text');
}

/**
 * Interactive selection, move, corner-resize, keyboard-nudge, and delete
 * overlay for placed Fill & Sign signatures, quick marks, stamps, and text.
 */
export function PageBurnEditLayer({
  burns,
  box,
  rotation,
  viewport,
  scale,
  disabled = false,
  selectedBurnId,
  onSelectBurn,
  onUpdateBurn,
  onRemoveBurn,
}: PageBurnEditLayerProps) {
  const t = useWords();
  const [drag, setDrag] = useState<ActiveDrag | null>(null);

  const interactive = burns.filter(isInteractiveBurn);
  if (!viewport || interactive.length === 0) return null;

  const safeScale = scale > 0 ? scale : 1;

  const previewOf = (layer: BurnLayer): BurnLayer => {
    if (!drag || drag.id !== layer.id) return layer;
    const dxDisp = (drag.currentScreen.x - drag.startScreen.x) / safeScale;
    const dyDisp = -(drag.currentScreen.y - drag.startScreen.y) / safeScale;
    if (drag.mode === 'move') {
      const originUser = displayedToUser(box, rotation, { x: 0, y: 0 });
      const shiftedUser = displayedToUser(box, rotation, { x: dxDisp, y: dyDisp });
      return translateBurnLayer(
        drag.origin,
        { x: shiftedUser.x - originUser.x, y: shiftedUser.y - originUser.y },
        box,
      );
    }
    return resizeBurnLayer(drag.origin, drag.mode, { x: dxDisp, y: dyDisp }, box, rotation);
  };

  const commitDrag = () => {
    if (!drag) return;
    const movedPx = Math.hypot(
      drag.currentScreen.x - drag.startScreen.x,
      drag.currentScreen.y - drag.startScreen.y,
    );
    const next = previewOf(drag.origin);
    setDrag(null);
    if (movedPx < 2) return;
    onUpdateBurn(drag.origin.id, {
      rect: next.rect,
      strokes: next.strokes,
      fontSize: next.fontSize,
    });
  };

  return (
    <div
      className={`sheet__burnedits${disabled ? ' sheet__burnedits--disabled' : ''}`}
      role="group"
      aria-label={t('Placed marks and signatures')}
    >
      {interactive.map((layer) => {
        const current = previewOf(layer);
        const screenBox = viewportBox(viewport, current.rect);
        const selected = layer.id === selectedBurnId;

        return (
          <div
            key={layer.id}
            role="button"
            tabIndex={disabled ? -1 : 0}
            className={`sheet__burnbox${selected ? ' sheet__burnbox--selected' : ''}`}
            data-burn-id={layer.id}
            aria-label={labelForLayer(layer, t)}
            aria-pressed={selected}
            style={{
              left: `${screenBox.left}px`,
              top: `${screenBox.top}px`,
              width: `${Math.max(12, screenBox.width)}px`,
              height: `${Math.max(12, screenBox.height)}px`,
            }}
            onPointerDown={(event) => {
              if (disabled) return;
              event.stopPropagation();
              onSelectBurn(layer.id);
              if (typeof event.currentTarget.setPointerCapture === 'function') {
                event.currentTarget.setPointerCapture(event.pointerId);
              }
              const pt = { x: event.clientX, y: event.clientY };
              setDrag({
                id: layer.id,
                mode: 'move',
                startScreen: pt,
                currentScreen: pt,
                origin: layer,
              });
            }}
            onPointerMove={(event) => {
              if (!drag || drag.id !== layer.id || drag.mode !== 'move') return;
              event.stopPropagation();
              setDrag({ ...drag, currentScreen: { x: event.clientX, y: event.clientY } });
            }}
            onPointerUp={(event) => {
              if (!drag || drag.id !== layer.id || drag.mode !== 'move') return;
              event.stopPropagation();
              commitDrag();
            }}
            onPointerCancel={() => {
              if (drag?.id === layer.id) setDrag(null);
            }}
            onKeyDown={(event) => {
              if (disabled) return;
              if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault();
                event.stopPropagation();
                onRemoveBurn(layer.id);
                onSelectBurn(null);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onSelectBurn(null);
                return;
              }
              const step = event.shiftKey ? 10 : 2;
              const dir =
                event.key === 'ArrowLeft'
                  ? 'left'
                  : event.key === 'ArrowRight'
                    ? 'right'
                    : event.key === 'ArrowUp'
                      ? 'up'
                      : event.key === 'ArrowDown'
                        ? 'down'
                        : null;
              if (dir) {
                event.preventDefault();
                event.stopPropagation();
                const moved = nudgeBurnLayer(layer, dir, step, box, rotation);
                onUpdateBurn(layer.id, { rect: moved.rect, strokes: moved.strokes });
              }
            }}
          >
            {selected && !disabled && (
              <>
                {HANDLES.map((handle) => (
                  <button
                    key={handle.id}
                    type="button"
                    className={`sheet__burnhandle sheet__burnhandle--${handle.id}`}
                    aria-label={t(handle.labelKey)}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      if (typeof event.currentTarget.setPointerCapture === 'function') {
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }
                      const pt = { x: event.clientX, y: event.clientY };
                      setDrag({
                        id: layer.id,
                        mode: handle.id,
                        startScreen: pt,
                        currentScreen: pt,
                        origin: layer,
                      });
                    }}
                    onPointerMove={(event) => {
                      if (!drag || drag.id !== layer.id || drag.mode !== handle.id) return;
                      event.stopPropagation();
                      setDrag({ ...drag, currentScreen: { x: event.clientX, y: event.clientY } });
                    }}
                    onPointerUp={(event) => {
                      if (!drag || drag.id !== layer.id || drag.mode !== handle.id) return;
                      event.stopPropagation();
                      commitDrag();
                    }}
                    onPointerCancel={() => {
                      if (drag?.id === layer.id) setDrag(null);
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="btn btn--danger sheet__burndelete"
                  aria-label={t('Delete selected mark')}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveBurn(layer.id);
                    onSelectBurn(null);
                  }}
                >
                  ×
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
