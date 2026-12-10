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
  /** Defaults to "Obligatorio los días" (products); Proveedores uses "Días de reparto". */
  label?: string;
  hint?: string;
};

export function CompulsoryDaysPicker({
  value,
  onChange,
  idPrefix,
  disabled = false,
  label = 'Obligatorio los días',
  hint = 'Los demás días aparece como opcional.',
}: Props) {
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
        {label}
      </legend>
      {/* One row of 7 equal columns (no wrap at 375px): a segmented strip with shared borders,
          so each target stays at least 44px wide inside a dialog or the product form. */}
      <div
        className="grid grid-cols-7 rounded-xl border border-border overflow-hidden"
        role="group"
        aria-labelledby={legendId}
      >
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
              className={`min-h-[var(--target-min)] min-w-0 text-base font-semibold border-l border-border first:border-l-0 ${
                on ? 'bg-azulejo-strong text-sal' : 'bg-sal text-text'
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
        {hint}
      </p>
    </fieldset>
  );
}

export default CompulsoryDaysPicker;
