import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CountLine, CountSession, StockProduct } from '../../api/client';
import { stockApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';
import { AlertStrip } from '../../components/Alerts';
import { tokenSwatch } from '../admin/catalogo/colorTokens';

type Props = { basePath?: string };
type Chip = 'daily' | 'weekly' | 'all';

type LineMeta = {
  countedQty: number;
  reviewed: boolean;
};

function parseQty(raw: string): number | null {
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function fechaOperativa(iso: string) {
  return new Date(iso).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function sameLocalDay(iso?: string | null) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

function stepOf(product: StockProduct) {
  const unit = (product.unitAbrev || '').toLowerCase();
  return unit === 'ud' || unit === 'u' ? 1 : 0.1;
}

function notable(line: CountLine, product?: StockProduct) {
  const expected = Number(line.expectedQty ?? product?.quantity ?? 0);
  const counted = Number(line.countedQty);
  const diff = counted - expected;
  const big = Math.abs(diff) / Math.max(Math.abs(expected), 1) >= 0.2;
  const underMin = (product?.minStock ?? 0) > 0 && counted < (product?.minStock ?? 0);
  return big || underMin;
}

export default function ConteoPage({ basePath }: Props = {}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<CountSession | null>(null);
  const [closed, setClosed] = useState<CountSession | null>(null);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lines, setLines] = useState<Record<string, LineMeta>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [chip, setChip] = useState<Chip>('daily');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [review, setReview] = useState<CountLine[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [closing, setClosing] = useState(false);
  const loadGen = useRef(0);

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    setErr('');
    try {
      const [openRes, stockRes, closedRes] = await Promise.all([
        stockApi.openSession(),
        stockApi.list(),
        stockApi.listSessions('cerrado'),
      ]);
      let open = openRes.session;
      const latestClosed = closedRes.sessions[0] || null;
      if (!open && !sameLocalDay(latestClosed?.closedAt)) {
        try {
          const started = await stockApi.startSession();
          open = started.session;
        } catch {
          const again = await stockApi.openSession();
          open = again.session;
        }
      }
      if (gen !== loadGen.current) return;
      setSession(open);
      setProducts(stockRes.products);
      setClosed(latestClosed);
      const next: Record<string, LineMeta> = {};
      if (open) {
        const detail = await stockApi.getSession(open.id);
        if (gen !== loadGen.current) return;
        for (const line of detail.lines) {
          next[line.productId] = { countedQty: line.countedQty, reviewed: line.reviewed === true };
        }
      }
      if (gen !== loadGen.current) return;
      setLines(next);
      setDrafts({});
    } catch (e) {
      if (gen !== loadGen.current) return;
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const scoped = useMemo(() => {
    return products.filter((p) => {
      const freq = p.countFrequency === 'weekly' ? 'weekly' : 'daily';
      if (chip === 'all') return true;
      return freq === chip;
    });
  }, [products, chip]);

  const reviewedCount = scoped.filter((p) => lines[p.id]?.reviewed).length;
  const total = scoped.length;
  const pct = total > 0 ? Math.round((reviewedCount / total) * 100) : 0;
  const chipDone = total > 0 && reviewedCount === total;
  const operatingDate = session?.startedAt || closed?.closedAt || new Date().toISOString();

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string | null; products: StockProduct[] }>();
    for (const product of scoped) {
      const id = product.familyId || 'sin-familia';
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: product.familyName || 'Sin familia',
          color: product.familyColorToken || null,
          products: [],
        });
      }
      map.get(id)!.products.push(product);
    }
    const list = [...map.values()];
    for (const group of list) {
      group.products.sort((a, b) => {
        const ap = lines[a.id]?.reviewed ? 1 : 0;
        const bp = lines[b.id]?.reviewed ? 1 : 0;
        if (ap !== bp) return ap - bp;
        return a.name.localeCompare(b.name, 'es');
      });
    }
    list.sort((a, b) => {
      const ap = a.products.some((p) => !lines[p.id]?.reviewed) ? 0 : 1;
      const bp = b.products.some((p) => !lines[p.id]?.reviewed) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return a.name.localeCompare(b.name, 'es');
    });
    return list;
  }, [scoped, lines]);

  async function saveQty(product: StockProduct, qty: number) {
    if (!session) return;
    setSavingId(product.id);
    setErr('');
    setPartial(false);
    try {
      const { line } = await stockApi.saveLine(session.id, {
        productId: product.id,
        countedQty: qty,
        reviewed: true,
      });
      setLines((prev) => ({
        ...prev,
        [product.id]: { countedQty: line.countedQty, reviewed: true },
      }));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setSavingId(null);
    }
  }

  function currentQty(product: StockProduct) {
    const raw = drafts[product.id];
    if (raw != null && raw.trim() !== '') {
      const parsed = parseQty(raw);
      if (parsed != null) return parsed;
    }
    if (lines[product.id]) return lines[product.id].countedQty;
    return product.lastCountedQty ?? product.quantity;
  }

  function onStep(product: StockProduct, direction: 1 | -1) {
    const next = Math.max(0, Math.round((currentQty(product) + direction * stepOf(product)) * 1000) / 1000);
    setDrafts((prev) => ({ ...prev, [product.id]: String(next) }));
    void saveQty(product, next);
  }

  function onBlur(product: StockProduct, raw: string) {
    if (!session || raw.trim() === '') return;
    const parsed = parseQty(raw);
    if (parsed == null) {
      setErr('La cantidad contada no es válida');
      return;
    }
    void saveQty(product, parsed);
  }

  async function reabrir(product: StockProduct) {
    if (!session) return;
    const meta = lines[product.id];
    if (!meta) return;
    setSavingId(product.id);
    setErr('');
    try {
      const { line } = await stockApi.saveLine(session.id, {
        productId: product.id,
        countedQty: meta.countedQty,
        reviewed: false,
      });
      setLines((prev) => ({
        ...prev,
        [product.id]: { countedQty: line.countedQty, reviewed: false },
      }));
      setDrafts((prev) => ({ ...prev, [product.id]: String(line.countedQty) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo reabrir la línea');
    } finally {
      setSavingId(null);
    }
  }

  async function openReview(asPartial: boolean) {
    if (!session) return;
    setErr('');
    try {
      const detail = await stockApi.getSession(session.id);
      const byId = new Map(products.map((p) => [p.id, p]));
      const flagged = detail.lines.filter((line) => line.reviewed && notable(line, byId.get(line.productId)));
      setPartial(asPartial);
      setReview(flagged);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo preparar el cierre');
    }
  }

  function onTerminar() {
    if (!session) return;
    if (!chipDone) {
      setErr('Faltan productos por revisar y confirmar');
      setPartial(true);
      return;
    }
    void openReview(false);
  }

  async function confirmClose() {
    if (!session) return;
    setClosing(true);
    setErr('');
    try {
      await stockApi.closeSession(session.id, {
        frequency: chip === 'all' ? 'all' : chip,
        allowPartial: partial || !chipDone,
      });
      setReview(null);
      setPartial(false);
      setLoading(true);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cerrar el conteo');
    } finally {
      setClosing(false);
    }
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando conteo">
        <div className="h-24 rounded-xl bg-sal animate-pulse" />
        <div className="h-28 rounded-xl bg-sal animate-pulse" />
        <div className="h-28 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  if (review) {
    return (
      <div className="space-y-4 pb-8">
        <h1 className="text-2xl text-text">Revisar cierre</h1>
        <p className="text-base text-text-muted">
          Solo los productos que se alejan del stock o quedan bajo mínimo. El resto se guarda igual.
        </p>
        {err && (
          <p className="text-base text-rejected-text" role="alert">
            {err}
          </p>
        )}
        {review.length === 0 ? (
          <p className="card text-base text-text-muted">Ningún producto se aleja del stock ni queda bajo mínimo.</p>
        ) : (
          <ul className="space-y-2">
            {review.map((line) => {
              const diff = Number(line.diff ?? Number(line.countedQty) - Number(line.expectedQty ?? 0));
              return (
                <li key={line.productId} className="card flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-text">{line.productName}</p>
                    <p className="text-sm text-text-muted">
                      Esperado {fmtNum(Number(line.expectedQty ?? 0))} · Contado {fmtNum(line.countedQty)}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-text">
                    {diff > 0 ? '+' : ''}
                    {fmtNum(diff)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <SolanaButton type="button" variant="secondary" className="!min-h-12" onClick={() => setReview(null)}>
            Volver
          </SolanaButton>
          <SolanaButton type="button" className="!min-h-12" onClick={confirmClose} disabled={closing}>
            {closing ? 'Cerrando…' : 'Confirmar cierre'}
          </SolanaButton>
        </div>
      </div>
    );
  }

  const showClosedBanner = !session && closed?.status === 'cerrado' && closed.closedAt;

  return (
    <div className="space-y-4 pb-28 md:pb-24">
      <div>
        {basePath ? (
          <Link to={basePath} className="text-base font-semibold text-teja hover:underline">
            ← Stock
          </Link>
        ) : null}
        <h1 className="text-2xl text-text">Conteo del día</h1>
        <AlertStrip />
        <p className="text-base text-text capitalize">{fechaOperativa(operatingDate)}</p>
      </div>

      <div className="rounded-xl border border-border bg-sal px-3 py-3">
        <p className="text-base text-text">
          <span className="font-bold">{reviewedCount}</span> de {total} contados
        </p>
        <div className="mt-2 h-2 w-full rounded-full bg-harina border border-border overflow-hidden" aria-hidden>
          <div className="h-full bg-azulejo" style={{ width: `${pct}%` }} />
        </div>
        {showClosedBanner && (
          <div className="mt-3 rounded-lg border border-border bg-approved-bg px-3 py-2 text-approved-text">
            <p className="font-bold">Sesión cerrada</p>
            <p className="text-sm">
              Finalizada el{' '}
              {new Date(closed.closedAt as string).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Qué contar">
        {(
          [
            ['daily', 'Hoy'],
            ['weekly', 'Semana'],
            ['all', 'Todo'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setChip(id);
              setPartial(false);
            }}
            className={`min-h-12 px-4 rounded-full text-base font-semibold border ${
              chip === id ? 'bg-teja text-sal border-teja' : 'bg-sal text-text border-border'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {err && (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      )}
      {partial && isAdmin && (
        <div className="card space-y-3">
          <p className="text-base text-text">Puedes cerrar el conteo aunque queden productos de esta vista.</p>
          <SolanaButton type="button" className="!min-h-12" onClick={() => openReview(true)}>
            Cerrar igualmente
          </SolanaButton>
        </div>
      )}

      {!session && (
        <SolanaButton
          type="button"
          className="!min-h-12"
          onClick={async () => {
            setErr('');
            try {
              await stockApi.startSession();
              setLoading(true);
              await load();
            } catch (e) {
              setErr(e instanceof Error ? e.message : 'No se pudo iniciar el conteo');
            }
          }}
        >
          Empezar conteo
        </SolanaButton>
      )}

      {groups.length === 0 && <p className="card text-base text-text-muted">No hay productos en esta vista.</p>}

      {groups.map((group) => {
        const closedGroup = collapsed[group.id] === true;
        const pending = group.products.filter((p) => !lines[p.id]?.reviewed).length;
        return (
          <section key={group.id} className="space-y-2">
            <button
              type="button"
              className="w-full min-h-12 flex items-center justify-between gap-3 text-left"
              aria-expanded={!closedGroup}
              onClick={() => setCollapsed((prev) => ({ ...prev, [group.id]: !closedGroup }))}
            >
              <span className="text-lg font-semibold text-text">{group.name}</span>
              <span className="text-sm text-text-muted">{pending === 0 ? 'Listo' : `${pending} pendientes`}</span>
            </button>
            {!closedGroup &&
              group.products.map((product) => {
                const meta = lines[product.id];
                const counted = meta?.reviewed === true;
                const shown = drafts[product.id] ?? (meta ? String(meta.countedQty) : '');
                return (
                  <article key={product.id} data-name={product.name} className="card flex gap-3 items-center">
                    {product.imgUrl ? (
                      <img src={product.imgUrl} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                    ) : (
                      <span
                        className={`w-14 h-14 rounded-lg shrink-0 inline-flex items-center justify-center text-xl font-bold ${tokenSwatch(product.familyColorToken)} ${
                          product.familyColorToken === 'sol' || product.familyColorToken === 'harina' ? 'text-text' : 'text-sal'
                        }`}
                      >
                        {product.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-text truncate">{product.name}</h2>
                          <p className="text-sm text-text-muted">
                            {product.unitAbrev || 'ud'}
                            {' · '}
                            {product.lastCountedQty == null
                              ? 'Sin conteo previo'
                              : `Último conteo ${fmtNum(product.lastCountedQty)}`}
                          </p>
                        </div>
                        {counted && <span className="text-sm font-bold text-approved-text shrink-0">Contado</span>}
                      </div>
                      {counted ? (
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <p className="text-2xl font-bold text-text">{fmtNum(meta.countedQty)}</p>
                          <button
                            type="button"
                            className="min-h-12 px-3 rounded-lg border border-border text-base font-semibold text-text"
                            onClick={() => reabrir(product)}
                            disabled={savingId === product.id}
                          >
                            Reabrir
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            className="min-h-12 min-w-12 rounded-lg border border-border bg-sal text-2xl font-bold text-text"
                            aria-label={`Restar ${product.name}`}
                            onClick={() => onStep(product, -1)}
                            disabled={!session || savingId === product.id}
                          >
                            −
                          </button>
                          <input
                            inputMode="decimal"
                            aria-label={`Cantidad de ${product.name}`}
                            className="inp text-center text-2xl font-bold min-h-12"
                            value={shown}
                            placeholder="0"
                            disabled={!session}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))}
                            onBlur={(e) => onBlur(product, e.currentTarget.value)}
                          />
                          <button
                            type="button"
                            className="min-h-12 min-w-12 rounded-lg border border-border bg-sal text-2xl font-bold text-text"
                            aria-label={`Sumar ${product.name}`}
                            onClick={() => onStep(product, 1)}
                            disabled={!session || savingId === product.id}
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
          </section>
        );
      })}

      <div className="fixed inset-x-0 bottom-16 md:bottom-4 z-20 px-4 pointer-events-none">
        <div className="mx-auto max-w-6xl pointer-events-auto">
          <SolanaButton
            type="button"
            className="w-full !min-h-12"
            onClick={onTerminar}
            disabled={!session || closing || total === 0 || (!chipDone && !isAdmin)}
          >
            Terminar conteo
          </SolanaButton>
        </div>
      </div>
    </div>
  );
}
