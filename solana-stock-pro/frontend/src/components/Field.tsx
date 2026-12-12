/**
 * Field — visible label + input/select + optional hint, error, and unit suffix slot.
 * Props: id, label, hint?, error?, unit?, as 'input'|'select'.
 * Placeholders are never the only label.
 */
import type { ChangeEvent, ReactNode, SelectHTMLAttributes } from 'react';

type Base = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  unit?: ReactNode;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  value?: string | number;
  onChange?: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
};

type InputFieldProps = Base & {
  as?: 'input';
  type?: string;
  inputMode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'email' | 'url' | 'search';
  placeholder?: string;
  autoComplete?: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
};

type SelectFieldProps = Base & {
  as: 'select';
  children: ReactNode;
  multiple?: boolean;
} & Pick<SelectHTMLAttributes<HTMLSelectElement>, 'multiple'>;

export type FieldProps = InputFieldProps | SelectFieldProps;

export function Field(props: FieldProps) {
  const { id, label, hint, error, unit, className = '', disabled, required, name, value, onChange } = props;
  const invalid = Boolean(error);
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  const controlClass = `inp ${invalid ? 'inp--invalid' : ''} ${unit && props.as !== 'select' ? 'pr-12' : ''} ${className}`.trim();
  const multiple = props.as === 'select' ? props.multiple : undefined;

  return (
    <div className="space-y-1">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        {props.as === 'select' ? (
          <select
            id={id}
            name={name}
            className={controlClass}
            disabled={disabled}
            required={required}
            multiple={multiple}
            value={value}
            onChange={onChange}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          >
            {props.children}
          </select>
        ) : (
          <input
            id={id}
            name={name}
            type={props.type || 'text'}
            inputMode={props.inputMode}
            placeholder={props.placeholder}
            autoComplete={props.autoComplete}
            min={props.min}
            max={props.max}
            step={props.step}
            className={controlClass}
            disabled={disabled}
            required={required}
            value={value}
            onChange={onChange}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          />
        )}
        {unit != null && props.as !== 'select' ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-secondary text-text-muted">
            {unit}
          </span>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-secondary text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-secondary text-rejected-text" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default Field;
