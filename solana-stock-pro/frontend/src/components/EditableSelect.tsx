export type SelectOption = { value: string; label: string };

type Props = {
  editing: boolean;
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  className?: string;
  emptyLabel?: string;
  displayLabel?: string;
};

export function EditableSelect({
  editing,
  value,
  onChange,
  options,
  className = '',
  emptyLabel = '—',
  displayLabel,
}: Props) {
  if (!editing) {
    const label = displayLabel ?? options.find((o) => o.value === value)?.label ?? emptyLabel;
    return <span className={className}>{label || emptyLabel}</span>;
  }
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-xl border-2 border-solana-border bg-white px-3 py-2.5 text-sm text-solana-primary focus:outline-none focus:border-solana-terracotta min-h-[44px] ${className}`}
    >
      <option value="">{emptyLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
