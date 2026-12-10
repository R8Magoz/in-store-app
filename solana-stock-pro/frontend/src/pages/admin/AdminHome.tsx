import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CountSession, StockProduct } from '../../api/client';
import { stockApi, userFacingApiError} from '../../api/client';

export default function AdminHome() {
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lastCount, setLastCount] = useState<CountSession | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ products: rows }, { sessions }] = await Promise.all([
          stockApi.list(),
          stockApi.listSessions('cerrado'),
        ]);
        if (cancelled) return;
        setProducts(rows);
        setLastCount(sessions[0] ?? null);
      } catch (e) {
        if (!cancelled) setErr(userFacingApiError(e, 'No se pudo cargar el resumen'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Legacy page (removed by the Panel PR): only kept compiling against the new statuses.
  const sinStock = products.filter((p) => p.quantity <= 0).length;
  const isCritical = (p: StockProduct) => p.minStock > 0 && p.quantity <= p.minStock * 0.5;
  const critico = products.filter(isCritical).length;
  const bajo = products.filter((p) => p.status === 'en_rotura' && !isCritical(p)).length;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-text">Inicio</h1>
        <p className="text-text-muted text-sm max-w-2xl mt-1 leading-relaxed">
          Control de stock de la tienda. Revisa niveles, planifica el pedido y cierra el conteo.
        </p>
      </div>
      {err && <p className="text-sm text-rejected-text">{err}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link to="/admin/planificar?nivel=critico" className="card">
          <p className="text-[10px] font-semibold uppercase text-rejected-text">Stock crítico</p>
          <p className="text-3xl text-text mt-1">{critico}</p>
          <p className="text-xs text-text-muted mt-1">A la mitad del mínimo o menos</p>
        </Link>
        <Link to="/admin/stock" className="card">
          <p className="text-[10px] font-semibold uppercase text-pending-text">Bajo mínimo</p>
          <p className="text-3xl text-text mt-1">{bajo}</p>
          <p className="text-xs text-text-muted mt-1">Sin stock: {sinStock}</p>
        </Link>
        <Link to="/admin/log-conteos" className="card">
          <p className="text-[10px] font-semibold uppercase text-text-muted">Último conteo</p>
          <p className="text-sm font-semibold text-text mt-2">
            {lastCount?.closedAt
              ? new Date(lastCount.closedAt).toLocaleString('es-ES', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : 'Sin cierres'}
          </p>
          <p className="text-xs text-text-muted mt-1">Log de conteos</p>
        </Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Link to="/admin/planificar" className="card">
          <span className="block font-semibold text-text">Planificar pedido</span>
          <span className="block text-xs text-text-muted mt-0.5">Sugerido por proveedor preferido</span>
        </Link>
        <Link to="/" className="card">
          <span className="block font-semibold text-text">Conteo</span>
          <span className="block text-xs text-text-muted mt-0.5">Sesión abierta y cierre</span>
        </Link>
        <Link to="/admin/stock/merma" className="card">
          <span className="block font-semibold text-text">Registrar merma</span>
          <span className="block text-xs text-text-muted mt-0.5">Caducado, roto u otro</span>
        </Link>
        <Link to="/admin/catalogo" className="card">
          <span className="block font-semibold text-text">Catálogo</span>
          <span className="block text-xs text-text-muted mt-0.5">Productos, mínimos y proveedores</span>
        </Link>
      </div>
    </div>
  );
}
