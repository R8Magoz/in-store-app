/**
 * The two Tendencias charts, after Recepción, both over the last 4 weeks:
 * - Productos más veces en rotura: horizontal bars (days in rotura of the counted days), the
 *   number always written next to the bar, so the colour never carries the meaning alone.
 * - Uso por día de la semana: the 5 most-used daily products, average use Lun to Dom; each row's
 *   busiest day is tinted and in bold.
 */
import type { ReactNode } from 'react';
import type { PanelRoturaRow, PanelUsoSemanaRow } from '../../api/client';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function ChartCard({ id, title, testId, children }: { id: string; title: string; testId: string; children: ReactNode }) {
  return (
    <section className="panel-card" aria-labelledby={id} data-testid={testId}>
      <div className="panel-card__head">
        <h2 id={id} className="text-xl font-semibold text-text">
          {title}
        </h2>
        <p className="text-sm text-text-muted">Últimas 4 semanas</p>
      </div>
      {children}
    </section>
  );
}

export function RoturaChart({ rows }: { rows: PanelRoturaRow[] }) {
  return (
    <ChartCard id="rotura-title" title="Productos más veces en rotura" testId="rotura-chart">
      {rows.length === 0 ? (
        <p className="panel-card__foot">Ningún producto ha estado en rotura.</p>
      ) : (
        // Laptop: name, bar and number on one row. Phone: the name above the bar and the number.
        <ul className="space-y-3 border-t border-border-light px-4 py-3">
          {rows.map((r) => (
            <li key={r.productId} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[14rem_1fr_9rem]" data-testid="rotura-row">
              <span className="col-span-2 min-w-0 break-words font-semibold text-text sm:col-span-1">{r.name}</span>
              {/* The track is the counted days; the fill the days in rotura. */}
              <svg className="rotura-bar" role="img" aria-hidden="true" focusable="false">
                <rect className="rotura-bar__track" x="0" y="0" width="100%" height="12" rx="6" />
                <rect className="rotura-bar__fill" x="0" y="0" height="12" rx="6" width={`${Math.max(4, Math.round((r.days / Math.max(1, r.total)) * 100))}%`} />
              </svg>
              <span className="whitespace-nowrap text-right text-base tabular-nums text-text" data-testid="rotura-dias">
                {r.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

function unitName(r: PanelUsoSemanaRow) {
  return r.unit ? `${r.name} (${r.unit})` : r.name;
}

export function UsoSemanaChart({ rows }: { rows: PanelUsoSemanaRow[] }) {
  return (
    <ChartCard id="uso-semana-title" title="Uso por día de la semana" testId="uso-semana">
      {rows.length === 0 ? (
        <p className="panel-card__foot">Aún no hay datos suficientes.</p>
      ) : (
        <>
          {/* Phone: one block per product, the seven days in two rows (Lun to Jue, Vie to Dom). */}
          <ul className="divide-y divide-border-light border-t border-border-light sm:hidden" data-testid="uso-semana-lista">
            {rows.map((r) => (
              <li key={r.productId} className="space-y-2 px-4 py-3">
                <p className="break-words font-semibold text-text">{unitName(r)}</p>
                <div className="grid grid-cols-4 gap-1">
                  {r.texts.map((t, i) => (
                    <div
                      key={WEEKDAYS[i]}
                      className={`rounded-[var(--radius-control)] px-1 py-1 text-center ${i === r.peakIndex ? 'uso-pico font-semibold' : ''}`}
                    >
                      <span className="block text-xs text-text-muted">{WEEKDAYS[i]}</span>
                      <span className="block whitespace-nowrap tabular-nums text-text">{t}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <div className="panel-table-wrap hidden sm:block">
            <table className="panel-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  {WEEKDAYS.map((d) => (
                    <th key={d} scope="col" className="num">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.productId} data-testid="uso-semana-row">
                    <th scope="row" className="min-w-[12rem] font-semibold text-text">
                      {unitName(r)}
                    </th>
                    {r.texts.map((t, i) => (
                      <td
                        key={WEEKDAYS[i]}
                        className={`num text-text ${i === r.peakIndex ? 'uso-pico font-semibold' : ''}`}
                        data-peak={i === r.peakIndex ? 'true' : undefined}
                      >
                        {t}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </ChartCard>
  );
}
