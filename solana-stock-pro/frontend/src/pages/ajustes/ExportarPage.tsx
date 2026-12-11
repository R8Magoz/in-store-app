/**
 * Ajustes, Exportar a Excel (admins): pick a period, see what the file will hold, download.
 * Layout follows the approved "Ajustes: exportar a Excel" artboard. The file is built on the
 * server (POST /api/exports/counts.xlsx); "El archivo tendrá" comes from GET /api/exports/preview.
 */
import { useEffect, useState } from 'react';
import { exportsApi, userFacingApiError, type ExportPreview } from '../../api/client';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Field } from '../../components/Field';
import { Toast } from '../../components/Toast';
import { PERIODOS, fileLines, presetRange, saveBlob, type PeriodoKind } from '../../lib/exportar';

export default function ExportarPage() {
  const initial = presetRange('mes');
  const [kind, setKind] = useState<PeriodoKind>('mes');
  const [desde, setDesde] = useState(initial.desde);
  const [hasta, setHasta] = useState(initial.hasta);
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState('');
  const [netErr, setNetErr] = useState('');
  const [toast, setToast] = useState('');
  const [preview, setPreview] = useState<ExportPreview | null>(null);
  const [previewErr, setPreviewErr] = useState(false);

  const valid = Boolean(desde && hasta && desde <= hasta);

  useEffect(() => {
    if (!valid) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setPreviewErr(false);
    const t = window.setTimeout(() => {
      exportsApi
        .preview({ desde, hasta })
        .then(({ preview: p }) => {
          if (!cancelled) setPreview(p);
        })
        .catch(() => {
          if (!cancelled) {
            setPreview(null);
            setPreviewErr(true);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [desde, hasta, valid]);

  function choose(next: PeriodoKind) {
    setKind(next);
    setFieldErr('');
    setToast('');
    if (next !== 'fechas') {
      const r = presetRange(next);
      setDesde(r.desde);
      setHasta(r.hasta);
    }
  }

  async function download() {
    setBusy(true);
    setFieldErr('');
    setNetErr('');
    setToast('');
    if (!desde || !hasta) {
      setFieldErr('Indica desde y hasta');
      setBusy(false);
      return;
    }
    if (desde > hasta) {
      setFieldErr('Desde debe ser anterior o igual a Hasta');
      setBusy(false);
      return;
    }
    try {
      const { blob, filename } = await exportsApi.countsXlsx({ desde, hasta });
      saveBlob(blob, filename);
      setToast('Excel descargado');
    } catch (e) {
      setNetErr(userFacingApiError(e, 'No se pudo exportar'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h1 className="text-2xl text-text">Exportar a Excel</h1>
        <p className="text-base text-text-muted mt-1">
          Un archivo con los conteos del periodo que elijas. Cada conteo de Historial también tiene su botón de descarga.
        </p>
      </div>

      <section className="card space-y-3" aria-labelledby="periodo-title">
        <h2 id="periodo-title" className="text-lg font-semibold text-text">
          Periodo
        </h2>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="periodo-title">
          {PERIODOS.map((p) => {
            const pressed = kind === p.kind;
            return (
              <button
                key={p.kind}
                type="button"
                aria-pressed={pressed}
                onClick={() => choose(p.kind)}
                className={`min-h-[var(--target-min)] px-4 rounded-[var(--radius-control)] border text-base font-semibold ${
                  pressed
                    ? 'bg-azulejo-strong border-azulejo-strong text-sal'
                    : 'bg-sal border-border text-text hover:bg-alpha-teja-7'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            id="export-desde"
            label="Desde"
            type="date"
            value={desde}
            onChange={(e) => {
              setDesde(e.target.value);
              setKind('fechas');
              setFieldErr('');
            }}
            error={fieldErr && !desde ? fieldErr : undefined}
          />
          <Field
            id="export-hasta"
            label="Hasta"
            type="date"
            value={hasta}
            onChange={(e) => {
              setHasta(e.target.value);
              setKind('fechas');
              setFieldErr('');
            }}
            error={fieldErr || undefined}
          />
        </div>
      </section>

      <section
        className="card space-y-2"
        aria-labelledby="archivo-title"
        data-testid="export-archivo"
        data-mode={preview && preview.desde === desde && preview.hasta === hasta ? preview.mode : ''}
      >
        <h2 id="archivo-title" className="text-lg font-semibold text-text">
          El archivo tendrá
        </h2>
        {preview ? (
          <ul className="space-y-1">
            {fileLines(preview).map((l) => (
              <li key={l.sheet} className="text-base text-text">
                <strong>{l.sheet}:</strong> {l.text}
                {l.strong ? <strong>{l.strong}</strong> : null}
                {l.after ?? ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-text-muted">
            {!valid
              ? 'Elige un periodo válido.'
              : previewErr
                ? 'No se pudo calcular el contenido del archivo.'
                : 'Calculando el contenido del archivo.'}
          </p>
        )}
        <p className="text-sm text-text-muted">
          Hasta 31 días, una columna por día. Hasta 6 meses, una columna por semana. Más de 6 meses, una columna por mes.
        </p>
      </section>

      {netErr ? <ErrorState message={netErr} onRetry={() => void download()} /> : null}
      {toast ? <Toast tone="success" message={toast} /> : null}

      <Button onClick={() => void download()} loading={busy} disabled={busy}>
        Descargar Excel
      </Button>
    </div>
  );
}
