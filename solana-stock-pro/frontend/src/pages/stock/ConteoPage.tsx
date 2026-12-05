import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CountLine, CountSession, Family, StockProduct, Supplier } from '../../api/client';
import { catalogueApi, stockApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';
import { StockBar } from '../../components/StockBar';

type Props = { basePath?: string };

type LineMeta = {
  countedQty: number;
  reviewed: boolean;
  reviewedAt?: string | null;
  reopenedAt?: string | null;
};

function parseQty(raw: string): number | null {
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function fechaOperativa(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function ConteoPage({ basePath }: Props = {}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [session, setSession] = useState<CountSession | null>(null);
  const [closed, setClosed] = useState<CountSession | null>(null);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lines, setLines] = useState<Record<string, LineMeta>>({});
  const [families, setFamilies] = useState<Family[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [review, setReview] = useState<CountLine[] | null>(null);
  const [closing, setClosing] = useState(false);
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('Todas');
  const [supplierId, setSupplierId] = useState('Todos');
  const [onlyPending, setOnlyPending] = useState(false);
  const [compact, setCompact] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [openRes, stockRes, famRes, supRes, closedRes] = await Promise.all([
        stockApi.openSession(),
        stockApi.list(),
        catalogueApi.families(),
        catalogueApi.suppliers(),
        stockApi.listSessions('cerrado'),
      ]);
      const open = openRes.session;
      setSession(open);
      setProducts(stockRes.products);
      setFamilies(famRes.families.filter((f) => f.isActive));
      setSuppliers(supRes.suppliers.filter((s) => s.isActive));
      setClosed(closedRes.sessions[0] || null);
      const next: Record<string, LineMeta> = {};
      if (open) {
        const detail = await stockApi.getSession(open.id);
        for (const line of detail.lines) {
          next[line.productId] = {
            countedQty: line.countedQty,
            reviewed: line.reviewed === true,
            reviewedAt: line.reviewedAt,
            reopenedAt: line.reopenedAt,
          };
        }
      }
      setLines(next);
      setDrafts({});
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reviewedCount = useMemo(
    () => products.filter((p) => lines[p.id]?.reviewed).length,
    [products, lines],
  );
  const total = products.length;
  const pendingCount = Math.max(0, total - reviewedCount);
  const pct = total > 0 ? Math.round((reviewedCount / total) * 100) : 0;
  const allReviewed = total > 0 && reviewedCount === total;
  const operatingDate = session?.startedAt || closed?.closedAt || new Date().toISOString();
  const filtersOn = q.trim() !== '' || familyId !== 'Todas' || supplierId !== 'Todos' || onlyPending;

  const visible = useMemo(() => {
    return products.filter((p) => {
      if (q.trim() && !p.name.toLowerCase().includes(q.trim().toLowerCase())) return false;
      if (familyId !== 'Todas' && p.familyId !== familyId) return false;
      if (supplierId !== 'Todos' && p.preferredSupplierId !== supplierId) return false;
      if (onlyPending && lines[p.id]?.reviewed) return false;
      return true;
    });
  }, [products, q, familyId, supplierId, onlyPending, lines]);

  function clearFilters() {
    setQ('');
    setFamilyId('Todas');
    setSupplierId('Todos');
    setOnlyPending(false);
  }

  async function startSession() {
    setErr('');
    try {
      await stockApi.startSession();
      setClosed(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo iniciar el conteo');
    }
  }

  async function guardar(product: StockProduct) {
    if (!session) return;
    const raw = drafts[product.id] ?? '';
    const parsed = raw.trim() === '' ? product.quantity : parseQty(raw);
    if (parsed === null) {
      setErr('La cantidad contada no es válida');
      return;
    }
    setSavingId(product.id);
    setErr('');
    try {
      const { line } = await stockApi.saveLine(session.id, {
        productId: product.id,
        countedQty: parsed,
        reviewed: true,
      });
      setLines((prev) => ({
        ...prev,
        [product.id]: {
          countedQty: line.countedQty,
          reviewed: true,
          reviewedAt: line.reviewedAt,
          reopenedAt: null,
        },
      }));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      setFlashId(product.id);
      window.setTimeout(() => setFlashId((id) => (id === product.id ? null : id)), 900);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al guardar línea');
    } finally {
      setSavingId(null);
    }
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
        [product.id]: {
          countedQty: line.countedQty,
          reviewed: false,
          reviewedAt: line.reviewedAt,
          reopenedAt: line.reopenedAt,
        },
      }));
      setDrafts((prev) => ({ ...prev, [product.id]: String(line.countedQty) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo reabrir la línea');
    } finally {
      setSavingId(null);
    }
  }

  async function openReview() {
    if (!session || !isAdmin) return;
    if (!allReviewed) {
      setErr('Faltan productos por revisar y confirmar');
      return;
    }
    setErr('');
    try {
      const { lines: reviewLines } = await stockApi.getSession(session.id);
      setReview(reviewLines);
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
      const detail = await stockApi.getSession(session.id);
      setReview(null);
      setSession(null);
      setClosed(detail.session);
      setLines({});
      await load();
      setClosed(detail.session);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cerrar el conteo');
    } finally {
      setClosing(false);
    }
  }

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

  const showClosedBanner = !session && closed?.status === 'cerrado' && closed.closedAt;

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2">
        <div>
          {basePath ? (
            <Link to={basePath} className="text-sm font-semibold text-teja hover:underline">
              ← Stock
            </Link>
          ) : null}
          <h1 className="text-2xl md:text-3xl text-text mt-1">Conteo del día</h1>
          <p className="text-xs md:text-sm text-text-muted">
            Confirma cada producto con Guardar aunque el stock no cambie.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCompact((v) => !v)}
            className={`min-h-11 px-3 rounded-lg text-xs font-bold border ${
              compact ? 'bg-text text-sal border-text' : 'bg-sal text-text-muted border-border'
            }`}
          >
            {compact ? 'Expandir' : 'Compacto'}
          </button>
          {!session && (
            <SolanaButton type="button" onClick={startSession}>
              Empezar conteo
            </SolanaButton>
          )}
        </div>
      </div>

      <div className="sticky top-0 z-20 rounded-xl border border-border bg-sal shadow-card px-3 py-3">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wide text-text-muted">Fecha del conteo</p>
            <p className="text-sm md:text-base font-bold text-text capitalize">{fechaOperativa(operatingDate)}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[10px] font-bold uppercase tracking-wide text-text-muted">Progreso</p>
            <p className="text-base text-text">
              <span className="font-bold">{reviewedCount}</span>
              <span className="text-text-muted"> / </span>
              <span>{total}</span>
              <span className="text-text-muted text-sm"> · {pct}%</span>
            </p>
          </div>
        </div>
        {isAdmin && (
          <SolanaButton type="button" className="w-full mt-2" onClick={openReview} disabled={!session || closing}>
            Finalizar conteo
          </SolanaButton>
        )}
        <div className="mt-2 h-2 w-full rounded-full bg-harina border border-border overflow-hidden" aria-hidden>
          <div className="h-full bg-azulejo" style={{ width: `${pct}%` }} />
        </div>
        {showClosedBanner && (
          <div className="mt-2 rounded-lg border border-border bg-approved-bg px-2.5 py-2 text-approved-text">
            <p className="text-sm font-bold">Sesión cerrada</p>
            <p className="text-xs">
              Finalizada el{' '}
              {new Date(closed.closedAt as string).toLocaleString('es-ES', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>
        )}
      </div>

      {err && (
        <p className="text-sm text-rejected-text" role="alert">
          {err}
        </p>
      )}

      <div className="rounded-xl border border-border bg-sal overflow-hidden">
        <div className="px-3 py-2 border-b border-border-light flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Filtros de producto</p>
          {filtersOn && (
            <button type="button" onClick={clearFilters} className="text-[11px] font-bold text-teja hover:underline">
              Limpiar todo
            </button>
          )}
        </div>
        <div className="p-3 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre de producto…"
              aria-label="Buscar producto"
              className="inp flex-1 text-base"
            />
            <select
              aria-label="Proveedor"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="inp sm:max-w-[16rem]"
            >
              <option value="Todos">Todos los proveedores</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={clearFilters}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border ${
                !filtersOn ? 'bg-text text-sal border-text' : 'bg-sal text-text border-border'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setOnlyPending((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 ${
                onlyPending ? 'bg-teja text-sal border-teja' : 'bg-sal text-text border-border'
              }`}
            >
              Pendientes
              {pendingCount > 0 && (
                <span className={`text-[10px] px-1.5 rounded-md ${onlyPending ? 'bg-sal text-teja' : 'bg-alpha-teja-20 text-teja'}`}>
                  {pendingCount}
                </span>
              )}
            </button>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-azulejo mb-1">Familia de producto</p>
            <select
              aria-label="Elegir familia"
              value={familyId}
              onChange={(e) => setFamilyId(e.target.value)}
              className="inp md:hidden"
            >
              <option value="Todas">Todas las familias</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <div className="hidden md:flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFamilyId('Todas')}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border ${
                  familyId === 'Todas' ? 'bg-azulejo text-sal border-azulejo' : 'bg-sal text-text-muted border-border'
                }`}
              >
                Todas
              </button>
              {families.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => setFamilyId((prev) => (prev === f.id ? 'Todas' : f.id))}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border ${
                    familyId === f.id ? 'bg-azulejo text-sal border-azulejo' : 'bg-sal text-text-muted border-border'
                  }`}
                >
                  {f.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="text-center py-10 bg-sal rounded-xl border border-border">
          <p className="text-text-muted">No hay productos que coincidan.</p>
          {filtersOn && (
            <button type="button" onClick={clearFilters} className="text-sm text-teja font-bold underline mt-2">
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <div className={compact ? 'space-y-1.5' : 'space-y-3'}>
          {visible.map((product) => (
            <CountRow
              key={product.id}
              product={product}
              meta={lines[product.id]}
              draft={drafts[product.id] ?? ''}
              compact={compact}
              locked={!session}
              saving={savingId === product.id}
              flash={flashId === product.id}
              onDraft={(value) => setDrafts((prev) => ({ ...prev, [product.id]: value }))}
              onGuardar={() => guardar(product)}
              onReabrir={() => reabrir(product)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CountRow({
  product,
  meta,
  draft,
  compact,
  locked,
  saving,
  flash,
  onDraft,
  onGuardar,
  onReabrir,
}: {
  product: StockProduct;
  meta?: LineMeta;
  draft: string;
  compact: boolean;
  locked: boolean;
  saving: boolean;
  flash: boolean;
  onDraft: (value: string) => void;
  onGuardar: () => void;
  onReabrir: () => void;
}) {
  const reviewed = meta?.reviewed === true;
  const correcting = !reviewed && !!meta?.reviewedAt;
  const parsed = draft.trim() === '' ? null : parseQty(draft);
  const preview = parsed;
  const diff = preview != null ? preview - product.quantity : 0;
  const unidad = product.unitAbrev || '';
  const tone =
    product.quantity <= product.minStock * 0.5
      ? 'border-rejected-text bg-rejected-bg'
      : product.quantity <= product.minStock
        ? 'border-pending-text bg-pending-bg'
        : 'border-border bg-sal';
  const ring = !reviewed && !locked ? 'ring-2 ring-teja' : '';

  function step(delta: number) {
    const base = draft.trim() === '' ? product.quantity : parseQty(draft) ?? product.quantity;
    onDraft(String(Math.max(0, Math.round((base + delta) * 1000) / 1000)));
  }

  const stepper = (
    <div className="flex w-full flex-col gap-1">
      <p className="text-[10px] text-text-muted">Cantidad real contada</p>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className={`inline-flex items-stretch rounded-lg border-2 border-border bg-sal overflow-hidden ${locked ? 'opacity-50' : ''}`}>
          <button
            type="button"
            aria-label={`Restar ${product.name}`}
            disabled={locked}
            onClick={() => step(-1)}
            className="w-11 min-h-11 bg-harina text-text border-r border-border"
          >
            −
          </button>
          <input
            inputMode="decimal"
            aria-label={`Cantidad ${product.name}`}
            disabled={locked}
            value={draft}
            placeholder="0"
            onChange={(e) => {
              const raw = e.target.value.replace(',', '.');
              if (raw === '' || /^\d*\.?\d*$/.test(raw)) onDraft(raw);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onGuardar();
              }
            }}
            className="w-16 min-h-11 text-center text-base font-bold bg-sal text-text border-0"
          />
          <button
            type="button"
            aria-label={`Sumar ${product.name}`}
            disabled={locked}
            onClick={() => step(1)}
            className="w-11 min-h-11 bg-harina text-text border-l border-border"
          >
            +
          </button>
        </div>
        <SolanaButton type="button" onClick={onGuardar} disabled={locked || saving} className="min-h-11">
          {saving ? 'Guardando…' : 'Guardar'}
        </SolanaButton>
      </div>
    </div>
  );

  const savedBlock = (
    <div className="flex flex-col gap-2">
      <p className="text-[10px] font-bold uppercase text-text-muted">Guardado a las</p>
      <p className="text-lg font-bold text-text">
        {meta?.reviewedAt
          ? new Date(meta.reviewedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
          : '—'}
      </p>
      <p className="text-xs text-approved-text font-semibold">Revisado · {fmtNum(meta?.countedQty ?? 0)} {unidad}</p>
      <button
        type="button"
        onClick={onReabrir}
        disabled={locked || saving}
        className="min-h-11 px-3 rounded-lg text-sm font-semibold border border-border bg-sal text-text"
      >
        Reabrir edición
      </button>
    </div>
  );

  return (
    <article
      className={`rounded-xl border-2 p-3 ${tone} ${ring} ${flash ? 'ring-2 ring-oliva' : ''} ${
        correcting ? 'ring-2 ring-pending-text' : ''
      }`}
    >
      <div className={compact ? 'flex flex-col sm:flex-row gap-3' : 'grid gap-3 lg:grid-cols-12'}>
        <div className={compact ? 'flex-1 min-w-0' : 'lg:col-span-4 min-w-0'}>
          <p className="text-[10px] font-bold uppercase text-text-muted">{product.familyName || '—'}</p>
          {reviewed && <p className="text-[11px] font-semibold text-approved-text">Revisado hoy</p>}
          {correcting && <p className="text-[11px] font-semibold text-pending-text">En corrección</p>}
          <h2 className={`font-bold text-text leading-tight ${compact ? 'text-sm' : 'text-lg'}`}>{product.name}</h2>
          <p className="text-xs text-text-muted mt-0.5">{product.preferredSupplierName || '—'}</p>
          {compact && (
            <p className="text-xs text-text-muted mt-1">
              Stock teórico {fmtNum(product.quantity)} {unidad} · Mín {fmtNum(product.minStock)} · Obj{' '}
              {fmtNum(product.targetStock)}
            </p>
          )}
        </div>
        {!compact && (
          <div className="lg:col-span-5 min-w-0">
            <p className="text-[10px] font-bold uppercase text-text-muted">Stock teórico</p>
            <p className="text-2xl font-bold text-text leading-none">
              {fmtNum(product.quantity)}
              {unidad ? <span className="text-sm font-semibold text-text-muted ml-1.5">{unidad}</span> : null}
            </p>
            {preview != null && (
              <p className="text-sm text-text-muted mt-1">
                En pantalla: <span className="font-bold text-teja">{fmtNum(preview)}</span> {unidad}
              </p>
            )}
            <p className={`text-sm font-bold mt-1 ${preview == null ? 'invisible' : 'text-text'}`}>
              Diferencia: {diff > 0 ? '+' : ''}
              {fmtNum(diff)} {unidad}
            </p>
            <StockBar
              actual={product.quantity}
              minimo={product.minStock}
              objetivo={product.targetStock}
              preview={preview}
              unidad={unidad}
            />
          </div>
        )}
        <div className={compact ? 'sm:w-auto' : 'lg:col-span-3'}>{reviewed ? savedBlock : stepper}</div>
      </div>
    </article>
  );
}
