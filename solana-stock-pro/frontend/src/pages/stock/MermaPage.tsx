import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StockProduct } from '../../api/client';
import { stockApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';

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
      setErr(userFacingApiError(e, 'No se pudieron cargar productos'));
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
      setErr(userFacingApiError(e, 'No se pudo registrar la merma'));
    } finally {
      setSaving(false);
    }
  }

  const selected = products.find((p) => p.id === productId);

  return (
    <div className="space-y-5 max-w-lg">
      <div>
        <Link to={basePath} className="text-base font-semibold text-link hover:underline">
          Volver a Stock
        </Link>
        <h1 className="text-2xl md:text-3xl text-text mt-2">Registrar merma</h1>
        <p className="text-base text-text-muted mt-1">Descuenta stock con un motivo obligatorio.</p>
      </div>

      {toast && <p className="text-base text-approved-text">{toast}</p>}
      {err && <p className="text-base text-rejected-text">{err}</p>}

      <div className="card space-y-3">
        <Field
          id="merma-producto"
          as="select"
          label="Producto"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
        >
          <option value="">Elegir…</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.quantity} {p.unitAbrev || ''})
            </option>
          ))}
        </Field>

        <Field
          id="merma-cantidad"
          label={selected ? `Cantidad (${selected.unitAbrev || 'ud'})` : 'Cantidad'}
          inputMode="decimal"
          value={qty}
          unit={selected?.unitAbrev || undefined}
          onChange={(e) => setQty(e.target.value)}
        />

        <Field
          id="merma-motivo"
          as="select"
          label="Motivo"
          value={reason}
          onChange={(e) => setReason(e.target.value as typeof reason)}
        >
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Field>

        {reason === 'otro' && (
          <Field
            id="merma-motivo-texto"
            label="Describe el motivo"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
          />
        )}

        <Button type="button" onClick={submit} loading={saving} disabled={!productId}>
          Registrar merma
        </Button>
      </div>
    </div>
  );
}
