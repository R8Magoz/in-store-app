import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import type { CountSession, StockProduct } from '../../api/client';
import { stockApi } from '../../api/client';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { AlertStrip } from '../../components/Alerts';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { NumberStepper } from '../../components/NumberStepper';
import { StockBar } from '../../components/StockBar';
import { tokenSwatch } from '../admin/catalogo/colorTokens';
import { dequeueSave, enqueueSave, listQueued } from './conteoOfflineQueue';
import { fmtQty, parseQty, productsDueToday } from './conteoScope';

type LineMeta = {
  countedQty: number;
  reviewed: boolean;
};

type RowState = 'empty' | 'dirty' | 'pending' | 'saved' | 'error';

function fechaOperativa(iso: string) {
  return new Date(iso).toLocaleDateString('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function sameLocalDay(iso?: string | null) {
  if (!iso) return false;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(iso)) === fmt.format(new Date());
}

function stepOf(product: StockProduct) {
  const unit = (product.unitAbrev || '').toLowerCase();
  return unit === 'ud' || unit === 'u' ? 1 : 0.1;
}

export default function ConteoPage() {
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<CountSession | null>(null);
  const [closed, setClosed] = useState<CountSession | null>(null);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lines, setLines] = useState<Record<string, LineMeta>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingIds, setPendingIds] = useState<Record<string, true>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [photoProduct, setPhotoProduct] = useState<StockProduct | null>(null);
  const [err, setErr] = useState('');
  const [offlineCount, setOfflineCount] = useState(0);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const loadGen = useRef(0);
  const syncing = useRef(false);

  const due = useMemo(() => productsDueToday(products), [products]);

  const refreshQueueBadge = useCallback((sessionId?: string | null) => {
    setOfflineCount(listQueued(sessionId || undefined).length);
    const pending: Record<string, true> = {};
    for (const item of listQueued(sessionId || undefined)) {
      pending[item.productId] = true;
    }
    setPendingIds(pending);
  }, []);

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
      setErrors({});
      refreshQueueBadge(open?.id);
    } catch (e) {
      if (gen !== loadGen.current) return;
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el conteo');
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [refreshQueueBadge]);

  useEffect(() => {
    load();
  }, [load]);

  const flushQueue = useCallback(async () => {
    if (!session || syncing.current || !navigator.onLine) return;
    const queued = listQueued(session.id);
    if (queued.length === 0) return;
    syncing.current = true;
    try {
      for (const item of queued) {
        try {
          const { line } = await stockApi.saveLine(session.id, {
            productId: item.productId,
            countedQty: item.countedQty,
            reviewed: true,
          });
          dequeueSave(session.id, item.productId);
          setLines((prev) => ({
            ...prev,
            [item.productId]: { countedQty: line.countedQty, reviewed: true },
          }));
          setDrafts((prev) => {
            const next = { ...prev };
            delete next[item.productId];
            return next;
          });
          setErrors((prev) => {
            const next = { ...prev };
            delete next[item.productId];
            return next;
          });
        } catch {
          // leave in queue
        }
      }
    } finally {
      syncing.current = false;
      refreshQueueBadge(session.id);
    }
  }, [session, refreshQueueBadge]);

  useEffect(() => {
    function onOnline() {
      void flushQueue();
    }
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushQueue]);

  useEffect(() => {
    void flushQueue();
  }, [flushQueue]);

  const reviewedCount = due.filter((p) => lines[p.id]?.reviewed || pendingIds[p.id]).length;
  const savedCount = due.filter((p) => lines[p.id]?.reviewed).length;
  const total = due.length;
  const allSaved = total > 0 && savedCount === total;
  const pct = total > 0 ? Math.round((savedCount / total) * 100) : 0;
  const operatingDate = session?.startedAt || closed?.closedAt || new Date().toISOString();

  const unsavedTyped = useMemo(() => {
    return due.filter((p) => {
      const draft = drafts[p.id];
      if (draft == null || draft.trim() === '') return false;
      if (lines[p.id]?.reviewed && String(lines[p.id].countedQty) === draft.trim()) return false;
      return true;
    }).length;
  }, [due, drafts, lines]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (unsavedTyped === 0) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (blocker.state === 'blocked') setLeaveOpen(true);
  }, [blocker.state]);

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string | null; products: StockProduct[] }>();
    for (const product of due) {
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
    return [...map.values()];
  }, [due]);

  function rowState(productId: string): RowState {
    if (pendingIds[productId]) return 'pending';
    if (errors[productId]) return 'error';
    if (lines[productId]?.reviewed) return 'saved';
    const draft = drafts[productId];
    if (draft != null && draft.trim() !== '') return 'dirty';
    return 'empty';
  }

  async function guardar(product: StockProduct) {
    if (!session) return;
    const raw = drafts[product.id] ?? '';
    const parsed = parseQty(raw);
    if (parsed == null) {
      setErrors((prev) => ({ ...prev, [product.id]: 'Introduce un número positivo' }));
      return;
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next[product.id];
      return next;
    });
    setSavingId(product.id);
    setErr('');

    if (!navigator.onLine) {
      enqueueSave({ sessionId: session.id, productId: product.id, countedQty: parsed });
      refreshQueueBadge(session.id);
      setSavingId(null);
      return;
    }

    try {
      const { line } = await stockApi.saveLine(session.id, {
        productId: product.id,
        countedQty: parsed,
        reviewed: true,
      });
      dequeueSave(session.id, product.id);
      setLines((prev) => ({
        ...prev,
        [product.id]: { countedQty: line.countedQty, reviewed: true },
      }));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      refreshQueueBadge(session.id);
    } catch (e) {
      if (!navigator.onLine) {
        enqueueSave({ sessionId: session.id, productId: product.id, countedQty: parsed });
        refreshQueueBadge(session.id);
      } else {
        setErrors((prev) => ({
          ...prev,
          [product.id]: e instanceof Error ? e.message : 'Error al guardar',
        }));
      }
    } finally {
      setSavingId(null);
    }
  }

  function onStep(product: StockProduct, direction: 1 | -1) {
    const raw = drafts[product.id];
    const base =
      raw != null && raw.trim() !== ''
        ? parseQty(raw) ?? 0
        : lines[product.id]?.reviewed
          ? lines[product.id].countedQty
          : 0;
    const next = Math.max(0, Math.round((base + direction * stepOf(product)) * 1000) / 1000);
    setDrafts((prev) => ({ ...prev, [product.id]: String(next) }));
    setErrors((prev) => {
      const n = { ...prev };
      delete n[product.id];
      return n;
    });
  }

  function goNextPending() {
    const next = due.find((p) => !lines[p.id]?.reviewed && !pendingIds[p.id]);
    if (!next) return;
    const el = document.querySelector(`[data-product-id="${next.id}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando conteo">
        <div className="h-24 rounded-xl bg-sal animate-pulse" />
        <div className="h-28 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  const showClosedBanner = !session && closed?.status === 'cerrado' && closed.closedAt;

  return (
    <div className="space-y-4 pb-28 md:pb-24">
      <div>
        <h1 className="text-2xl text-text">Conteo del día</h1>
        <AlertStrip />
        <p className="text-base text-text capitalize">{fechaOperativa(operatingDate)}</p>
      </div>

      {offlineCount > 0 ? (
        <p className="rounded-xl border border-pending-text/40 bg-pending-bg px-3 py-2 text-sm font-semibold text-pending-text" role="status">
          Sin conexión: {offlineCount} cambios pendientes
        </p>
      ) : null}

      <div className="rounded-xl border border-border bg-sal px-3 py-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base text-text">
            <span className="font-bold">{savedCount}</span> de {total} contados
            {reviewedCount > savedCount ? (
              <span className="text-sm text-pending-text"> · {reviewedCount - savedCount} pendientes de enviar</span>
            ) : null}
          </p>
          <button
            type="button"
            className="min-h-[var(--target-min)] px-3 rounded-xl border border-border text-sm font-semibold text-text"
            onClick={goNextPending}
            disabled={allSaved || total === 0}
          >
            Ir al siguiente pendiente
          </button>
        </div>
        <div
          className="h-2 w-full rounded-full bg-harina border border-border overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={savedCount}
          aria-label="Progreso del conteo"
        >
          <div className="h-full bg-azulejo" style={{ width: `${pct}%` }} />
        </div>
        {showClosedBanner && (
          <div className="rounded-lg border border-border bg-approved-bg px-3 py-2 text-approved-text space-y-2">
            <p className="font-bold">Sesión enviada</p>
            <p className="text-sm">
              {closed.countedByName ? `Por ${closed.countedByName}. ` : null}
              Finalizada el{' '}
              {new Date(closed.closedAt as string).toLocaleString('es-ES', {
                timeZone: 'Europe/Madrid',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
            {(isAdmin || sameLocalDay(closed.closedAt)) && (
              <Button
                variant="secondary"
                onClick={async () => {
                  setErr('');
                  try {
                    await stockApi.reopenSession(closed.id);
                    setLoading(true);
                    await load();
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : 'No se pudo reabrir');
                  }
                }}
              >
                Corregir conteo
              </Button>
            )}
          </div>
        )}
      </div>

      {err && (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      )}

      {!session && (
        <Button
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
        </Button>
      )}

      {groups.length === 0 && <p className="card text-base text-text-muted">No hay productos para contar hoy.</p>}

      {groups.map((group) => {
        const closedGroup = collapsed[group.id] === true;
        const pending = group.products.filter((p) => !lines[p.id]?.reviewed).length;
        return (
          <section key={group.id} className="space-y-2">
            <button
              type="button"
              className="w-full min-h-[var(--target-min)] flex items-center justify-between gap-3 text-left"
              aria-expanded={!closedGroup}
              onClick={() => setCollapsed((prev) => ({ ...prev, [group.id]: !closedGroup }))}
            >
              <span className="text-lg font-semibold text-text">{group.name}</span>
              <span className="text-sm text-text-muted">{pending === 0 ? 'Listo' : `${pending} pendientes`}</span>
            </button>
            {!closedGroup &&
              group.products.map((product) => {
                const state = rowState(product.id);
                const meta = lines[product.id];
                const draft = drafts[product.id] ?? '';
                const unit = product.unitAbrev || 'ud';
                const registered = meta?.reviewed ? meta.countedQty : null;
                return (
                  <article
                    key={product.id}
                    data-product-id={product.id}
                    data-name={product.name}
                    className="card space-y-3"
                  >
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="shrink-0 rounded-lg focus-visible:ring-2 focus-visible:ring-teja"
                        onClick={() => setPhotoProduct(product)}
                        aria-label={`Ver foto de ${product.name}`}
                      >
                        {product.imgUrl ? (
                          <img src={product.imgUrl} alt="" className="w-16 h-16 rounded-lg object-cover" />
                        ) : (
                          <span
                            className={`w-16 h-16 rounded-lg inline-flex items-center justify-center text-xl font-bold ${tokenSwatch(product.familyColorToken)} ${
                              product.familyColorToken === 'sol' || product.familyColorToken === 'harina'
                                ? 'text-text'
                                : 'text-sal'
                            }`}
                          >
                            {product.name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold text-text">{product.name}</h2>
                        <p className="text-sm text-text-muted">{unit}</p>
                        {isAdmin && !product.imgUrl ? (
                          <p className="text-sm text-text-faint">Sin foto</p>
                        ) : null}
                      </div>
                    </div>

                    {state === 'saved' && registered != null ? (
                      <div className="space-y-2">
                        <p className="text-base text-text">
                          Registrado: {fmtQty(registered)} {unit} · Mínimo: {fmtQty(product.minStock)}
                        </p>
                        <StockBar actual={registered} minimo={product.minStock} unidad={unit} />
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setDrafts((prev) => ({ ...prev, [product.id]: String(registered) }));
                            setLines((prev) => ({
                              ...prev,
                              [product.id]: { countedQty: registered, reviewed: false },
                            }));
                          }}
                        >
                          Editar
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <NumberStepper
                          id={`conteo-${product.id}`}
                          label="Cantidad"
                          value={draft}
                          unit={unit}
                          disabled={!session || savingId === product.id}
                          error={errors[product.id]}
                          onChange={(v) => {
                            setDrafts((prev) => ({ ...prev, [product.id]: v }));
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next[product.id];
                              return next;
                            });
                          }}
                          onStep={(d) => onStep(product, d)}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            onClick={() => void guardar(product)}
                            disabled={!session || savingId === product.id}
                            loading={savingId === product.id}
                          >
                            Guardar
                          </Button>
                          {state === 'pending' ? (
                            <span className="text-sm font-semibold text-pending-text">Pendiente de enviar</span>
                          ) : null}
                          {state === 'error' ? (
                            <Button variant="secondary" onClick={() => void guardar(product)}>
                              Reintentar
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
          </section>
        );
      })}

      <div className="fixed inset-x-0 bottom-[calc(var(--target-min)+1.25rem)] z-20 px-4 pointer-events-none md:bottom-4">
        <div className="mx-auto max-w-6xl pointer-events-auto pb-2">
          <Button
            className="w-full"
            disabled={!session || !allSaved || total === 0}
            onClick={() => nav('/conteo/revisar')}
          >
            Revisar y enviar
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(photoProduct)}
        title={photoProduct?.name || 'Foto'}
        onClose={() => setPhotoProduct(null)}
        secondaryAction={{ label: 'Cerrar', onClick: () => setPhotoProduct(null) }}
      >
        {photoProduct?.imgUrl ? (
          <img src={photoProduct.imgUrl} alt="" className="w-full max-h-[70vh] object-contain rounded-xl" />
        ) : (
          <p className="text-base text-text-muted">Sin foto</p>
        )}
      </Dialog>

      <Dialog
        open={leaveOpen}
        title={`Tienes ${unsavedTyped} productos sin guardar`}
        onClose={() => {
          setLeaveOpen(false);
          if (blocker.state === 'blocked') blocker.reset();
        }}
        secondaryAction={{
          label: 'Seguir contando',
          onClick: () => {
            setLeaveOpen(false);
            if (blocker.state === 'blocked') blocker.reset();
          },
        }}
        primaryAction={{
          label: 'Salir sin guardar',
          onClick: () => {
            setLeaveOpen(false);
            if (blocker.state === 'blocked') blocker.proceed();
          },
        }}
        destructive
      >
        <p className="text-base text-text-muted">Los valores tecleados que no hayas guardado se perderán.</p>
      </Dialog>
    </div>
  );
}
