import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CountLine, CountSession } from '../../api/client';
import { stockApi } from '../../api/client';

function dayKey(iso?: string | null) {
  if (!iso) return 'sin-fecha';
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayLabel(key: string) {
  if (key === 'sin-fecha') return 'Sin fecha';
  return new Date(`${key}T12:00:00`).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function CountHistoryPage() {
  const [sessions, setSessions] = useState<CountSession[]>([]);
  const [linesBySession, setLinesBySession] = useState<Record<string, CountLine[]>>({});
  const [openDay, setOpenDay] = useState<string | null>(null);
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

  const groups = useMemo(() => {
    const map = new Map<string, CountSession[]>();
    for (const s of sessions) {
      const key = dayKey(s.closedAt || s.startedAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()];
  }, [sessions]);

  async function toggleDay(key: string, daySessions: CountSession[]) {
    if (openDay === key) {
      setOpenDay(null);
      return;
    }
    setOpenDay(key);
    const missing = daySessions.filter((s) => !linesBySession[s.id]);
    if (!missing.length) return;
    try {
      const loaded = await Promise.all(missing.map((s) => stockApi.getSession(s.id)));
      setLinesBySession((prev) => {
        const next = { ...prev };
        missing.forEach((s, i) => {
          next[s.id] = loaded[i].lines;
        });
        return next;
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el día');
    }
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">Historial de conteos</h1>
        <p className="text-sm text-text-muted mt-1">Pulsa cada día para ver el detalle.</p>
      </div>
      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {groups.length === 0 ? (
        <p className="text-sm text-text-muted py-8">Aún no hay conteos cerrados.</p>
      ) : (
        <div className="space-y-2">
          {groups.map(([key, daySessions]) => {
            const open = openDay === key;
            const lines = daySessions.flatMap((s) => linesBySession[s.id] || []);
            return (
              <section key={key} className="rounded-xl border border-border bg-sal overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleDay(key, daySessions)}
                  className="w-full text-left px-4 py-3 min-h-[52px] flex items-center justify-between gap-3"
                  aria-expanded={open}
                >
                  <span className="font-semibold text-text capitalize">{dayLabel(key)}</span>
                  <span className="text-xs text-text-muted">
                    {daySessions.length} {daySessions.length === 1 ? 'sesión' : 'sesiones'}
                  </span>
                </button>
                {open && (
                  <div className="border-t border-border-light px-4 py-3">
                    {lines.length === 0 ? (
                      <p className="text-sm text-text-muted">Cargando líneas…</p>
                    ) : (
                      <ul className="divide-y divide-border-light">
                        {lines.map((l) => (
                          <li key={`${l.productId}-${l.countedAt}`} className="py-2 flex justify-between gap-3 text-sm">
                            <span className="font-semibold text-text">{l.productName}</span>
                            <span className="text-text-muted shrink-0">
                              {l.expectedQty} → <span className="text-teja font-semibold">{l.countedQty}</span>
                              {l.unitAbrev ? ` ${l.unitAbrev}` : ''}
                              {l.countedAt
                                ? ` · ${new Date(l.countedAt).toLocaleTimeString('es-ES', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}`
                                : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
