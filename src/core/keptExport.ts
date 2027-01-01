/**
 * The export settings of a kept record (§2.13).
 *
 * The settings of the export are a part of the record of their own: the
 * numbering, the watermark, the header and the footer and the switch of the
 * flattening. They are read here, apart from the document they belong to, and
 * a value past its cap costs that value and never the record.
 */
import { BATES_POSITIONS, BATES_SCOPES, normalizeBates } from './bates';
import type { BatesConfig } from './bates';
import { normalizeHeaderFooter } from './headerFooter';
import type { HeaderFooterConfig, HeaderFooterSlots } from './headerFooter';
import type { KeptExport } from './keep';
import { normalizeWatermark, WATERMARK_SCOPES } from './watermark';
import type { WatermarkConfig } from './watermark';

import {
  FAIL,
  MAX_TEXT_LENGTH,
  flag,
  freeText,
  keyText,
  number,
  ok,
  oneOf,
  optional,
  read,
} from './keptParse';
import type { Parser } from './keptParse';

// Every text of the settings. The studio itself wrote it, so a reload must
// not lose the record for one text past its cap: it costs the text alone.
const string = freeText(MAX_TEXT_LENGTH);

const parseBates: Parser<BatesConfig> = (value, drop) => {
  const parsed = read(
    value,
    {
      prefix: string,
      start: number,
      digits: number,
      position: oneOf(BATES_POSITIONS),
      footer: string,
      fontSize: number,
      footerSize: number,
      color: keyText,
    },
    drop,
  );
  return parsed ? ok(parsed as BatesConfig) : FAIL;
};

const parseWatermark: Parser<WatermarkConfig> = (value, drop) => {
  const parsed = read(
    value,
    {
      text: string,
      fontSize: number,
      opacity: number,
      angle: number,
      color: keyText,
      scope: oneOf(WATERMARK_SCOPES),
      range: string,
    },
    drop,
  );
  return parsed ? ok(parsed as WatermarkConfig) : FAIL;
};

const parseHeaderFooterSlots: Parser<HeaderFooterSlots> = (value, drop) => {
  const parsed = read(
    value,
    {
      topLeft: string,
      topCenter: string,
      topRight: string,
      bottomLeft: string,
      bottomCenter: string,
      bottomRight: string,
    },
    drop,
  );
  return parsed ? ok(parsed as HeaderFooterSlots) : FAIL;
};

const parseHeaderFooter: Parser<HeaderFooterConfig> = (value, drop) => {
  const parsed = read(
    value,
    {
      enabled: flag,
      slots: parseHeaderFooterSlots,
      fontSize: number,
      color: keyText,
      marginX: number,
      marginY: number,
      pageRange: string,
    },
    drop,
  );
  return parsed ? ok(parsed as HeaderFooterConfig) : FAIL;
};

/**
 * The export settings of the record, read as the studio wrote them.
 *
 * The numbers are of their kind; the panels need them inside their bounds.
 */
export const parseExport: Parser<KeptExport> = (value, drop) => {
  const settings = read(
    value,
    {
      bates: parseBates,
      batesEnabled: flag,
      batesScope: oneOf(BATES_SCOPES),
      flattenForms: flag,
      watermark: parseWatermark,
      watermarkEnabled: flag,
      headerFooter: optional(parseHeaderFooter),
    },
    drop,
  );
  if (!settings) return FAIL;
  return ok({
    bates: normalizeBates(settings.bates),
    batesEnabled: settings.batesEnabled,
    batesScope: settings.batesScope,
    flattenForms: settings.flattenForms,
    watermark: normalizeWatermark(settings.watermark),
    watermarkEnabled: settings.watermarkEnabled,
    ...(settings.headerFooter ? { headerFooter: normalizeHeaderFooter(settings.headerFooter) } : {}),
  });
};
