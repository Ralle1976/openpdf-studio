import type { PageViewport } from 'pdfjs-dist';

import { burnLines, lineHeight } from '../core/burn';
import { rectToQuad } from '../core/markup';
import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { PageEntry, Rect, TextEdit } from '../core/types';
import type { TypedValue } from '../core/typedValue';
import { BurnShape } from './BurnShape';
import { DrawMeasureOverlay } from './DrawMeasureOverlay';
import type { ActiveDrawPreview } from './DrawMeasureOverlay';
import { FieldShape } from './FieldShape';
import { MarkupShape } from './MarkupShape';
import { familyStack } from './measure';
import { TypedFieldShape } from './TypedFieldShape';
import { corners, displayedPolygon, toViewport, userPolygon } from './overlayGeometry';

interface PageOverlayProps {
  entry: PageEntry;
  box: PageBox;
  rotation: number;
  viewport: PageViewport | null;
  /** The size of the page in CSS pixels. */
  width: number;
  height: number;
  /** The zoom factor, 1 = 100 %. */
  scale: number;
  /** The rectangles of the search hits on this page. */
  hits: readonly Rect[];
  /** The id of the layer that is selected in the inspector. */
  selectedBurnId: string | null;
  /** The part of the page the written file keeps; null keeps the whole sheet. */
  crop?: Rect;
  /** The values the user typed into the fields of the source on this page. */
  typed: readonly TypedValue[];
  /** Live in-progress drawing or distance measurement preview. */
  drawPreview?: ActiveDrawPreview | null;
}

/**
 * Everything that lies on top of a page: the annotations, the burned ink and
 * the hits of the search.
 *
 * The overlay works in the space of the viewport, so a layer that is stored in
 * user space is converted once per corner.
 */
export function PageOverlay({
  entry,
  box,
  rotation,
  viewport,
  width,
  height,
  scale,
  hits,
  selectedBurnId,
  crop,
  typed,
  drawPreview = null,
}: PageOverlayProps) {
  return (
    <svg
      className="sheet__overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {hits.map((hit, index) => (
        <polygon key={`hit-${index}`} className="mark mark--hit" points={userPolygon(viewport, hit)} />
      ))}

      {crop && <CropVeil crop={crop} viewport={viewport} width={width} height={height} />}

      {entry.markups.map((markup) =>
        (markup.quads.length > 0 ? markup.quads : [rectToQuad(markup.rect)]).map((quad, index) => (
          <MarkupShape key={`${markup.id}-${index}`} markup={markup} quad={quad} viewport={viewport} />
        )),
      )}

      {(entry.textEdits ?? []).map((edit) => (
        <TextEditShape
          key={edit.id}
          edit={edit}
          box={box}
          rotation={rotation}
          scale={scale}
          viewport={viewport}
        />
      ))}

      {entry.burns.map((layer) => (
        <BurnShape
          key={layer.id}
          layer={layer}
          box={box}
          rotation={rotation}
          scale={scale}
          selected={layer.id === selectedBurnId}
          viewport={viewport}
        />
      ))}

      {(entry.fields ?? []).map((field) => (
        <FieldShape key={field.id} field={field} box={box} rotation={rotation} viewport={viewport} />
      ))}

      {typed.map((value, index) => (
        <TypedFieldShape
          key={`${value.field.name}-${index}`}
          field={value.field}
          widget={value.widget}
          value={value.value}
          viewport={viewport}
        />
      ))}

      <DrawMeasureOverlay
        drawings={entry.drawings}
        measurements={entry.measurements}
        viewport={viewport}
        scale={scale}
        preview={drawPreview}
      />
    </svg>
  );
}

function TextEditShape({
  edit,
  box,
  rotation,
  scale,
  viewport,
}: {
  edit: TextEdit;
  box: PageBox;
  rotation: number;
  scale: number;
  viewport: PageViewport | null;
}) {
  const lines = burnLines(edit.text);
  const drawn = toViewport(viewport, edit.anchor);
  const step = lineHeight(edit.fontSize) * scale;
  const canonicalAngle = edit.angle - rotation;

  return (
    <g className="textedit__layer">
      <polygon
        className="textedit__cover"
        fill={edit.bgColor}
        points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, edit.rect))}
      />
      <g transform={`rotate(${-canonicalAngle} ${drawn.x.toFixed(2)} ${drawn.y.toFixed(2)})`}>
        {lines.map((line, index) => (
          <text
            key={index}
            className="burn__text"
            style={{
              fontFamily: familyStack(edit.fontFamily),
              fontWeight: edit.bold ? 700 : 400,
              fontStyle: edit.italic ? 'italic' : 'normal',
            }}
            x={drawn.x}
            y={drawn.y + index * step}
            fontSize={edit.fontSize * scale}
            fill={edit.color}
          >
            {line}
          </text>
        ))}
      </g>
    </g>
  );
}

/**
 * The part of the sheet a crop takes out of the written file.
 *
 * The veil is drawn in the space of the viewport, so a turned page shows the
 * same edges a reader will see. The frame names the box the file keeps.
 */
function CropVeil({
  crop,
  viewport,
  width,
  height,
}: {
  crop: Rect;
  viewport: PageViewport | null;
  width: number;
  height: number;
}) {
  const seen = corners(crop).map((corner) => toViewport(viewport, corner));
  const xs = seen.map((point) => point.x);
  const ys = seen.map((point) => point.y);
  const within = (value: number, end: number) => Math.max(0, Math.min(end, value));
  const left = within(Math.min(...xs), width);
  const right = within(Math.max(...xs), width);
  const top = within(Math.min(...ys), height);
  const bottom = within(Math.max(...ys), height);

  return (
    <g className="crop">
      <rect className="crop-veil" x={0} y={0} width={width} height={top} />
      <rect className="crop-veil" x={0} y={bottom} width={width} height={Math.max(0, height - bottom)} />
      <rect className="crop-veil" x={0} y={top} width={left} height={Math.max(0, bottom - top)} />
      <rect
        className="crop-veil"
        x={right}
        y={top}
        width={Math.max(0, width - right)}
        height={Math.max(0, bottom - top)}
      />
      <rect
        className="crop-frame"
        x={left}
        y={top}
        width={Math.max(0, right - left)}
        height={Math.max(0, bottom - top)}
      />
    </g>
  );
}
