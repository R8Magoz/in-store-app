import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CountLine, CountSession, StockProduct } from '../../api/client';
import { stockApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';

type Props = { basePath: string };

type RowState = {
  product: StockProduct;
  value: string;
  saved?: number;
  saving?: boolean;
};

function parseQty(raw: string): number | null {
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export default function ConteoPage({ basePath }: Props) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [session, setSession] = useState<CountSession | null>(null);
  const [rows, setRows] = useState<RowState[]>([]);
  const [err, setErr] = useState('');
  const [review, setReview] = useState<CountLine[] | null>(null);
  const [closing, setClosing] = useState(false);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const load = useCallback(async () => {
    setErr('');
    try {
      const [openRes, { products }] = await Promise.all([
        stockApi.openSession(),
        stockApi.list(),
      ]);
      const open = openRes.session;
      setSession(open);
      let counted: Record<string, number> = {};
      if (open) {
        const detail = await stockApi.getSession(open.id);
        counted = Object.fromEntries(detail.lines.map((l) => [l.productId, l.countedQty]));
      }
      setRows(
        products.map((p) => ({
          product: p,
          value: counted[p.id] != null ? String(counted[p.id]) : '',
          saved: counted[p.id],
        })),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    }
  }, []);

  useEffect(() => {
    load();
    return () => {
      Object.values(timers.current).forEach(clearTimeout);
    };
  }, [load]);

  const countedCount = useMemo(
    () => rows.filter((r) => r.saved != null && String(r.value).trim() !== '').length,
    [rows],
  );

  async function startSession() {
    setErr('');
    try {
      const { session: s } = await stockApi.startSession();
      setSession(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo iniciar el conteo');
    }
  }

  function onChange(productId: string, value: string) {
    setRows((prev) => prev.map((r) => (r.product.id === productId ? { ...r, value } : r)));
    if (!session) return;
    if (timers.current[productId]) clearTimeout(timers.current[productId]);
    timers.current[productId] = setTimeout(async () => {
      const qty = parseQty(value);
      if (qty === null) return;
      setRows((prev) =>
        prev.map((r) => (r.product.id === productId ? { ...r, saving: true } : r)),
      );
      try {
        await stockApi.saveLine(session.id, { productId, countedQty: qty });
        setRows((prev) =>
          prev.map((r) =>
            r.product.id === productId ? { ...r, saved: qty, saving: false } : r,
          ),
        );
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Error al guardar línea');
        setRows((prev) =>
          prev.map((r) => (r.product.id === productId ? { ...r, saving: false } : r)),
        );
      }
    }, 400);
  }

  async function openReview() {
    if (!session) return;
    setErr('');
    try {
      const { lines } = await stockApi.getSession(session.id);
      setReview(lines);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo preparar el cierre');
    }
  }

  async function confirmClose() {
    if (!session) return;
    setClosing(true);
    setErr('');
    try {
      await stockApi.closeSession(session.id);
      setReview(null);
      setSession(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cerrar el conteo');
    } finally {
      setClosing(false);
    }
  }

  const grouped = useMemo(() => {
    const map = new Map<string, RowState[]>();
    for (const r of rows) {
      const key = r.product.familyName || 'Sin familia';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()];
  }, [rows]);

  if (review) {
    return (
      <div className="space-y-4 pb-8">
        <h1 className="text-2xl text-text">Revisar cierre</h1>
        <p className="text-sm text-text-muted">
          Esperado = stock actual al momento de revisar. Solo las diferencias generan ajuste.
        </p>
        {err && <p className="text-sm text-rejected-text">{err}</p>}
        <div className="overflow-x-auto border border-border rounded-xl bg-sal">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-text-muted border-b border-border-light">
                <th className="px-3 py-2">Producto</th>
                <th className="px-3 py-2">Esp.</th>
                <th className="px-3 py-2">Cont.</th>
                <th className="px-3 py-2">Diff</th>
              </tr>
            </thead>
            <tbody>
              {review.map((l) => {
                const diff = Number(l.diff ?? 0);
                return (
                  <tr
                    key={l.productId}
                    className={`border-b border-border-light ${diff !== 0 ? 'bg-pending-bg/40' : ''}`}
                  >
                    <td className="px-3 py-2 font-semibold">{l.productName}</td>
                    <td className="px-3 py-2">{l.expectedQty}</td>
                    <td className="px-3 py-2">{l.countedQty}</td>
                    <td className="px-3 py-2 font-bold">
                      {diff > 0 ? '+' : ''}
                      {diff}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2">
          <SolanaButton type="button" variant="secondary" onClick={() => setReview(null)}>
            Volver
          </SolanaButton>
          <SolanaButton type="button" onClick={confirmClose} disabled={closing}>
            {closing ? 'Cerrando…' : 'Confirmar cierre'}
          </SolanaButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link to={basePath} className="text-sm font-semibold text-teja hover:underline">
            ← Stock
          </Link>
          <h1 className="text-2xl md:text-3xl text-text mt-1">Conteo</h1>
          <p className="text-sm text-text-muted">
            {session
              ? `${countedCount}/${rows.length} contados`
              : 'Inicia una sesión para contar productos.'}
          </p>
        </div>
        {!session ? (
          <SolanaButton type="button" onClick={startSession}>
            Empezar conteo
          </SolanaButton>
        ) : isAdmin ? (
          <SolanaButton type="button" onClick={openReview}>
            Cerrar conteo
          </SolanaButton>
        ) : null}
      </div>

      {err && <p className="text-sm text-rejected-text">{err}</p>}

      {grouped.map(([family, items]) => (
        <section key={family} className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-text-muted px-1">{family}</h2>
          <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
            {items.map((r) => (
              <li key={r.product.id} className="px-3 py-3 flex items-center gap-3 min-h-[64px]">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-text text-sm leading-snug">{r.product.name}</p>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    {r.product.unitAbrev || 'ud'}
                    {r.product.preferredPurchaseFormat
                      ? ` · ${r.product.preferredPurchaseFormat}`
                      : ''}
                    {r.saving ? ' · guardando…' : r.saved != null ? ' · ok' : ''}
                  </p>
                </div>
                <input
                  className="inp !text-[16px] !min-h-[48px] w-[7.5rem] text-right font-bold"
                  style={{ fontSize: '16px' }}
                  inputMode="decimal"
                  disabled={!session}
                  placeholder="—"
                  value={r.value}
                  onChange={(e) => onChange(r.product.id, e.target.value)}
                  aria-label={`Cantidad ${r.product.name}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
