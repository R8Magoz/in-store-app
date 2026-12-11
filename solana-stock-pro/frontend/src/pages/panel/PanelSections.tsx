/**
 * Panel sections below the figures: Estado de los productos, Pedidos por proveedor,
 * Recepción, Tendencias de uso and Registro. Every list holds up as data grows: tables
 * cap their height or end with "Ver más", scroll sideways on phones with the first column
 * frozen (.panel-table), and every section has a one-sentence empty state.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  Panel,
  PanelDoneSupplier,
  PanelFigure,
  PanelPendingSupplier,
  PanelRegistro,
} from '../../api/client';
import { Button } from '../../components/Button';
import { STOCK_LEVEL_TEXT_CLASS, VALOR_INUSUAL_CLASS } from '../../lib/stockLevel';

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

/* ------------------------------------------------------------------ Estado */

export function EstadoSection({
  estado,
  filter,
}: {
  estado: Panel['estado'];
  filter: PanelFigure['status'] | null;
}) {
  const [showOk, setShowOk] = useState(false);
  const rows = estado.rows.filter((r) => (filter ? r.status === filter : showOk || r.status !== 'ok'));
  return (
    <section className="space-y-2" aria-labelledby="estado-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="estado-title" className="text-xl font-semibold text-text">
          Estado de los productos
        </h2>
        <label className="inline-flex items-center gap-2 min-h-[var(--target-min)] text-base text-text cursor-pointer">
          <input
            type="checkbox"
            className="size-5 accent-teja"
            checked={showOk}
            onChange={(e) => setShowOk(e.target.checked)}
          />
          Mostrar también los correctos ({estado.correctCount})
        </label>
      </div>
      <p className="text-sm text-text-muted">
        Según el último conteo. Primero lo más urgente. Un valor inusual se marca debajo del nombre. Las tres cifras
        de arriba filtran esta lista.
      </p>
      {rows.length === 0 ? (
        <EmptyLine>
          {estado.rows.length === 0
            ? 'Aún no hay ningún conteo enviado con productos.'
            : 'Ningún producto en este estado.'}
        </EmptyLine>
      ) : (
        <div className="panel-table-wrap max-h-[30rem]" data-testid="estado-table">
          <table className="panel-table">
            <thead>
              <tr>
                <th scope="col">Producto</th>
                <th scope="col">Estado</th>
                <th scope="col" className="num">
                  Stock
                </th>
                <th scope="col" className="num">
                  Mínimo
                </th>
                <th scope="col" className="num">
                  Máximo
                </th>
                <th scope="col">Así desde</th>
                <th scope="col">Proveedor</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.productId} data-testid="estado-row" data-status={r.status}>
                  <th scope="row" className="font-semibold text-text min-w-[9rem]">
                    {r.name}
                    {r.inusual ? <span className={`block text-sm font-normal ${VALOR_INUSUAL_CLASS}`}>{r.inusual}</span> : null}
                  </th>
                  <td className={`font-semibold min-w-[8rem] ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}>{r.statusText}</td>
                  <td className={`num font-semibold ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}>{r.stockText}</td>
                  <td className="num text-text">{r.minText}</td>
                  <td className="num text-text">{r.maxText}</td>
                  <td className="text-text whitespace-nowrap">{r.sinceText}</td>
                  <td className="text-text-muted whitespace-nowrap">{r.supplierName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Pedidos */

function PendingBlock({
  s,
  busy,
  onHecho,
  onCopy,
}: {
  s: PanelPendingSupplier;
  busy: boolean;
  onHecho: () => void;
  onCopy: () => void;
}) {
  return (
    <article className="card space-y-3" data-testid="pedido-proveedor" data-supplier={s.name}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-lg font-semibold text-text">
            {s.name}
            {s.lastHechoText ? (
              <span className="ml-2 text-sm font-semibold text-flag whitespace-nowrap">{s.lastHechoText}</span>
            ) : null}
          </h3>
          {s.deadlineText ? <p className="text-base font-semibold text-text">{s.deadlineText}</p> : null}
          {s.howText ? <p className="text-sm text-text-muted">{s.howText}</p> : null}
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="secondary" onClick={onCopy}>
            Copiar tabla
          </Button>
          <Button onClick={onHecho} loading={busy}>
            Hecho
          </Button>
        </div>
      </div>
      <div className="panel-table-wrap">
        <table className="panel-table">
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
                <td className={`num font-semibold ${STOCK_LEVEL_TEXT_CLASS[r.status]}`}>{r.stockText}</td>
                <td className="num text-text">{r.minText}</td>
                <td className="num text-text">{r.usePerDayText ?? ''}</td>
                <td className="num font-bold text-text">{r.sugeridoText}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function DoneBlock({ s, busy, onUndo }: { s: PanelDoneSupplier; busy: boolean; onUndo: () => void }) {
  return (
    <article className="card flex flex-wrap items-center justify-between gap-3" data-testid="pedido-hecho" data-supplier={s.name}>
      <div className="min-w-0">
        <h3 className="text-lg font-semibold text-text">{s.name}</h3>
        <p className="text-base font-semibold text-approved-text">{s.hecho.text}</p>
      </div>
      {s.canUndo ? (
        <Button variant="secondary" onClick={onUndo} loading={busy}>
          Deshacer
        </Button>
      ) : null}
    </article>
  );
}

const PROXIMOS_SHOWN = 6;

/**
 * Próximos pedidos: suppliers with Días de reparto and nothing to order (6 rows, then
 * "Ver más"), "Sin proveedor", and one last line for the suppliers without Días de reparto.
 */
function ProximosTable({ pedidos }: { pedidos: Panel['pedidos'] }) {
  const [all, setAll] = useState(false);
  const shown = all ? pedidos.idle : pedidos.idle.slice(0, PROXIMOS_SHOWN);
  const rotura = pedidos.sinProveedor.enRotura;
  return (
    <div className="space-y-2">
      <div className="panel-table-wrap" data-testid="proximos-pedidos">
        <table className="panel-table">
          <thead>
            <tr>
              <th scope="col">Próximos pedidos</th>
              <th scope="col">Cuándo</th>
              <th scope="col">Ahora mismo</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.supplierId} data-testid="proximo-row">
                <th scope="row" className="font-normal text-text min-w-[9rem]">
                  {s.name}
                </th>
                <td className="text-text">{s.whenText}</td>
                <td className="text-approved-text whitespace-nowrap">Nada que pedir</td>
              </tr>
            ))}
            <tr>
              <th scope="row" className="font-normal text-text">
                Sin proveedor
              </th>
              <td>
                <Link className="text-link underline-offset-2 hover:underline" to="/ajustes/productos">
                  Asigna un proveedor en Ajustes
                </Link>
              </td>
              <td className={rotura ? 'text-status-rotura font-semibold' : 'text-text-muted'}>
                {rotura === 0 ? 'Ninguno en rotura' : `${rotura} ${rotura === 1 ? 'producto' : 'productos'} en rotura`}
              </td>
            </tr>
            {pedidos.sinDias > 0 ? (
              <tr data-testid="proximos-sin-dias">
                <td colSpan={3} className="text-text">
                  {pedidos.sinDias === 1 ? '1 proveedor sin días de reparto.' : `${pedidos.sinDias} proveedores sin días de reparto.`}{' '}
                  <Link className="text-link underline-offset-2 hover:underline" to="/ajustes/proveedores">
                    {pedidos.sinDias === 1 ? 'Configúralo en Ajustes, Proveedores.' : 'Configúralos en Ajustes, Proveedores.'}
                  </Link>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {!all && pedidos.idle.length > PROXIMOS_SHOWN ? (
        <Button variant="secondary" onClick={() => setAll(true)}>
          Ver más
        </Button>
      ) : null}
    </div>
  );
}

export function PedidosSection({
  pedidos,
  busyId,
  onHecho,
  onUndo,
  onCopy,
}: {
  pedidos: Panel['pedidos'];
  busyId: string | null;
  onHecho: (supplierId: string) => void;
  onUndo: (hechoId: string) => void;
  onCopy: (s: PanelPendingSupplier) => void;
}) {
  const nothing = !pedidos.pending.length && !pedidos.done.length && !pedidos.idle.length && !pedidos.sinDias;
  return (
    <section className="space-y-3" aria-labelledby="pedidos-title">
      <SectionHeading id="pedidos-title" title="Pedidos por proveedor" aside={pedidos.headline} />
      <p className="text-sm text-text-muted">
        Hecho solo marca que el pedido está hecho; no se apunta la cantidad. La entrega se ve sola en Recepción cuando el
        stock sube. Cómo se calcula el sugerido: el uso al día de las últimas 4 semanas, sacado de los conteos (por día
        de la semana cuando hay datos), durante los días hasta la entrega que sigue a la de este pedido, con un 15 % de
        reserva, sin bajar del mínimo, sin pasar del máximo y redondeado al formato de compra. Los productos que se
        cuentan una vez por semana se reponen hasta el mínimo. No conoce festivos ni eventos: revisa esos días a mano.
      </p>
      {nothing ? <EmptyLine>Ningún proveedor tiene productos asignados todavía.</EmptyLine> : null}
      {pedidos.pending.map((s) => (
        <PendingBlock
          key={s.supplierId}
          s={s}
          busy={busyId === s.supplierId}
          onHecho={() => onHecho(s.supplierId)}
          onCopy={() => onCopy(s)}
        />
      ))}
      {pedidos.done.map((s) => (
        <DoneBlock key={s.supplierId} s={s} busy={busyId === s.hecho.id} onUndo={() => onUndo(s.hecho.id)} />
      ))}
      {!nothing ? <ProximosTable pedidos={pedidos} /> : null}
    </section>
  );
}

/* ------------------------------------------------------------------ Recepción */

export function RecepcionSection({ rows }: { rows: Panel['recepcion'] }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <section className="space-y-2" aria-labelledby="recepcion-title">
      <SectionHeading id="recepcion-title" title="Recepción" aside="Lo que subió entre dos conteos, últimos 7 días" />
      <p className="text-sm text-text-muted">
        La subida es la diferencia entre dos conteos seguidos, ya descontado lo que se usó ese día, así que la entrega real
        fue igual o mayor. La columna Hecho dice quién lo marcó y cuándo; la app supone que la subida es ese pedido. Nadie
        tiene que apuntar nada.
      </p>
      {rows.length === 0 ? (
        <EmptyLine>No ha subido nada en los últimos 7 días.</EmptyLine>
      ) : (
        <>
          <div className="panel-table-wrap">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Subió</th>
                  <th scope="col">Hecho</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const expanded = open[i];
                  const list = expanded ? r.rises : r.rises.slice(0, 3);
                  const more = r.rises.length - 3;
                  return (
                    <tr key={`${r.day}-${r.supplierName}-${r.kind}`}>
                      <th scope="row" className="font-normal text-text whitespace-nowrap">
                        {r.dayText}
                      </th>
                      <td className="text-text-muted min-w-[8rem]">{r.supplierName}</td>
                      <td className="text-text min-w-[14rem]">
                        {r.kind === 'sin_subida' ? (
                          <span className="font-semibold text-status-rotura">No ha subido nada</span>
                        ) : (
                          <>
                            {list.join(', ')}
                            {more > 0 && !expanded ? (
                              <>
                                {' '}
                                <button
                                  type="button"
                                  className="text-flag font-semibold min-h-[var(--target-min)]"
                                  onClick={() => setOpen({ ...open, [i]: true })}
                                >
                                  y {more} más
                                </button>
                              </>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td className={`min-w-[12rem] ${r.warning ? 'text-status-maximo' : r.hechoText === 'Nadie marcó Hecho' ? 'text-text-muted' : 'text-approved-text'}`}>
                        {r.hechoText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!all && rows.length > 10 ? (
            <Button variant="secondary" onClick={() => setAll(true)}>
              Ver más
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Tendencias */

export function TendenciasSection({ rows }: { rows: Panel['tendencias'] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <section className="space-y-2" aria-labelledby="tendencias-title">
      <SectionHeading id="tendencias-title" title="Tendencias de uso" aside="Los 8 con más cambio" />
      {rows.length === 0 ? (
        <EmptyLine>Aún no hay datos suficientes: hacen falta al menos 14 días de conteos diarios.</EmptyLine>
      ) : (
        <>
          <div className="panel-table-wrap">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col" className="num">
                    Últimos 7 días
                  </th>
                  <th scope="col" className="num">
                    7 días anteriores
                  </th>
                  <th scope="col" className="num">
                    Media de 4 semanas
                  </th>
                  <th scope="col" className="num">
                    Cambio
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.productId}>
                    <th scope="row" className="font-normal text-text min-w-[9rem]">
                      {r.name}
                    </th>
                    <td className="num text-text">{r.last7Text}</td>
                    <td className="num text-text">{r.prev7Text}</td>
                    <td className="num text-text">{r.avg4wText}</td>
                    <td className={`num ${r.highlight ? 'font-bold text-flag' : 'text-text-muted'}`}>{r.changeText}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!all && rows.length > 8 ? (
            <Button variant="secondary" onClick={() => setAll(true)}>
              Ver todos
            </Button>
          ) : null}
        </>
      )}
      <p className="text-sm text-text-muted">
        Uso calculado a partir de los conteos, en periodos de 7 días completos para comparar igual con igual. Cambio
        frente a la media de 4 semanas; por encima del 15 % se resalta. Solo productos que se cuentan a diario con datos
        suficientes.
      </p>
    </section>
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
      <SectionHeading id="registro-title" title="Registro" aside="Conteos enviados, del más reciente al más antiguo" />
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
