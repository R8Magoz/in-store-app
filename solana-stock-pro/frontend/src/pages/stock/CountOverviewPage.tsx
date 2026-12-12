import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CountCorrection, CountSession, DiscardedCorrection } from '../../api/client';
import { exportsApi, stockApi, userFacingApiError } from '../../api/client';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { saveBlob } from '../../lib/exportar';
import { fechaOperativa, horaOperativa, madridDayKey } from '../../lib/fechaOperativa';
import { ESTADO_FILA_LABEL, corregido, filasResumen, momentoConteo, type FilaResumen } from '../../lib/historial';
import { STOCK_LEVEL_EDGE_CLASS, STOCK_LEVEL_TEXT_CLASS } from '../../lib/stockLevel';
import { TURNO_LABEL } from '../../lib/turnos';
import { correctionText } from './conteoScope';

type Detail = {
  session: CountSession;
  rows: FilaResumen[];
  corrections: CountCorrection[];
  discarded: DiscardedCorrection[];
};

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function qtyText(n: number, unit = '') {
  return `${fmtNum(n)}${unit ? ` ${unit}` : ''}`;
}

function EstadoCell({ row }: { row: FilaResumen }) {
  if (row.estado === 'sin_limites') {
    return <td className="text-text-muted">{ESTADO_FILA_LABEL.sin_limites}</td>;
  }
  const tinted = row.estado !== 'ok';
  return (
    <td
      className={`font-semibold ${STOCK_LEVEL_TEXT_CLASS[row.estado]} ${
        tinted ? `panel-tint-cell ${STOCK_LEVEL_EDGE_CLASS[row.estado]}` : ''
      }`.trim()}
      data-testid="resumen-estado"
    >
      {ESTADO_FILA_LABEL[row.estado]}
    </td>
  );
}

/**
 * One count's overview: a grid with Producto, Valor and Estado (a tinted cell), compulsory products
 * first. Admins also get Corregir and Descargar Excel; staff only read it.
 */
export default function CountOverviewPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr('');
    try {
      const d = await stockApi.getSession(id);
      setDetail({
        session: d.session,
        rows: filasResumen(d.lines, { soloGuardados: d.session.status === 'abandonado' }),
        corrections: d.corrections || [],
        discarded: d.discardedCorrections || [],
      });
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar el conteo'));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function corregir() {
    setBusy('corregir');
    setErr('');
    try {
      await stockApi.reopenSession(id);
      nav('/');
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo reabrir el conteo'));
      setBusy(null);
    }
  }

  /** Admins: the Excel file of Exportar a Excel, for this count's day. */
  async function descargarExcel(session: CountSession) {
    const day = madridDayKey(session.startedAt);
    setBusy('excel');
    setErr('');
    try {
      const { blob, filename } = await exportsApi.countsXlsx({ desde: day, hasta: day });
      saveBlob(blob, filename);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo descargar el Excel'));
    } finally {
      setBusy(null);
    }
  }

  async function aplicar(correctionId: string) {
    setBusy(correctionId);
    setErr('');
    try {
      await stockApi.applyDiscardedCorrection(id, correctionId);
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo aplicar la corrección'));
    } finally {
      setBusy(null);
    }
  }

  const back = (
    <Link to="/historial" className="inline-flex min-h-[var(--target-min)] items-center gap-2 text-base text-link">
      <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
      Volver a la lista
    </Link>
  );

  if (!detail) {
    return (
      <div className="space-y-4">
        {back}
        {err ? (
          <p className="text-base text-rejected-text" role="alert">
            {err}
          </p>
        ) : (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando conteo">
            <div className="h-10 w-40 rounded-lg bg-sal animate-pulse" />
            <div className="h-40 rounded-xl bg-sal animate-pulse" />
          </div>
        )}
      </div>
    );
  }

  const { session, rows, corrections, discarded } = detail;
  const abandoned = session.status === 'abandonado';
  const when = momentoConteo(session);
  const fecha = fechaOperativa(when);
  const showGroups = rows.some((r) => r.compulsory) && rows.some((r) => !r.compulsory);
  const firstOptional = rows.findIndex((r) => !r.compulsory);

  return (
    <div className="space-y-6" data-testid="resumen-conteo">
      {back}
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold text-text">{session.countedByName || 'Sin nombre'}</h1>
          {corregido(session) && !abandoned ? <Badge tone="pending">Corregido</Badge> : null}
          {abandoned ? <Badge tone="neutral">Abandonado</Badge> : null}
        </div>
        <p className="text-base text-text">
          {fecha.charAt(0).toUpperCase() + fecha.slice(1)}, <span className="tabular-nums">{horaOperativa(when)}</span>
          {session.turno ? <span>, {TURNO_LABEL[session.turno]}</span> : null}
        </p>
      </div>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}

      {isAdmin && !abandoned ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" loading={busy === 'corregir'} disabled={busy !== null} onClick={() => void corregir()}>
            Corregir
          </Button>
          <Button
            variant="secondary"
            loading={busy === 'excel'}
            disabled={busy !== null}
            onClick={() => void descargarExcel(session)}
            data-testid="historial-excel"
          >
            Descargar Excel
          </Button>
        </div>
      ) : null}

      {abandoned ? <p className="text-base text-text">No se envió: no cambió el stock.</p> : null}

      {rows.length === 0 ? (
        <p className="text-base text-text-muted">No se contó ningún producto.</p>
      ) : (
        <div className="panel-table-wrap" data-testid="resumen-tabla">
          <table className="panel-table panel-table--grid">
            <thead>
              <tr>
                <th scope="col">Producto</th>
                <th scope="col" className="num">
                  Valor
                </th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <FilaConGrupo
                  key={row.productId}
                  row={row}
                  group={showGroups && i === 0 ? 'Obligatorios' : showGroups && i === firstOptional ? 'Opcionales' : null}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {corrections.length > 0 ? (
        <section className="space-y-2" aria-label="Correcciones">
          <h2 className="text-lg font-semibold text-text">Correcciones</h2>
          <div className="panel-table-wrap">
            <table className="panel-table panel-table--grid">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col">Cambio</th>
                  <th scope="col">Quién</th>
                  <th scope="col" className="num">
                    Hora
                  </th>
                </tr>
              </thead>
              <tbody>
                {corrections.map((c) => (
                  <tr key={c.id}>
                    <td className="text-text">{c.productName || 'Sin nombre'}</td>
                    <td className="whitespace-nowrap tabular-nums text-text">
                      {`de ${fmtNum(c.oldQty)} a ${qtyText(c.newQty, c.unitAbrev || '')}`}
                    </td>
                    <td className="text-text">{c.employeeName || 'Sin nombre'}</td>
                    <td className="num text-text">{c.createdAt ? horaOperativa(c.createdAt) : 'Sin hora'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {isAdmin && discarded.length > 0 ? (
        <section className="space-y-2" aria-label="Correcciones no enviadas">
          <h2 className="text-lg font-semibold text-text">Correcciones no enviadas</h2>
          <ul className="space-y-2">
            {discarded.map((dc) => (
              <li key={dc.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base text-text tabular-nums">
                  {correctionText(dc.productName, dc.sentQty, dc.discardedQty, dc.unitAbrev)}
                </span>
                {dc.appliedAt ? (
                  <Badge tone="approved">Aplicada</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    loading={busy === dc.id}
                    disabled={busy !== null}
                    onClick={() => void aplicar(dc.id)}
                  >
                    Aplicar corrección
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function FilaConGrupo({ row, group }: { row: FilaResumen; group: string | null }) {
  return (
    <>
      {group ? (
        <tr className="estado-group">
          <th scope="rowgroup" colSpan={3} className="text-sm font-semibold text-text-muted">
            {group}
          </th>
        </tr>
      ) : null}
      <tr data-testid="resumen-fila" data-product-id={row.productId}>
        <td className="text-text">{row.name}</td>
        <td className="num font-semibold text-text">
          <span data-testid="resumen-valor">{qtyText(row.qty, row.unit)}</span>
        </td>
        <EstadoCell row={row} />
      </tr>
    </>
  );
}
