import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CountCorrection, CountLine, CountSession } from '../../api/client';
import { stockApi } from '../../api/client';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { AlertStrip } from '../../components/Alerts';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';

function fmtWhen(iso?: string | null) {
  if (!iso) return 'Sin fecha';
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'full',
    timeStyle: 'short',
  });
}

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function sameLocalDay(iso?: string | null, at = new Date()) {
  if (!iso) return false;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(iso)) === fmt.format(at);
}

type Detail = { lines: CountLine[]; corrections: CountCorrection[] };

export default function CountHistoryPage() {
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const nav = useNavigate();
  const [sessions, setSessions] = useState<CountSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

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
    if (details[session.id]) return;
    try {
      const detail = await stockApi.getSession(session.id);
      setDetails((prev) => ({
        ...prev,
        [session.id]: { lines: detail.lines, corrections: detail.corrections || [] },
      }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    }
  }

  async function corregir(session: CountSession) {
    setBusyId(session.id);
    setErr('');
    try {
      await stockApi.reopenSession(session.id);
      nav('/');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo reabrir el conteo');
    } finally {
      setBusyId(null);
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
        <h1 className="text-2xl text-text">Historial</h1>
        <AlertStrip />
        <p className="text-base text-text-muted mt-1">Conteos terminados. Pulsa uno para ver el detalle.</p>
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
          const detail = details[session.id];
          const below = session.belowMinCount ?? 0;
          const corrected = (session.revision ?? 0) > 1 || (session.correctionCount ?? 0) > 0;
          const canCorregir = isAdmin || sameLocalDay(session.closedAt || session.submittedAt);
          return (
            <li key={session.id} className="card !p-0 overflow-hidden" data-session-id={session.id}>
              <button type="button" className="w-full min-h-12 px-4 py-3 text-left" onClick={() => void open(session)}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-semibold text-text capitalize">
                    {fmtWhen(session.submittedAt || session.closedAt || session.startedAt)}
                  </p>
                  {corrected ? <Badge tone="pending">corregido</Badge> : null}
                </div>
                <p className="text-sm text-text-muted mt-1">
                  {session.countedByName || 'Sin nombre'}
                  {' · '}
                  {session.lineCount ?? 0} productos
                  {' · '}
                  {below} bajo mínimo
                </p>
              </button>
              {openRow && (
                <div className="border-t border-border-light px-4 py-3 space-y-4">
                  {!detail && <p className="text-base text-text-muted">Cargando detalle…</p>}
                  {detail && (
                    <>
                      <section className="space-y-2" aria-label="Líneas del conteo">
                        <h2 className="text-sm font-bold text-text">Contado</h2>
                        {detail.lines.length === 0 ? (
                          <p className="text-base text-text-muted">Sin líneas.</p>
                        ) : (
                          <ul className="space-y-2">
                            {detail.lines.map((line) => {
                              const diff = Number(line.diff ?? 0);
                              const unit = line.unitAbrev || '';
                              const sign = diff > 0 ? '+' : '';
                              return (
                                <li key={line.productId} className="flex flex-wrap items-baseline justify-between gap-2">
                                  <span className="text-base text-text">{line.productName}</span>
                                  <span className="text-base font-semibold text-text font-mono">
                                    {fmtNum(line.countedQty)} {unit}
                                    {diff !== 0 ? (
                                      <span className="text-sm font-semibold text-text-muted ml-2">
                                        ({sign}
                                        {fmtNum(diff)} {unit})
                                      </span>
                                    ) : null}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </section>

                      {detail.corrections.length > 0 ? (
                        <section className="space-y-2" aria-label="Correcciones">
                          <h2 className="text-sm font-bold text-text">Correcciones</h2>
                          <ul className="space-y-2">
                            {detail.corrections.map((c) => (
                              <li key={c.id} className="text-base text-text">
                                <span className="font-semibold">{c.productName}</span>
                                {': '}
                                {fmtNum(c.oldQty)} → {fmtNum(c.newQty)} {c.unitAbrev || ''}
                                {c.employeeName ? (
                                  <span className="text-sm text-text-muted"> · {c.employeeName}</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </section>
                      ) : null}

                      {canCorregir ? (
                        <Button
                          variant="secondary"
                          loading={busyId === session.id}
                          disabled={busyId === session.id}
                          onClick={() => void corregir(session)}
                        >
                          Corregir
                        </Button>
                      ) : null}
                    </>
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
