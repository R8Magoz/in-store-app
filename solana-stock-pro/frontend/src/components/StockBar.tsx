type Props = {
  actual: number;
  minimo: number;
  objetivo: number;
  preview?: number | null;
  unidad?: string;
};

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

/** Actual stock against minimum and target. Preview is the unsaved count, not a ledger write. */
export function StockBar({ actual, minimo, objetivo, preview = null, unidad = '' }: Props) {
  const maxVal = Math.max(1e-9, objetivo * 1.1, actual, preview ?? 0, minimo, objetivo);
  const pct = (v: number) => Math.min(100, Math.max(0, (v / maxVal) * 100));
  const actualPct = pct(actual);
  const previewPct = preview != null ? pct(preview) : null;
  const minPct = pct(minimo);
  const objPct = pct(objetivo);
  const barClass =
    actual <= minimo * 0.5
      ? 'bg-rejected-text'
      : actual <= minimo
        ? 'bg-pending-text'
        : actual >= objetivo
          ? 'bg-oliva'
          : 'bg-azulejo';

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
      <div className="relative h-2.5 mt-1">
        <div
          className="absolute -translate-x-1/2 h-2.5 w-0.5 rounded-full bg-pending-text"
          style={{ left: `${minPct}%` }}
          title="Mínimo"
        />
        <div
          className="absolute -translate-x-1/2 h-2.5 w-0.5 rounded-full bg-oliva"
          style={{ left: `${objPct}%` }}
          title="Objetivo"
        />
      </div>
      <div className="flex flex-wrap gap-1.5 mt-1.5">
        <div className="flex-1 min-w-[7.5rem] rounded-lg border border-border bg-pending-bg px-2 py-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-pending-text mb-0.5">Mínimo</p>
          <p className="text-sm font-bold text-text leading-none">
            {fmtNum(minimo)}
            {unidad ? <span className="text-xs font-semibold text-text-muted ml-1">{unidad}</span> : null}
          </p>
        </div>
        <div className="flex-1 min-w-[7.5rem] rounded-lg border border-border bg-approved-bg px-2 py-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-approved-text mb-0.5">Objetivo</p>
          <p className="text-sm font-bold text-text leading-none">
            {fmtNum(objetivo)}
            {unidad ? <span className="text-xs font-semibold text-text-muted ml-1">{unidad}</span> : null}
          </p>
        </div>
      </div>
    </div>
  );
}
