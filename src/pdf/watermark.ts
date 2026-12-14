/**
 * The watermark of an export.
 *
 * The mark is burned ink like every other layer, so it is built as one: the
 * rules live in `core/watermark`, this module turns them into the layers the
 * export can draw.
 */
import type { PageBox } from '../core/frame';
import type { BurnLayer } from '../core/types';
import type { WatermarkConfig } from '../core/watermark';

/**
 * The layers of the watermark on one page.
 *
 * The text runs across the whole sheet, so the layer covers the crop box of
 * the page. The angle is the one the reader sees: the page may be turned, and
 * the ink turns with it.
 */
export function watermarkBurnLayers(
  config: WatermarkConfig,
  box: PageBox,
  rotation: number,
): BurnLayer[] {
  if (config.text.trim().length === 0) return [];

  return [
    {
      id: 'watermark',
      kind: 'watermark',
      pageId: '',
      rect: { x: box.x, y: box.y, width: box.width, height: box.height },
      text: config.text,
      color: config.color,
      fontSize: config.fontSize,
      opacity: config.opacity,
      angle: config.angle + rotation,
      strokes: [],
      author: 'Watermark',
    },
  ];
}
