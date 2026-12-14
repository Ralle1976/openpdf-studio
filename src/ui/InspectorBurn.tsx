import type { BurnLayer, Tool } from '../core/types';
import type { BurnEntry } from '../state/selectors';
import { BurnList } from './BurnList';
import { BurnTools } from './BurnTools';
import { InspectorGroup } from './InspectorGroup';
import { useWords } from './locale';

interface InspectorBurnToolsProps {
  /** The tool that is armed, `null` when no tool is armed. */
  tool: Tool | null;
  /** The text a new text layer, stamp or watermark carries. */
  text: string;
  /** Optional secondary line (date or reviewer) for stamps. */
  subline?: string;
  fontSize: number;
  /** The ink of the next burned layer. */
  color: string;
  onTool: (tool: Tool | null) => void;
  onText: (text: string) => void;
  onSubline?: (subline: string) => void;
  onFontSize: (size: number) => void;
  onColor: (color: string) => void;
  onSignature: () => void;
}

/**
 * The tools that flatten their ink into the page instead of annotating it.
 *
 * One word for everything that becomes part of the file: *flatten*. The panel
 * of the form says the same, and the note of the redaction used to say it while
 * the heading beside it said *Burn-in*.
 */
export function InspectorBurnTools({
  tool,
  text,
  subline,
  fontSize,
  color,
  onTool,
  onText,
  onSubline,
  onFontSize,
  onColor,
  onSignature,
}: InspectorBurnToolsProps) {
  const t = useWords();

  return (
    <InspectorGroup label="Flatten" open>
      <BurnTools
        tool={tool}
        text={text}
        subline={subline}
        fontSize={fontSize}
        color={color}
        onTool={onTool}
        onText={onText}
        onSubline={onSubline}
        onFontSize={onFontSize}
        onColor={onColor}
        onSignature={onSignature}
      />
      <p className="inspector__note">
        {t(
          'Flattened ink becomes part of the file. A redaction is flattened on export, so the text underneath it is gone for good.',
        )}
      </p>
    </InspectorGroup>
  );
}

interface InspectorBurnedLayersProps {
  entries: readonly BurnEntry[];
  /** The layer the user picked in the inspector. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<BurnLayer>) => void;
  onRemove: (id: string) => void;
}

/**
 * The flattened layers of the document, so that a layer can be picked, changed
 * or taken off the page.
 */
export function InspectorBurnedLayers({ entries, selectedId, onSelect, onUpdate, onRemove }: InspectorBurnedLayersProps) {
  return (
    <InspectorGroup label="Flattened layers">
      <BurnList
        entries={entries}
        selectedId={selectedId}
        onSelect={onSelect}
        onUpdate={onUpdate}
        onRemove={onRemove}
      />
    </InspectorGroup>
  );
}
