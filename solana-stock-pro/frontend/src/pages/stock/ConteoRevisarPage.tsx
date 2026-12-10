import { ArrowLeft, Check } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CountLine, Employee, StockProduct } from '../../api/client';
import { employeesApi, stockApi, userFacingApiError } from '../../api/client';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { fmtQty, isCompulsoryOn, madridIsoWeekday, productsInCount } from './conteoScope';

function unusual(counted: number, last: number | null | undefined) {
  if (last == null || last <= 0) return false;
  return counted < last / 3 || counted > last * 3;
}

type Flagged = {
  product: StockProduct;
  line: CountLine;
  belowMin: boolean;
  unusual: boolean;
};

export default function ConteoRevisarPage() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [lines, setLines] = useState<CountLine[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    countedByName: string;
    emailDueAt?: string | null;
    revision: number;
    submittedAt?: string | null;
    productCount: number;
    belowMinCount: number;
  } | null>(null);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [openRes, stockRes, empRes] = await Promise.all([
        stockApi.openSession(),
        stockApi.list(),
        employeesApi.list(),
      ]);
      if (!openRes.session) {
        setErr('No hay un conteo abierto para enviar');
        setLoading(false);
        return;
      }
      const detail = await stockApi.getSession(openRes.session.id);
      setSessionId(openRes.session.id);
      setSessionStartedAt(openRes.session.startedAt);
      setLines(detail.lines);
      setProducts(stockRes.products);
      setEmployees(empRes.employees.filter((e) => e.isActive));
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar la revisión'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Compulsory set of the session's own Madrid day; optional products may stay empty.
  const inCount = useMemo(() => productsInCount(products), [products]);
  const due = useMemo(() => {
    const isoDay = madridIsoWeekday(sessionStartedAt ? new Date(sessionStartedAt) : new Date());
    return inCount.filter((p) => isCompulsoryOn(p, isoDay));
  }, [inCount, sessionStartedAt]);
  const lineByProduct = useMemo(() => {
    const map = new Map<string, CountLine>();
    for (const line of lines) map.set(line.productId, line);
    return map;
  }, [lines]);

  const summary = useMemo(() => {
    const counted = due.filter((p) => lineByProduct.get(p.id)?.reviewed).length;
    const flagged: Flagged[] = [];
    // Flag every saved product, compulsory or optional.
    for (const p of inCount) {
      const line = lineByProduct.get(p.id);
      if (!line?.reviewed) continue;
      const belowMin = p.minStock > 0 && line.countedQty < p.minStock;
      const isUnusual = unusual(line.countedQty, p.lastCountedQty);
      if (belowMin || isUnusual) {
        flagged.push({ product: p, line, belowMin, unusual: isUnusual });
      }
    }
    return {
      counted,
      flagged,
      belowMinCount: flagged.filter((f) => f.belowMin).length,
      total: due.length,
      // Products in this count: compulsory plus the optional ones that were saved.
      savedTotal: inCount.filter((p) => lineByProduct.get(p.id)?.reviewed).length,
    };
  }, [due, inCount, lineByProduct]);

  // All compulsory saved; on a day with no compulsory products, at least one saved product.
  const ready = summary.total > 0 ? summary.counted === summary.total : summary.savedTotal > 0;
  const canSend = ready && Boolean(employeeId) && !submitting;

  async function enviar() {
    if (!sessionId || !employeeId) return;
    setSubmitting(true);
    setErr('');
    try {
      const result = await stockApi.submitSession(sessionId, { employeeId });
      setDone({
        countedByName: result.session.countedByName || '',
        emailDueAt: result.session.emailDueAt,
        revision: result.session.revision || 1,
        submittedAt: result.session.submittedAt || null,
        productCount: summary.savedTotal,
        belowMinCount: summary.belowMinCount,
      });
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo enviar el conteo'));
    } finally {
      setSubmitting(false);
    }
  }

  function corregirProducto(productId: string) {
    try {
      sessionStorage.setItem('solana.conteo.corregirProductId', productId);
    } catch {
      /* ignore */
    }
    nav(`/?corregir=${encodeURIComponent(productId)}`);
  }

  if (loading) {
    return <p className="text-base text-text-muted">Preparando revisión…</p>;
  }

  if (done) {
    const when = done.emailDueAt
      ? new Date(done.emailDueAt).toLocaleString('es-ES', {
          timeZone: 'Europe/Madrid',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;
    const submittedLabel = done.submittedAt
      ? new Date(done.submittedAt).toLocaleTimeString('es-ES', {
          timeZone: 'Europe/Madrid',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;
    return (
      <div className="space-y-4 max-w-xl">
        <h1 className="text-2xl text-text">Conteo enviado</h1>
        <p className="text-base text-text">
          {done.productCount === 1 ? '1 producto' : `${done.productCount} productos`}
          {done.belowMinCount > 0
            ? done.belowMinCount === 1
              ? ' · 1 bajo mínimo'
              : ` · ${done.belowMinCount} bajo mínimo`
            : ''}
        </p>
        <p className="text-base text-text">
          Registrado por <span className="font-semibold">{done.countedByName}</span>
          {submittedLabel ? ` a las ${submittedLabel}` : null}
          {done.revision > 1 ? ` (corrección nº ${done.revision})` : null}.
        </p>
        <p className="text-base text-text-muted">Puedes corregirlo hoy hasta las 23:59.</p>
        {when ? (
          <p className="text-base text-text-muted">
            El aviso por correo se preparará a partir de las {when}.
          </p>
        ) : null}
        <div className="flex flex-col sm:flex-row gap-2">
          <Button onClick={() => nav('/historial')}>Ver en el historial</Button>
          <Button
            variant="secondary"
            onClick={async () => {
              if (!sessionId) return;
              try {
                await stockApi.reopenSession(sessionId);
                nav('/');
              } catch (e) {
                setErr(userFacingApiError(e, 'No se pudo reabrir'));
              }
            }}
          >
            Corregir conteo
          </Button>
        </div>
        {err ? (
          <p className="text-base text-rejected-text" role="alert">
            {err}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl pb-28">
      <div>
        <Link to="/" className="inline-flex items-center gap-1.5 min-h-[var(--target-min)] text-base font-semibold text-link">
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
          Volver al conteo
        </Link>
        <h1 className="text-2xl text-text mt-2">Revisar y enviar</h1>
        <p className="text-base text-text-muted mt-1">
          {summary.counted === 1 ? '1 obligatorio registrado' : `${summary.counted} obligatorios registrados`}
          {' · '}
          {summary.savedTotal - summary.counted === 1
            ? '1 opcional registrado'
            : `${summary.savedTotal - summary.counted} opcionales registrados`}
        </p>
      </div>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}

      <fieldset className="space-y-2 border-0 p-0 m-0">
        <legend className="text-lg font-semibold text-text mb-1">¿Quién ha hecho el conteo?</legend>
        {employees.length === 0 ? (
          <p className="text-base text-text-muted">No hay empleados activos. Añádelos en Ajustes.</p>
        ) : (
          <div role="radiogroup" aria-label="Quién ha hecho el conteo" className="grid gap-2">
            {employees.map((e) => {
              const selected = employeeId === e.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`min-h-14 w-full rounded-xl border-2 px-4 py-3 text-left text-base font-semibold inline-flex items-center gap-3 ${
                    selected
                      ? 'border-teja bg-alpha-teja-7 text-text shadow-card'
                      : 'border-border bg-sal text-text hover:bg-alpha-teja-7'
                  }`}
                  onClick={() => setEmployeeId(e.id)}
                >
                  <span
                    className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full border ${
                      selected ? 'border-teja bg-teja text-sal' : 'border-border bg-sal text-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    <Check size={14} strokeWidth={2.5} />
                  </span>
                  <span className="min-w-0 flex-1">{e.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </fieldset>

      {!ready ? (
        <p className="card text-base text-pending-text">
          Todavía faltan productos por guardar. Vuelve al conteo y pulsa Guardar en cada uno.
        </p>
      ) : null}

      {summary.flagged.length > 0 ? (
        <section className="space-y-2" aria-label="Productos a revisar">
          <h2 className="text-lg font-semibold text-text">Revisa estos productos</h2>
          <ul className="space-y-2">
            {summary.flagged.map(({ product: p, line, belowMin, unusual: isUnusual }) => {
              const unit = p.unitAbrev || '';
              return (
                <li key={p.id} className="card space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-base font-semibold text-text">{p.name}</p>
                    <button
                      type="button"
                      className="min-h-[var(--target-min)] px-2 text-sm font-semibold text-link underline-offset-2 hover:underline shrink-0 self-start"
                      onClick={() => corregirProducto(p.id)}
                    >
                      Corregir
                    </button>
                  </div>
                  <p className="text-sm text-text-muted">
                    <span className="tabular-nums whitespace-nowrap">
                      {fmtQty(line.countedQty)}
                      {unit ? ` ${unit}` : ''}
                    </span>
                    {belowMin ? (
                      <>
                        {' · mín. '}
                        <span className="tabular-nums whitespace-nowrap">{fmtQty(p.minStock)}</span>
                      </>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {belowMin ? <Badge tone="pending">Bajo mínimo</Badge> : null}
                    {isUnusual ? (
                      <Badge tone="pending">
                        <span>
                          {'Valor inusual, antes: '}
                          <span className="tabular-nums whitespace-nowrap">
                            {`${fmtQty(p.lastCountedQty ?? 0)}${unit ? ` ${unit}` : ''}`}
                          </span>
                        </span>
                      </Badge>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-sal">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <Button
            className={`w-full ${
              !canSend
                ? '!bg-surface-warm !text-text-muted !border-border border shadow-none hover:!bg-surface-warm'
                : ''
            }`}
            disabled={!canSend}
            loading={submitting}
            onClick={() => void enviar()}
          >
            {employeeId ? 'Enviar' : 'Elige tu nombre para enviar'}
          </Button>
        </div>
      </div>
    </div>
  );
}
