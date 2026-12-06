import { useState } from 'react';
import { exportsApi, userFacingApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Field } from '../../components/Field';
import { Toast } from '../../components/Toast';
import { defaultExportRange, formatExportRangeSummary } from '../../lib/fechaOperativa';

export default function ExportarPage() {
  const defaults = defaultExportRange();
  const [desde, setDesde] = useState(defaults.desde);
  const [hasta, setHasta] = useState(defaults.hasta);
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState('');
  const [netErr, setNetErr] = useState('');
  const [toast, setToast] = useState('');

  const rangeSummary =
    desde && hasta && desde <= hasta ? formatExportRangeSummary(desde, hasta) : '';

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
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setToast('Excel descargado');
    } catch (e) {
      setNetErr(userFacingApiError(e, 'No se pudo exportar'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 max-w-lg">
      <div>
        <h1 className="text-2xl text-text">Exportar a Excel</h1>
        <p className="text-base text-text-muted mt-1">
          Descarga un libro con tres hojas: Conteos, Correcciones y Productos.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          id="export-desde"
          label="Desde"
          type="date"
          value={desde}
          onChange={(e) => {
            setDesde(e.target.value);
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
            setFieldErr('');
          }}
          error={fieldErr || undefined}
        />
      </div>
      {rangeSummary ? (
        <p className="text-base text-text-muted" data-testid="export-range-summary">
          {rangeSummary}
        </p>
      ) : null}

      {netErr ? <ErrorState message={netErr} onRetry={() => void download()} /> : null}
      {toast ? <Toast tone="success" message={toast} /> : null}

      <Button onClick={() => void download()} loading={busy} disabled={busy}>
        Descargar Excel
      </Button>
    </div>
  );
}
