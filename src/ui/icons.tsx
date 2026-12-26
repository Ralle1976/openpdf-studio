import type { JSX, ReactNode } from 'react';

interface IconProps {
  className?: string;
  children: ReactNode;
}

function Svg({ className = 'icon', children }: IconProps): JSX.Element {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      {children}
    </svg>
  );
}

export function FolderOpenIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-7.5Z" />
      <path d="M2 7h12" />
    </Svg>
  );
}

export function ExportSaveIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M8 2.5v7.5" />
      <path d="M5 7l3 3 3-3" />
      <path d="M2.5 11.5v1.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1.5" />
    </Svg>
  );
}

export function PrintIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 5.5V2.5h7v3" />
      <rect x="2.5" y="5.5" width="11" height="5.5" rx="1" />
      <path d="M4.5 9.5h7v4h-7z" />
    </Svg>
  );
}

export function UndoIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 5.5H10a3.5 3.5 0 1 1 0 7H6.5" />
      <path d="M6.5 3 3.5 5.5 6.5 8" />
    </Svg>
  );
}

export function RedoIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M11.5 5.5H6a3.5 3.5 0 1 0 0 7h3.5" />
      <path d="M9.5 3l3 2.5-3 2.5" />
    </Svg>
  );
}

export function ShortcutsIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.2" />
      <path d="M4 6.5h1.5M7.25 6.5h1.5M10.5 6.5H12M4.5 9.5h7" />
    </Svg>
  );
}

export function SidebarLeftIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="2.5" width="12" height="11" rx="1.2" />
      <path d="M6 2.5v11" />
    </Svg>
  );
}

export function SidebarRightIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="2.5" width="12" height="11" rx="1.2" />
      <path d="M10 2.5v11" />
    </Svg>
  );
}

export function CursorHandIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4 2.5l8 5.2-3.4.9 1.9 4-1.6.8-1.9-4-2.5 2.4V2.5Z" />
    </Svg>
  );
}

export function ChevronUpIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 9.5 8 6l3.5 3.5" />
    </Svg>
  );
}

export function ChevronDownIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 6.5 8 10l3.5-3.5" />
    </Svg>
  );
}

export function ZoomOutIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M5 7h4M10.5 10.5 14 14" />
    </Svg>
  );
}

export function ZoomInIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M5 7h4M7 5v4M10.5 10.5 14 14" />
    </Svg>
  );
}

export function FitWidthIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <path d="M4.5 8h7M6 6.2 4.2 8 6 9.8M10 6.2 11.8 8 10 9.8" />
    </Svg>
  );
}

export function FitPageIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="3.5" y="2" width="9" height="12" rx="1" />
      <path d="M5.5 5h5M5.5 8h5M5.5 11h3" />
    </Svg>
  );
}

export function TwoPagesIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="1.5" y="3" width="5.5" height="10" rx="1" />
      <rect x="9" y="3" width="5.5" height="10" rx="1" />
      <path d="M3 6h2.5M3 9h2.5M10.5 6H13M10.5 9H13" />
    </Svg>
  );
}

export function CoverPageIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="3.5" y="2" width="9" height="12" rx="1" />
      <path d="M6.5 2v12" />
      <path d="M8.5 5.5H11M8.5 8.5h2" />
    </Svg>
  );
}

export function SearchIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5 14 14" />
    </Svg>
  );
}

export function SplitIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 3.5h4.5v9H2.5zM9 3.5h4.5v9H9z" />
      <path d="M8 1.5v13" strokeDasharray="2 2" />
    </Svg>
  );
}

export function ExtractIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 2.5h6.5l2.5 2.5v8.5H3z" />
      <path d="M8 8h5.5M11.5 6l2 2-2 2" />
    </Svg>
  );
}

export function MergeIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 3h4v4H3zM9 3h4v4H9z" />
      <path d="M5 7v2.5h6V7M8 9.5V13.5M6 11.5l2 2 2-2" />
    </Svg>
  );
}

export function HighlightIcon(): JSX.Element {
  return (
    <Svg>
      <path d="m9.5 2.5 4 4-6.2 6.2H3.5V9L9.5 2.5Z" />
      <path d="M2.5 14h11" />
    </Svg>
  );
}

export function UnderlineIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 3v4.5a3.5 3.5 0 0 0 7 0V3" />
      <path d="M3 13.5h10" />
    </Svg>
  );
}

export function StrikeoutIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 8h11" />
      <path d="M10.8 4.6c-.4-1-1.5-1.6-2.8-1.6-1.6 0-2.8.8-2.8 2 0 1 .7 1.6 2.1 2M5.2 11.4c.4 1 1.5 1.6 2.8 1.6 1.7 0 2.9-.8 2.9-2.1" />
    </Svg>
  );
}

export function BoxShapeIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="3" width="11" height="10" rx="1" />
    </Svg>
  );
}

export function StickyNoteIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 2.5h10v8l-3 3H3z" />
      <path d="M10 13.5v-3h3" />
      <path d="M5.5 6h5M5.5 8.5h3.5" />
    </Svg>
  );
}

export function TextTypeIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 3.5h10M8 3.5v9.5M6 13h4" />
    </Svg>
  );
}

export function StampIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M6.5 7.5V5a1.5 1.5 0 1 1 3 0v2.5" />
      <path d="M3 10.5h10v2.5H3zM4.5 10.5 6 7.5h4l1.5 3" />
    </Svg>
  );
}

export function SlantedTextIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 12 12 3M6.5 3.5h6v6" />
    </Svg>
  );
}

export function RedactIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="4" width="11" height="8" rx="1" fill="currentColor" fillOpacity="0.25" />
      <path d="M3 12 13 4" />
    </Svg>
  );
}

export function SignaturePenIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 12.5c1.5-2.5 2.5-3 3.5-1 .8 1.6 1.8 1 2.8-.8.6-1 1.3-.8 2 .4.5.8 1.2.9 2.7.2" />
      <path d="M9.5 3 13 6.5l-4.5 4.5H5V7.5L9.5 3Z" />
    </Svg>
  );
}

export function RadioFieldIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="8" cy="8" r="5" />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </Svg>
  );
}

export function SigFieldIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="4" width="12" height="8" rx="1" strokeDasharray="2.5 2" />
      <path d="M4.5 9.5c1-1.5 2-1.5 2.5 0 .4.9 1.2.7 1.8-.3L11.5 9.5" />
    </Svg>
  );
}

export function CropIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M5 2v9h9M2 5h9v9" />
    </Svg>
  );
}

export function WatermarkIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="2" width="11" height="12" rx="1" />
      <path d="M4.5 10.5 6 5.5 8 9l2-3.5 1.5 5" />
    </Svg>
  );
}

export function BatesIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="3.5" width="12" height="9" rx="1" />
      <path d="M4.5 8h2M8 6.5v3M10 6.5h1.5v3H10z" />
    </Svg>
  );
}

export function ShieldLocalIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M8 2 3 4v3.8c0 3.2 2.1 5.3 5 6.2 2.9-.9 5-3 5-6.2V4L8 2Z" />
      <path d="M6 8l1.5 1.5L10.5 6.5" />
    </Svg>
  );
}

export function ThumbnailsTabIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="2.5" width="4.5" height="5" rx="0.8" />
      <rect x="9" y="2.5" width="4.5" height="5" rx="0.8" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.8" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="0.8" />
    </Svg>
  );
}

export function BookmarksTabIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4.5 2.5h7v11L8 11l-3.5 2.5v-11Z" />
    </Svg>
  );
}

export function InfoTabIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 7.5v3.5M8 5v.5" />
    </Svg>
  );
}

export function SampleDocIcon(): JSX.Element {
  return (
    <Svg className="icon icon--lg">
      <path d="M4 2h5.5L13 5.5V14H4z" />
      <path d="M9.5 2v3.5H13" />
      <path d="M6 8h5M6 10.5h3.5" />
    </Svg>
  );
}

export function BlankDocIcon(): JSX.Element {
  return (
    <Svg className="icon icon--lg">
      <path d="M4 2h5.5L13 5.5V14H4z" />
      <path d="M9.5 2v3.5H13" />
      <path d="M8 7.5v3M6.5 9h3" />
    </Svg>
  );
}

export function ImagesDocIcon(): JSX.Element {
  return (
    <Svg className="icon icon--lg">
      <rect x="2.5" y="3" width="11" height="10" rx="1" />
      <circle cx="5.8" cy="6.2" r="1" />
      <path d="m3.5 11.5 3-3 2 2 2-2.2 2 3.2" />
    </Svg>
  );
}

export function DropPdfIcon(): JSX.Element {
  return (
    <Svg className="icon icon--xl">
      <path d="M4.5 2h5L13 5.5V14H4.5z" />
      <path d="M9.5 2v3.5H13" />
      <path d="M8.75 11.5v-4M6.75 9.2 8.75 7.2l2 2" />
    </Svg>
  );
}

export function ClearTrashIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" />
    </Svg>
  );
}

export function RibbonToolsIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
      <circle cx="5.5" cy="4.5" r="1.2" />
      <circle cx="10.5" cy="8" r="1.2" />
      <circle cx="6.5" cy="11.5" r="1.2" />
    </Svg>
  );
}

export function EditTextIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 4h7M2.5 7.5h5M2.5 11h4" />
      <path d="M9.5 11.5 13 8l1.3 1.3-3.5 3.5-1.7.4.4-1.7Z" />
    </Svg>
  );
}

export function TextFieldIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="4" width="12" height="8" rx="1.2" />
      <path d="M4.5 6.5v3M8 6.5v3M6.5 6.5h3" />
    </Svg>
  );
}

export function CheckboxFieldIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="3" y="3" width="10" height="10" rx="1.4" />
      <path d="M5.5 8.2 7.2 10l3.5-3.8" />
    </Svg>
  );
}

export function DropdownFieldIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="4" width="12" height="8" rx="1.2" />
      <path d="m10 7 1.5 2L13 7" />
      <path d="M4.5 8h3.5" />
    </Svg>
  );
}

export function CompareIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="3" width="5.2" height="10" rx="0.8" />
      <rect x="8.8" y="3" width="5.2" height="10" rx="0.8" />
      <path d="M3.5 6.5h2.2M3.5 9h2.2M10.3 6.5h2.2M10.3 9h2.2" />
    </Svg>
  );
}

export function OcrIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 5.5V3h2.5M10.5 3H13v2.5M13 10.5V13h-2.5M5.5 13H3v-2.5" />
      <path d="M5.5 6h5M8 6v4.5" />
    </Svg>
  );
}

export function TemplatesIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="2.5" width="4.8" height="4.8" rx="0.8" />
      <rect x="8.7" y="2.5" width="4.8" height="4.8" rx="0.8" />
      <rect x="2.5" y="8.7" width="4.8" height="4.8" rx="0.8" />
      <path d="M8.7 11.1h4.8M11.1 8.7v4.8" />
    </Svg>
  );
}

export function InitialsIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="3" width="12" height="10" rx="1.2" />
      <path d="M4.8 10.5V5.5h2.2M10.5 5.5l-1.5 5m0-5 1.5 5" />
    </Svg>
  );
}

export function QuickCheckIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 8.5 6.5 12 13 4.5" />
    </Svg>
  );
}

export function QuickCrossIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5" />
    </Svg>
  );
}

export function QuickDotIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="8" cy="8" r="3.2" fill="currentColor" />
    </Svg>
  );
}

export function QuickCircleIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="8" cy="8" r="5" />
    </Svg>
  );
}

export function QuickDateIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="3.5" width="11" height="10" rx="1" />
      <path d="M5.5 2v2.5M10.5 2v2.5M2.5 6.8h11M5.5 9.5h2.5" />
    </Svg>
  );
}

export function DrawLineIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 13 13 3" />
      <circle cx="3.5" cy="12.5" r="1.2" fill="currentColor" />
      <circle cx="12.5" cy="3.5" r="1.2" fill="currentColor" />
    </Svg>
  );
}

export function DrawArrowIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 13 12.5 3.5" />
      <path d="M7.5 3.5h5v5" />
    </Svg>
  );
}

export function DrawEllipseIcon(): JSX.Element {
  return (
    <Svg>
      <ellipse cx="8" cy="8" rx="5.5" ry="3.8" />
    </Svg>
  );
}

export function DrawInkIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 11.5c1.5-4 3-4 4 0s2.5 4 4-1.5c.7-2.5 1.7-3.5 3-3.5" />
    </Svg>
  );
}

export function MeasureRulerIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M2.5 10.5 10.5 2.5l3 3-8 8-3-3Z" />
      <path d="M6.5 6.5 8 8M8.5 4.5 10 6M4.5 8.5 6 10" />
    </Svg>
  );
}

export function VaultListIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2" y="3" width="12" height="10" rx="1.2" />
      <path d="M4.5 6.5h7M4.5 9.5h5" />
    </Svg>
  );
}

export function HeaderFooterIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="3" y="2" width="10" height="12" rx="1" />
      <path d="M5 4.5h6M5 11.5h6" />
    </Svg>
  );
}

export function FileTextIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M4 2h5.5L13 5.5V14H4z" />
      <path d="M9.5 2v3.5H13M6 8h5M6 10.5h3.5" />
    </Svg>
  );
}

export function InsertBeforeIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="4" y="5.5" width="8.5" height="8.5" rx="1" />
      <path d="M4 2.5h8.5M8.25 7.5v4.5M6 9.75h4.5" />
    </Svg>
  );
}

export function InsertAfterIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="4" y="2" width="8.5" height="8.5" rx="1" />
      <path d="M4 13.5h8.5M8.25 4v4.5M6 6.25h4.5" />
    </Svg>
  );
}

export function InsertImageIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="2.5" y="3" width="11" height="10" rx="1" />
      <circle cx="5.8" cy="6.2" r="1" />
      <path d="m3.5 11.5 3-3 2 2 2-2.2 2 3.2" />
    </Svg>
  );
}

export function ReplacePageIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3 6.5A5 5 0 0 1 12.2 4.5" />
      <path d="M12.5 2v3h-3" />
      <path d="M13 9.5a5 5 0 0 1-9.2 2" />
      <path d="M3.5 14v-3h3" />
    </Svg>
  );
}

export function ReverseOrderIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M5.5 3v10M3 10.5 5.5 13 8 10.5" />
      <path d="M10.5 13V3M8 5.5 10.5 3 13 5.5" />
    </Svg>
  );
}
