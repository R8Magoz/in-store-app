type Props = {
  editing: boolean;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  min?: number;
  step?: number;
  suffix?: string;
};

export function EditableNumber({
  editing,
  value,
  onChange,
  className = '',
  inputClassName = '',
  placeholder,
  min,
  step = 1,
  suffix,
}: Props) {
  if (!editing) {
    const display = value === null || value === undefined || Number.isNaN(Number(value)) ? 'Sin dato' : String(value);
    return (
      <span className={className}>
        {display}
        {suffix && display !== 'Sin dato' ? ` ${suffix}` : ''}
      </span>
    );
  }
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <input
        type="number"
        value={value ?? ''}
        min={min}
        step={step}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') onChange(null);
          else onChange(Number(raw));
        }}
        className={`inp ${inputClassName}`}
      />
      {suffix ? <span className="text-secondary text-text-muted shrink-0">{suffix}</span> : null}
    </div>
  );
}
