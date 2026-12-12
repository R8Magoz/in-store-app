import { useCallback, useEffect, useState } from 'react';
import type { ProductHit } from '../../api/client';
import { catalogueApi, userFacingApiError} from '../../api/client';
import { tokenSwatch } from '../admin/catalogo/colorTokens';

export default function ProductosPage() {
  const [products, setProducts] = useState<ProductHit[]>([]);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { products: rows } = await catalogueApi.products({ q: q.trim() || undefined, limit: 500 });
      setProducts(rows);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudieron cargar los productos'));
    }
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-page text-text">Productos</h1>
        <p className="text-secondary text-text-muted mt-1">
          Catálogo de referencia: nombre, familia y unidad base.
        </p>
      </div>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar producto…"
        className="inp max-w-xs"
        aria-label="Buscar producto"
      />

      {err && <p className="text-secondary text-rejected-text">{err}</p>}

      {products.length === 0 && !err ? (
        <p className="text-secondary text-text-muted py-8">No hay productos activos.</p>
      ) : (
        <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
          {products.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3 min-h-[52px]">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${tokenSwatch(p.familyColorToken)}`}
                aria-hidden
              />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-text truncate">{p.name}</p>
                <p className="text-secondary text-text-muted">
                  {[p.familyName, p.unitAbrev || p.unitName].filter(Boolean).join(', ') || 'Sin datos'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
