import type { StockProduct } from '../../api/client';
import { fmtQty } from './conteoScope';

/** Value with its unit, kept together ("8 kg"). */
export function qtyWithUnit(n: number, unit: string) {
  return unit ? `${fmtQty(n)}\u00A0${unit}` : fmtQty(n);
}

/** Label and value pair: label 13px muted in sentence case, value 15px with tabular figures. */
export function Figure({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-secondary text-text-muted">{label}</dt>
      <dd className="text-body text-text tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

/**
 * Antes (last counted value, or "Sin dato"), Ahora (when a value is shown) and Mínimo (only when the
 * product has one), side by side with a gap. No separators, no "hoy" or "ayer" (docs/BRAND.md).
 */
export function CountFigures({
  product,
  unit,
  now,
}: {
  product: Pick<StockProduct, 'lastCountedQty' | 'minStock'>;
  unit: string;
  now?: number | null;
}) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1" data-testid="conteo-cifras">
      <Figure
        label="Antes"
        testId="conteo-antes"
        value={product.lastCountedQty != null ? qtyWithUnit(Number(product.lastCountedQty), unit) : 'Sin dato'}
      />
      {now != null ? <Figure label="Ahora" testId="conteo-ahora" value={qtyWithUnit(now, unit)} /> : null}
      {product.minStock > 0 ? (
        <Figure label="Mínimo" testId="conteo-minimo" value={qtyWithUnit(product.minStock, unit)} />
      ) : null}
    </dl>
  );
}
