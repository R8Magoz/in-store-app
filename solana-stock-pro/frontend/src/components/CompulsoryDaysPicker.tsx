/**
 * CompulsoryDaysPicker — "Obligatorio los días": 7 toggle chips L M X J V S D (aria-pressed,
 * targets ≥44px) plus "Todos" / "Ninguno". Values are ISO weekdays (1 = lunes ... 7 = domingo).
 */
import { ALL_DAYS, DAYS, normalizeDays } from '../lib/compulsoryDays';

type Props = {
  value: number[];
  onChange: (days: number[]) => void;
  /** Prefix for element ids (unique per page). */
  idPrefix: string;
  disabled?: boolean;
};

export function CompulsoryDaysPicker({ value, onChange, idPrefix, disabled = false }: Props) {
  const selected = new Set(normalizeDays(value));
  const legendId = `${idPrefix}-legend`;
  const hintId = `${idPrefix}-hint`;

  function toggle(iso: number) {
    const next = new Set(selected);
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    onChange(normalizeDays([...next]));
  }

  return (
    <fieldset className="space-y-2" aria-describedby={hintId} disabled={disabled}>
      <legend id={legendId} className="lbl">
        Obligatorio los días
      </legend>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby={legendId}>
        {DAYS.map((d) => {
          const on = selected.has(d.iso);
          return (
            <button
              key={d.iso}
              type="button"
              data-day={d.iso}
              aria-pressed={on}
              aria-label={d.name}
              title={d.name}
              className={`min-h-[var(--target-min)] min-w-[var(--target-min)] rounded-xl text-base font-semibold border ${
                on ? 'bg-azulejo-strong text-sal border-azulejo-strong' : 'bg-sal text-text border-border'
              }`}
              onClick={() => toggle(d.iso)}
            >
              {d.short}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-[var(--target-min)] px-3 rounded-xl text-sm font-semibold text-link"
          onClick={() => onChange([...ALL_DAYS])}
        >
          Todos
        </button>
        <button
          type="button"
          className="min-h-[var(--target-min)] px-3 rounded-xl text-sm font-semibold text-link"
          onClick={() => onChange([])}
        >
          Ninguno
        </button>
      </div>
      <p id={hintId} className="text-sm text-text-muted">
        Los demás días aparece como opcional.
      </p>
    </fieldset>
  );
}

export default CompulsoryDaysPicker;
