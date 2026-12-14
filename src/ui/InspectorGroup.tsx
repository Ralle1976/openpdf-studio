import type { ReactNode } from 'react';
import { useWords } from './locale';

/** One group of the inspector. */
export interface InspectorGroupProps {
  /** The name of the group, which is also the name of its heading. */
  label: string;
  /** Whether the group stands open when the inspector opens. */
  open?: boolean;
  children: ReactNode;
}

/**
 * One group of the inspector.
 *
 * The inspector was one long scroll of fourteen sections, and the sections a
 * user needs — the find field, the page, the tools — stood at the bottom of
 * it. A group folds its sections away, so the scroll is short and the groups
 * that matter stand at the top.
 *
 * The group is a native disclosure: it opens and closes without a line of
 * code, and it says whether it is open to a screen reader. It carries the class
 * of a section as well, so the section it replaces still answers to the rules
 * of the sections and to the proofs that read them.
 */
export function InspectorGroup({ label, open, children }: InspectorGroupProps) {
  const t = useWords();

  return (
    <details className="inspector__section inspector__group" open={open}>
      <summary className="inspector__grouphead">
        <h2 className="label">{t(label)}</h2>
      </summary>
      <div className="inspector__groupbody">{children}</div>
    </details>
  );
}
