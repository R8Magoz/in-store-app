import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PurchaseOrder } from '../../api/client';
import { ordersApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';

function fmtMoney(n: number) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n);
}

function fmtQty(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function dayKey(iso: string) {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayLabel(key: string) {
  return new Date(`${key}T12:00:00`).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function groupByDay(orders: PurchaseOrder[]) {
  const map = new Map<string, PurchaseOrder[]>();
  for (const order of orders) {
    const key = dayKey(order.sentAt);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(order);
  }
  return [...map.entries()];
}

function statusBadge(status: PurchaseOrder['status']) {
  if (status === 'recibido') return { label: 'Recibido', className: 'badge badge--approved' };
  if (status === 'cancelado') return { label: 'Cancelado', className: 'badge badge--rejected' };
  return { label: 'Pendiente', className: 'badge badge--pending' };
}

/** Legacy read-only historial. Mutating pedidos APIs return 410. */
export default function PedidosPage() {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selected, setSelected] = useState<PurchaseOrder | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { orders: rows } = await ordersApi.list();
      setOrders(rows);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar el historial'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openOrder(order: PurchaseOrder) {
    setErr('');
    try {
      const { order: full } = await ordersApi.get(order.id);
      setSelected(full);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo abrir el pedido'));
    }
  }

  if (selected) {
    const badge = statusBadge(selected.status);
    return (
      <div className="space-y-4 max-w-3xl">
        <Button variant="secondary" onClick={() => setSelected(null)}>
          Volver
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl text-text">{selected.supplierName}</h1>
            <p className="text-sm text-text-muted mt-1">
              {new Date(selected.sentAt).toLocaleString('es-ES', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>
          <span className={badge.className}>{badge.label}</span>
        </div>
        <p className="text-sm text-text-muted">
          Los pedidos están deshabilitados. Usa el{' '}
          <Link to="/ajustes/resumen" className="font-semibold text-teja hover:underline">
            resumen de pedido
          </Link>
          .
        </p>
        {err && <p className="text-sm text-rejected-text">{err}</p>}
        <div className="overflow-x-auto border border-border rounded-xl bg-sal">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-text-muted border-b border-border-light">
                <th className="px-3 py-2">Producto</th>
                <th className="px-3 py-2">Cant.</th>
                <th className="px-3 py-2">Precio</th>
                <th className="px-3 py-2">Importe</th>
              </tr>
            </thead>
            <tbody>
              {(selected.lines || []).map((line) => (
                <tr key={line.id} className="border-b border-border-light last:border-0">
                  <td className="px-3 py-2">
                    <p className="font-semibold text-text">{line.productName}</p>
                    <p className="text-xs text-text-muted">
                      {line.purchaseFormat || 'Sin formato'}
                      {line.supplierSku ? ` · ${line.supplierSku}` : ''}
                    </p>
                  </td>
                  <td className="px-3 py-2">{fmtQty(line.quantity)}</td>
                  <td className="px-3 py-2">{fmtMoney(line.unitPrice)}</td>
                  <td className="px-3 py-2">{fmtMoney(line.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm font-semibold text-text">Total {fmtMoney(selected.total)}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Historial de pedidos</h1>
          <p className="text-sm text-text-muted mt-1">
            Solo consulta. Crear o recibir pedidos está deshabilitado.
          </p>
        </div>
        <Link to="/ajustes/resumen" className="text-sm font-semibold text-teja hover:underline underline-offset-2">
          Resumen de pedido
        </Link>
      </div>
      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {orders.length === 0 && !err && (
        <div className="card max-w-md">
          <p className="text-sm text-text">Todavía no hay pedidos.</p>
        </div>
      )}
      <div className="space-y-4">
        {groupByDay(orders).map(([key, dayOrders]) => (
          <section key={key} className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-text-muted capitalize">{dayLabel(key)}</h2>
            <ul className="space-y-2">
              {dayOrders.map((order) => {
                const badge = statusBadge(order.status);
                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => void openOrder(order)}
                      className="w-full text-left card flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <span className="block font-semibold text-text">{order.supplierName}</span>
                        <span className="block text-xs text-text-muted mt-0.5">
                          {new Date(order.sentAt).toLocaleString('es-ES', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}{' '}
                          · {order.lineCount} líneas
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-sm text-text">{fmtMoney(order.total)}</span>
                        <span className={badge.className}>{badge.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
