/**
 * The list of counts (who counted when), shared by Historial and the Registro de conteos in
 * Control de stock: a grid table from 640px (Día, Hora, Contado por, Productos, En rotura) and one
 * card per count on phones. A tap opens the count's overview (/historial/:id).
 */
import type { KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CountSession } from '../../api/client';
import { Badge } from '../../components/Badge';
import { Table, Td, Th } from '../../components/Table';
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

export function CountList({ sessions, testId = 'historial' }: { sessions: CountSession[]; testId?: string }) {
  const nav = useNavigate();
  const wide = useMediaQuery(TABLE_QUERY);
  const go = (id: string) => nav(`/historial/${id}`);
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      go(id);
    }
  };
  if (sessions.length === 0) return null;
  return (
    <>
      {wide ? (
        <Table testId={`${testId}-tabla`}>
          <thead>
            <tr>
              <Th fit>Día</Th>
              <Th num>Hora</Th>
              <Th main>Contado por</Th>
              <Th num>Productos</Th>
              <Th num>En rotura</Th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const when = momentoConteo(session);
              const below = session.belowMinCount ?? 0;
              return (
                <tr key={session.id} data-session-id={session.id} className="historial-row" onClick={() => go(session.id)}>
                  <Td fit>{diaTabla(when)}</Td>
                  <Td num>
                    {horaOperativa(when)}
                    {session.turno ? (
                      <span className="block text-secondary text-text-muted" data-testid="historial-turno">
                        {TURNO_LABEL[session.turno]}
                      </span>
                    ) : null}
                  </Td>
                  <Td main>
                    <Link
                      to={`/historial/${session.id}`}
                      className="historial-name font-semibold text-text"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {session.countedByName || 'Sin nombre'}
                    </Link>
                    <span className="ml-3 inline-flex gap-3">
                      <Marcas session={session} />
                    </span>
                  </Td>
                  <Td num>{session.lineCount ?? 0}</Td>
                  {session.status === 'abandonado' ? (
                    <Td num className="text-text-muted" data-testid="historial-rotura">
                      No se envió
                    </Td>
                  ) : (
                    <Td
                      num
                      className={below > 0 ? 'panel-tint-cell panel-edge--en_rotura font-semibold text-status-rotura' : undefined}
                      data-testid="historial-rotura"
                    >
                      {below}
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : null}

      {!wide ? (
        <ul className="space-y-2" data-testid={`${testId}-tarjetas`}>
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
                  <p className="text-card text-text">{session.countedByName || 'Sin nombre'}</p>
                  <Marcas session={session} />
                </div>
                <p className="text-body text-text">
                  {diaTabla(when)}, <span className="tabular-nums">{horaOperativa(when)}</span>
                  {session.turno ? <span data-testid="historial-turno">, {TURNO_LABEL[session.turno]}</span> : null}
                </p>
                <p className="text-body text-text">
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
    </>
  );
}
