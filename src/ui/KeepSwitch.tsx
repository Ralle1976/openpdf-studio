import { useWords } from './locale';

interface KeepSwitchProps {
  /** The keeping is turned off: the box of the switch is empty. */
  off: boolean;
  onChange: (off: boolean) => void;
}

/**
 * The switch of the keeping (§4.20). It stands on the first screen and at the
 * end of the inspector, and never without its word: what the keeping holds,
 * that the copy is not encrypted, and what the switch costs.
 *
 * The switch and its word are in one component: the two places cannot drift
 * apart.
 */
export function KeepSwitch({ off, onChange }: KeepSwitchProps) {
  const t = useWords();
  return (
    <div className="keepswitch">
      <label className="keepswitch__row">
        <input
          type="checkbox"
          role="switch"
          aria-describedby="keeping-hint"
          checked={!off}
          onChange={(event) => onChange(!event.target.checked)}
        />
        <span>{t('Keep unsaved work in this browser')}</span>
      </label>
      <p className="keepswitch__hint" id="keeping-hint">
        {t(
          'Nothing is stored in this browser unless you turn this switch on. A document with unsaved changes and your saved signatures are kept in the browser profile until exported or discarded. The copy is not encrypted. While the keeping is off, a reload or a closed tab loses the unsaved work.',
        )}
      </p>
    </div>
  );
}
