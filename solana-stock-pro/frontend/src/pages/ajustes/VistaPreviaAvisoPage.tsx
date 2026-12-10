import { useEffect, useState } from 'react';
import { settingsApi, type EmailPreview } from '../../api/client';
import { ErrorState } from '../../components/ErrorState';

export default function VistaPreviaAvisoPage() {
  const [data, setData] = useState<EmailPreview | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'weekday' | 'sunday'>('weekday');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const preview = await settingsApi.emailPreview();
        if (!cancelled) setData(preview);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'No se pudo cargar la vista previa');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const active = tab === 'weekday' ? data?.weekday : data?.sunday;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-2xl text-text">Vista previa del aviso</h1>
        <p className="text-sm text-text-muted mt-1">
          Así se vería el email del último conteo cerrado (día normal y resumen de domingo).
        </p>
      </div>

      <div
        className="rounded-xl border border-border bg-alpha-teja-7 px-4 py-3 text-sm text-text"
        role="status"
      >
        Los emails están desactivados; esto es lo que se enviaría
      </div>

      {loading && <p className="text-sm text-text-muted">Cargando…</p>}
      {err && <ErrorState message={err} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!loading && !err && data && !data.session && (
        <p className="text-sm text-text-muted">Aún no hay un conteo cerrado para previsualizar.</p>
      )}

      {!loading && !err && data?.session && (
        <>
          <div className="text-sm text-text-muted space-y-1">
            <p>
              Destinatarios:{' '}
              {data.recipients.length ? data.recipients.join(', ') : 'ninguno (activa “Recibe avisos” en admins)'}
            </p>
            <p>
              Conteo: {data.session.countedByName || 'Sin nombre'}, revisión {data.session.revision}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              className={`min-h-[var(--target-min)] px-3 rounded-xl border text-sm font-semibold ${
                tab === 'weekday'
                  ? 'bg-sal text-text border-border shadow-card'
                  : 'border-transparent text-text-muted hover:bg-alpha-teja-7'
              }`}
              onClick={() => setTab('weekday')}
            >
              Día normal
            </button>
            <button
              type="button"
              className={`min-h-[var(--target-min)] px-3 rounded-xl border text-sm font-semibold ${
                tab === 'sunday'
                  ? 'bg-sal text-text border-border shadow-card'
                  : 'border-transparent text-text-muted hover:bg-alpha-teja-7'
              }`}
              onClick={() => setTab('sunday')}
            >
              Resumen domingo
            </button>
          </div>

          {active && (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-text">Asunto: {active.subject}</p>
              <div
                className="rounded-xl border border-border bg-sal p-4 overflow-x-auto text-sm text-text"
                dangerouslySetInnerHTML={{ __html: active.html }}
              />
              <details className="text-sm text-text-muted">
                <summary className="cursor-pointer font-semibold text-text">Versión texto</summary>
                <pre className="mt-2 whitespace-pre-wrap font-mono text-xs">{active.text}</pre>
              </details>
            </div>
          )}
        </>
      )}
    </div>
  );
}
