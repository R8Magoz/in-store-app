import { SolanaButton } from './SolanaButton';

type Props = {
  visible: boolean;
  saving?: boolean;
  onCancel: () => void;
  onSave: () => void;
  error?: string;
};

export function EditModeBar({ visible, saving, onCancel, onSave, error }: Props) {
  if (!visible) return null;
  return (
    <div className="fixed inset-x-0 z-40 max-md:bottom-[4.25rem] md:bottom-0 border-t border-border bg-sal/95 backdrop-blur-md shadow-card safe-pb">
      <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        {error ? <p className="text-secondary text-rejected-text flex-1">{error}</p> : <div className="flex-1" />}
        <div className="flex gap-2 justify-end">
          <SolanaButton type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancelar
          </SolanaButton>
          <SolanaButton type="button" onClick={onSave} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </SolanaButton>
        </div>
      </div>
    </div>
  );
}
