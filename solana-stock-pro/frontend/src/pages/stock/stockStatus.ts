import type { StockStatus } from '../../api/client';
import { STOCK_LEVEL_LABEL, STOCK_LEVEL_TEXT_CLASS } from '../../lib/stockLevel';

/** Status from the API (shared rule, lib/stockLevel.ts) as plain coloured text. */
export function statusBadge(status: StockStatus): { label: string; className: string } {
  const key = status in STOCK_LEVEL_LABEL ? status : 'ok';
  return { label: STOCK_LEVEL_LABEL[key], className: `badge ${STOCK_LEVEL_TEXT_CLASS[key]}` };
}
