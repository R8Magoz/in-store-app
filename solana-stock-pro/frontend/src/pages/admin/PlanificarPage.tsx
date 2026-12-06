import { useCallback, useEffect, useState } from 'react';
import type { ResumenBlock } from '../../api/client';
import { ordersApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';
import { Toast } from '../../components/Toast';

function fmtQty(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function fmtClosedAt(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function phoneDigits(value: string | null | undefined) {
  return String(value || '').replace(/\D/g, '');
}

function waLink(value: string | null | undefined) {
  const digits = phoneDigits(value);
  return digits ? `https://wa.me/${digits}` : null;
}

function listText(block: ResumenBlock) {
  const lines = block.lines.map((line) => {
    const pack = line.purchaseFormat ? ` · ${line.purchaseFormat}` : '';
    return `• ${line.productName}\n  Registrado: ${fmtQty(line.registrado)} · Mínimo: ${fmtQty(line.minStock)} · Faltan: ${fmtQty(line.faltan)}${pack}`;
  });
  return `${block.supplier.name}\n\n${lines.join('\n\n')}`;
}

export default function PlanificarPage() {
  const [blocks, setBlocks] = useState<ResumenBlock[]>([]);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const data = await ordersApi.resumen();
      setBlocks(data.blocks);
      setClosedAt(data.closedAt);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar el resumen'));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function copyList(block: ResumenBlock) {
    try {
      await navigator.clipboard.writeText(listText(block));
      setToast('Lista copiada');
      setErr('');
    } catch {
      setErr('No se pudo copiar la lista');
    }
  }

  if (!loaded && !err) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl md:text-3xl text-text">Resumen de pedido</h1>
        <p className="text-sm text-text-muted">Cargando…</p>
      </div>
    );
  }

  const hasBelowMin = blocks.some((b) => b.lines.length > 0);

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">Resumen de pedido</h1>
        <p className="text-sm text-text-muted mt-1 max-w-xl">
          Productos por debajo del mínimo en el último conteo cerrado, agrupados por proveedor preferido.
        </p>
      </div>

      {err ? <p className="text-sm text-rejected-text">{err}</p> : null}
      {toast ? <Toast tone="success" message={toast} /> : null}

      {!hasBelowMin ? (
        <p className="text-sm text-text-muted py-6">
          Nada por debajo del mínimo en el último conteo ({fmtClosedAt(closedAt)})
        </p>
      ) : (
        blocks.map((block) => {
          const phone = block.supplier.phone?.trim() || '';
          const wa = block.supplier.whatsapp?.trim() || phone;
          const waHref = waLink(wa);
          const email = block.supplier.email?.trim() || '';
          return (
            <section key={block.supplier.id || 'sin-proveedor'} className="card !p-0 overflow-hidden">
              <div className="px-3 py-3 border-b border-border-light bg-harina/60">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-text">{block.supplier.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
                      {phone ? (
                        <a className="hover:underline text-teja" href={`tel:${phoneDigits(phone) || phone}`}>
                          {phone}
                        </a>
                      ) : null}
                      {waHref ? (
                        <a className="hover:underline text-teja" href={waHref} target="_blank" rel="noreferrer">
                          WhatsApp
                        </a>
                      ) : null}
                      {email ? (
                        <a className="hover:underline text-teja" href={`mailto:${email}`}>
                          {email}
                        </a>
                      ) : null}
                      {!phone && !waHref && !email && block.supplier.id ? (
                        <span>Sin contacto</span>
                      ) : null}
                    </div>
                  </div>
                  <Button type="button" variant="secondary" onClick={() => void copyList(block)}>
                    Copiar lista
                  </Button>
                </div>
              </div>
              <ul className="divide-y divide-border-light">
                {block.lines.map((line) => (
                  <li key={line.productId} className="px-3 py-3">
                    <p className="font-semibold text-sm text-text">{line.productName}</p>
                    <p className="text-sm text-text-muted mt-1">
                      Registrado {fmtQty(line.registrado)}
                      {line.unitAbrev ? ` ${line.unitAbrev}` : ''}
                      {' · '}
                      Mínimo {fmtQty(line.minStock)}
                      {' · '}
                      Faltan {fmtQty(line.faltan)}
                      {line.purchaseFormat ? ` · ${line.purchaseFormat}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
