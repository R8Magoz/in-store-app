import { useCallback, useEffect, useState } from 'react';
import type { CountLine, CountSession } from '../../api/client';
import { stockApi } from '../../api/client';
import { SolanaButton } from '../../components/SolanaButton';

export default function CountHistoryPage() {
  const [sessions, setSessions] = useState<CountSession[]>([]);
  const [selected, setSelected] = useState<CountSession | null>(null);
  const [lines, setLines] = useState<CountLine[]>([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { sessions: rows } = await stockApi.listSessions('cerrado');
      setSessions(rows);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openSession(s: CountSession) {
    setSelected(s);
    try {
      const { lines: l } = await stockApi.getSession(s.id);
      setLines(l);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar la sesión');
    }
  }

  if (selected) {
    return (
      <div className="space-y-4">
        <SolanaButton type="button" variant="secondary" onClick={() => setSelected(null)}>
          ← Volver
        </SolanaButton>
        <div>
          <h1 className="text-xl md:text-2xl text-text">Conteo cerrado</h1>
          <p className="text-sm text-text-muted mt-1">
            {selected.closedAt
              ? new Date(selected.closedAt).toLocaleString('es-ES')
              : '—'}
          </p>
        </div>
        <div className="overflow-x-auto border border-border rounded-xl bg-sal">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-text-muted border-b border-border-light">
                <th className="px-3 py-2">Producto</th>
                <th className="px-3 py-2">Esp.</th>
                <th className="px-3 py-2">Cont.</th>
                <th className="px-3 py-2">Diff</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.productId} className="border-b border-border-light">
                  <td className="px-3 py-2 font-semibold">{l.productName}</td>
                  <td className="px-3 py-2">{l.expectedQty}</td>
                  <td className="px-3 py-2">{l.countedQty}</td>
                  <td className="px-3 py-2">
                    {(l.diff ?? 0) > 0 ? '+' : ''}
                    {l.diff ?? 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">Historial de conteos</h1>
        <p className="text-sm text-text-muted mt-1">Sesiones cerradas y sus diferencias.</p>
      </div>
      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {sessions.length === 0 ? (
        <p className="text-sm text-text-muted py-8">Aún no hay conteos cerrados.</p>
      ) : (
        <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
          {sessions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => openSession(s)}
                className="w-full text-left px-4 py-3 hover:bg-alpha-teja-4 min-h-[52px]"
              >
                <span className="block font-semibold text-text">
                  {s.closedAt
                    ? new Date(s.closedAt).toLocaleString('es-ES')
                    : 'Sesión'}
                </span>
                <span className="block text-xs text-text-muted">
                  {s.lineCount ?? 0} líneas
                  {s.startedByName ? ` · ${s.startedByName}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
