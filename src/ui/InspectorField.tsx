import type { Tool } from '../core/types';
import {
  CheckboxFieldIcon,
  DropdownFieldIcon,
  RadioFieldIcon,
  SigFieldIcon,
  TextFieldIcon,
} from './icons';
import { InspectorGroup } from './InspectorGroup';
import { useWords } from './locale';
import { fillWords } from './words';

interface InspectorFieldToolsProps {
  /** The tool that is armed, `null` when no tool is armed. */
  tool: Tool | null;
  onTool: (tool: Tool | null) => void;
}

const TOOLS: { kind: Tool; label: string; hint: string }[] = [
  { kind: 'text-field', label: 'Text field', hint: 'Drag on the page' },
  { kind: 'checkbox-field', label: 'Checkbox', hint: 'Drag on the page' },
  { kind: 'dropdown-field', label: 'Dropdown', hint: 'Drag on the page' },
  { kind: 'radio-group', label: 'Radio group', hint: 'Drag on the page' },
  { kind: 'signature-field', label: 'Signature field', hint: 'Drag on the page' },
];

function FieldToolIcon({ kind }: { kind: Tool }) {
  switch (kind) {
    case 'text-field':
      return <TextFieldIcon />;
    case 'checkbox-field':
      return <CheckboxFieldIcon />;
    case 'dropdown-field':
      return <DropdownFieldIcon />;
    case 'radio-group':
      return <RadioFieldIcon />;
    default:
      return <SigFieldIcon />;
  }
}

/**
 * The tools that author a field of the form on the page.
 *
 * A field is not ink: it stays interactive in the exported file, so a reader
 * of the file can fill it in.
 */
export function InspectorFieldTools({ tool, onTool }: InspectorFieldToolsProps) {
  const t = useWords();

  return (
    <InspectorGroup label="Create fields" open>
      <div className="tools" role="group" aria-label={t('Form field tools')}>
        {TOOLS.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            className="btn tools__btn"
            aria-label={fillWords(t, '{label} ({hint})', { label: t(entry.label), hint: t(entry.hint) })}
            aria-pressed={tool === entry.kind}
            onClick={() => onTool(tool === entry.kind ? null : entry.kind)}
          >
            <FieldToolIcon kind={entry.kind} />
            <span className="tools__label">{t(entry.label)}</span>
          </button>
        ))}
      </div>
      <p className="inspector__note">
        {t(
          'The fields stay interactive in the exported file. A redaction drawn over a field takes it off the page on export.',
        )}
      </p>
    </InspectorGroup>
  );
}
