/**
 * The three figures of Control de stock, in one row: a card about 64px high, tinted in its status
 * colour with a 1px border in the same colour (2px when pressed), the label and the number in the
 * strong status colour. Each card is a real button (aria-pressed) that filters Estado de los productos.
 */
import type { PanelFigure } from '../../api/client';
import { STOCK_LEVEL_EDGE_CLASS, STOCK_LEVEL_TEXT_CLASS } from '../../lib/stockLevel';

type Props = {
  figures: PanelFigure[];
  active: PanelFigure['status'] | null;
  onToggle: (status: PanelFigure['status']) => void;
};

export function FigureCards({ figures, active, onToggle }: Props) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3" data-testid="panel-figures">
      {figures.map((f) => {
        const colour = STOCK_LEVEL_TEXT_CLASS[f.status];
        return (
          <button
            key={f.status}
            type="button"
            aria-pressed={active === f.status}
            data-testid={`figure-${f.status}`}
            onClick={() => onToggle(f.status)}
            className={`card panel-figure ${STOCK_LEVEL_EDGE_CLASS[f.status]} flex w-full min-w-0 items-center justify-between gap-2 text-left`}
          >
            <span className={`min-w-0 text-sm font-semibold sm:text-base ${colour}`}>{f.title}</span>
            <span className={`shrink-0 text-3xl font-bold leading-none tabular-nums ${colour}`} data-testid="figure-count">
              {f.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
