import type { JSX } from 'react';

import {
  BoxShapeIcon,
  HighlightIcon,
  QuickCircleIcon,
  QuickCrossIcon,
  QuickDateIcon,
  QuickDotIcon,
  QuickCheckIcon,
  RedactIcon,
  SlantedTextIcon,
  StampIcon,
  StickyNoteIcon,
  StrikeoutIcon,
  TextTypeIcon,
  UnderlineIcon,
} from './icons';
import type { SavedSignature } from '../core/signatureVault';
import type { BurnKind, MarkupKind, QuickMarkTool } from '../core/types';
import { strokesToSvgPath } from '../core/signatureVault';

function VaultThumb({ item }: { item: SavedSignature }): JSX.Element {
  if (item.imageDataUrl) {
    return <img className="toolbar__vaultimg" src={item.imageDataUrl} alt="" />;
  }
  if (item.svgPath || item.strokes.length > 0) {
    return (
      <svg className="toolbar__vaultsvg" viewBox="0 0 520 180" aria-hidden="true">
        <path
          d={item.svgPath ?? strokesToSvgPath(item.strokes)}
          fill="none"
          stroke={item.inkColor}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return <span className="toolbar__vaulttxt" style={{ color: item.inkColor }}>{item.text || item.name}</span>;
}

function MarkupToolIcon({ kind }: { kind: MarkupKind }): JSX.Element {
  switch (kind) {
    case 'highlight':
      return <HighlightIcon />;
    case 'underline':
      return <UnderlineIcon />;
    case 'strikeout':
      return <StrikeoutIcon />;
    case 'box':
      return <BoxShapeIcon />;
    case 'note':
      return <StickyNoteIcon />;
  }
  return <></>;
}

function BurnToolIcon({ kind }: { kind: BurnKind }): JSX.Element {
  switch (kind) {
    case 'text':
      return <TextTypeIcon />;
    case 'stamp':
      return <StampIcon />;
    case 'watermark':
      return <SlantedTextIcon />;
    case 'redaction':
      return <RedactIcon />;
  }
  return <></>;
}

function QuickMarkIcon({ tool }: { tool: QuickMarkTool }): JSX.Element {
  switch (tool) {
    case 'mark-check':
      return <QuickCheckIcon />;
    case 'mark-cross':
      return <QuickCrossIcon />;
    case 'mark-dot':
      return <QuickDotIcon />;
    case 'mark-circle':
      return <QuickCircleIcon />;
    case 'mark-date':
      return <QuickDateIcon />;
  }
  return <></>;
}

export { VaultThumb, MarkupToolIcon, BurnToolIcon, QuickMarkIcon };
