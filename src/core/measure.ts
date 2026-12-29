/**
 * Calibrated distance measurement domain calculations in PDF user space (Wave P4).
 *
 * 1 PDF point = 1 / 72 inch = 25.4 / 72 mm = 2.54 / 72 cm.
 */
import type { Point } from './types';

export const MEASURE_UNITS = ['pt', 'mm', 'cm', 'in', 'm'] as const;

export type MeasureUnit = (typeof MEASURE_UNITS)[number];

export interface MeasureScalePreset {
  id: string;
  label: string;
  /** World distance per 1 paper unit (or ratio denominator for same-unit scale, e.g. 100 for 1:100). */
  ratio: number;
  unit: MeasureUnit;
}

export const MEASURE_SCALE_PRESETS: readonly MeasureScalePreset[] = [
  { id: '1:1-mm', label: '1:1 (mm)', ratio: 1, unit: 'mm' },
  { id: '1:1-pt', label: '1:1 (pt)', ratio: 1, unit: 'pt' },
  { id: '1:1-in', label: '1:1 (in)', ratio: 1, unit: 'in' },
  { id: '1:50-cm', label: '1:50 (cm)', ratio: 50, unit: 'cm' },
  // 1:100 in metres is 1 cm = 1 m: one preset, so that every option of the
  // selector stands for a scale of its own.
  { id: '1cm=1m', label: '1 cm = 1 m (1:100)', ratio: 100, unit: 'm' },
];

export interface DistanceMeasurement {
  id: string;
  start: Point;
  end: Point;
  unit: MeasureUnit;
  /** Architectural scale factor applied over real paper length (e.g. `100` for `1 cm = 1 m`). */
  scaleRatio: number;
  color: string;
}

const POINTS_PER_INCH = 72;
const MM_PER_INCH = 25.4;

/**
 * Converts a length measured in PDF points into `unit` on paper (`scaleRatio = 1`),
 * then multiplies by `scaleRatio` for architectural / technical drawing scales.
 */
export function convertPointsDistance(
  points: number,
  unit: MeasureUnit,
  scaleRatio = 1,
): number {
  const safeRatio = Number.isFinite(scaleRatio) && scaleRatio > 0 ? scaleRatio : 1;
  const inches = Math.max(0, points) / POINTS_PER_INCH;
  let paper = points;
  switch (unit) {
    case 'pt':
      paper = Math.max(0, points);
      break;
    case 'in':
      paper = inches;
      break;
    case 'mm':
      paper = inches * MM_PER_INCH;
      break;
    case 'cm':
      paper = (inches * MM_PER_INCH) / 10;
      break;
    case 'm':
      paper = (inches * MM_PER_INCH) / 1000;
      break;
  }
  return paper * safeRatio;
}

/**
 * Formats a distance measurement between two PDF user-space points cleanly with unit.
 */
export function formatMeasuredDistance(
  start: Point,
  end: Point,
  unit: MeasureUnit,
  scaleRatio = 1,
): { points: number; value: number; text: string } {
  const points = Math.hypot(end.x - start.x, end.y - start.y);
  const value = convertPointsDistance(points, unit, scaleRatio);
  const decimals = unit === 'pt' ? 1 : unit === 'mm' ? 1 : 2;
  return {
    points,
    value,
    text: `${value.toFixed(decimals)} ${unit}`,
  };
}
