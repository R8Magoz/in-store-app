import { useCallback, useEffect, useState } from 'react';
import type { CountLine, CountSession } from '../../api/client';
import { stockApi } from '../../api/client';
import { AlertStrip } from '../../components/Alerts';

function fmtWhen(iso?: string | null) {
  if (!iso) return 'Sin fecha';
  return new Date(iso).toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' });
}

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

export default function CountHistoryPage() {
  const [sessions, setSessions] = useState<CountSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, CountLine[]>>({});
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { sessions: rows } = await stockApi.listSessions('cerrado');
      setSessions(rows);
    } catch (e) {
      setSessions([]);
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function open(session: CountSession) {
    if (openId === session.id) {
      setOpenId(null);
      return;
    }
    setOpenId(session.id);
    if (lines[session.id]) return;
    try {
      const detail = await stockApi.getSession(session.id);
      setLines((prev) => ({ ...prev, [session.id]: detail.lines }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    }
  }

  if (!sessions) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando historial">
        <div className="h-10 w-40 rounded-lg bg-sal animate-pulse" />
        <div className="h-20 rounded-xl bg-sal animate-pulse" />
        <div className="h-20 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-2xl text-text">Log de conteos</h1>
        <AlertStrip />
        <p className="text-base text-text-muted mt-1">Conteos terminados. Pulsa uno para ver las diferencias.</p>
      </div>
      {err && (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      )}
      {sessions.length === 0 && !err && <p className="card text-base text-text-muted">Todavía no hay conteos cerrados.</p>}
      <ul className="space-y-2">
        {sessions.map((session) => {
          const openRow = openId === session.id;
          const detail = lines[session.id];
          const diffs = (detail || []).filter((line) => Number(line.diff ?? 0) !== 0);
          return (
            <li key={session.id} className="card !p-0 overflow-hidden">
              <button type="button" className="w-full min-h-12 px-4 py-3 text-left" onClick={() => open(session)}>
                <p className="text-base font-semibold text-text capitalize">{fmtWhen(session.closedAt || session.startedAt)}</p>
                <p className="text-sm text-text-muted mt-1">
                  {session.closedByName || session.startedByName || 'Sin nombre'}
                  {' · '}
                  {session.lineCount ?? 0} productos
                  {' · '}
                  {session.alertCount ?? 0} alertas
                </p>
              </button>
              {openRow && (
                <div className="border-t border-border-light px-4 py-3">
                  {!detail && <p className="text-base text-text-muted">Cargando diferencias…</p>}
                  {detail && diffs.length === 0 && <p className="text-base text-text-muted">Sin diferencias.</p>}
                  {diffs.length > 0 && (
                    <ul className="space-y-2">
                      {diffs.map((line) => {
                        const diff = Number(line.diff ?? 0);
                        return (
                          <li key={line.productId} className="flex items-center justify-between gap-3">
                            <span className="text-base text-text">{line.productName}</span>
                            <span className="text-base font-semibold text-text">
                              {fmtNum(Number(line.expectedQty ?? 0))} → {fmtNum(line.countedQty)} ({diff > 0 ? '+' : ''}
                              {fmtNum(diff)})
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
