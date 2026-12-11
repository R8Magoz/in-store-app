import { Check, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CountLine, Employee, StockProduct } from '../../api/client';
import { employeesApi, stockApi, userFacingApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { ProductThumb } from '../../components/ProductThumb';
import { revisarReason } from '../../lib/revisarReason';
import { qtyWithUnit } from './CountFigures';
import { isCompulsoryOn, madridIsoWeekday, productsInCount } from './conteoScope';

type Row = {
  product: StockProduct;
  line: CountLine;
  /** Why it needs a second look, in its colour; null for "El resto". */
  reason: { text: string; className: string } | null;
};

export default function ConteoRevisarPage() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  /** Midday with "Solo en el conteo de noche": nothing is compulsory. */
  const [allOptional, setAllOptional] = useState(false);
  const [lines, setLines] = useState<CountLine[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
      setAllOptional(openRes.session.allOptional === true);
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
    return allOptional ? [] : inCount.filter((p) => isCompulsoryOn(p, isoDay));
  }, [inCount, sessionStartedAt, allOptional]);
  const lineByProduct = useMemo(() => {
    const map = new Map<string, CountLine>();
    for (const line of lines) map.set(line.productId, line);
    return map;
  }, [lines]);

  const summary = useMemo(() => {
    const counted = due.filter((p) => lineByProduct.get(p.id)?.reviewed).length;
    const flagged: Row[] = [];
    const rest: Row[] = [];
    // Every saved product, compulsory or optional, in count order.
    for (const p of inCount) {
      const line = lineByProduct.get(p.id);
      if (!line?.reviewed) continue;
      const reason = revisarReason(p, Number(line.countedQty), (n) => qtyWithUnit(n, p.unitAbrev || 'ud'));
      (reason ? flagged : rest).push({ product: p, line, reason });
    }
    return { counted, flagged, rest, total: due.length, savedTotal: flagged.length + rest.length };
  }, [due, inCount, lineByProduct]);

  // All compulsory saved; on a day with no compulsory products, at least one saved product.
  const ready = summary.total > 0 ? summary.counted === summary.total : summary.savedTotal > 0;
  const canSend = ready && Boolean(employeeId) && !submitting;

  async function enviar() {
    if (!sessionId || !employeeId) return;
    setSubmitting(true);
    setErr('');
    try {
      await stockApi.submitSession(sessionId, { employeeId });
      // Conteo shows the sent card ("Conteo enviado", who and when, Corregir conteo).
      nav('/', { replace: true });
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo enviar el conteo'));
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

  const renderRow = ({ product: p, line, reason }: Row) => (
    <li key={p.id}>
      <button
        type="button"
        className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-alpha-teja-4"
        onClick={() => corregirProducto(p.id)}
        data-testid="revisar-fila"
        data-name={p.name}
      >
        <ProductThumb
          name={p.name}
          imgUrl={p.imgUrl}
          colorToken={p.familyColorToken}
          sizeClass="w-10 h-10"
          textClass="text-base"
        />
        <span className="min-w-0 flex-1">
          <span className={`block break-words text-base text-text ${reason ? 'font-semibold' : ''}`}>{p.name}</span>
          {reason ? (
            <span className={`block text-sm font-semibold ${reason.className}`} data-testid="revisar-motivo">
              {reason.text}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 whitespace-nowrap text-base font-bold text-text tabular-nums" data-testid="revisar-valor">
          {qtyWithUnit(Number(line.countedQty), p.unitAbrev || 'ud')}
        </span>
        <ChevronRight className="shrink-0 text-text-muted" size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  );

  return (
    <div className="space-y-6 max-w-2xl pb-28">
      <h1 className="text-2xl text-text">Revisar y enviar</h1>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}

      {!ready ? (
        <p className="card text-base text-pending-text">
          Todavía faltan productos por guardar. Vuelve al conteo y pulsa Guardar en cada uno.
        </p>
      ) : null}

      {summary.flagged.length > 0 ? (
        <section className="space-y-2" aria-labelledby="revisar-estos" data-testid="revisar-estos">
          <h2 id="revisar-estos" className="text-lg font-semibold text-azulejo-strong">
            Revisa estos productos, {summary.flagged.length}
          </h2>
          <ul className="card card--obligatorio divide-y divide-obligatorio-border overflow-hidden p-0 sm:p-0">
            {summary.flagged.map(renderRow)}
          </ul>
          <p className="text-sm text-text-muted">Si algún valor está mal, toca el producto para corregirlo.</p>
        </section>
      ) : null}

      {summary.rest.length > 0 ? (
        <section className="space-y-2" aria-labelledby="revisar-resto" data-testid="revisar-resto">
          <h2 id="revisar-resto" className="text-lg font-semibold text-text">
            El resto, {summary.rest.length}
          </h2>
          <ul className="card divide-y divide-border-light overflow-hidden p-0 sm:p-0">{summary.rest.map(renderRow)}</ul>
        </section>
      ) : null}

      <fieldset className="space-y-2 border-0 p-0 m-0">
        <legend className="text-lg font-semibold text-text">¿Quién ha hecho el conteo?</legend>
        {employees.length === 0 ? (
          <p className="text-base text-text-muted">No hay empleados activos. Añádelos en Admin, Empleados.</p>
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

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-sal">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <Button
            className="btn-conteo-faltan w-full"
            disabled={!canSend}
            loading={submitting}
            onClick={() => void enviar()}
          >
            Enviar conteo
          </Button>
        </div>
      </div>
    </div>
  );
}
