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
      className={`inp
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
