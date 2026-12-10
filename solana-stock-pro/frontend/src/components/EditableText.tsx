type Props = {
  editing: boolean;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  rows?: number;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  as?: 'h1' | 'h2' | 'p' | 'span';
};

export function EditableText({
  editing,
  value,
  onChange,
  multiline = false,
  rows = 3,
  className = '',
  inputClassName = '',
  placeholder,
  as: Tag = 'p',
}: Props) {
  if (!editing) {
    return <Tag className={className}>{value || 'Sin dato'}</Tag>;
  }
  const shared = 'inp';
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className={`${shared} ${inputClassName} ${className}`}
      />
    );
  }
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`${shared} ${inputClassName} ${className}`}
    />
  );
}
