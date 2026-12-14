import type { PageViewport } from 'pdfjs-dist';

import { radioBoxes } from '../core/acroform';
import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { PlacedField } from '../core/types';
import { displayedPolygon } from './overlayGeometry';

interface FieldShapeProps {
  field: PlacedField;
  box: PageBox;
  rotation: number;
  viewport: PageViewport | null;
}

/**
 * One field of the form the workbench authored on the page.
 *
 * It is drawn the way the export writes it: a radio group lays its options
 * inside the rectangle from the top down, a signature field is the rectangle
 * itself, framed with a dashed border.
 */
export function FieldShape({ field, box, rotation, viewport }: FieldShapeProps) {
  if (field.kind === 'radio') {
    const boxes = radioBoxes(field.rect, Math.max(field.options.length, 2));
    return (
      <g className="field field--radio">
        {boxes.map((place, index) => (
          <polygon
            key={field.options[index] ?? index}
            className="field__box"
            points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, place))}
          />
        ))}
      </g>
    );
  }

  if (field.kind === 'text') {
    return (
      <polygon
        className="field field--text"
        points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, field.rect))}
      />
    );
  }

  if (field.kind === 'checkbox') {
    const poly = displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, field.rect));
    return (
      <g className="field field--checkbox">
        <polygon className="field__box" points={poly} />
      </g>
    );
  }

  if (field.kind === 'dropdown') {
    return (
      <polygon
        className="field field--dropdown"
        points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, field.rect))}
      />
    );
  }

  return (
    <polygon
      className="field field--signature"
      points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, field.rect))}
    />
  );
}
