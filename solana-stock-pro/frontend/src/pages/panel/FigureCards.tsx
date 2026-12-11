/**
 * The three figures of the Panel: one fixed-size card per status, from the last sent count.
 * Each card is a real button (aria-pressed) that filters Estado de los productos.
 * One line of names (first 3 by severity, cut with an ellipsis), then "y N más".
 */
import type { PanelFigure } from '../../api/client';
import { STOCK_LEVEL_TEXT_CLASS } from '../../lib/stockLevel';

type Props = {
  figures: PanelFigure[];
  active: PanelFigure['status'] | null;
  onToggle: (status: PanelFigure['status']) => void;
};

export function FigureCards({ figures, active, onToggle }: Props) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" data-testid="panel-figures">
      {figures.map((f) => {
        const pressed = active === f.status;
        const colour = STOCK_LEVEL_TEXT_CLASS[f.status];
        return (
          <button
            key={f.status}
            type="button"
            aria-pressed={pressed}
            data-testid={`figure-${f.status}`}
            onClick={() => onToggle(f.status)}
            className={`panel-figure card w-full min-w-0 text-left flex flex-col gap-1 border-2 ${
              pressed ? 'border-azulejo-strong' : 'border-transparent'
            }`}
          >
            <span className="flex items-start justify-between gap-2 w-full">
              <span className={`text-base font-semibold ${colour}`}>{f.title}</span>
              <span className={`text-3xl font-bold leading-none tabular-nums ${colour}`} data-testid="figure-count">
                {f.count}
              </span>
            </span>
            <span className="flex w-full min-w-0 items-baseline text-base text-text" data-testid="figure-names">
              {f.count === 0 ? (
                <span className="text-text-muted">Ninguno</span>
              ) : (
                <>
                  <span className="truncate min-w-0">{f.names.join(', ')}</span>
                  {f.more > 0 ? (
                    <span className="shrink-0 whitespace-nowrap text-flag font-semibold">&nbsp;y {f.more} más</span>
                  ) : null}
                </>
              )}
            </span>
            <span className="text-sm text-text-muted line-clamp-2 w-full">
              {f.explanation}
              {f.status === 'en_rotura' ? ' Pulsa para filtrar la lista.' : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}
