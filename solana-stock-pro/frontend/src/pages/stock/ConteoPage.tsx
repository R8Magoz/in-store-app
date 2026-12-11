import { Clock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useSearchParams } from 'react-router-dom';
import type { CountSession, CountsToday, StockProduct, Turno } from '../../api/client';
import { stockApi, userFacingApiError } from '../../api/client';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { NumberStepper } from '../../components/NumberStepper';
import { ProductThumb } from '../../components/ProductThumb';
import { StockBar } from '../../components/StockBar';
import { Toast } from '../../components/Toast';
import { VALOR_INUSUAL_CLASS } from '../../lib/stockLevel';
import { barGeometry, cardValorInusual } from '../../lib/stockBar';
import { TURNO_NAME, turnCards } from '../../lib/turnos';
import { supplierDisplay } from '../../lib/supplierName';
import { qtyWithUnit } from './CountFigures';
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
  parseCountInput,
  stepQty,
  countStepOf,
  draftFromQty,
  productsInCount,
} from './conteoScope';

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

/** Toast after "Guardar y seguir luego". */
export const SEGUIR_LUEGO_TOAST = 'Guardado. El conteo sigue abierto.';

type LineMeta = {
  countedQty: number;
  reviewed: boolean;
};

type RowState = 'empty' | 'dirty' | 'pending' | 'saved' | 'error';

type FamilyGroup = { id: string; name: string; products: StockProduct[] };

function sameLocalDay(iso?: string | null) {
  if (!iso) return false;
  return madridDayKey(iso) === madridDayKey();
}

function horaMadrid(iso: string) {
  return new Date(iso).toLocaleTimeString('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Families in walking order (products arrive in count order). */
function byFamily(list: StockProduct[]): FamilyGroup[] {
  const map = new Map<string, FamilyGroup>();
  for (const product of list) {
    const id = product.familyId || 'sin-familia';
    if (!map.has(id)) map.set(id, { id, name: product.familyName || 'Sin familia', products: [] });
    map.get(id)!.products.push(product);
  }
  return [...map.values()];
}

/** The value the field starts with: Antes (the last registered value), or empty (muted 0). */
function prefillOf(product: StockProduct) {
  return product.lastCountedQty != null ? draftFromQty(Number(product.lastCountedQty)) : '';
}

/** Preferred supplier under the name, 13px muted; a long one wraps to more lines, like the name. */
function SupplierLine({ product }: { product: StockProduct }) {
  if (!product.preferredSupplierName) return null;
  return (
    <p className="break-words text-[13px] text-text-muted" data-testid="conteo-supplier">
      {supplierDisplay(product.preferredSupplierName)}
    </p>
  );
}

/** "Antes 3 kg" on the name row: the last counted value, or "Sin dato". */
function AntesInline({ product, unit }: { product: StockProduct; unit: string }) {
  return (
    <p className="count-card__antes flex-none whitespace-nowrap pt-0.5 text-[13px] text-text-muted">
      Antes{' '}
      <span className="text-[15px] font-semibold text-text tabular-nums" data-testid="conteo-antes">
        {product.lastCountedQty != null ? qtyWithUnit(Number(product.lastCountedQty), unit) : 'Sin dato'}
      </span>
    </p>
  );
}

function Thumb({ product, size, onOpen }: { product: StockProduct; size: string; onOpen: () => void }) {
  return product.imgUrl ? (
    <button
      type="button"
      className="shrink-0 rounded-lg focus-visible:ring-2 focus-visible:ring-teja relative"
      onClick={onOpen}
      aria-label={`Ver foto de ${product.name}`}
    >
      <ProductThumb
        name={product.name}
        imgUrl={product.imgUrl}
        colorToken={product.familyColorToken}
        sizeClass={size}
        textClass="text-lg"
      />
    </button>
  ) : (
    // No photo: a plain letter tile, nothing to open and no "Sin foto" cue on Conteo.
    <span className="shrink-0" aria-hidden="true">
      <ProductThumb name={product.name} colorToken={product.familyColorToken} sizeClass={size} textClass="text-lg" />
    </span>
  );
}

export default function ConteoPage() {
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<CountSession | null>(null);
  const [closed, setClosed] = useState<CountSession | null>(null);
  /** Two counts a day: today's turns (null when it could not be loaded). */
  const [today, setToday] = useState<CountsToday | null>(null);
  const [turnBusy, setTurnBusy] = useState<string | null>(null);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [lines, setLines] = useState<Record<string, LineMeta>>({});
  /** Only what the person typed or stepped; the Antes prefill is not a draft (prefilling is not saving). */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Inline field validation (no Reintentar). */
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Network/server failures after Guardar → show Reintentar. */
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [pendingIds, setPendingIds] = useState<Record<string, true>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [photoProduct, setPhotoProduct] = useState<StockProduct | null>(null);
  const [err, setErr] = useState('');
  const [offlineCount, setOfflineCount] = useState(0);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const loadGen = useRef(0);
  const syncing = useRef(false);
  const corregirApplied = useRef(false);
  const [acceptedOldId, setAcceptedOldId] = useState<string | null>(readAcceptedOldSession);
  const [startingToday, setStartingToday] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  // Every active product is in the count. Compulsory = compulsory on the session's own
  // Madrid day (an old session keeps its day); the rest are optional and may stay empty.
  const sessionStartedAt = session?.startedAt;
  const countIsoDay = madridIsoWeekday(sessionStartedAt ? new Date(sessionStartedAt) : new Date());
  const inCount = useMemo(() => productsInCount(products), [products]);
  // Midday with "Solo en el conteo de noche": every product is optional (session.allOptional).
  const allOptional = session?.allOptional === true;
  const compulsory = useMemo(
    () => (allOptional ? [] : inCount.filter((p) => isCompulsoryOn(p, countIsoDay))),
    [inCount, countIsoDay, allOptional],
  );
  const optionalProducts = useMemo(
    () => (allOptional ? inCount : inCount.filter((p) => !isCompulsoryOn(p, countIsoDay))),
    [inCount, countIsoDay, allOptional],
  );
  const compulsoryFamilies = useMemo(() => byFamily(compulsory), [compulsory]);
  const optionalFamilies = useMemo(() => byFamily(optionalProducts), [optionalProducts]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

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
      const [openRes, stockRes, closedRes, todayRes] = await Promise.all([
        stockApi.openSession(),
        stockApi.list(),
        stockApi.listSessions('cerrado'),
        stockApi.today().catch(() => null),
      ]);
      let open = openRes.session;
      const latestClosed = closedRes.sessions[0] || null;
      const todayInfo = todayRes?.today ?? null;
      // On a two-count day nothing starts by itself: the person picks the turn on its card.
      if (!open && !todayInfo?.twoCounts && !sameLocalDay(latestClosed?.closedAt)) {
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
      setToday(todayInfo);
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

  // Open a product for edit when arriving from Revisar (a tapped row).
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
      setDrafts((prev) => ({ ...prev, [productId]: draftFromQty(Number(meta.countedQty)) }));
      setLines((prev) => ({
        ...prev,
        [productId]: { countedQty: meta.countedQty, reviewed: false },
      }));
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
  const todayIso = new Date().toISOString();
  const isOldSession = !!session && (session.isPreviousDay ?? isPreviousMadridDay(session.startedAt));
  const showOldNotice = isOldSession && acceptedOldId !== session?.id;

  /** Typed but unsaved values (Guardar y seguir luego, the leave dialog). */
  const unsavedProducts = useMemo(() => {
    return inCount.filter((p) => {
      // Offline-queued cards are already "Guardar"'d into localStorage — not abandonable draft.
      if (pendingIds[p.id]) return false;
      const draft = drafts[p.id];
      if (draft == null || draft.trim() === '') return false;
      if (lines[p.id]?.reviewed && parseQty(draft) === Number(lines[p.id].countedQty)) return false;
      return true;
    });
  }, [inCount, drafts, lines, pendingIds]);
  const unsavedTyped = unsavedProducts.length;

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (unsavedTyped === 0) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (blocker.state === 'blocked') setLeaveOpen(true);
  }, [blocker.state]);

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
    // Free typing to one decimal, comma or point; "1,25" gets "Usa como mucho un decimal".
    const parsed = parseCountInput(raw);
    return 'error' in parsed ? parsed.error : null;
  }

  /** Saves the value in the field (typed, or the Antes prefill). True when it is saved or queued. */
  async function guardar(product: StockProduct): Promise<boolean> {
    if (!session) return false;
    const raw = drafts[product.id] ?? prefillOf(product);
    const fieldErr = validateDraft(raw);
    if (fieldErr) {
      setFieldError(product.id, fieldErr);
      return false;
    }
    const parsed = (parseCountInput(raw) as { value: number }).value;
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
      return true;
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
      return true;
    } catch (e) {
      if (!navigator.onLine) {
        enqueueSave({ sessionId: session.id, productId: product.id, countedQty: parsed });
        markLocalSaved(parsed);
        refreshQueueBadge(session.id);
        return true;
      }
      setSaveErrors((prev) => ({
        ...prev,
        [product.id]: userFacingApiError(e, 'No se pudo guardar. Vuelve a intentarlo.'),
      }));
      return false;
    } finally {
      setSavingId(null);
    }
  }

  /** Saves every typed but unsaved value, one after another. True when all of them are saved. */
  async function saveUnsaved(): Promise<boolean> {
    let ok = true;
    for (const product of unsavedProducts) {
      if (!(await guardar(product))) ok = false;
    }
    return ok;
  }

  async function guardarYSeguirLuego() {
    setBatchSaving(true);
    try {
      if (await saveUnsaved()) setToast(SEGUIR_LUEGO_TOAST);
    } finally {
      setBatchSaving(false);
    }
  }

  function onStep(product: StockProduct, direction: 1 | -1) {
    const raw = drafts[product.id] ?? prefillOf(product);
    // An empty field steps from 0; otherwise from the value shown (Antes when nothing is typed).
    const base = raw.trim() !== '' ? parseQty(raw) ?? 0 : 0;
    // + and − snap to the unit's step (1 or 0,5); typing stays free to one decimal.
    const next = stepQty(base, countStepOf(product), direction);
    setDrafts((prev) => ({ ...prev, [product.id]: draftFromQty(next) }));
    setErrors((prev) => {
      const n = { ...prev };
      delete n[product.id];
      return n;
    });
  }

  function reopenCard(product: StockProduct, registered: number) {
    setDrafts((prev) => ({ ...prev, [product.id]: draftFromQty(registered) }));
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
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando conteo">
        <div className="h-24 rounded-xl bg-sal animate-pulse" />
        <div className="h-28 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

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
    const optional = !isCompulsoryOn(product, countIsoDay);
    const state = rowState(product.id);
    const meta = lines[product.id];
    const unit = product.unitAbrev || 'ud';
    const queuedQty =
      state === 'pending'
        ? listQueued(session?.id || undefined).find((q) => q.productId === product.id)?.countedQty
        : undefined;
    const registered = meta?.reviewed ? meta.countedQty : queuedQty != null ? Number(queuedQty) : null;
    const cardClass = `card ${optional ? '' : 'card--obligatorio'}`.trim();

    // Saved (or queued offline): one line with photo, name, supplier, the value and Cambiar.
    if ((state === 'saved' || state === 'pending') && registered != null) {
      return (
        <article
          key={product.id}
          data-product-id={product.id}
          data-name={product.name}
          className={cardClass}
          data-testid="conteo-guardado"
        >
          {/* One compact row: photo, name and supplier; at the right the value with Cambiar under it
              (beside it from 640px). */}
          <div className="flex items-center gap-3">
            <Thumb product={product} size="w-10 h-10" onOpen={() => setPhotoProduct(product)} />
            <div className="min-w-0 flex-1">
              <h3 className="min-w-0 break-words text-base font-bold text-text">{product.name}</h3>
              <SupplierLine product={product} />
            </div>
            <div className="flex shrink-0 flex-col items-end sm:flex-row sm:items-center sm:gap-x-3">
              <p className="whitespace-nowrap text-base">
                {state === 'pending' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-pending-text">
                    <Clock size={16} strokeWidth={2.25} aria-hidden="true" />
                    Pendiente de enviar
                  </span>
                ) : (
                  <span className="font-semibold text-status-ok">Guardado</span>
                )}{' '}
                <span className="font-bold text-text tabular-nums" data-testid="conteo-ahora">
                  {qtyWithUnit(registered, unit)}
                </span>
              </p>
              <button
                type="button"
                className="-mb-2 min-h-[var(--target-min)] text-base font-semibold text-link underline underline-offset-2 sm:mb-0"
                onClick={() => reopenCard(product, registered)}
              >
                Cambiar
              </button>
            </div>
          </div>
        </article>
      );
    }

    const shown = drafts[product.id] ?? prefillOf(product);
    const typed = drafts[product.id] != null && drafts[product.id].trim() !== '' ? parseQty(drafts[product.id]) : null;
    const antes = product.lastCountedQty != null ? Number(product.lastCountedQty) : null;
    // With nothing typed, the bar and the flag follow the value shown: Antes. An emptied field has none.
    const value: number | null = drafts[product.id] != null ? typed : antes;
    const max = product.maxStock ?? null;
    const hasBar = value != null && barGeometry(value, product.minStock, max) != null;
    const flag = value != null && cardValorInusual(value, antes, product.minStock, max);
    return (
      <article key={product.id} data-product-id={product.id} data-name={product.name} className={cardClass}>
        <div className="count-card" data-testid="conteo-tarjeta">
          <div className="count-card__top">
          <div className="count-card__id flex items-start gap-3">
            <Thumb product={product} size="w-12 h-12" onOpen={() => setPhotoProduct(product)} />
            <div className="min-w-0 flex-1">
              {/* Antes stays top right on a phone; a long name wraps in its own column. */}
              <div className="flex items-start gap-x-3">
                <h3 className="min-w-0 flex-1 break-words text-[17px] font-bold leading-tight text-text sm:flex-initial">
                  {product.name}
                </h3>
                <AntesInline product={product} unit={unit} />
              </div>
              <SupplierLine product={product} />
            </div>
          </div>
          <div className="count-controls" data-testid="conteo-controles">
            <NumberStepper
              id={`conteo-${product.id}`}
              label="Ahora"
              labelClassName="sr-only"
              stepClassName="btn-step"
              fitContent
              stepLabelMinus="Restar"
              stepLabelPlus="Sumar"
              value={shown}
              unit={unit}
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
              className="count-controls__save"
              onClick={() => void guardar(product)}
              disabled={!session || savingId === product.id}
              loading={savingId === product.id}
            >
              Guardar
            </Button>
          </div>
          </div>
          {hasBar && value != null ? (
            <div className="count-card__bar">
              <StockBar actual={value} minimo={product.minStock} maximo={max} fmt={fmtQty} />
            </div>
          ) : null}
          {flag ? (
            <p className={`count-card__flag text-base font-semibold ${VALOR_INUSUAL_CLASS}`} data-testid="conteo-inusual">
              Valor inusual
            </p>
          ) : null}
        </div>
        {state === 'error' && saveErrors[product.id] ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <p className="text-sm text-rejected-text" role="alert">
              {saveErrors[product.id]}
            </p>
            <Button variant="secondary" onClick={() => void guardar(product)}>
              Reintentar
            </Button>
          </div>
        ) : null}
      </article>
    );
  };

  const renderFamilies = (families: FamilyGroup[]) =>
    families.map((family) => (
      <div key={family.id} className="space-y-2" data-family-id={family.id}>
        <p className="text-[13px] text-text-muted">{family.name}</p>
        {family.products.map((product) => renderCard(product))}
      </div>
    ));

  const twoCounts = today?.twoCounts === true;
  const cards = turnCards(today, session?.turno ?? null, Boolean(session));
  const showClosedBanner = !twoCounts && !session && closed?.status === 'cerrado' && closed.closedAt;

  async function startTurn(turno: Turno) {
    setErr('');
    setTurnBusy(turno);
    try {
      await stockApi.startSession(undefined, turno);
      setLoading(true);
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo empezar el conteo'));
    } finally {
      setTurnBusy(null);
    }
  }

  async function correctTurn(sessionId: string) {
    setErr('');
    setTurnBusy(sessionId);
    try {
      await stockApi.reopenSession(sessionId);
      setLoading(true);
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo reabrir'));
    } finally {
      setTurnBusy(null);
    }
  }
  const sentToday = Boolean(closed?.closedAt && sameLocalDay(closed.closedAt));
  // The section right under the date sits 8px below it (gap-4 minus 2).
  const firstSectionPull = '-mt-2';

  return (
    <div className={`flex flex-col gap-4 ${session ? 'conteo-bar-pad' : 'pb-6'}`}>
      <div>
        <h1 className="text-2xl text-text">
          {isOldSession && session
            ? `Conteo del ${fechaCorta(session.startedAt)}`
            : session?.turno
              ? `Conteo de ${TURNO_NAME[session.turno]}`
              : 'Conteo del día'}
        </h1>
        <p className="text-base text-text">
          {isOldSession ? `Sin enviar, hoy es ${fechaCorta(todayIso)}` : fechaOperativa(todayIso)}
        </p>
      </div>

      {showClosedBanner && (
        <section
          className={`card bg-approved-bg space-y-3 ${firstSectionPull}`}
          aria-labelledby="conteo-enviado"
          data-testid="conteo-enviado"
        >
          <h2 id="conteo-enviado" className="text-lg font-semibold text-approved-text">
            Conteo enviado
          </h2>
          <p className="text-base text-text">
            {closed.countedByName ? `Por ${closed.countedByName}, ` : ''}
            {(() => {
              const when = sameLocalDay(closed.closedAt)
                ? `hoy a las ${horaMadrid(closed.closedAt as string)}`
                : `el ${fechaCorta(closed.closedAt as string)} a las ${horaMadrid(closed.closedAt as string)}`;
              return closed.countedByName ? `${when}.` : `${when.charAt(0).toUpperCase()}${when.slice(1)}.`;
            })()}
          </p>
          {sentToday ? (
            <p className="text-base text-text-muted">Puedes corregirlo hoy hasta las 23:59.</p>
          ) : null}
          {(isAdmin || sentToday) && (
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
        </section>
      )}

      {err && (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      )}

      {/* Two counts a day: one card per turn that is not the open count. */}
      {cards.length ? (
        <div className={`space-y-3 ${session ? '' : firstSectionPull}`} data-testid="conteo-turnos">
          {cards.map((c) =>
            c.state === 'sent' ? (
              <section
                key={c.turno}
                className="card bg-approved-bg space-y-3"
                aria-label={c.title}
                data-testid={`turno-${c.turno}`}
              >
                <h2 className="text-lg font-semibold text-approved-text">{c.title}</h2>
                <p className="text-base text-text">
                  {c.sent.countedByName ? `Por ${c.sent.countedByName}, hoy` : 'Hoy'} a las {horaMadrid(c.sent.submittedAt)}.
                </p>
                <Button
                  variant="secondary"
                  disabled={!c.canCorrect || turnBusy !== null}
                  loading={turnBusy === c.sent.id}
                  onClick={() => void correctTurn(c.sent.id)}
                >
                  Corregir
                </Button>
              </section>
            ) : (
              <section key={c.turno} className="card space-y-3" aria-label={c.title} data-testid={`turno-${c.turno}`}>
                <div>
                  <h2 className="text-lg font-semibold text-text">{c.title}</h2>
                  <p className="text-base text-text-muted">{c.fromText}</p>
                </div>
                {c.blockedText ? <p className="text-base text-pending-text">{c.blockedText}</p> : null}
                <Button
                  disabled={!c.canStart || turnBusy !== null}
                  loading={turnBusy === c.turno}
                  onClick={() => void startTurn(c.turno)}
                >
                  {c.action}
                </Button>
              </section>
            ),
          )}
        </div>
      ) : null}

      {/* No "Empezar conteo" while today's count is sent; tomorrow it comes back. */}
      {!twoCounts && !session && !sentToday && (
        <Button
          className="self-start"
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

      {session && inCount.length === 0 ? (
        <p className="card text-base text-text-muted">No hay productos para contar hoy.</p>
      ) : null}

      {session && compulsory.length > 0 ? (
        <section
          className={`space-y-3 ${showClosedBanner || err || cards.length ? '' : firstSectionPull}`}
          aria-labelledby="conteo-obligatorios"
          data-testid="conteo-obligatorios"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="conteo-obligatorios" className="text-lg font-semibold text-azulejo-strong">
              Obligatorios hoy
            </h2>
            <p className="whitespace-nowrap text-base text-text-muted tabular-nums" data-testid="conteo-progreso">
              {savedCount} de {total} guardados
            </p>
          </div>
          {renderFamilies(compulsoryFamilies)}
        </section>
      ) : null}

      {session && optionalProducts.length > 0 ? (
        <section
          className={`space-y-3 ${compulsory.length === 0 && !err && !cards.length ? firstSectionPull : ''}`}
          aria-labelledby="conteo-opcionales"
          data-testid="conteo-opcionales"
        >
          <div className="space-y-1 text-center">
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-border" aria-hidden="true" />
              <h2 id="conteo-opcionales" className="text-base font-semibold text-text-muted">
                Opcionales
              </h2>
              <span className="h-px flex-1 bg-border" aria-hidden="true" />
            </div>
            <p className="text-sm text-text-muted">Cuéntalos si te da tiempo. No hace falta para enviar.</p>
          </div>
          {renderFamilies(optionalFamilies)}
        </section>
      ) : null}

      {session ? (
        <div className="conteo-bar fixed inset-x-0 bottom-0 z-20 border-t border-border bg-sal" data-conteo-bar>
          <div className="conteo-bar__row mx-auto max-w-6xl px-4 flex flex-col justify-center gap-0.5">
            {offlineCount > 0 ? (
              <p className="text-sm font-semibold text-pending-text" role="status">
                Sin conexión:{' '}
                {offlineCount === 1 ? '1 cambio pendiente' : `${offlineCount} cambios pendientes`}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 text-base font-semibold" aria-live="polite" data-testid="conteo-faltan">
                {allSaved ? (
                  <span className="text-status-ok">Obligatorios completos</span>
                ) : total === 0 ? (
                  <span className="text-text">Sin obligatorios hoy</span>
                ) : (
                  <span className="text-text">
                    {remaining === 1 ? 'Falta 1 obligatorio' : `Faltan ${remaining} obligatorios`}
                  </span>
                )}
              </p>
              {allSaved ? (
                <Button className="shrink-0 px-3" onClick={() => nav('/conteo/revisar')}>
                  Revisar y enviar
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  className="shrink-0 px-3"
                  loading={batchSaving}
                  disabled={batchSaving}
                  onClick={() => void guardarYSeguirLuego()}
                >
                  Guardar y seguir luego
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <Toast tone="success" message={toast} className="fixed bottom-24 left-1/2 z-30 -translate-x-1/2" />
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
        stackedActions={[
          {
            label: 'Guardar y salir',
            variant: 'primary',
            loading: batchSaving,
            disabled: batchSaving,
            onClick: () => {
              void (async () => {
                setBatchSaving(true);
                let ok = false;
                try {
                  ok = await saveUnsaved();
                } finally {
                  setBatchSaving(false);
                }
                setLeaveOpen(false);
                if (blocker.state !== 'blocked') return;
                // Saved: go where the person was going. A failed save stays on Conteo, with its error.
                if (ok) blocker.proceed();
                else blocker.reset();
              })();
            },
          },
          {
            label: 'Seguir contando',
            variant: 'secondary',
            disabled: batchSaving,
            onClick: () => {
              setLeaveOpen(false);
              if (blocker.state === 'blocked') blocker.reset();
            },
          },
          {
            label: 'Salir sin guardar',
            variant: 'ghost',
            disabled: batchSaving,
            onClick: () => {
              setLeaveOpen(false);
              if (blocker.state === 'blocked') blocker.proceed();
            },
          },
        ]}
      >
        <ul className="space-y-1" data-testid="conteo-sin-guardar">
          {unsavedProducts.map((p) => {
            const q = parseQty(drafts[p.id] ?? '');
            return (
              <li key={p.id}>
                {p.name}: {q != null ? qtyWithUnit(q, p.unitAbrev || 'ud') : drafts[p.id]}.
              </li>
            );
          })}
        </ul>
      </Dialog>
    </div>
  );
}
