import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StockProduct } from '../../api/client';
import { stockApi } from '../../api/client';
import { SolanaButton } from '../../components/SolanaButton';

type Props = { basePath: string };

const REASONS = [
  { value: 'caducado', label: 'Caducado' },
  { value: 'roto', label: 'Roto' },
  { value: 'error de preparación', label: 'Error de preparación' },
  { value: 'otro', label: 'Otro' },
] as const;

export default function MermaPage({ basePath }: Props) {
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<(typeof REASONS)[number]['value']>('caducado');
  const [reasonText, setReasonText] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const { products: rows } = await stockApi.list();
      setProducts(rows);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudieron cargar productos');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    setErr('');
    setSaving(true);
    try {
      const quantity = Number(String(qty).replace(',', '.'));
      await stockApi.merma({
        productId,
        quantity,
        reason,
        reasonText: reason === 'otro' ? reasonText : undefined,
      });
      setToast('Merma registrada');
      setQty('');
      setReasonText('');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo registrar la merma');
    } finally {
      setSaving(false);
    }
  }

  const selected = products.find((p) => p.id === productId);

  return (
    <div className="space-y-5 max-w-lg">
      <div>
        <Link to={basePath} className="text-sm font-semibold text-teja hover:underline">
          ← Stock
        </Link>
        <h1 className="text-2xl md:text-3xl text-text mt-2">Registrar merma</h1>
        <p className="text-sm text-text-muted mt-1">Descuenta stock con un motivo obligatorio.</p>
      </div>

      {toast && <p className="text-sm text-approved-text">{toast}</p>}
      {err && <p className="text-sm text-rejected-text">{err}</p>}

      <div className="space-y-3 rounded-xl border border-border bg-sal p-4 shadow-card">
        <label className="block text-xs font-bold uppercase tracking-wide text-text-muted">Producto</label>
        <select
          className="inp text-base"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
        >
          <option value="">Elegir…</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.quantity} {p.unitAbrev || ''})
            </option>
          ))}
        </select>

        <label className="block text-xs font-bold uppercase tracking-wide text-text-muted">
          Cantidad {selected ? `(${selected.unitAbrev || 'ud'})` : ''}
        </label>
        <input
          className="inp !text-[16px] min-h-[48px]"
          style={{ fontSize: '16px' }}
          inputMode="decimal"
          placeholder="0"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />

        <label className="block text-xs font-bold uppercase tracking-wide text-text-muted">Motivo</label>
        <select
          className="inp text-base"
          value={reason}
          onChange={(e) => setReason(e.target.value as typeof reason)}
        >
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>

        {reason === 'otro' && (
          <input
            className="inp text-base"
            placeholder="Describe el motivo"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
          />
        )}

        <SolanaButton type="button" onClick={submit} disabled={saving || !productId}>
          {saving ? 'Guardando…' : 'Registrar merma'}
        </SolanaButton>
      </div>
    </div>
  );
}
