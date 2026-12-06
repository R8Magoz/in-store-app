import type { StockStatus } from '../../api/client';

export function statusBadge(status: StockStatus): { label: string; className: string } {
  switch (status) {
    case 'sin_stock':
      return { label: 'Sin stock', className: 'bg-rejected-bg text-rejected-text' };
    case 'bajo_minimo':
      return { label: 'Bajo mínimo', className: 'bg-pending-bg text-pending-text' };
    case 'sobre_objetivo':
      // target_stock unused; treat as OK if ever returned
      return { label: 'OK', className: 'bg-approved-bg text-approved-text' };
    default:
      return { label: 'OK', className: 'bg-approved-bg text-approved-text' };
  }
}
