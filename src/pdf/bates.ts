/**
 * The Bates stamp on a page.
 *
 * The stamp is burned ink like every other layer, so it is built as one: the
 * placement rules live in `core/bates`, this module turns them into layers
 * the export can draw.
 */
import { ascent } from '../core/burn';
import { batesLabel, batesPlacement } from '../core/bates';
import type { BatesConfig } from '../core/bates';
import { displayedRectToUser, displayedSize } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { BurnLayer } from '../core/types';
import { widthOfText } from './faces';
import type { BurnFonts } from './faces';
/**
 * The layers of one Bates stamp: the number and, when there is a footer, the
 * line below it.
 *
 * Each part measures itself with the font it will draw with, so a prefix the
 * standard encoding cannot carry takes the width its own font says and the
 * stamp stands where it stood before.
 */
export function batesBurnLayers(
  config: BatesConfig,
  offset: number,
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
): BurnLayer[] {
  const label = batesLabel(config, offset);
  const footer = config.footer.trim();
  const sheet = displayedSize(box, rotation);

  const labelWidth = widthOfText(label, fonts, 'regular', config.fontSize);
  const footerWidth = footer ? widthOfText(footer, fonts, 'regular', config.footerSize) : 0;
  const placement = batesPlacement(config, sheet, labelWidth, footerWidth);

  const layers: BurnLayer[] = [
    textLayer('bates-label', label, placement.label, labelWidth, config.fontSize, box, rotation, config.color),
  ];

  if (footer && placement.footer) {
    layers.push(
      textLayer('bates-footer', footer, placement.footer, footerWidth, config.footerSize, box, rotation, config.color),
    );
  }

  return layers;
}

/**
 * A text layer that stands on the given baseline.
 *
 * The baseline is given in displayed space, the layer lives in user space —
 * the stamp keeps its place when the page is turned.
 */
function textLayer(
  id: string,
  text: string,
  anchor: { x: number; y: number },
  width: number,
  fontSize: number,
  box: PageBox,
  rotation: number,
  color: string,
): BurnLayer {
  const displayed = {
    x: anchor.x,
    y: anchor.y + ascent(fontSize) - fontSize,
    width,
    height: fontSize,
  };

  return {
    id,
    kind: 'text',
    pageId: '',
    rect: displayedRectToUser(box, rotation, displayed),
    text,
    color,
    fontSize,
    opacity: 1,
    angle: rotation,
    strokes: [],
    author: 'Bates',
  };
}
