import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Family, StockProduct, StockMovement } from '../../api/client';
import { catalogueApi, stockApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';
import { tokenSwatch } from '../admin/catalogo/colorTokens';
import { StockBar } from '../../components/StockBar';
import { statusBadge } from './stockStatus';

type Props = { basePath: string };

export default function StockPage({ basePath }: Props) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [selected, setSelected] = useState<StockProduct | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [showMove, setShowMove] = useState(false);
  const [moveType, setMoveType] = useState<'inicial' | 'entrada' | 'salida_manual'>('entrada');
  const [moveQty, setMoveQty] = useState('');
  const [moveReason, setMoveReason] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ products: rows }, famRes] = await Promise.all([
        stockApi.list({ q: q.trim() || undefined, familyId: familyId || undefined }),
        catalogueApi.families(),
      ]);
      setProducts(rows);
      setFamilies(famRes.families);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el stock');
    }
  }, [q, familyId]);

  useEffect(() => {
    load();
  }, [load]);

  async function openProduct(p: StockProduct) {
    setSelected(p);
    setShowMove(false);
    try {
      const { movements: m, quantity } = await stockApi.movements(p.id);
      setMovements(m);
      setSelected({ ...p, quantity });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    }
  }

  async function submitMovement() {
    if (!selected) return;
    setErr('');
    try {
      const qty = Number(String(moveQty).replace(',', '.'));
      await stockApi.createMovement({
        productId: selected.id,
        type: moveType,
        quantity: qty,
        reason: moveReason.trim(),
      });
      setShowMove(false);
      setMoveQty('');
      setMoveReason('');
      await load();
      await openProduct(selected);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo registrar el movimiento');
    }
  }

  if (selected) {
    const badge = statusBadge(selected.status);
    return (
      <div className="space-y-4">
        <SolanaButton type="button" variant="secondary" onClick={() => setSelected(null)}>
          ← Volver
        </SolanaButton>
        <div>
          <h1 className="text-xl md:text-2xl text-text font-semibold">{selected.name}</h1>
          <p className="text-sm text-text-muted mt-1">
            Stock: <span className="font-semibold text-text">{selected.quantity}</span>{' '}
            {selected.unitAbrev || ''}
            <span className={`ml-2 inline-block text-xs font-bold px-2 py-0.5 rounded ${badge.className}`}>
              {badge.label}
            </span>
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <SolanaButton type="button" onClick={() => setShowMove((v) => !v)}>
              Nuevo movimiento
            </SolanaButton>
          </div>
        )}
        {showMove && (
          <div className="rounded-xl border border-border bg-sal p-4 space-y-3 shadow-card">
            <select
              className="inp"
              value={moveType}
              onChange={(e) => setMoveType(e.target.value as typeof moveType)}
            >
              <option value="entrada">Entrada</option>
              <option value="salida_manual">Salida manual</option>
              <option value="inicial">Inicial</option>
            </select>
            <input
              className="inp text-base"
              inputMode="decimal"
              placeholder="Cantidad"
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
            />
            <input
              className="inp"
              placeholder="Motivo"
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
            />
            <SolanaButton type="button" onClick={submitMovement}>
              Guardar movimiento
            </SolanaButton>
          </div>
        )}
        {err && <p className="text-sm text-rejected-text">{err}</p>}
        <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
          {movements.length === 0 ? (
            <li className="px-4 py-3 text-sm text-text-muted">Sin movimientos.</li>
          ) : (
            movements.map((m) => (
              <li key={m.id} className="px-4 py-3 text-sm flex justify-between gap-3">
                <div>
                  <p className="font-semibold text-text">
                    {m.quantity > 0 ? '+' : ''}
                    {m.quantity} · {m.type}
                  </p>
                  <p className="text-xs text-text-muted">{m.reason || '—'}</p>
                </div>
                <time className="text-xs text-text-faint shrink-0">
                  {new Date(m.occurredAt).toLocaleString('es-ES')}
                </time>
              </li>
            ))
          )}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Stock</h1>
          <p className="text-sm text-text-muted mt-1">
            Cantidades derivadas del ledger de movimientos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`${basePath}/merma`}>
            <SolanaButton type="button" variant="secondary">
              Registrar merma
            </SolanaButton>
          </Link>
          <Link to={`${basePath}/conteo`}>
            <SolanaButton type="button">Conteo</SolanaButton>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          className="inp max-w-xs text-base"
          placeholder="Buscar…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar producto"
        />
        <select className="inp md:hidden" value={familyId} onChange={(e) => setFamilyId(e.target.value)} aria-label="Elegir familia">
          <option value="">Todas las familias</option>
          {families.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>
      <div className="hidden md:flex flex-wrap gap-1.5" aria-label="Familia">
        <button
          type="button"
          onClick={() => setFamilyId('')}
          className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border ${
            familyId === '' ? 'bg-azulejo text-sal border-azulejo' : 'bg-sal text-text-muted border-border'
          }`}
        >
          Todas
        </button>
        {families.map((f) => (
          <button
            type="button"
            key={f.id}
            onClick={() => setFamilyId((prev) => (prev === f.id ? '' : f.id))}
            className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border ${
              familyId === f.id ? 'bg-azulejo text-sal border-azulejo' : 'bg-sal text-text-muted border-border'
            }`}
          >
            {f.name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Estado">
        {(
          [
            ['', 'Todos'],
            ['sin_stock', 'Sin stock'],
            ['bajo_minimo', 'Bajo mínimo'],
            ['ok', 'OK'],
            ['sobre_objetivo', 'Sobre objetivo'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={label}
            type="button"
            onClick={() => setStatus(id)}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border ${
              status === id ? 'bg-text text-sal border-text' : 'bg-sal text-text border-border'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {err && <p className="text-sm text-rejected-text">{err}</p>}

      <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
        {products
          .filter((p) => !status || p.status === status)
          .map((p) => {
          const badge = statusBadge(p.status);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => openProduct(p)}
                className="w-full flex flex-col gap-2 px-4 py-3 text-left hover:bg-alpha-teja-4 min-h-[56px]"
              >
                <span className="flex items-center gap-3 w-full">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tokenSwatch(p.familyColorToken)}`} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-text truncate">{p.name}</span>
                    <span className="block text-xs text-text-muted">
                      {p.familyName || 'Sin familia'} · mín {p.minStock} · obj {p.targetStock}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-bold text-text">
                      {p.quantity} {p.unitAbrev || ''}
                    </span>
                    <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${badge.className}`}>
                      {badge.label}
                    </span>
                  </span>
                </span>
                <StockBar actual={p.quantity} minimo={p.minStock} objetivo={p.targetStock} unidad={p.unitAbrev || ''} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
