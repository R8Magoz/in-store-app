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
    const display = value === null || value === undefined || Number.isNaN(Number(value)) ? '—' : String(value);
    return (
      <span className={className}>
        {display}
        {suffix && display !== '—' ? ` ${suffix}` : ''}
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
        className={`w-full rounded-xl border-2 border-solana-border bg-white px-3 py-2 text-solana-primary focus:outline-none focus:border-solana-terracotta min-h-[44px] ${inputClassName}`}
      />
      {suffix ? <span className="text-sm text-solana-muted shrink-0">{suffix}</span> : null}
    </div>
  );
}
