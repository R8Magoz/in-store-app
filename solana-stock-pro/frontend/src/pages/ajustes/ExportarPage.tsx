import { useState } from 'react';
import { exportsApi } from '../../api/client';
import { Button } from '../../components/Button';

export default function ExportarPage() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  async function download() {
    setBusy(true);
    setErr('');
    setOk('');
    try {
      const { blob, filename } = await exportsApi.countsXlsx();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setOk('Descarga lista.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo exportar');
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
      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {ok ? <p className="text-base text-approved-text">{ok}</p> : null}
      <Button onClick={() => void download()} loading={busy} disabled={busy}>
        Descargar Excel
      </Button>
    </div>
  );
}
