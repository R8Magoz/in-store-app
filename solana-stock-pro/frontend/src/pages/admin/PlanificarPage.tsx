import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { OrderLevel, PlanBlock, PlanLine } from '../../api/client';
import { ordersApi } from '../../api/client';
import { SolanaButton } from '../../components/SolanaButton';

function fmtQty(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function fmtMoney(n: number) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n);
}

function levelBadge(level: OrderLevel) {
  if (level === 'critico') return { label: 'Crítico', className: 'badge badge--rejected' };
  if (level === 'bajo') return { label: 'Bajo', className: 'badge badge--pending' };
  return null;
}

function lineQty(qty: Record<string, number>, linkId: string) {
  return qty[linkId] ?? 0;
}

function blockTotal(block: PlanBlock, qty: Record<string, number>) {
  return block.lines.reduce((sum, line) => sum + lineQty(qty, line.linkId) * line.price, 0);
}

function mailFor(block: PlanBlock, qty: Record<string, number>) {
  const rows = block.lines
    .map((line) => {
      const c = lineQty(qty, line.linkId);
      if (c <= 0) return null;
      const sku = (line.supplierSku || '').trim() || '—';
      return `• [SKU ${sku}] ${line.productName} — ${fmtQty(c)} uds · ${line.purchaseFormat || '—'} — ${fmtMoney(c * line.price)}`;
    })
    .filter(Boolean);
  const total = blockTotal(block, qty);
  const contact = block.supplier.contactName ? `, ${block.supplier.contactName}` : '';
  const subject = `Pedido Solana — ${block.supplier.name}`;
  const body = rows.length
    ? `Buenos días${contact},\n\nSolicitamos el siguiente pedido para Solana:\n\n${rows.join('\n')}\n\nTotal estimado: ${fmtMoney(total)}\n${
        block.supplier.orderNotes ? `\nNotas: ${block.supplier.orderNotes}\n` : ''
      }\nQuedamos atentos.\n\n— Solana`
    : 'No hay líneas con cantidad. Ajusta las unidades antes de preparar el correo.';
  return { subject, body };
}

export default function PlanificarPage() {
  const [params] = useSearchParams();
  const initial =
    params.get('nivel') === 'critico' || params.get('nivel') === 'bajo'
      ? (params.get('nivel') as 'critico' | 'bajo')
      : null;
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<'critico' | 'bajo' | null>(initial);
  const [mailBlock, setMailBlock] = useState<PlanBlock | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { blocks: rows } = await ordersApi.plan();
      setBlocks(rows);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el plan');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    if (!filter) return blocks;
    return blocks
      .map((block) => ({
        ...block,
        lines: block.lines.filter((line) => line.level === filter),
      }))
      .filter((block) => block.lines.length > 0);
  }, [blocks, filter]);

  function setLineQty(linkId: string, value: number) {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    setQty((prev) => ({ ...prev, [linkId]: n }));
  }

  function useSuggested(block: PlanBlock) {
    setQty((prev) => {
      const next = { ...prev };
      for (const line of block.lines) next[line.linkId] = line.suggestedQty;
      return next;
    });
  }

  async function launch(block: PlanBlock) {
    const lines = block.lines
      .map((line) => ({ productId: line.productId, quantity: lineQty(qty, line.linkId) }))
      .filter((line) => line.quantity > 0);
    if (!lines.length) {
      setErr('Añade cantidades antes de lanzar el pedido');
      setMsg('');
      return;
    }
    setBusyId(block.supplier.id);
    setErr('');
    setMsg('');
    try {
      const { order } = await ordersApi.create({ supplierId: block.supplier.id, lines });
      setQty((prev) => {
        const next = { ...prev };
        for (const line of block.lines) delete next[line.linkId];
        return next;
      });
      setMsg(`Pedido lanzado — ${order.supplierName}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo lanzar el pedido');
    } finally {
      setBusyId(null);
    }
  }

  async function copyMail(block: PlanBlock) {
    const mail = mailFor(block, qty);
    const text = `Asunto: ${mail.subject}\n\n${mail.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setMsg('Texto copiado');
      setErr('');
    } catch {
      setErr('No se pudo copiar');
    }
  }

  if (!loaded && !err) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl md:text-3xl text-text">Planificar pedido</h1>
        <p className="text-sm text-text-muted">Cargando proveedores…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">Resumen de pedido</h1>
        <p className="text-base text-text-muted mt-1 max-w-xl">
          Stock frente al mínimo y <strong className="font-semibold text-text">Faltan para el mínimo</strong>{' '}
          (redondeado al pack del proveedor preferido). Usa «Copiar» para el texto del pedido.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase text-text-muted">Filtrar</span>
        <button
          type="button"
          className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${
            filter === 'critico' ? 'bg-rejected-bg text-rejected-text border-transparent' : 'bg-sal text-text border-border'
          }`}
          onClick={() => setFilter(filter === 'critico' ? null : 'critico')}
        >
          Críticos
        </button>
        <button
          type="button"
          className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${
            filter === 'bajo' ? 'bg-pending-bg text-pending-text border-transparent' : 'bg-sal text-text border-border'
          }`}
          onClick={() => setFilter(filter === 'bajo' ? null : 'bajo')}
        >
          Stock bajo
        </button>
      </div>

      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {msg && <p className="text-sm text-approved-text">{msg}</p>}

      {!blocks.length && (
        <div className="card max-w-lg">
          <p className="text-sm text-text">
            Añade un proveedor preferido en el catálogo para poder planificar.
          </p>
          <Link to="/ajustes/productos" className="inline-block mt-3 text-sm font-semibold text-teja hover:underline">
            Ir al catálogo
          </Link>
        </div>
      )}

      {blocks.length > 0 && visible.length === 0 && (
        <p className="text-sm text-text-muted">Ninguna línea coincide con el filtro.</p>
      )}

      {visible.map((block) => {
        const total = blockTotal(block, qty);
        return (
          <section key={block.supplier.id} className="card !p-0 overflow-hidden">
            <div className="px-3 py-3 border-b border-border-light bg-harina/60">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-text">{block.supplier.name}</h2>
                  {block.supplier.email && (
                    <p className="text-xs text-text-muted mt-0.5">{block.supplier.email}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-semibold uppercase text-text-muted">Total</p>
                  <p className="text-lg text-text">{fmtMoney(total)}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <SolanaButton variant="secondary" className="!text-xs" onClick={() => useSuggested(block)}>
                  Usar sugerido
                </SolanaButton>
                <SolanaButton variant="secondary" className="!text-xs" onClick={() => setMailBlock(block)}>
                  Preparar pedido
                </SolanaButton>
                <SolanaButton variant="secondary" className="!text-xs" onClick={() => void copyMail(block)}>
                  Copiar
                </SolanaButton>
                <SolanaButton
                  className="!text-xs"
                  disabled={busyId === block.supplier.id}
                  onClick={() => launch(block)}
                >
                  {busyId === block.supplier.id ? 'Guardando…' : 'Pedido lanzado'}
                </SolanaButton>
              </div>
            </div>
            <ul className="divide-y divide-border-light">
              {block.lines.map((line) => (
                <PlanRow
                  key={line.linkId}
                  line={line}
                  value={lineQty(qty, line.linkId)}
                  onChange={(n) => setLineQty(line.linkId, n)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      {mailBlock && (
        <MailDialog
          block={mailBlock}
          qty={qty}
          onClose={() => setMailBlock(null)}
          onCopy={() => copyMail(mailBlock)}
        />
      )}
    </div>
  );
}

function PlanRow({
  line,
  value,
  onChange,
}: {
  line: PlanLine;
  value: number;
  onChange: (n: number) => void;
}) {
  const badge = levelBadge(line.level);
  const sub = value * line.price;
  return (
    <li className="px-3 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-sm text-text">{line.productName}</p>
          {badge && <span className={badge.className}>{badge.label}</span>}
        </div>
        <p className="text-sm text-text-muted mt-1">
          Registrado{' '}
          <span className="font-mono tabular-nums">
            {fmtQty(line.quantity)}
            {line.unitAbrev ? ` ${line.unitAbrev}` : ''}
          </span>
          {' · '}
          Mínimo{' '}
          <span className="font-mono tabular-nums">
            {fmtQty(line.minStock)}
            {line.unitAbrev ? ` ${line.unitAbrev}` : ''}
          </span>
          {' · '}
          {line.purchaseFormat || '—'}
        </p>
        <p className="text-sm text-text-muted mt-0.5">
          Faltan para el mínimo:{' '}
          <span className="font-mono tabular-nums font-semibold text-text">{fmtQty(line.suggestedQty)}</span>
          {' · '}
          SKU {line.supplierSku || '—'}
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-center min-w-[3.5rem]">
          <p className="text-[10px] uppercase font-semibold text-text-muted">Faltan</p>
          <p className="text-base font-semibold text-text font-mono tabular-nums">{fmtQty(line.suggestedQty)}</p>
        </div>
        <div className="text-center min-w-[4.25rem]">
          <p className="text-[10px] uppercase font-semibold text-text-muted">Compra</p>
          <p className="text-sm text-text">{fmtMoney(line.price)}</p>
        </div>
        <div className="flex items-center rounded-lg border border-border bg-sal overflow-hidden">
          <button
            type="button"
            className="min-w-11 min-h-11 text-text"
            aria-label="Restar"
            onClick={() => onChange(value - 1)}
          >
            −
          </button>
          <input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={value}
            aria-label={`Cantidad de ${line.productName}`}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-16 min-h-11 text-base text-center bg-sal text-text border-x border-border"
          />
          <button
            type="button"
            className="min-w-11 min-h-11 text-text"
            aria-label="Sumar"
            onClick={() => onChange(value + 1)}
          >
            +
          </button>
        </div>
        <div className="text-right min-w-[5.5rem]">
          <p className="text-[10px] uppercase font-semibold text-text-muted">Línea</p>
          <p className="text-sm text-text">{fmtMoney(sub)}</p>
        </div>
      </div>
    </li>
  );
}

function MailDialog({
  block,
  qty,
  onClose,
  onCopy,
}: {
  block: PlanBlock;
  qty: Record<string, number>;
  onClose: () => void;
  onCopy: () => void;
}) {
  const mail = mailFor(block, qty);
  const href = block.supplier.email
    ? `mailto:${encodeURIComponent(block.supplier.email)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`
    : '';
  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="modal-panel !w-[min(92vw,40rem)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="mail-title" className="text-lg font-semibold text-text">
          Preparar pedido — {block.supplier.name}
        </h2>
        <p className="text-xs text-text-muted mt-1">Copia el texto o ábrelo en el correo.</p>
        <p className="text-xs font-semibold uppercase text-text-muted mt-3">Asunto</p>
        <p className="text-sm text-text mt-1">{mail.subject}</p>
        <p className="text-xs font-semibold uppercase text-text-muted mt-3">Cuerpo</p>
        <textarea readOnly value={mail.body} rows={10} className="inp mt-1 min-h-[180px] text-sm" />
        <div className="mt-3 flex flex-wrap gap-2">
          <SolanaButton onClick={onCopy}>Copiar texto</SolanaButton>
          {href ? (
            <a href={href} className="btn-secondary">
              Abrir correo
            </a>
          ) : (
            <span className="text-xs text-text-muted self-center">Este proveedor no tiene email.</span>
          )}
          <SolanaButton variant="ghost" onClick={onClose}>
            Cerrar
          </SolanaButton>
        </div>
      </div>
    </div>
  );
}
