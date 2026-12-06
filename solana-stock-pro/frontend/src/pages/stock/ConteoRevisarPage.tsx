import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CountLine, Employee, StockProduct } from '../../api/client';
import { employeesApi, stockApi } from '../../api/client';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { fmtQty, productsDueToday } from './conteoScope';

function unusual(counted: number, last: number | null | undefined) {
  if (last == null || last <= 0) return false;
  return counted < last / 3 || counted > last * 3;
}

export default function ConteoRevisarPage() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [lines, setLines] = useState<CountLine[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    countedByName: string;
    emailDueAt?: string | null;
    revision: number;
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
      setLines(detail.lines);
      setProducts(stockRes.products);
      setEmployees(empRes.employees.filter((e) => e.isActive));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar la revisión');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const due = useMemo(() => productsDueToday(products), [products]);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lineByProduct = useMemo(() => {
    const map = new Map<string, CountLine>();
    for (const line of lines) map.set(line.productId, line);
    return map;
  }, [lines]);

  const summary = useMemo(() => {
    const counted = due.filter((p) => lineByProduct.get(p.id)?.reviewed).length;
    const below = due.filter((p) => {
      const line = lineByProduct.get(p.id);
      if (!line?.reviewed) return false;
      return p.minStock > 0 && line.countedQty < p.minStock;
    });
    const weird = due.filter((p) => {
      const line = lineByProduct.get(p.id);
      if (!line?.reviewed) return false;
      return unusual(line.countedQty, p.lastCountedQty);
    });
    return { counted, below, weird, total: due.length };
  }, [due, lineByProduct]);

  const ready = summary.counted === summary.total && summary.total > 0;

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
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo enviar el conteo');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <p className="text-base text-text-muted">Preparando revisión…</p>;
  }

  if (done) {
    const when = done.emailDueAt
      ? new Date(done.emailDueAt).toLocaleString('es-ES', {
          timeZone: 'Europe/Madrid',
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : null;
    return (
      <div className="space-y-4 max-w-xl">
        <h1 className="text-2xl text-text">Conteo enviado</h1>
        <p className="text-base text-text">
          Registrado por <span className="font-semibold">{done.countedByName}</span>
          {done.revision > 1 ? ` (corrección nº ${done.revision})` : null}.
        </p>
        {when ? (
          <p className="text-base text-text-muted">
            El resumen por correo se preparará hacia las {when}.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => nav('/')}>Volver al conteo</Button>
          <Button
            variant="secondary"
            onClick={async () => {
              if (!sessionId) return;
              try {
                await stockApi.reopenSession(sessionId);
                nav('/');
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'No se pudo reabrir');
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
    <div className="space-y-4 max-w-2xl pb-16">
      <div>
        <Link to="/" className="text-base font-semibold text-link">
          ← Volver al conteo
        </Link>
        <h1 className="text-2xl text-text mt-2">Revisar y enviar</h1>
        <p className="text-base text-text-muted mt-1">
          {summary.counted} de {summary.total} productos guardados.
        </p>
      </div>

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

      {summary.below.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text">Bajo mínimo</h2>
          <ul className="space-y-1">
            {summary.below.map((p) => {
              const line = lineByProduct.get(p.id)!;
              return (
                <li key={p.id} className="card text-base">
                  <span className="font-semibold">{p.name}</span>: {fmtQty(line.countedQty)}{' '}
                  {p.unitAbrev || ''} (mín. {fmtQty(p.minStock)})
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {summary.weird.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text">Revisa este valor</h2>
          <ul className="space-y-1">
            {summary.weird.map((p) => {
              const line = lineByProduct.get(p.id)!;
              return (
                <li key={p.id} className="card text-base">
                  <span className="font-semibold">{p.name}</span>: {fmtQty(line.countedQty)}{' '}
                  {p.unitAbrev || ''} (último {fmtQty(p.lastCountedQty ?? 0)})
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <Field
        id="conteo-empleado"
        label="¿Quién ha hecho el conteo?"
        as="select"
        value={employeeId}
        onChange={(e) => setEmployeeId(e.target.value)}
      >
        <option value="">Elige un nombre</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </Field>

      <Button
        className="w-full sm:w-auto"
        disabled={!ready || !employeeId || submitting}
        loading={submitting}
        onClick={() => void enviar()}
      >
        Enviar
      </Button>
    </div>
  );
}
