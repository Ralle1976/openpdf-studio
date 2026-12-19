import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { StrokePoint } from '../core/signatureVault';
import type { Point } from '../core/types';
import { useWords } from './locale';
import { paintSmoothStrokes } from './signatureImageClean';
import { fillWords } from './words';

export interface SignaturePadProps {
  /** The strokes of the signature, normalized to 0..1 inside the pad box. */
  strokes: Point[][];
  /** Reports every change, with the strokes normalized to 0..1. */
  onChange: (strokes: Point[][]) => void;
  /** Width of the pad in CSS pixels. Default 520. */
  width?: number;
  /** Height of the pad in CSS pixels. Default 180. */
  height?: number;
  /** Optional `#rrggbb` ink colour override; defaults to `--sigpad-ink`. */
  inkColor?: string;
  /** Optional base pen thickness in CSS pixels. Default 2.2. */
  strokeWidth?: number;
}

/** The device pixel ratio is capped, a 4K screen must not cost four times the memory. */
const MAX_DPR = 2;

/** The width of the pen line in CSS pixels. */
const INK_WIDTH = 2.2;

/** Pins a value into the unit square. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * The pointer position inside the pad, normalized to the unit square,
 * carrying optional pointer pressure and timestamp for smooth Bézier ink.
 */
function localPoint(event: React.PointerEvent<HTMLCanvasElement>): StrokePoint {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp01((event.clientX - rect.left) / (rect.width || 1)),
    y: clamp01((event.clientY - rect.top) / (rect.height || 1)),
    ...(typeof event.pressure === 'number' && event.pressure > 0 ? { pressure: event.pressure } : {}),
    t: event.timeStamp || Date.now(),
  };
}

/**
 * A pad that captures a drawn signature with smooth quadratic Bézier curves.
 *
 * The strokes belong to the parent: the pad only reports them, so a signature
 * can be reopened, edited and burned into the PDF without a second source of
 * truth. Clearing the pad belongs to the dialog around it, not in here.
 */
export function SignaturePad({
  strokes,
  onChange,
  width = 520,
  height = 180,
  inkColor,
  strokeWidth = INK_WIDTH,
}: SignaturePadProps) {
  const t = useWords();
  const canvas = useRef<HTMLCanvasElement>(null);
  /**
   * The stroke in progress lives in a ref: pointer events arrive faster than
   * React re-renders, and a handler must never read a half drawn stroke.
   */
  const drawing = useRef<StrokePoint[] | null>(null);
  const richStrokes = useRef<WeakMap<Point[], StrokePoint[]>>(new WeakMap());

  // The stylesheet narrows the sheet where the dialog is narrower than the
  // pad. The paint follows the width the canvas got, or a stroke would be
  // drawn for a sheet that is not there.
  const [padWidth, setPadWidth] = useState(width);
  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const measure = () => {
      const rendered = node.getBoundingClientRect().width;
      // Not laid out yet means nothing to measure; the sheet keeps its width.
      if (rendered > 0) setPadWidth(rendered);
    };
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const resolveList = (): StrokePoint[][] => {
    const resolved = strokes.map((stroke) => richStrokes.current.get(stroke) ?? stroke);
    return drawing.current ? [...resolved, drawing.current] : resolved;
  };

  const repaint = () => {
    const node = canvas.current;
    if (!node) return;
    const context = node.getContext('2d');
    if (!context) return;

    paintSmoothStrokes(context, resolveList(), padWidth, height, strokeWidth);
  };

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const context = node.getContext('2d');
    if (!context) return;

    const ratio = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    node.width = Math.round(padWidth * ratio);
    node.height = Math.round(height * ratio);
    // Resizing the canvas resets the context, so the scale is set again.
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // The stylesheet owns the colour of the ink unless overridden by a swatch.
    const style = getComputedStyle(node);
    context.strokeStyle = inkColor || style.getPropertyValue('--sigpad-ink').trim() || style.color;

    paintSmoothStrokes(context, resolveList(), padWidth, height, strokeWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, padWidth, height, inkColor, strokeWidth]);

  const finish = () => {
    const current = drawing.current;
    drawing.current = null;
    if (!current || current.length === 0) return;
    const plain: Point[] = current.map(({ x, y }) => ({ x, y }));
    richStrokes.current.set(plain, current);
    onChange([...strokes, plain]);
  };

  return (
    <div className="sigpad">
      <canvas
        ref={canvas}
        className="sigpad__canvas"
        role="img"
        aria-label={t('Signature pad')}
        style={{ width, height }}
        onPointerDown={(event) => {
          // The capture keeps the stroke alive when the pointer leaves the pad.
          if (typeof event.currentTarget.setPointerCapture === 'function') {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          drawing.current = [localPoint(event)];
          repaint();
        }}
        onPointerMove={(event) => {
          const current = drawing.current;
          if (!current) return;
          drawing.current = [...current, localPoint(event)];
          repaint();
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      />

      <span className="sigpad__status" aria-live="polite">
        {fillWords(t, strokes.length === 1 ? '{n} stroke' : '{n} strokes', { n: strokes.length })}
      </span>
    </div>
  );
}
