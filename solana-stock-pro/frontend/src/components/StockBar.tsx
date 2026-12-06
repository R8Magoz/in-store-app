type Props = {
  actual: number;
  minimo: number;
  preview?: number | null;
  unidad?: string;
};

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

/**
 * Actual stock against minimum only (target_stock is unused).
 * Scale 0 → 2 × minimum when minimum > 0; otherwise no bar.
 */
export function StockBar({ actual, minimo, preview = null, unidad = '' }: Props) {
  if (!(minimo > 0)) {
    return (
      <div className="rounded-lg border border-border bg-pending-bg px-2 py-1.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-pending-text mb-0.5">Mínimo</p>
        <p className="text-sm font-bold text-text leading-none">
          {fmtNum(minimo)}
          {unidad ? <span className="text-xs font-semibold text-text-muted ml-1">{unidad}</span> : null}
        </p>
      </div>
    );
  }

  const maxVal = Math.max(1e-9, minimo * 2, actual, preview ?? 0);
  const pct = (v: number) => Math.min(100, Math.max(0, (v / maxVal) * 100));
  const actualPct = pct(actual);
  const previewPct = preview != null ? pct(preview) : null;
  const minPct = pct(minimo);
  const below = actual < minimo;
  const barClass = below ? 'bg-pending-text' : 'bg-oliva';
  const statusLabel = below ? 'Bajo mínimo' : 'OK';

  return (
    <div>
      <div className="relative h-2.5 bg-harina rounded-full overflow-hidden border border-border">
        <div className={`absolute inset-y-0 left-0 rounded-full ${barClass}`} style={{ width: `${actualPct}%` }} />
        {previewPct != null && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-teja opacity-50"
            style={{ width: `${previewPct}%` }}
          />
        )}
      </div>
      <div className="relative h-3 mt-1">
        <div
          className="absolute -translate-x-1/2 flex flex-col items-center"
          style={{ left: `${minPct}%` }}
        >
          <div className="h-2.5 w-0.5 rounded-full bg-pending-text" title="Mínimo" />
          <span className="text-[10px] font-bold text-pending-text leading-none mt-0.5">Mín.</span>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2 mt-1.5">
        <div className="flex-1 min-w-[7.5rem] rounded-lg border border-border bg-pending-bg px-2 py-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-pending-text mb-0.5">Mínimo</p>
          <p className="text-sm font-bold text-text leading-none">
            {fmtNum(minimo)}
            {unidad ? <span className="text-xs font-semibold text-text-muted ml-1">{unidad}</span> : null}
          </p>
        </div>
        <p className={`text-sm font-bold ${below ? 'text-pending-text' : 'text-approved-text'}`}>{statusLabel}</p>
      </div>
    </div>
  );
}
