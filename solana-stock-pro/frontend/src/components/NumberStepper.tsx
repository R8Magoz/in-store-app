/**
 * NumberStepper: minus, numeric input, plus, optional unit suffix after the number.
 * Props: id, label (visually associated), value, onChange(string), onStep?(delta),
 * unit?, disabled?, error?, compact?, className?. Targets use --target-min.
 */
import type { ChangeEvent } from 'react';

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  onBlur?: () => void;
  onStep?: (direction: 1 | -1) => void;
  unit?: string;
  disabled?: boolean;
  error?: string;
  stepLabelMinus?: string;
  stepLabelPlus?: string;
  /** Hide visible label (keeps sr association) and tighten layout. */
  compact?: boolean;
  /** Classes for a visible label (e.g. the small "Ahora" above the Conteo field). */
  labelClassName?: string;
  /** Classes for the − and + buttons (Conteo uses the larger tinted `btn-step`). */
  stepClassName?: string;
  /** Size the input to its value's characters (`data-chars`, widths in CSS), so the field grows with number and unit. */
  fitContent?: boolean;
  className?: string;
};

export function NumberStepper({
  id,
  label,
  value,
  onChange,
  onBlur,
  onStep,
  unit,
  disabled,
  error,
  stepLabelMinus,
  stepLabelPlus,
  compact = false,
  labelClassName,
  stepClassName = 'btn-secondary min-w-[var(--target-min)] px-0 shrink-0',
  fitContent = false,
  className = '',
}: Props) {
  function handleInput(e: ChangeEvent<HTMLInputElement>) {
    onChange(e.target.value);
  }

  return (
    <div className={`number-stepper relative ${compact ? 'space-y-0' : 'space-y-1'} ${className}`.trim()}>
      <label className={labelClassName ?? (compact ? 'sr-only' : 'lbl')} htmlFor={id}>
        {label}
      </label>
      <div className="number-stepper__row">
        <button
          type="button"
          className={stepClassName}
          aria-label={stepLabelMinus || `Restar ${label}`}
          disabled={disabled}
          onClick={() => onStep?.(-1)}
        >
          −
        </button>
        {/* The field is a flex box: the number takes the room the unit leaves, so the unit's real
            width is always reserved and the value never sits under it. */}
        <div
          className={`number-stepper__field ${error ? 'number-stepper__field--invalid' : ''} ${
            disabled ? 'number-stepper__field--disabled' : ''
          }`.trim()}
        >
          <input
            id={id}
            inputMode="decimal"
            className="number-stepper__input"
            placeholder="0"
            data-chars={fitContent ? Math.min(8, Math.max(1, value.length)) : undefined}
            value={value}
            disabled={disabled}
            onChange={handleInput}
            onBlur={() => onBlur?.()}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {unit ? (
            <span className="number-stepper__unit" data-stepper-unit aria-hidden="true">
              {unit}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className={stepClassName}
          aria-label={stepLabelPlus || `Sumar ${label}`}
          disabled={disabled}
          onClick={() => onStep?.(1)}
        >
          +
        </button>
      </div>
      {error ? (
        <p
          id={`${id}-error`}
          // Out of the flow in rows with a button beside the stepper: when the message appears or
          // clears (on blur), the button must not move under the finger.
          className={`text-secondary text-rejected-text ${
            compact || labelClassName ? 'absolute left-0 right-0 top-full mt-0.5 z-10' : ''
          }`}
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default NumberStepper;
