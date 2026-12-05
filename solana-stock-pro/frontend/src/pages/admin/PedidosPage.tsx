import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PurchaseOrder } from '../../api/client';
import { ordersApi } from '../../api/client';
import { SolanaButton } from '../../components/SolanaButton';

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

export default function PedidosPage() {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selected, setSelected] = useState<PurchaseOrder | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { orders: rows } = await ordersApi.list();
      setOrders(rows);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openOrder(order: PurchaseOrder) {
    setErr('');
    setMsg('');
    try {
      const { order: full } = await ordersApi.get(order.id);
      setSelected(full);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo abrir el pedido');
    }
  }

  async function receive() {
    if (!selected) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { order } = await ordersApi.receive(selected.id);
      setSelected(order);
      setMsg('Recepción registrada. El stock ya incluye la entrada.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo recibir el pedido');
    } finally {
      setBusy(false);
    }
  }

  async function reopen() {
    if (!selected || selected.status !== 'recibido') return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { order } = await ordersApi.reopen(selected.id);
      setSelected(order);
      setMsg('Pedido reabierto. La recepción se compensó en el libro de stock.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo reabrir el pedido');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!selected) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { order } = await ordersApi.cancel(selected.id);
      setSelected(order);
      setMsg('Pedido cancelado. El stock no cambia.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cancelar el pedido');
    } finally {
      setBusy(false);
    }
  }

  if (selected) {
    const badge = statusBadge(selected.status);
    return (
      <div className="space-y-4 max-w-3xl">
        <SolanaButton variant="secondary" onClick={() => setSelected(null)}>
          ← Volver
        </SolanaButton>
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
        {err && <p className="text-sm text-rejected-text">{err}</p>}
        {msg && <p className="text-sm text-approved-text">{msg}</p>}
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
                      {line.purchaseFormat || '—'}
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
        {selected.status === 'enviado' && (
          <div className="flex flex-wrap gap-2">
            <SolanaButton disabled={busy} onClick={() => receive()}>
              Recibir en stock
            </SolanaButton>
            <SolanaButton variant="secondary" disabled={busy} onClick={() => cancel()}>
              Cancelar pedido
            </SolanaButton>
          </div>
        )}
        {selected.status === 'recibido' && (
          <div className="space-y-2">
            <p className="text-sm text-text-muted">
              Recibido{' '}
              {selected.receivedAt
                ? new Date(selected.receivedAt).toLocaleString('es-ES', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : ''}
              . La entrada quedó en el libro de stock.
            </p>
            <SolanaButton variant="secondary" disabled={busy} onClick={() => reopen()}>
              Reabrir pedido
            </SolanaButton>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Historial de pedidos</h1>
          <p className="text-sm text-text-muted mt-1">Pedidos lanzados a proveedores. Recibir suma la entrada al stock.</p>
        </div>
        <Link to="/admin/planificar" className="text-sm font-semibold text-teja hover:underline underline-offset-2">
          Planificar pedido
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
                      onClick={() => openOrder(order)}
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
