import { Check, ChevronDown, ChevronRight, Clock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useSearchParams } from 'react-router-dom';
import type { CountSession, StockProduct } from '../../api/client';
import { stockApi, userFacingApiError } from '../../api/client';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { AlertStrip } from '../../components/Alerts';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { NumberStepper } from '../../components/NumberStepper';
import { ProductThumb } from '../../components/ProductThumb';
import { StockBar, stockBarStatusLabel } from '../../components/StockBar';
import {
  dequeueSave,
  enqueueSave,
  listQueued,
  readOfflineSnapshot,
  saveOfflineSnapshot,
} from './conteoOfflineQueue';
import { diaSemana, fechaCorta, fechaOperativa, isPreviousMadridDay, madridDayKey } from '../../lib/fechaOperativa';
import {
  correctionText,
  fmtQty,
  isCompulsoryOn,
  madridIsoWeekday,
  parseQty,
  productsInCount,
} from './conteoScope';

/** Families whose optional products are expanded, remembered for the browser session. */
const OPTIONAL_OPEN_KEY = 'solana.conteo.optionalOpen';

function readOptionalOpen(): Record<string, boolean> {
  try {
    return JSON.parse(sessionStorage.getItem(OPTIONAL_OPEN_KEY) || '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** Session id the staff chose to finish and send ("Enviar el del …"), so the notice stays away. */
const OLD_SESSION_ACCEPTED_KEY = 'solana.conteo.oldSessionAccepted';

function readAcceptedOldSession() {
  try {
    return sessionStorage.getItem(OLD_SESSION_ACCEPTED_KEY);
  } catch {
    return null;
  }
}

export { fechaOperativa } from '../../lib/fechaOperativa';

type LineMeta = {
  countedQty: number;
  reviewed: boolean;
};

type RowState = 'empty' | 'dirty' | 'pending' | 'saved' | 'error';

function sameLocalDay(iso?: string | null) {
  if (!iso) return false;
  return madridDayKey(iso) === madridDayKey();
}

/** Yesterday’s Madrid calendar date (YYYY-MM-DD), from today’s Madrid key. */
function madridYesterdayKey(now = new Date()) {
  const today = madridDayKey(undefined, now);
  const [y, m, d] = today.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d, 12, 0, 0) - 24 * 60 * 60 * 1000);
  const py = prev.getUTCFullYear();
  const pm = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(prev.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

function relativeLastLabel(iso?: string | null) {
  if (!iso) return null;
  const last = madridDayKey(iso);
  const today = madridDayKey();
  const yesterday = madridYesterdayKey();
  if (last === today) return 'hoy';
  if (last === yesterday) return 'ayer';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));
}

function stepOf(product: StockProduct) {
  const unit = (product.unitAbrev || '').toLowerCase();
  return unit === 'ud' || unit === 'u' ? 1 : 0.1;
}

export default function ConteoPage() {
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<CountSession | null>(null);
  const [closed, setClosed] = useState<CountSession | null>(null);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lines, setLines] = useState<Record<string, LineMeta>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Inline field validation (no Reintentar). */
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Network/server failures after Guardar → show Reintentar. */
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [pendingIds, setPendingIds] = useState<Record<string, true>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [photoProduct, setPhotoProduct] = useState<StockProduct | null>(null);
  const [err, setErr] = useState('');
  const [offlineCount, setOfflineCount] = useState(0);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [userExpanded, setUserExpanded] = useState<Record<string, boolean>>({});
  const loadGen = useRef(0);
  const syncing = useRef(false);
  const corregirApplied = useRef(false);
  const [acceptedOldId, setAcceptedOldId] = useState<string | null>(readAcceptedOldSession);
  const [startingToday, setStartingToday] = useState(false);
  const [optionalOpen, setOptionalOpen] = useState<Record<string, boolean>>(readOptionalOpen);

  function toggleOptional(familyId: string) {
    setOptionalOpen((prev) => {
      const next = { ...prev, [familyId]: !prev[familyId] };
      try {
        sessionStorage.setItem(OPTIONAL_OPEN_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }
  const [discardOpen, setDiscardOpen] = useState(false);

  // Every active product is in the count. Compulsory = compulsory on the session's own
  // Madrid day (an old session keeps its day); the rest are optional and may stay empty.
  const sessionStartedAt = session?.startedAt;
  const countIsoDay = madridIsoWeekday(sessionStartedAt ? new Date(sessionStartedAt) : new Date());
  const inCount = useMemo(() => productsInCount(products), [products]);
  const compulsory = useMemo(
    () => inCount.filter((p) => isCompulsoryOn(p, countIsoDay)),
    [inCount, countIsoDay],
  );

  const refreshQueueBadge = useCallback((sessionId?: string | null) => {
    setOfflineCount(listQueued(sessionId || undefined).length);
    const pending: Record<string, true> = {};
    for (const item of listQueued(sessionId || undefined)) {
      pending[item.productId] = true;
    }
    setPendingIds(pending);
  }, []);

  const applyQueueDrafts = useCallback((sessionId?: string | null) => {
    const queued = listQueued(sessionId || undefined);
    const fromQueue: Record<string, string> = {};
    for (const item of queued) {
      fromQueue[item.productId] = String(item.countedQty);
    }
    setDrafts(fromQueue);
    refreshQueueBadge(sessionId);
  }, [refreshQueueBadge]);

  const restoreFromSnapshot = useCallback(() => {
    const snap = readOfflineSnapshot();
    if (!snap) return false;
    setSession((snap.session as CountSession | null) || null);
    setProducts((snap.products as StockProduct[]) || []);
    setClosed((snap.closed as CountSession | null) || null);
    setLines(snap.lines || {});
    setErrors({});
    applyQueueDrafts(snap.session?.id);
    return true;
  }, [applyQueueDrafts]);

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    setErr('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (restoreFromSnapshot()) {
        if (gen === loadGen.current) setLoading(false);
        return;
      }
    }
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
      setErrors({});
      applyQueueDrafts(open?.id);
      saveOfflineSnapshot({
        session: open ? { id: open.id, startedAt: open.startedAt } : null,
        products: stockRes.products,
        closed: latestClosed,
        lines: next,
      });
    } catch (e) {
      if (gen !== loadGen.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine && restoreFromSnapshot()) {
        // Keep working from the last online snapshot + offline queue.
      } else {
        setErr(userFacingApiError(e, 'No se pudo cargar el conteo'));
      }
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [applyQueueDrafts, restoreFromSnapshot]);

  useEffect(() => {
    load();
  }, [load]);

  // Open a product for edit when arriving from Revisar → Corregir.
  useEffect(() => {
    if (loading || products.length === 0 || corregirApplied.current) return;
    let productId = searchParams.get('corregir');
    if (!productId) {
      try {
        productId = sessionStorage.getItem('solana.conteo.corregirProductId');
      } catch {
        productId = null;
      }
    }
    if (!productId) return;
    corregirApplied.current = true;
    try {
      sessionStorage.removeItem('solana.conteo.corregirProductId');
    } catch {
      /* ignore */
    }
    if (searchParams.has('corregir')) {
      const next = new URLSearchParams(searchParams);
      next.delete('corregir');
      setSearchParams(next, { replace: true });
    }
    const meta = lines[productId];
    if (meta?.reviewed) {
      setDrafts((prev) => ({ ...prev, [productId]: String(meta.countedQty) }));
      setLines((prev) => ({
        ...prev,
        [productId]: { countedQty: meta.countedQty, reviewed: false },
      }));
    }
    const product = products.find((p) => p.id === productId);
    if (product) {
      const groupId = product.familyId || 'sin-familia';
      setCollapsed((prev) => ({ ...prev, [groupId]: false }));
      setUserExpanded((prev) => ({ ...prev, [groupId]: true }));
    }
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-product-id="${productId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [loading, products, lines, searchParams, setSearchParams]);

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

  // Progress and "Revisar y enviar" only wait for compulsory products.
  const savedCount = compulsory.filter((p) => lines[p.id]?.reviewed).length;
  const total = compulsory.length;
  const remaining = Math.max(0, total - savedCount);
  // With no compulsory products that day, sending needs at least one saved product.
  const allSaved = total > 0 ? savedCount === total : inCount.some((p) => lines[p.id]?.reviewed);
  const pct = total > 0 ? Math.round((savedCount / total) * 100) : 0;
  const todayIso = new Date().toISOString();
  const isOldSession = !!session && (session.isPreviousDay ?? isPreviousMadridDay(session.startedAt));
  const showOldNotice = isOldSession && acceptedOldId !== session?.id;

  const unsavedTyped = useMemo(() => {
    return inCount.filter((p) => {
      // Offline-queued cards are already "Guardar"'d into localStorage — not abandonable draft.
      if (pendingIds[p.id]) return false;
      const draft = drafts[p.id];
      if (draft == null || draft.trim() === '') return false;
      if (lines[p.id]?.reviewed && String(lines[p.id].countedQty) === draft.trim()) return false;
      return true;
    }).length;
  }, [inCount, drafts, lines, pendingIds]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (unsavedTyped === 0) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (blocker.state === 'blocked') setLeaveOpen(true);
  }, [blocker.state]);

  // Families in walking order; within each, compulsory products first, optional ones last.
  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        color: string | null;
        products: StockProduct[];
        compulsory: StockProduct[];
        optional: StockProduct[];
      }
    >();
    for (const product of inCount) {
      const id = product.familyId || 'sin-familia';
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: product.familyName || 'Sin familia',
          color: product.familyColorToken || null,
          products: [],
          compulsory: [],
          optional: [],
        });
      }
      const g = map.get(id)!;
      g.products.push(product);
      if (isCompulsoryOn(product, countIsoDay)) g.compulsory.push(product);
      else g.optional.push(product);
    }
    return [...map.values()];
  }, [inCount, countIsoDay]);

  // Auto-collapse groups that are fully saved; keep user expansions.
  useEffect(() => {
    setCollapsed((prev) => {
      const next = { ...prev };
      for (const group of groups) {
        // Only compulsory products are pending; optional ones never keep a family open.
        // A family with no compulsory products today is left as the user has it.
        if (group.compulsory.length === 0) continue;
        const pending = group.compulsory.filter((p) => !lines[p.id]?.reviewed).length;
        if (pending === 0 && !userExpanded[group.id]) {
          next[group.id] = true;
        } else if (pending > 0 && !userExpanded[group.id]) {
          next[group.id] = false;
        }
      }
      return next;
    });
  }, [groups, lines, userExpanded]);

  function rowState(productId: string): RowState {
    if (pendingIds[productId]) return 'pending';
    if (saveErrors[productId]) return 'error';
    if (lines[productId]?.reviewed) return 'saved';
    const draft = drafts[productId];
    if (draft != null && draft.trim() !== '') return 'dirty';
    return 'empty';
  }

  function setFieldError(productId: string, message: string | null) {
    setErrors((prev) => {
      const next = { ...prev };
      if (!message) delete next[productId];
      else next[productId] = message;
      return next;
    });
  }

  function validateDraft(raw: string): string | null {
    const trimmed = raw.trim();
    if (trimmed === '') return 'Introduce un número';
    if (/^-/.test(trimmed) || trimmed.includes('-')) return 'Introduce un número positivo';
    if (parseQty(trimmed) == null) return 'Introduce un número positivo';
    return null;
  }

  async function guardar(product: StockProduct) {
    if (!session) return;
    const raw = drafts[product.id] ?? '';
    const fieldErr = validateDraft(raw);
    if (fieldErr) {
      setFieldError(product.id, fieldErr);
      return;
    }
    const parsed = parseQty(raw) as number;
    setFieldError(product.id, null);
    setSaveErrors((prev) => {
      const next = { ...prev };
      delete next[product.id];
      return next;
    });
    setSavingId(product.id);
    setErr('');

    const markLocalSaved = (qty: number) => {
      setLines((prev) => {
        const next = {
          ...prev,
          [product.id]: { countedQty: qty, reviewed: true },
        };
        saveOfflineSnapshot({
          session,
          products,
          closed,
          lines: next,
        });
        return next;
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
    };

    if (!navigator.onLine) {
      enqueueSave({ sessionId: session.id, productId: product.id, countedQty: parsed });
      markLocalSaved(parsed);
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
      markLocalSaved(line.countedQty);
      refreshQueueBadge(session.id);
    } catch (e) {
      if (!navigator.onLine) {
        enqueueSave({ sessionId: session.id, productId: product.id, countedQty: parsed });
        markLocalSaved(parsed);
        refreshQueueBadge(session.id);
      } else {
        setSaveErrors((prev) => ({
          ...prev,
          [product.id]: userFacingApiError(e, 'No se pudo guardar. Vuelve a intentarlo.'),
        }));
      }
    } finally {
      setSavingId(null);
    }
  }

  function onStep(product: StockProduct, direction: 1 | -1) {
    const raw = drafts[product.id];
    // Never seed from last registered value — empty field starts at 0 for stepping.
    const base = raw != null && raw.trim() !== '' ? parseQty(raw) ?? 0 : 0;
    const next = Math.max(0, Math.round((base + direction * stepOf(product)) * 1000) / 1000);
    setDrafts((prev) => ({ ...prev, [product.id]: String(next) }));
    setErrors((prev) => {
      const n = { ...prev };
      delete n[product.id];
      return n;
    });
  }

  function infoParts(product: StockProduct, valueForStatus: number | null) {
    const unit = product.unitAbrev || 'ud';
    const parts = [unit];
    if (product.lastCountedQty != null) {
      const when = relativeLastLabel(product.lastCountedAt);
      parts.push(`Último: ${fmtQty(product.lastCountedQty)} ${unit}${when ? ` (${when})` : ''}`);
    } else {
      parts.push('Sin registro anterior');
    }
    if (product.minStock > 0) {
      parts.push(`Mín. ${fmtQty(product.minStock)}`);
    } else {
      parts.push('Sin mínimo');
    }
    const status =
      product.minStock > 0 && valueForStatus != null
        ? stockBarStatusLabel(valueForStatus, product.minStock)
        : null;
    return { text: parts.join(' · '), status };
  }

  function StatusOnInfo({ status }: { status: string | null }) {
    if (!status || status === 'Sin mínimo') return null;
    return (
      <Badge tone={status === 'OK' ? 'approved' : 'pending'} className="align-middle">
        {status}
      </Badge>
    );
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

  if (showOldNotice && session) {
    const oldDay = fechaCorta(session.startedAt);
    const productos = total === 1 ? 'producto' : 'productos';
    // Sent, then reopened for corrections: starting today closes it back as sent.
    const wasSent = Boolean(session.submittedAt);
    const unsent = session.unsentCorrections || [];
    const unsentText = unsent
      .map((c) => correctionText(c.productName, c.sentQty, c.newQty, c.unitAbrev))
      .join('; ');
    const startToday = async (discardCorrections: boolean) => {
      if (!session) return;
      setErr('');
      setStartingToday(true);
      try {
        await stockApi.abandonSession(session.id, discardCorrections);
        setDiscardOpen(false);
        setLoading(true);
        await load();
      } catch (e) {
        setErr(userFacingApiError(e, 'No se pudo empezar el conteo de hoy'));
      } finally {
        setStartingToday(false);
      }
    };
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl text-text">Conteo del día</h1>
          <AlertStrip />
          <p className="text-base text-text">{fechaOperativa(todayIso)}</p>
        </div>
        <section className="card space-y-4" aria-labelledby="conteo-sin-enviar">
          <h2 id="conteo-sin-enviar" className="text-xl text-text">
            Conteo sin enviar
          </h2>
          <p className="text-base text-text">
            Hay un conteo sin enviar del {oldDay} ({savedCount} de {total} {productos}).
          </p>
          <p className="text-base text-text-muted">
            {wasSent
              ? 'Ese conteo ya se envió y se reabrió para corregirlo. Si empiezas el de hoy, vuelve a quedar como se envió y no se manda ningún aviso.'
              : 'Si empiezas el de hoy, ese conteo queda en el Historial como abandonado: no cambia el stock y no se envía ningún aviso.'}
          </p>
          {err && (
            <p className="text-base text-rejected-text" role="alert">
              {err}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              loading={startingToday && !discardOpen}
              disabled={startingToday}
              onClick={() => {
                if (wasSent && unsent.length > 0) setDiscardOpen(true);
                else void startToday(wasSent);
              }}
            >
              Empezar el conteo de hoy
            </Button>
            <Button
              variant="secondary"
              disabled={startingToday}
              onClick={() => {
                try {
                  sessionStorage.setItem(OLD_SESSION_ACCEPTED_KEY, session.id);
                } catch {
                  /* ignore */
                }
                setAcceptedOldId(session.id);
                nav('/conteo/revisar');
              }}
            >
              Enviar el del {diaSemana(session.startedAt)}
            </Button>
          </div>
        </section>
        <Dialog
          open={discardOpen}
          title="Descartar correcciones"
          onClose={() => setDiscardOpen(false)}
          secondaryAction={{
            label: 'Volver al conteo',
            disabled: startingToday,
            onClick: () => setDiscardOpen(false),
          }}
          primaryAction={{
            label: 'Descartar y empezar el de hoy',
            loading: startingToday,
            disabled: startingToday,
            onClick: () => void startToday(true),
          }}
          destructive
        >
          <p className="text-base text-text">
            {unsent.length === 1
              ? `Se descartará 1 corrección sin enviar: ${unsentText}.`
              : `Se descartarán ${unsent.length} correcciones sin enviar: ${unsentText}.`}
          </p>
          <p className="text-base text-text-muted mt-2">
            Quedarán en el Historial como correcciones no enviadas.
          </p>
        </Dialog>
      </div>
    );
  }

  const renderCard = (product: StockProduct) => {
                // Optional: muted name, "Opcional" on the info line, no status badge until saved.
                const optional = !isCompulsoryOn(product, countIsoDay);
                const nameClass = optional ? 'text-text-muted' : 'text-text';
                const optionalLabel = optional ? (
                  <span className="text-xs text-text-faint">Opcional</span>
                ) : null;
                const state = rowState(product.id);
                const meta = lines[product.id];
                const draft = drafts[product.id] ?? '';
                const unit = product.unitAbrev || 'ud';
                const queuedQty =
                  state === 'pending'
                    ? listQueued(session?.id || undefined).find((q) => q.productId === product.id)
                        ?.countedQty
                    : undefined;
                const registered =
                  meta?.reviewed
                    ? meta.countedQty
                    : queuedQty != null
                      ? Number(queuedQty)
                      : null;
                return (
                  <article
                    key={product.id}
                    data-product-id={product.id}
                    data-name={product.name}
                    className="card"
                  >
                    {(state === 'saved' || state === 'pending') && registered != null ? (
                      (() => {
                        const savedInfo = infoParts(product, registered);
                        return (
                      <div className="flex items-start gap-2">
                        {state === 'pending' ? (
                          <Clock
                            className="shrink-0 mt-0.5 text-pending-text"
                            size={20}
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        ) : (
                          <Check
                            className="shrink-0 mt-0.5 text-approved-text"
                            size={20}
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1 flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <h2 className={`text-base font-semibold ${nameClass}`}>{product.name}</h2>
                              {state === 'pending' ? (
                                <span className="text-sm font-semibold text-pending-text">
                                  Pendiente de enviar
                                </span>
                              ) : (
                                <span className="text-sm font-semibold text-approved-text">Guardado</span>
                              )}
                            </div>
                            <p className="text-sm text-text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Registrado:{' '}
                                <span className="tabular-nums whitespace-nowrap">
                                  {fmtQty(registered)}
                                  {'\u00A0'}
                                  {unit}
                                </span>
                                {product.minStock > 0 ? (
                                  <>
                                    {' · Mín. '}
                                    <span className="tabular-nums whitespace-nowrap">
                                      {fmtQty(product.minStock)}
                                    </span>
                                  </>
                                ) : (
                                  ' · Sin mínimo'
                                )}
                              </span>
                              <StatusOnInfo status={savedInfo.status} />
                              {optionalLabel}
                            </p>
                            <div className="max-w-xs min-[900px]:w-44">
                              <StockBar actual={registered} minimo={product.minStock} unidad={unit} />
                            </div>
                          </div>
                          <button
                            type="button"
                            className="min-h-[var(--target-min)] px-2 text-sm font-semibold text-link underline-offset-2 hover:underline shrink-0 self-start"
                            onClick={() => {
                              setDrafts((prev) => ({ ...prev, [product.id]: String(registered) }));
                              setLines((prev) => ({
                                ...prev,
                                [product.id]: { countedQty: registered, reviewed: false },
                              }));
                              if (session) dequeueSave(session.id, product.id);
                              refreshQueueBadge(session?.id);
                              setSaveErrors((prev) => {
                                const next = { ...prev };
                                delete next[product.id];
                                return next;
                              });
                            }}
                          >
                            Editar
                          </button>
                        </div>
                      </div>
                        );
                      })()
                    ) : (
                      (() => {
                        const typed = draft.trim() !== '' ? parseQty(draft) : null;
                        const barActual: number | null =
                          typed != null
                            ? typed
                            : product.lastCountedQty != null
                              ? Number(product.lastCountedQty)
                              : null;
                        const info = infoParts(product, barActual);
                        return (
                      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-3">
                        <div className="flex items-start gap-3 min-w-0 min-[900px]:contents">
                          {product.imgUrl ? (
                            <button
                              type="button"
                              className="shrink-0 rounded-lg focus-visible:ring-2 focus-visible:ring-teja relative self-start"
                              onClick={() => setPhotoProduct(product)}
                              aria-label={`Ver foto de ${product.name}`}
                            >
                              <ProductThumb
                                name={product.name}
                                imgUrl={product.imgUrl}
                                colorToken={product.familyColorToken}
                                sizeClass="w-12 h-12"
                                textClass="text-lg"
                              />
                            </button>
                          ) : (
                            // No photo: a plain letter tile, nothing to open and no "Sin foto" cue on Conteo.
                            <span className="shrink-0 self-start" aria-hidden="true">
                              <ProductThumb
                                name={product.name}
                                colorToken={product.familyColorToken}
                                sizeClass="w-12 h-12"
                                textClass="text-lg"
                              />
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <h2 className={`text-base font-semibold leading-tight ${nameClass}`}>{product.name}</h2>
                            <p
                              className="conteo-info text-sm text-text-muted flex flex-wrap items-center gap-x-2"
                              data-testid="conteo-info"
                            >
                              <span>{info.text}</span>
                              {optional ? null : <StatusOnInfo status={info.status} />}
                              {optionalLabel}
                              {product.preferredSupplierName ? (
                                // Last item; CSS hides it whole when it would not fit on the same line.
                                <span className="conteo-info-supplier text-text-faint" data-testid="conteo-supplier">
                                  <span>{`· ${product.preferredSupplierName}`}</span>
                                </span>
                              ) : null}
                            </p>
                            <div className="w-full max-w-xs min-[900px]:hidden">
                              <StockBar actual={barActual} minimo={product.minStock} unidad={unit} />
                            </div>
                          </div>
                        </div>
                        <div className="hidden min-[900px]:block min-[900px]:w-44 min-[900px]:shrink-0">
                          <StockBar actual={barActual} minimo={product.minStock} unidad={unit} />
                        </div>
                        <div className="flex flex-nowrap items-end gap-1.5 shrink-0 w-full min-[900px]:w-auto">
                          <NumberStepper
                            id={`conteo-${product.id}`}
                            label="Cantidad"
                            value={draft}
                            unit={unit}
                            compact
                            className="min-w-0 flex-1 max-w-[9.5rem] min-[600px]:max-w-[11rem] min-[900px]:max-w-[220px] min-[900px]:flex-none"
                            disabled={!session || savingId === product.id}
                            error={errors[product.id]}
                            onChange={(v) => {
                              setDrafts((prev) => ({ ...prev, [product.id]: v }));
                              // Don't flag a lone "-" while typing; validate on blur/Guardar.
                              if (v.trim() === '-' || v.trim() === '') {
                                setFieldError(product.id, null);
                              }
                              setSaveErrors((prev) => {
                                const next = { ...prev };
                                delete next[product.id];
                                return next;
                              });
                            }}
                            onBlur={() => {
                              const raw = drafts[product.id] ?? '';
                              if (raw.trim() === '' || raw.trim() === '-') {
                                setFieldError(product.id, null);
                                return;
                              }
                              setFieldError(product.id, validateDraft(raw));
                            }}
                            onStep={(d) => onStep(product, d)}
                          />
                          <Button
                            className="shrink-0 !px-2.5 !text-sm"
                            onClick={() => void guardar(product)}
                            disabled={!session || savingId === product.id}
                            loading={savingId === product.id}
                          >
                            Guardar
                          </Button>
                        </div>
                        {state === 'error' && saveErrors[product.id] ? (
                          <div className="flex flex-wrap items-center gap-2 min-[900px]:basis-full">
                            <p className="text-sm text-rejected-text" role="alert">
                              {saveErrors[product.id]}
                            </p>
                            <Button variant="secondary" onClick={() => void guardar(product)}>
                              Reintentar
                            </Button>
                          </div>
                        ) : null}
                      </div>
                        );
                      })()
                    )}
                  </article>
                );
  };

  return (
    <div className={`space-y-4 ${session ? 'conteo-bar-pad' : 'pb-6'}`}>
      <div>
        <h1 className="text-2xl text-text">
          {isOldSession && session ? `Conteo del ${fechaCorta(session.startedAt)}` : 'Conteo del día'}
        </h1>
        <AlertStrip />
        <p className="text-base text-text">
          {isOldSession ? `Sin enviar · hoy es ${fechaCorta(todayIso)}` : fechaOperativa(todayIso)}
        </p>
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
                  setErr(userFacingApiError(e, 'No se pudo reabrir'));
                }
              }}
            >
              Corregir conteo
            </Button>
          )}
        </div>
      )}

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
              setErr(userFacingApiError(e, 'No se pudo iniciar el conteo'));
            }
          }}
        >
          Empezar conteo
        </Button>
      )}

      {groups.length === 0 && <p className="card text-base text-text-muted">No hay productos para contar hoy.</p>}

      {groups.map((group) => {
        const closedGroup = collapsed[group.id] === true;
        const compulsoryTotal = group.compulsory.length;
        const compulsorySaved = group.compulsory.filter((p) => lines[p.id]?.reviewed).length;
        const familyDone = compulsoryTotal > 0 && compulsorySaved === compulsoryTotal;
        const optionalCount = group.optional.length;
        const optionalExpanded = optionalOpen[group.id] === true;
        const optionalRow =
          optionalCount > 0 ? (
            <div className="space-y-2">
              <button
                type="button"
                className="w-full min-h-[var(--target-min)] px-1 flex items-center justify-between gap-3 text-left text-base text-text-muted"
                aria-expanded={optionalExpanded}
                data-optional-row={group.id}
                onClick={() => toggleOptional(group.id)}
              >
                <span>{optionalCount === 1 ? '1 opcional' : `${optionalCount} opcionales`}</span>
                <ChevronDown
                  className={`shrink-0 transition-transform ${optionalExpanded ? 'rotate-180' : ''}`}
                  size={20}
                  aria-hidden="true"
                />
              </button>
              {optionalExpanded ? group.optional.map((product) => renderCard(product)) : null}
            </div>
          ) : null;
        // A family with only optional products today: just its name and the optional row.
        if (compulsoryTotal === 0) {
          return (
            <section key={group.id} className="space-y-2" data-family-id={group.id}>
              <h2 className="min-h-[var(--target-min)] flex items-center text-lg font-semibold text-text">
                {group.name}
              </h2>
              {optionalRow}
            </section>
          );
        }
        return (
          <section key={group.id} className="space-y-2" data-family-id={group.id}>
            <button
              type="button"
              className="w-full min-h-[var(--target-min)] flex items-center justify-between gap-3 text-left"
              aria-expanded={!closedGroup}
              onClick={() => {
                const willExpand = closedGroup;
                setUserExpanded((prev) => ({ ...prev, [group.id]: willExpand }));
                setCollapsed((prev) => ({ ...prev, [group.id]: !closedGroup }));
              }}
            >
              <span className="min-w-0 text-lg font-semibold text-text">{group.name}</span>
              <span className="shrink-0 whitespace-nowrap text-base text-text-muted inline-flex items-center gap-1.5">
                {familyDone ? (
                  <>
                    <Check className="text-approved-text" size={18} strokeWidth={2.25} aria-hidden="true" />
                    Listo
                  </>
                ) : (
                  <span className="tabular-nums whitespace-nowrap" data-testid="family-counter">
                    {compulsorySaved} de {compulsoryTotal}
                  </span>
                )}
                {closedGroup ? (
                  <ChevronRight size={18} aria-hidden="true" />
                ) : (
                  <ChevronDown size={18} aria-hidden="true" />
                )}
              </span>
            </button>
            {!closedGroup ? (
              <>
                {group.compulsory.map((product) => renderCard(product))}
                {optionalRow}
              </>
            ) : null}
          </section>
        );
      })}

      {session ? (
        <div className="conteo-bar fixed inset-x-0 bottom-0 z-20 border-t border-border bg-sal" data-conteo-bar>
          <div
            className="h-1 w-full bg-surface-warm"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={savedCount}
            aria-label="Progreso del conteo"
          >
            <div className="h-full bg-azulejo" style={{ width: `${pct}%` }} />
          </div>
          <div className="conteo-bar__row mx-auto max-w-6xl px-4 flex flex-col justify-center gap-0.5">
            {offlineCount > 0 ? (
              <p className="text-sm font-semibold text-pending-text" role="status">
                Sin conexión:{' '}
                {offlineCount === 1 ? '1 cambio pendiente' : `${offlineCount} cambios pendientes`}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <p className="text-base text-text inline-flex items-center gap-1.5 min-w-0" aria-live="polite">
                {allSaved ? (
                  <>
                    <Check className="shrink-0 text-approved-text" size={20} strokeWidth={2.25} aria-hidden="true" />
                    Todo listo
                  </>
                ) : total === 0 ? (
                  'Sin obligatorios hoy'
                ) : remaining === 1 ? (
                  'Falta 1 obligatorio'
                ) : (
                  `Faltan ${remaining} obligatorios`
                )}
              </p>
              <Button
                className="btn-conteo-faltan shrink-0 px-3"
                disabled={!allSaved}
                onClick={() => nav('/conteo/revisar')}
              >
                Revisar y enviar
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Dialog
        open={Boolean(photoProduct)}
        title={photoProduct?.name || 'Foto'}
        onClose={() => setPhotoProduct(null)}
        secondaryAction={{ label: 'Cerrar', onClick: () => setPhotoProduct(null) }}
      >
        {photoProduct?.imgUrl ? (
          <img src={photoProduct.imgUrl} alt="" className="w-full max-h-[70vh] object-contain rounded-xl" />
        ) : null}
      </Dialog>

      <Dialog
        open={leaveOpen}
        title={
          unsavedTyped === 1
            ? 'Tienes 1 producto sin guardar'
            : `Tienes ${unsavedTyped} productos sin guardar`
        }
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
