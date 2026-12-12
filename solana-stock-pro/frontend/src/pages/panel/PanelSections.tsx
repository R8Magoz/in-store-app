/**
 * Sections of the two Admin pages. Control de stock: Estado de los productos, Pedidos por
 * proveedor, Calendario de pedidos, Registro de conteos. Tendencias: Uso (no section title),
 * Recepción. Tables scroll sideways on phones with the first column frozen (.panel-table), long
 * lists end with "Ver más" or "Ver todos", and every section has a one-sentence empty state.
 */
import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type {
  Panel,
  PanelCalendario,
  PanelDoneSupplier,
  PanelFigure,
  PanelPendingSupplier,
  PanelRegistro,
  PanelStatus,
  PanelTrendRow,
} from '../../api/client';
import { Button } from '../../components/Button';
import { keepQtyTogether } from '../../lib/qtyText';
import { supplierDisplay } from '../../lib/supplierName';
import { STOCK_LEVEL_EDGE_CLASS, STOCK_LEVEL_LABEL, STOCK_LEVEL_TEXT_CLASS, VALOR_INUSUAL_CLASS } from '../../lib/stockLevel';

export function SectionHeading({ title, aside, id }: { title: string; aside?: string; id: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-xl font-semibold text-text">
        {title}
      </h2>
      {aside ? <p className="text-sm text-text-muted">{aside}</p> : null}
    </div>
  );
}

export function EmptyLine({ children }: { children: string }) {
  return <p className="card text-base text-text-muted">{children}</p>;
}

/** A white card with the title on the left and a short note on the right; tables sit flush. */
function PanelCard({
  id,
  title,
  aside,
  action,
  children,
  testId,
}: {
  id: string;
  title: string;
  aside?: string;
  action?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className="panel-card" aria-labelledby={id} data-testid={testId}>
      <div className="panel-card__head">
        <h2 id={id} className="text-xl font-semibold text-text">
          {title}
        </h2>
        {action ?? (aside ? <p className="text-sm text-text-muted">{aside}</p> : null)}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ Estado */

const ESTADO_GROUPS: PanelStatus[] = ['en_rotura', 'casi_minimo', 'encima_maximo', 'ok'];

export function EstadoSection({
  estado,
  filter,
}: {
  estado: Panel['estado'];
  filter: PanelFigure['status'] | null;
}) {
  const [showOk, setShowOk] = useState(false);
  const groups = ESTADO_GROUPS.filter((g) => (filter ? g === filter : showOk || g !== 'ok'))
    .map((status) => ({ status, rows: estado.rows.filter((r) => r.status === status) }))
    .filter((g) => g.rows.length > 0);
  return (
    <PanelCard
      id="estado-title"
      title="Estado de los productos"
      action={
        <label className="inline-flex min-h-[var(--target-min)] cursor-pointer items-center gap-2 text-base text-text">
          <input
            type="checkbox"
            className="size-5 accent-teja"
            checked={showOk}
            onChange={(e) => setShowOk(e.target.checked)}
          />
          Mostrar también los correctos ({estado.correctCount})
        </label>
      }
    >
      {groups.length === 0 ? (
        <p className="panel-card__foot">
          {estado.rows.length === 0 ? 'Aún no hay ningún conteo enviado con productos.' : 'Ningún producto en este estado.'}
        </p>
      ) : (
        <>
          <div className="panel-table-wrap max-h-[30rem]" data-testid="estado-table">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col" className="hidden sm:table-cell">
                    Proveedor
                  </th>
                  <th scope="col" className="num">
                    Stock
                  </th>
                  <th scope="col" className="num">
                    Mínimo
                  </th>
                  <th scope="col" className="num hidden sm:table-cell">
                    Máximo
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.status}>
                    {/* The label keeps the meaning when the tint can't be seen. */}
                    <tr className="estado-group" data-testid="estado-group" data-status={g.status}>
                      <th scope="colgroup" colSpan={5} className={`text-sm font-semibold ${STOCK_LEVEL_TEXT_CLASS[g.status]}`}>
                        {STOCK_LEVEL_LABEL[g.status]}, {g.rows.length}
                      </th>
                    </tr>
                    {g.rows.map((r) => (
                      <tr key={r.productId} className={`panel-tint ${STOCK_LEVEL_EDGE_CLASS[r.status]}`} data-testid="estado-row" data-status={r.status}>
                        <th scope="row" className="font-semibold text-text sm:min-w-[9rem]">
                          {r.name}
                          {r.inusual ? (
                            <span className={`ml-2 text-sm font-semibold ${VALOR_INUSUAL_CLASS}`} title={r.inusual}>
                              Valor inusual
                            </span>
                          ) : null}
                          {/* Below 640px the supplier is a muted line under the name, not a column. */}
                          <span className="block text-sm font-normal text-text-muted sm:hidden" data-testid="estado-proveedor">
                            {supplierDisplay(r.supplierName)}
                          </span>
                        </th>
                        <td className="hidden whitespace-nowrap text-text sm:table-cell">{supplierDisplay(r.supplierName)}</td>
                        <td className={`num font-bold ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}>{r.stockText}</td>
                        <td className="num text-text">{r.minText}</td>
                        <td className="num hidden text-text sm:table-cell">{r.maxText}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {estado.footText ? <p className="panel-card__foot" data-testid="estado-pie">{estado.footText}</p> : null}
        </>
      )}
    </PanelCard>
  );
}

/* ------------------------------------------------------------------ Pedidos */

function PendingBlock({ s, busy, onHecho }: { s: PanelPendingSupplier; busy: boolean; onHecho: () => void }) {
  return (
    <article className="card space-y-2 py-3 sm:py-3" data-testid="pedido-proveedor" data-supplier={s.name}>
      {/* Line 1: the name, and "Último Hecho" small and muted on the right. Line 2: the weekday rule,
          and the conditions small on the right. Long text wraps under, never pushes the name. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="min-w-0 break-words text-lg font-semibold text-text">{supplierDisplay(s.name)}</h3>
            {s.lastHechoShort ? (
              <span className="text-sm text-text-muted" data-testid="pedido-ultimo-hecho">
                {s.lastHechoShort}
              </span>
            ) : null}
          </div>
          {s.ruleText || s.conditionsText ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              {s.ruleText ? (
                <p className="min-w-0 text-base text-text" data-testid="pedido-regla">
                  {s.ruleText}
                </p>
              ) : null}
              {s.conditionsText ? (
                <p className="min-w-0 break-words text-sm text-text-muted" data-testid="pedido-condiciones">
                  {s.conditionsText}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <Button onClick={onHecho} loading={busy} className="self-start">
          Hecho
        </Button>
      </div>
      {/* Phone: one row each, no sideways scroll. The name, then "Stock 5 ud, mínimo 10 ud, uso 3 ud
          al día" (Stock in its status colour), and Sugerido on light grey on the right. */}
      <ul className="divide-y divide-border-light rounded-[var(--radius-card)] border border-border-light sm:hidden" data-testid="pedido-movil">
        {s.rows.map((r) => (
          <li key={r.productId} className="flex items-start justify-between gap-3 px-3 py-2" data-testid="pedido-movil-row">
            <div className="min-w-0 flex-1">
              <p className="break-words text-base text-text">{r.name}</p>
              <p className="text-sm text-text-muted">
                Stock <span className={`font-semibold ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}>{r.stockText}</span>
                {r.min > 0 ? `, mínimo ${r.minText}` : ''}
                {r.usePerDayText ? `, uso ${r.usePerDayText} al día` : ''}
              </p>
              {r.countedOn ? <p className="text-sm text-text-muted">{r.countedOn}</p> : null}
            </div>
            {/* A long Sugerido ("25 Tarrinas de 500 g") wraps in its own column instead of squeezing the name. */}
            <span
              className="max-w-[45%] rounded-[var(--radius-control)] bg-surface-warm px-2 py-1 text-right text-base text-text"
              data-testid="pedido-movil-sugerido"
            >
              {keepQtyTogether(r.sugeridoText)}
            </span>
          </li>
        ))}
      </ul>
      <div className="panel-table-wrap hidden sm:block">
        <table className="panel-table panel-table--grid">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col" className="num">
                Stock
              </th>
              <th scope="col" className="num">
                Mínimo
              </th>
              <th scope="col" className="num">
                Uso al día
              </th>
              <th scope="col" className="num">
                Sugerido
              </th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.productId} data-testid="pedido-row">
                <th scope="row" className="font-normal text-text min-w-[9rem]">
                  {r.name}
                  {r.countedOn ? <span className="block text-sm text-text-muted">{r.countedOn}</span> : null}
                </th>
                <td
                  className={`num panel-tint-cell font-semibold ${STOCK_LEVEL_EDGE_CLASS[r.status]} ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}
                  data-testid="pedido-stock"
                >
                  {r.stockText}
                </td>
                <td className="num text-text">{r.minText}</td>
                <td className="num text-text">{r.usePerDayText ?? ''}</td>
                <td className="num panel-calc text-text" data-testid="pedido-sugerido">
                  {r.sugeridoText}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function DoneBlock({ s, busy, onUndo }: { s: PanelDoneSupplier; busy: boolean; onUndo: () => void }) {
  // One line: the name on the left; "Marcado hecho por Marc a las 22:34" and Deshacer on the right.
  return (
    <article className="card flex flex-wrap items-center gap-x-4 gap-y-1 py-2 sm:py-2" data-testid="pedido-hecho" data-supplier={s.name}>
      <h3 className="min-w-0 flex-1 break-words text-lg font-semibold text-text">{supplierDisplay(s.name)}</h3>
      <p className="text-base text-approved-text">{s.hecho.text}</p>
      {s.canUndo ? (
        <Button variant="secondary" onClick={onUndo} loading={busy}>
          Deshacer
        </Button>
      ) : null}
    </article>
  );
}

/** Products without a supplier that are in rotura: one line under Pedidos por proveedor. */
function SinProveedorLine({ enRotura }: { enRotura: number }) {
  if (enRotura === 0) return null;
  return (
    <p className="text-base text-text" data-testid="pedidos-sin-proveedor">
      <span className="font-semibold text-status-rotura">
        Sin proveedor: {enRotura === 1 ? '1 producto en rotura.' : `${enRotura} productos en rotura.`}
      </span>{' '}
      <Link className="text-link underline-offset-2 hover:underline" to="/admin/productos">
        Asigna un proveedor en Admin, Productos.
      </Link>
    </p>
  );
}

export function PedidosSection({
  pedidos,
  busyId,
  onHecho,
  onUndo,
}: {
  pedidos: Panel['pedidos'];
  busyId: string | null;
  onHecho: (supplierId: string) => void;
  onUndo: (hechoId: string) => void;
}) {
  const nothing = !pedidos.pending.length && !pedidos.done.length;
  return (
    <section className="space-y-3" aria-labelledby="pedidos-title">
      <SectionHeading id="pedidos-title" title="Pedidos por proveedor" />
      {nothing ? <EmptyLine>Nada que pedir ahora.</EmptyLine> : null}
      {pedidos.pending.map((s) => (
        <PendingBlock
          key={s.supplierId}
          s={s}
          busy={busyId === s.supplierId}
          onHecho={() => onHecho(s.supplierId)}
        />
      ))}
      {pedidos.done.map((s) => (
        <DoneBlock key={s.supplierId} s={s} busy={busyId === s.hecho.id} onUndo={() => onUndo(s.hecho.id)} />
      ))}
      <SinProveedorLine enRotura={pedidos.sinProveedor.enRotura} />
    </section>
  );
}

/* ------------------------------------------------------------------ Recepción */

const RECEPCION_ESTADO_CLASS: Record<Panel['recepcion'][number]['kind'], string> = {
  recibido: 'text-status-ok',
  no_ha_llegado: 'text-status-rotura',
  sin_pedido: VALOR_INUSUAL_CLASS,
};

/** Recepción: one row per supplier delivery, newest first, the last 7 days. Products is the main column. */
export function RecepcionSection({ rows }: { rows: Panel['recepcion'] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <PanelCard id="recepcion-title" title="Recepción" aside="Últimos 7 días" testId="recepcion">
      {rows.length === 0 ? (
        <p className="panel-card__foot">No ha subido nada en los últimos 7 días.</p>
      ) : (
        <>
          {/* Phone: the day and supplier on one bold line, the products under it, the Estado as coloured text. */}
          <ul className="divide-y divide-border-light border-t border-border-light sm:hidden" data-testid="recepcion-lista">
            {shown.map((r) => (
              <li key={`${r.day}-${r.supplierName}-${r.kind}`} className="space-y-0.5 px-4 py-3" data-kind={r.kind}>
                <p className="text-base font-semibold text-text">
                  {r.dayText}, {supplierDisplay(r.supplierName)}
                </p>
                <p className="text-base text-text">{keepQtyTogether(r.productsText)}</p>
                <p className={`text-base font-semibold ${RECEPCION_ESTADO_CLASS[r.kind]}`}>{r.estado}</p>
              </li>
            ))}
          </ul>
          <div className="panel-table-wrap hidden sm:block">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col" className="w-full">
                    Productos que han subido
                  </th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={`${r.day}-${r.supplierName}-${r.kind}`} data-testid="recepcion-row" data-kind={r.kind}>
                    <th scope="row" className="whitespace-nowrap font-normal text-text">
                      {r.dayText}
                    </th>
                    <td className="min-w-[16rem] text-text" data-testid="recepcion-productos">
                      {keepQtyTogether(r.productsText)}
                    </td>
                    <td className="min-w-[12rem] text-text">{supplierDisplay(r.supplierName)}</td>
                    <td className={`whitespace-nowrap font-semibold ${RECEPCION_ESTADO_CLASS[r.kind]}`} data-testid="recepcion-estado">
                      {r.estado}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!all && rows.length > 10 ? (
            <div className="panel-card__foot">
              <Button variant="secondary" onClick={() => setAll(true)}>
                Ver más
              </Button>
            </div>
          ) : null}
        </>
      )}
    </PanelCard>
  );
}

/* ------------------------------------------------------------------ Uso */

/** Two thin bars per row, scaled to the larger of the two: the last 7 days and the average before. */
function UsoBars({ now, before }: { now: number | null; before: number }) {
  const max = Math.max(now ?? 0, before, 1e-9);
  const pct = (v: number) => `${Math.max(2, Math.round((v / max) * 90))}%`;
  return (
    <svg className="uso-bars" role="img" aria-hidden="true" focusable="false">
      {now != null ? <rect className="fill-azulejo-strong" x="0" y="1" height="6" rx="3" width={pct(now)} /> : null}
      <rect className="fill-obligatorio-border" x="0" y="11" height="6" rx="3" width={pct(before)} />
    </svg>
  );
}

export function UsoSection({ rows }: { rows: PanelTrendRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.filter((r) => r.shown);
  const hidden = rows.length - rows.filter((r) => r.shown).length;
  return (
    // No section title: the page title "Tendencias" and the table's header row are enough.
    <section className="panel-card" aria-label="Uso" data-testid="uso">
      {rows.length === 0 ? (
        <p className="panel-card__foot">Aún no hay datos suficientes: hacen falta al menos 3 semanas de conteos diarios.</p>
      ) : (
        <>
          {shown.length ? (
            <ul className="divide-y divide-border-light border-t border-border-light sm:hidden" data-testid="uso-lista">
              {shown.map((r) => (
                <li key={r.productId} className="space-y-1 px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold text-text">{r.name}</span>
                    <span className="shrink-0 text-text">{r.changeText}</span>
                  </div>
                  <p className="text-sm text-text-muted">
                    Últimos 7 días {r.nowText} al día, media 4 semanas {r.beforeText}
                  </p>
                  <UsoBars now={r.nowPerDay} before={r.beforePerDay} />
                </li>
              ))}
            </ul>
          ) : null}
          {shown.length ? (
            <div className="panel-table-wrap hidden sm:block">
              <table className="panel-table">
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col" className="num">
                      Al día, últimos 7 días
                    </th>
                    <th scope="col" className="num">
                      Al día, media 4 semanas
                    </th>
                    <th scope="col" className="min-w-[10rem]">
                      Comparación
                    </th>
                    <th scope="col" className="num">
                      Cambio
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.productId} data-testid="uso-row">
                      <th scope="row" className="min-w-[12rem] font-semibold text-text">
                        {r.name}
                      </th>
                      <td className="num text-text">{r.nowText}</td>
                      <td className="num text-text">{r.beforeText}</td>
                      <td className="w-1/3 align-middle">
                        <UsoBars now={r.nowPerDay} before={r.beforePerDay} />
                      </td>
                      <td className="num text-text" data-testid="uso-cambio">
                        {r.changeText}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="panel-card__foot">Ningún producto ha cambiado un 10 % o más.</p>
          )}
          <div className="panel-card__foot flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="uso-swatch bg-azulejo-strong" aria-hidden="true" />
              Últimos 7 días
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="uso-swatch bg-obligatorio-border" aria-hidden="true" />
              Media 4 semanas
            </span>
            {!all && hidden > 0 ? (
              <button
                type="button"
                className="min-h-[var(--target-min)] font-semibold text-link underline-offset-2 hover:underline"
                onClick={() => setAll(true)}
              >
                Ver todos
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Calendario */

function CalendarCell({ entrega, pedir }: { entrega: boolean; pedir: string | null }) {
  return (
    <>
      {entrega ? <span className="block font-semibold text-status-ok">Entrega</span> : null}
      {pedir ? <span className="block font-semibold text-azulejo-strong">Pedir {pedir}</span> : null}
    </>
  );
}

export function CalendarioSection({ calendario }: { calendario: PanelCalendario }) {
  const { days, rows, sinDias } = calendario;
  // Sunday is left out when nobody orders or receives on it.
  const visible = days
    .map((d, i) => ({ ...d, i }))
    .filter((d) => d.i < 6 || rows.some((r) => r.cells[d.i].entrega || r.cells[d.i].pedir));
  const sinDiasLine =
    sinDias > 0 ? (
      <p className="panel-card__foot text-sm text-text-muted" data-testid="calendario-sin-dias">
        {sinDias === 1 ? '1 proveedor sin días de reparto.' : `${sinDias} proveedores sin días de reparto.`}{' '}
        <Link className="text-link underline-offset-2 hover:underline" to="/admin/proveedores">
          {sinDias === 1 ? 'Configúralo en Admin, Proveedores.' : 'Configúralos en Admin, Proveedores.'}
        </Link>
      </p>
    ) : null;
  return (
    <PanelCard id="calendario-title" title="Calendario de pedidos" testId="calendario">
      {rows.length === 0 ? (
        <p className="panel-card__foot">Ningún proveedor con productos tiene días de reparto.</p>
      ) : (
        <>
          {/* Laptop and tablet: a weekly grid. */}
          <div className="panel-table-wrap hidden sm:block" data-testid="calendario-tabla">
            <table className="panel-table panel-table--compact">
              <thead>
                <tr>
                  <th scope="col">Proveedor</th>
                  {visible.map((d) => (
                    <th key={d.day} scope="col" className="whitespace-nowrap text-center">
                      {d.short}
                    </th>
                  ))}
                  <th scope="col">Reglas</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.supplierId} data-testid="calendario-row" data-supplier={r.name}>
                    <th scope="row" className="min-w-[9rem] align-middle font-semibold text-text">
                      {supplierDisplay(r.name)}
                    </th>
                    {visible.map((d) => (
                      <td key={d.day} className="whitespace-nowrap text-center align-middle text-sm">
                        <CalendarCell entrega={r.cells[d.i].entrega} pedir={r.cells[d.i].pedir} />
                      </td>
                    ))}
                    <td className="whitespace-nowrap align-middle text-text" data-testid="calendario-reglas">
                      {r.reglas}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phone: a list by day. */}
          <div className="divide-y divide-border-light sm:hidden" data-testid="calendario-lista">
            {visible
              .map((d) => ({
                ...d,
                items: rows
                  .filter((r) => r.cells[d.i].entrega || r.cells[d.i].pedir)
                  .map((r) => {
                    const c = r.cells[d.i];
                    return { name: r.name, reglas: r.reglas, entrega: c.entrega, pedir: c.pedir };
                  }),
              }))
              .filter((d) => d.items.length)
              .map((d) => (
                <div key={d.day} className="space-y-1 px-4 py-3">
                  <h3 className="text-base font-semibold text-text">{d.long}</h3>
                  <ul className="space-y-1">
                    {d.items.map((it) => (
                      <li key={it.name} className="text-base text-text">
                        <p>
                          <span className="font-semibold">{supplierDisplay(it.name)}</span>,{' '}
                          {it.entrega ? <span className="font-semibold text-status-ok">entrega</span> : null}
                          {it.entrega && it.pedir ? ' y ' : null}
                          {it.pedir ? (
                            <span className="font-semibold text-azulejo-strong">pedir antes de las {it.pedir}</span>
                          ) : null}
                        </p>
                        {/* Reglas only on the days to order, under the supplier's name; never "Sin reglas" on phone. */}
                        {it.pedir && it.reglas !== 'Sin reglas' ? (
                          <p className="text-sm text-text-muted" data-testid="calendario-reglas-movil">
                            {it.reglas}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </>
      )}
      {sinDiasLine}
    </PanelCard>
  );
}

/* ------------------------------------------------------------------ Registro */

export function RegistroSection({
  registro,
  loadingMore,
  onMore,
}: {
  registro: PanelRegistro;
  loadingMore: boolean;
  onMore: () => void;
}) {
  return (
    <section className="space-y-2" aria-labelledby="registro-title">
      <SectionHeading id="registro-title" title="Registro de conteos" aside="Conteos enviados, del más reciente al más antiguo" />
      {registro.rows.length === 0 ? (
        <EmptyLine>Aún no hay ningún conteo enviado.</EmptyLine>
      ) : (
        <>
          <div className="panel-table-wrap">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col">Hora</th>
                  <th scope="col">Por</th>
                </tr>
              </thead>
              <tbody>
                {registro.rows.map((r) => (
                  <tr key={r.day} data-testid="registro-row">
                    <th scope="row" className="font-normal text-text whitespace-nowrap">
                      {r.dayText}
                    </th>
                    <td className={r.sent ? 'text-text tabular-nums' : 'font-semibold text-status-rotura'}>{r.timeText}</td>
                    <td className={r.sent ? 'text-text' : 'text-text-muted'}>{r.byText}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {registro.nextBefore ? (
            <Button variant="secondary" onClick={onMore} loading={loadingMore}>
              Ver más
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
