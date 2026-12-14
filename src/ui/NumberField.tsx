import { useState } from 'react';
import type { JSX } from 'react';

export interface NumberFieldProps {
  /** The visible label of the field. */
  label: string;
  /** The accessible name; it carries the visible label. */
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  /** The class of the wrapping label. */
  className: string;
  onChange: (value: number) => void;
}

/**
 * A number field that keeps the last good number.
 *
 * The text the user types stays in the field while it is being written: a
 * number that is corrected on every keystroke cannot be written at all,
 * because the first digit already leaves the bounds. The value that leaves the
 * field is the one inside the bounds, and the field snaps to it when it loses
 * the focus.
 *
 * A value that cannot be read — an empty field, a lone minus sign — leaves the
 * number the field carried alone.
 */
export function NumberField({
  label,
  ariaLabel,
  value,
  min,
  max,
  className,
  onChange,
}: NumberFieldProps): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <label className={className}>
      <span className="label">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        className="input"
        aria-label={ariaLabel ?? label}
        title={`${ariaLabel ?? label} (${min} to ${max})`}
        value={draft ?? String(value)}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          if (raw.trim() === '') return;
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) return;
          onChange(Math.min(max, Math.max(min, parsed)));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );
}
