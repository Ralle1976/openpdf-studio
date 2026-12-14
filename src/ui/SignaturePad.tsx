import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Point } from '../core/types';
import { useWords } from './locale';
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
}

/** The device pixel ratio is capped, a 4K screen must not cost four times the memory. */
const MAX_DPR = 2;

/** The width of the pen line in CSS pixels. */
const INK_WIDTH = 2;

/** Pins a value into the unit square. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * The pointer position inside the pad, normalized to the unit square.
 *
 * A pointer that leaves the pad is pinned to the border, so a stroke stays on
 * the paper instead of running off with the finger.
 */
function localPoint(event: React.PointerEvent<HTMLCanvasElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp01((event.clientX - rect.left) / (rect.width || 1)),
    y: clamp01((event.clientY - rect.top) / (rect.height || 1)),
  };
}

/**
 * Paints the strokes onto the canvas.
 *
 * The points are normalized, so the same signature survives every pad size.
 */
function paint(
  context: CanvasRenderingContext2D,
  strokes: readonly (readonly Point[])[],
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height);
  context.lineWidth = INK_WIDTH;
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (const stroke of strokes) {
    const first = stroke[0];
    if (!first) continue;

    context.beginPath();
    context.moveTo(first.x * width, first.y * height);
    for (let index = 1; index < stroke.length; index += 1) {
      const point = stroke[index];
      if (!point) continue;
      context.lineTo(point.x * width, point.y * height);
    }
    // A stroke of a single point is a dot, the round cap draws it as one.
    if (stroke.length === 1) context.lineTo(first.x * width, first.y * height);
    context.stroke();
  }
}

/**
 * A pad that captures a drawn signature.
 *
 * The strokes belong to the parent: the pad only reports them, so a signature
 * can be reopened, edited and burned into the PDF without a second source of
 * truth. Clearing the pad belongs to the dialog around it, not in here.
 */
export function SignaturePad({ strokes, onChange, width = 520, height = 180 }: SignaturePadProps) {
  const t = useWords();
  const canvas = useRef<HTMLCanvasElement>(null);
  /**
   * The stroke in progress lives in a ref: pointer events arrive faster than
   * React re-renders, and a handler must never read a half drawn stroke.
   */
  const drawing = useRef<Point[] | null>(null);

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

  const repaint = () => {
    const node = canvas.current;
    if (!node) return;
    const context = node.getContext('2d');
    if (!context) return;

    const current = drawing.current;
    paint(context, current ? [...strokes, current] : strokes, padWidth, height);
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
    // The stylesheet owns the colour of the ink, the canvas only draws it.
    const style = getComputedStyle(node);
    context.strokeStyle = style.getPropertyValue('--sigpad-ink').trim() || style.color;

    const current = drawing.current;
    paint(context, current ? [...strokes, current] : strokes, padWidth, height);
  }, [strokes, padWidth, height]);

  const finish = () => {
    const current = drawing.current;
    drawing.current = null;
    if (!current || current.length === 0) return;
    onChange([...strokes, current]);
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
          event.currentTarget.setPointerCapture(event.pointerId);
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
