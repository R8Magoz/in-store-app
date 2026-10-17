import { useCallback, useEffect, useState } from 'react';
import type { AppSettings } from '../../api/client';
import { settingsApi } from '../../api/client';
import { EditableNumber } from '../../components/EditableNumber';
import { EditableText } from '../../components/EditableText';
import { EditModeBar } from '../../components/EditModeBar';
import { SolanaButton } from '../../components/SolanaButton';

export default function AjustesPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [hostsText, setHostsText] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { settings: s } = await settingsApi.get();
      setSettings(s);
      setDraft(s);
      setHostsText((s.allowedVideoHosts || []).join('\n'));
      setEditing(false);
      setDirty(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudieron cargar los ajustes');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editing, dirty]);

  function touch(updater: (d: AppSettings) => AppSettings) {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  }

  function cancelEdit() {
    if (dirty && !window.confirm('¿Descartar los cambios?')) return;
    if (settings) {
      setDraft(settings);
      setHostsText((settings.allowedVideoHosts || []).join('\n'));
    }
    setEditing(false);
    setDirty(false);
    setErr('');
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setErr('');
    try {
      const hosts = hostsText
        .split(/[\n,]+/)
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);
      const { settings: saved } = await settingsApi.patch({
        storeName: draft.storeName.trim(),
        currency: draft.currency.trim().toUpperCase(),
        defaultMinStock: draft.defaultMinStock,
        allowedVideoHosts: hosts,
      });
      setSettings(saved);
      setDraft(saved);
      setHostsText((saved.allowedVideoHosts || []).join('\n'));
      setEditing(false);
      setDirty(false);
      setToast('Ajustes guardados');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  }

  if (!draft) {
    return <p className="text-sm text-text-muted">{err || 'Cargando…'}</p>;
  }

  return (
    <div className={`space-y-5 max-w-xl ${editing ? 'pb-28' : ''}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Ajustes</h1>
          <p className="text-sm text-text-muted mt-1">
            Valores base de la tienda: nombre, moneda y stock mínimo por defecto.
          </p>
        </div>
        {!editing && (
          <SolanaButton type="button" onClick={() => setEditing(true)}>
            Editar
          </SolanaButton>
        )}
      </div>

      {toast && <p className="text-sm text-approved-text">{toast}</p>}

      <div className="space-y-4 rounded-xl border border-border bg-sal p-4 shadow-card">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
            Nombre de la tienda
          </label>
          <EditableText
            editing={editing}
            value={draft.storeName}
            onChange={(v) => touch((d) => ({ ...d, storeName: v }))}
            className="text-lg font-semibold"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
            Moneda
          </label>
          <EditableText
            editing={editing}
            value={draft.currency}
            onChange={(v) => touch((d) => ({ ...d, currency: v }))}
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
            Stock mínimo por defecto
          </label>
          <EditableNumber
            editing={editing}
            value={draft.defaultMinStock}
            onChange={(v) => touch((d) => ({ ...d, defaultMinStock: v ?? 0 }))}
            min={0}
            step={0.001}
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
            Dominios de vídeo permitidos
          </label>
          {editing ? (
            <textarea
              className="inp"
              rows={5}
              value={hostsText}
              onChange={(e) => {
                setHostsText(e.target.value);
                setDirty(true);
              }}
              placeholder="youtube.com&#10;vimeo.com"
            />
          ) : (
            <ul className="text-sm text-text space-y-0.5">
              {(draft.allowedVideoHosts || []).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          {editing && (
            <p className="text-xs text-text-muted mt-1">Uno por línea o separados por coma.</p>
          )}
        </div>
      </div>

      <EditModeBar visible={editing} saving={saving} onCancel={cancelEdit} onSave={save} error={err} />
    </div>
  );
}
