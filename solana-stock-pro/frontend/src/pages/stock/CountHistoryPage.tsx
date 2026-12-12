import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CountSession } from '../../api/client';
import { stockApi, userFacingApiError } from '../../api/client';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { fechaOperativa, horaOperativa } from '../../lib/fechaOperativa';
import { fmtCount } from '../../lib/exportar';
import { corregido, momentoConteo, plural } from '../../lib/historial';
import { TURNO_LABEL } from '../../lib/turnos';
import { useMediaQuery } from '../../lib/useMediaQuery';

/** Laptop and tablet: the grid table; phones: one card per count. */
const TABLE_QUERY = '(min-width: 640px)';

/** "Viernes 11 dic" style day for the table, from the long Madrid date. */
function diaTabla(iso: string) {
  const long = fechaOperativa(iso); // "viernes, 11 de diciembre de 2026"
  const [weekday, rest = ''] = long.split(', ');
  const [day, , month = ''] = rest.split(' ');
  const text = `${weekday} ${day} ${month.slice(0, 3)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Marcas({ session }: { session: CountSession }) {
  const abandoned = session.status === 'abandonado';
  return (
    <>
      {corregido(session) && !abandoned ? <Badge tone="pending">Corregido</Badge> : null}
      {abandoned ? <Badge tone="neutral">Abandonado</Badge> : null}
    </>
  );
}

/**
 * Historial: who counted when. A grid table on laptop (Día, Hora, Contado por, Productos, En rotura),
 * one card per count on phones. A tap opens the count's overview (/historial/:id).
 */
export default function CountHistoryPage() {
  const nav = useNavigate();
  const wide = useMediaQuery(TABLE_QUERY);
  const [sessions, setSessions] = useState<CountSession[] | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { sessions: rows } = await stockApi.listSessions('cerrado,abandonado');
      setSessions(rows);
    } catch (e) {
      setSessions([]);
      setErr(userFacingApiError(e, 'No se pudo cargar el historial'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const go = (id: string) => nav(`/historial/${id}`);
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      go(id);
    }
  };

  if (!sessions) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando historial">
        <div className="h-10 w-40 rounded-lg bg-sal animate-pulse" />
        <div className="h-20 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl text-text">Historial</h1>
      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {sessions.length === 0 && !err ? (
        <div className="card space-y-3">
          <p className="text-base text-text-muted">Todavía no hay conteos enviados.</p>
          <Button onClick={() => nav('/')}>Ir al conteo</Button>
        </div>
      ) : null}

      {sessions.length > 0 && wide ? (
        <div className="panel-table-wrap" data-testid="historial-tabla">
          <table className="panel-table panel-table--grid historial-table">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Hora</th>
                <th scope="col">Contado por</th>
                <th scope="col" className="num">
                  Productos
                </th>
                <th scope="col" className="num">
                  En rotura
                </th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => {
                const when = momentoConteo(session);
                const below = session.belowMinCount ?? 0;
                return (
                  <tr
                    key={session.id}
                    data-session-id={session.id}
                    className="historial-row"
                    onClick={() => go(session.id)}
                  >
                    <td className="whitespace-nowrap text-text">{diaTabla(when)}</td>
                    <td className="whitespace-nowrap tabular-nums text-text">
                      {horaOperativa(when)}
                      {session.turno ? (
                        <span className="block text-sm text-text-muted" data-testid="historial-turno">
                          {TURNO_LABEL[session.turno]}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <Link
                        to={`/historial/${session.id}`}
                        className="historial-name text-lg font-bold text-text"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {session.countedByName || 'Sin nombre'}
                      </Link>
                      <span className="ml-3 inline-flex gap-3">
                        <Marcas session={session} />
                      </span>
                    </td>
                    <td className="num text-text">{session.lineCount ?? 0}</td>
                    {session.status === 'abandonado' ? (
                      <td className="num text-text-muted" data-testid="historial-rotura">
                        No se envió
                      </td>
                    ) : (
                      <td
                        className={`num font-semibold ${
                          below > 0 ? 'panel-tint-cell panel-edge--en_rotura text-status-rotura' : 'text-text'
                        }`}
                        data-testid="historial-rotura"
                      >
                        {below}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {sessions.length > 0 && !wide ? (
        <ul className="space-y-2" data-testid="historial-tarjetas">
          {sessions.map((session) => {
            const when = momentoConteo(session);
            const below = session.belowMinCount ?? 0;
            return (
              <li
                key={session.id}
                className="card historial-card"
                data-session-id={session.id}
                role="link"
                tabIndex={0}
                aria-label={`${session.countedByName || 'Sin nombre'}, ${fechaOperativa(when)}, ${horaOperativa(when)}`}
                onClick={() => go(session.id)}
                onKeyDown={(e) => onKey(e, session.id)}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="text-xl font-bold text-text">{session.countedByName || 'Sin nombre'}</p>
                  <Marcas session={session} />
                </div>
                <p className="text-base text-text">
                  {diaTabla(when)}, <span className="tabular-nums">{horaOperativa(when)}</span>
                  {session.turno ? <span data-testid="historial-turno">, {TURNO_LABEL[session.turno]}</span> : null}
                </p>
                <p className="text-base text-text">
                  {plural(session.lineCount ?? 0, 'producto', 'productos')},{' '}
                  {session.status === 'abandonado' ? (
                    'no se envió'
                  ) : (
                    <span className={below > 0 ? 'font-semibold text-status-rotura' : undefined}>{`${fmtCount(below)} en rotura`}</span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
