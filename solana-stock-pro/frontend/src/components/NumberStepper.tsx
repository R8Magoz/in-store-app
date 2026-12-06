/**
 * NumberStepper — minus, numeric input, plus, optional unit suffix inside the field.
 * Props: id, label (visually associated), value, onChange(string), onStep?(delta),
 * unit?, disabled?, error?, compact?, className?. Targets use --target-min.
 */
import type { ChangeEvent } from 'react';

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  onStep?: (direction: 1 | -1) => void;
  unit?: string;
  disabled?: boolean;
  error?: string;
  stepLabelMinus?: string;
  stepLabelPlus?: string;
  /** Hide visible label (keeps sr association) and tighten layout. */
  compact?: boolean;
  className?: string;
};

export function NumberStepper({
  id,
  label,
  value,
  onChange,
  onStep,
  unit,
  disabled,
  error,
  stepLabelMinus,
  stepLabelPlus,
  compact = false,
  className = '',
}: Props) {
  function handleInput(e: ChangeEvent<HTMLInputElement>) {
    onChange(e.target.value);
  }

  return (
    <div className={`space-y-1 ${compact ? 'max-w-[220px]' : ''} ${className}`.trim()}>
      <label className={compact ? 'sr-only' : 'lbl'} htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn-secondary min-w-[var(--target-min)] px-0"
          aria-label={stepLabelMinus || `Restar ${label}`}
          disabled={disabled}
          onClick={() => onStep?.(-1)}
        >
          −
        </button>
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            inputMode="decimal"
            className={`inp text-center font-mono text-xl font-bold ${error ? 'inp--invalid' : ''} ${unit ? 'pr-12' : ''}`.trim()}
            value={value}
            disabled={disabled}
            onChange={handleInput}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder="—"
          />
          {unit ? (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-sm text-text-muted">
              {unit}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="btn-secondary min-w-[var(--target-min)] px-0"
          aria-label={stepLabelPlus || `Sumar ${label}`}
          disabled={disabled}
          onClick={() => onStep?.(1)}
        >
          +
        </button>
      </div>
      <p
        id={`${id}-error`}
        className={`text-sm min-h-[1.25rem] ${error ? 'text-rejected-text' : 'text-transparent'}`}
        role={error ? 'alert' : undefined}
      >
        {error || '\u00a0'}
      </p>
    </div>
  );
}

export default NumberStepper;
